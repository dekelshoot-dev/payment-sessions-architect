import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * EXEMPLE 03 — Parcours Frontend Checkout Adaptatif + Page de Remerciement (/merci?order=...).
 *
 * Démontre 2 règles clés :
 * 1. Si l'utilisateur est déjà authentifié (achat d'un forfait/plan), pré-remplir Nom/E-mail/Téléphone
 *    depuis son profil (et avertir si le téléphone manque en base). Sinon, formulaire checkout.
 * 2. Sur `/merci?order=...`, appeler `POST /api/payments/sessions/:id/verify`.
 *    Si le paiement n'est pas encore passé (`pending`), RESTER en attente jusqu'au webhook.
 */

export function AdaptiveCheckoutExample({ currentUser, offer }) {
  const isKnownUser = Boolean(currentUser?.email);
  const missingPhoneInProfile = isKnownUser && !String(currentUser?.phone || '').trim();

  const [name, setName] = useState(currentUser?.fullName || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [loading, setLoading] = useState(false);

  const handlePay = async (e) => {
    e.preventDefault();
    setLoading(true);
    const res = await fetch('/api/payments/checkout/initiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        offerId: offer.id,
        buyerName: name,
        buyerEmail: email,
        buyerPhone: phone,
      }),
    });
    const data = await res.json();
    setLoading(false);
    if (data?.paymentUrl) {
      window.location.href = data.paymentUrl;
    }
  };

  return (
    <form onSubmit={handlePay} className="space-y-4">
      {isKnownUser ? (
        <div className="p-3 rounded-xl bg-slate-50 border text-sm">
          <div>Compte connecté : <strong>{name}</strong> ({email})</div>
          {missingPhoneInProfile && (
            <div className="mt-2 text-amber-700 font-semibold">
              Numéro de téléphone manquant sur votre profil : veuillez le renseigner pour le paiement.
            </div>
          )}
        </div>
      ) : (
        <>
          <input required placeholder="Nom complet" value={name} onChange={(e) => setName(e.target.value)} />
          <input required type="email" placeholder="Adresse e-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
        </>
      )}

      {(!isKnownUser || missingPhoneInProfile) && (
        <input required type="tel" placeholder="Téléphone (ex: +2250701020304)" value={phone} onChange={(e) => setPhone(e.target.value)} />
      )}

      <button type="submit" disabled={loading}>
        {loading ? 'Initialisation...' : `Payer ${offer.price} ${offer.currency}`}
      </button>
    </form>
  );
}

export function ThankYouVerificationExample() {
  const [searchParams] = useSearchParams();
  const orderId = searchParams.get('order') || '';
  const [status, setStatus] = useState('verifying'); // verifying | completed | pending | failed | expired

  const verifyNow = async () => {
    if (!orderId) return;
    const res = await fetch(`/api/payments/sessions/${encodeURIComponent(orderId)}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = await res.json();
    setStatus(data?.status || 'pending');
  };

  useEffect(() => {
    verifyNow();
  }, [orderId]);

  if (status === 'verifying') return <p>Vérification du paiement en cours auprès de la passerelle...</p>;
  if (status === 'completed') return <p>Paiement confirmé ! Votre accès est activé et votre reçu a été envoyé par e-mail.</p>;
  if (status === 'failed') return <p>Paiement échoué. Aucun accès débloqué.</p>;
  if (status === 'expired') return <p>Session expirée par la passerelle.</p>;

  // Statut `pending` : on ne valide RIEN et on attend le webhook ou une vérification ultérieure
  return (
    <div>
      <p>Paiement en attente de confirmation. Dès réception du webhook de validation, votre accès sera débloqué.</p>
      <button type="button" onClick={verifyNow}>Vérifier à nouveau</button>
    </div>
  );
}
