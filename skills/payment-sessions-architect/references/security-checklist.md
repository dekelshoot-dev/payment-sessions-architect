# Check-list des Pièges Critiques à Bloquer (Retours Production Réels)

Chaque implémentation doit prévenir ces pièges vérifiés sur le terrain :

1. **Ne jamais valider un paiement depuis l'URL de retour ou le navigateur**
   - Un client peut forger `?status=success` dans l'URL de retour (`/merci?order=...&status=success`).
   - La page de remerciement doit **uniquement** déclencher `POST /api/payments/sessions/:id/verify` et afficher le statut retourné par le backend.

2. **Ne jamais clôturer un paiement `pending` par un timer arbitraire**
   - Tant que ni la passerelle ni un webhook n'a confirmé un échec, un abandon ou une expiration, la session reste **`En attente` (`pending`)**.
   - Seule une réponse passerelle explicite ou un webhook d'abandon/échec/expiration fait passer à `failed` ou `expired`.

3. **Capturer `rawBody` AVANT `JSON.parse` pour la signature HMAC**
   - Re-sérialiser `JSON.stringify(req.body)` casse souvent l'ordre des clés ou les espaces et provoque des `401` légitimes rejetés.
   - Toujours vérifier la signature HMAC-SHA256 sur le buffer brut `req.rawBody` avec `crypto.timingSafeEqual`.

4. **Attention aux montants en mode `ADD_ON` vs `DEDUCTED` vs sous-paiement `0`**
   - Certains payloads webhook envoient `"amount": "3000.00"`, `"fee": "117.00"`, `"charged": "3117.00"`, ou `"amount": "0.00"`.
   - Toujours privilégier la vraie propriété montant payé de la doc (`amount` / `net_amount`), comparer avec `net_expected_amount` (même devise ou parité explicite) et **bloquer** si le montant est inférieur au montant attendu (ex. `0 < 3000` -> `400 AMOUNT_MISMATCH`).
   - Ne jamais comparer `0` silencieusement comme valide.

5. **Un webhook HTTP `200` ne veut PAS dire « Payé »**
   - Une passerelle peut envoyer en HTTP `200` des événements `PAYMENT_FAILED`, `ABANDONED_CART` ou `PENDING`.
   - Ne jamais déclencher l'attribution d'accès ni compter dans le CA uniquement sur le code HTTP `200` : analyser l'événement + vérifier le statut canonique `completed`.

6. **Idempotence stricte (accès, forfait, e-mail, webhook)**
   - La page `/merci` et le webhook peuvent arriver exactement au même moment.
   - Utiliser une transition atomique (vérifier si déjà `completed` + flags `fulfilled_at` et `email_sent_at` en base) pour garantir qu'un achat validé n'attribue qu'**un seul accès** et n'envoie qu'**un seul e-mail**.

7. **Vérifier le typage des booléens persistés**
   - Si le stockage sérialise des champs en texte (`"false"`, `"true"`), ne jamais faire `Boolean(value)` car `Boolean("false") === true`. Toujours utiliser un helper strict (`value === true || value === 'true'`).

8. **Ne jamais inventer de faux numéro de téléphone ou de fausses données client**
   - Si la plateforme connaît l'utilisateur (ex. forfait/abonnement connecté) : pré-remplir `Nom`, `E-mail`, `Téléphone` automatiquement.
   - Si la plateforme ne collecte pas le téléphone : **avertir explicitement l'utilisateur** avant de continuer.

9. **Vérifier les 5 vues connectées et les logs complets**
   - Même sans authentification dans une démo ou derrière un dashboard admin/créateur, maintenir la cohérence stricte des statuts entre :
     **Checkout Initié** ↔ **Page Remerciement (`/merci?order=...`)** ↔ **Ventes** ↔ **Transactions** ↔ **Webhooks reçus**.
