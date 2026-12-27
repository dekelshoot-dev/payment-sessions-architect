import crypto from 'crypto';

/**
 * EXEMPLE 01 — Adaptateur Passerelle Agnostique (modèle SasPay / Mobile Money / Cartes).
 * Tous les chemins de champs et endpoints proviennent de la fiche gateway-mapping-template.md
 * remplie après lecture exacte de la documentation fournie.
 */

const BASE_URL = 'https://api.example-gateway.com/v1';

export function normalizeGatewayStatus(rawStatus) {
  const s = String(rawStatus || '').trim().toUpperCase();
  if (['SUCCESS', 'SUCCEEDED', 'PAID', 'COMPLETED', 'SETTLED'].includes(s)) return 'completed';
  if (['FAILED', 'DECLINED', 'CANCELLED', 'CANCELED', 'REJECTED'].includes(s)) return 'failed';
  if (['EXPIRED', 'ABANDONED', 'TIMED_OUT'].includes(s)) return 'expired';
  if (['REFUNDED', 'REVERSED'].includes(s)) return 'refunded';
  return 'pending';
}

export const GatewayAdapterExample = {
  provider: 'example_gateway',

  /**
   * 1. Création d'une session de checkout 100 % côté serveur
   */
  async createCheckoutSession({ session, apiKey, idempotencyKey }) {
    const payload = {
      amount: Number(session.netExpectedAmount).toFixed(2),
      currency: String(session.currency || 'XOF').toUpperCase(),
      customer_name: session.buyerName,
      customer_email: session.buyerEmail,
      ...(session.buyerPhone ? { customer_phone: session.buyerPhone } : {}),
      return_url: `${session.appUrl}/merci?order=${encodeURIComponent(session.id)}`,
      metadata: {
        checkout_session_id: session.id,
      },
    };

    const res = await fetch(`${BASE_URL}/checkout-sessions/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey || `chk_${session.id}`,
      },
      body: JSON.stringify(payload),
    });

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body?.message || `Erreur passerelle HTTP ${res.status}`);
    }

    const data = body?.data || body;
    return {
      providerSessionId: data.id || data.session_id,
      checkoutUrl: data.checkout_url || data.url,
      raw: data,
    };
  },

  /**
   * 2. Vérification active côté serveur (appelée depuis /merci ET lors des webhooks)
   */
  async verifyPayment({ providerSessionId, providerPaymentId, apiKey }) {
    const url = providerPaymentId
      ? `${BASE_URL}/payments/${encodeURIComponent(providerPaymentId)}/verify/`
      : `${BASE_URL}/checkout-sessions/${encodeURIComponent(providerSessionId)}/`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (res.status === 404) {
      return { status: 'not_found', amount: null, raw: null };
    }
    const body = await res.json().catch(() => ({}));
    const obj = body?.data || body;

    // Extraire le vrai montant payé (attention : ne pas confondre `amount` avec `charged` en ADD_ON)
    const rawAmount = obj?.amount ?? obj?.net_amount ?? null;
    const amount = rawAmount !== null && rawAmount !== '' ? Number(rawAmount) : null;

    return {
      status: normalizeGatewayStatus(obj?.status || obj?.payment_status),
      providerSessionId: obj?.checkout_session_id || providerSessionId,
      providerPaymentId: obj?.payment_id || obj?.id || providerPaymentId,
      amount: Number.isFinite(amount) ? amount : null,
      currency: obj?.currency || null,
      feeAmount: Number(obj?.fee_amount ?? obj?.fee ?? 0),
      paymentMethod: obj?.network || obj?.payment_method || 'unknown',
      raw: obj,
    };
  },

  /**
   * 3. Parsing + Vérification HMAC-SHA256 sur rawBody brut (jamais JSON.stringify(req.body))
   */
  parseWebhook({ headers = {}, rawBodyString = '', body = {}, webhookSecret = '' }) {
    const sig = String(headers['x-webhook-signature'] || '').replace(/^sha256=/i, '').trim().toLowerCase();
    const ts = String(headers['x-webhook-timestamp'] || '').trim();

    let signatureValid = true;
    if (webhookSecret) {
      if (!sig) {
        signatureValid = false;
      } else {
        // Anti-rejeu 5 minutes si timestamp présent
        if (ts) {
          const tsSec = Number(ts);
          const nowSec = Math.floor(Date.now() / 1000);
          if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > 300) {
            signatureValid = false;
          }
        }
        if (signatureValid) {
          const candidates = ts ? [`${ts}.${rawBodyString}`, rawBodyString] : [rawBodyString];
          const sigBuf = Buffer.from(sig, 'utf8');
          signatureValid = candidates.some((candidate) => {
            const expected = crypto.createHmac('sha256', webhookSecret).update(candidate, 'utf8').digest('hex').toLowerCase();
            const expBuf = Buffer.from(expected, 'utf8');
            return expBuf.length === sigBuf.length && crypto.timingSafeEqual(expBuf, sigBuf);
          });
        }
      }
    }

    const data = body?.data || body || {};
    const meta = data?.metadata || body?.metadata || {};
    return {
      valid: signatureValid,
      eventType: String(body?.event || 'payment.updated'),
      checkoutSessionId: meta?.checkout_session_id || null,
      providerSessionId: data?.checkout_session_id || data?.session_id || null,
      providerPaymentId: data?.payment_id || data?.id || null,
      status: normalizeGatewayStatus(data?.status || body?.event),
      amount: data?.amount !== undefined ? Number(data.amount) : null,
      currency: data?.currency || null,
      raw: body,
    };
  },
};
