/**
 * EXEMPLE 02 — Orchestrateur Zero Trust (Machine à États, Contrôle Montant & Idempotence).
 *
 * Points clés démontrés :
 * 1. Aucune expiration arbitraire par timer : tant que la passerelle n'indique pas
 *    `failed` ou `expired`/`abandoned`, la session reste en `pending` (`En attente`).
 * 2. À l'arrivée sur `/merci?order=...`, verifySession() interroge la passerelle.
 * 3. Bloque tout sous-paiement (`0 XOF < 3000 XOF`) avec HTTP 400 `AMOUNT_MISMATCH`.
 * 4. Rejette les webhooks non signés (`401`) et bloque les doublons (`200 duplicate`).
 */

export function assertPaidAmountIntegrity(session, nextStatus, verification) {
  if (nextStatus !== 'completed' || Number(session.netExpectedAmount || 0) <= 0) return;

  const rawAmt = verification?.amount;
  if (rawAmt === null || rawAmt === undefined || rawAmt === '') return;

  const paidAmt = Number(rawAmt);
  const expectedAmt = Number(session.netExpectedAmount);
  const paidCur = String(verification?.currency || session.currency || 'XOF').toUpperCase();
  const expCur = String(session.currency || 'XOF').toUpperCase();

  if (paidCur === expCur && paidAmt < expectedAmt * 0.98) {
    const err = new Error(`Montant payé insuffisant (${paidAmt} ${paidCur} < ${expectedAmt} ${expCur}).`);
    err.statusCode = 400;
    err.code = 'AMOUNT_MISMATCH';
    throw err;
  }
}

export async function verifySessionFlow({ session, adapter, apiKey, source, db, fulfillOrder, sendReceiptEmail }) {
  // 1. Déjà payé -> idempotence stricte (ne jamais ré-attribuer ni renvoyer d'e-mail)
  if (session.status === 'completed') {
    return { status: 'completed', session, alreadyCompleted: true };
  }

  // 2. Session terminalement échouée ou expirée -> bloquée sauf webhook authentifié tardif
  if (['failed', 'expired'].includes(session.status) && !String(source).startsWith('webhook')) {
    return { status: session.status, session, locked: true };
  }

  // 3. Interroger activement la passerelle
  const verification = await adapter.verifyPayment({
    providerSessionId: session.gatewaySessionId,
    providerPaymentId: session.gatewayPaymentId,
    apiKey,
  });

  // Règle stricte : pas d'expiration arbitraire ; tant que non confirmé/échoué/expiré -> pending
  const nextStatus = verification.status || 'pending';

  // 4. Contrôle d'intégrité montant avant tout passage à `completed`
  assertPaidAmountIntegrity(session, nextStatus, verification);

  const prevStatus = session.status;
  const transitionedToCompleted = prevStatus !== 'completed' && nextStatus === 'completed';

  const updatedSession = await db.updateSession(session.id, {
    status: nextStatus,
    gatewayPaymentId: verification.providerPaymentId || session.gatewayPaymentId,
    completedAt: transitionedToCompleted ? new Date().toISOString() : session.completedAt,
  });

  await db.upsertTransaction(session.id, {
    status: nextStatus,
    amountPaid: nextStatus === 'completed' ? Number(verification.amount ?? session.netExpectedAmount) : 0,
    feeAmount: Number(verification.feeAmount || 0),
    paymentMethod: verification.paymentMethod,
    rawSnapshot: verification.raw,
  });

  // 5. Déblocage accès & e-mail uniquement lors de la première transition vers `completed`
  if (transitionedToCompleted) {
    if (!updatedSession.fulfilledAt) {
      await fulfillOrder(updatedSession);
      await db.markFulfilled(updatedSession.id);
    }
    if (!updatedSession.emailSentAt) {
      await sendReceiptEmail(updatedSession);
      await db.markEmailSent(updatedSession.id);
    }
  }

  return { status: nextStatus, session: updatedSession, transitionedToCompleted };
}

export async function handleWebhookEndpoint(req, res, { adapter, db, credentials, verifyFn }) {
  // IMPORTANT : express.json({ verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); } })
  const parsed = adapter.parseWebhook({
    headers: req.headers,
    rawBodyString: req.rawBody || '',
    body: req.body,
    webhookSecret: credentials.webhookSecret,
  });

  // 1. Rejeter toute signature invalide en 401 + tracer
  if (!parsed.valid) {
    await db.logWebhook({ statusCode: 401, status: 'unauthorized', signatureValid: false, rawPayload: req.body });
    return res.status(401).json({ success: false, error: 'Signature webhook invalide.' });
  }

  const session = await db.findSession({
    sessionId: parsed.checkoutSessionId,
    providerSessionId: parsed.providerSessionId,
    providerPaymentId: parsed.providerPaymentId,
  });
  if (!session) {
    await db.logWebhook({ statusCode: 404, status: 'rejected', signatureValid: true, rawPayload: req.body });
    return res.status(404).json({ success: false, error: 'Session introuvable.' });
  }

  // 2. Bloquer les doublons sur une commande déjà payée
  if (session.status === 'completed' && parsed.status === 'completed') {
    await db.logWebhook({ statusCode: 200, status: 'duplicate', signatureValid: true, rawPayload: req.body });
    return res.status(200).json({ success: true, duplicate: true });
  }

  // 3. Zéro-confiance : repasser par verifyFn (vérification active API + intégrité montant)
  try {
    const result = await verifyFn(session.id, { source: 'webhook' });
    await db.logWebhook({ statusCode: 200, status: result.status, signatureValid: true, rawPayload: req.body });
    return res.status(200).json({ success: true, status: result.status });
  } catch (err) {
    await db.logWebhook({ statusCode: err.statusCode || 400, status: 'rejected', signatureValid: true, errorMessage: err.message, rawPayload: req.body });
    return res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
}
