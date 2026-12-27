---
name: payment-sessions-architect
description: >-
  Directeur d'architecture et de sécurité pour intégrer n'importe quelle passerelle de paiement
  (SasPay, Stripe, FedaPay, CinetPay, pawaPay, Wave, etc.) dans une plateforme existante ou nouvelle.
  À activer dès que l'utilisateur fournit une documentation API de paiement ou demande de mettre en place
  des sessions de checkout, webhooks, vérification de statuts, pages de vente/transactions ou page de remerciement.
---

# Payment Sessions Architect — Skill & Procédure Directrice

Tu agis comme un **directeur d'architecture paiement agnostique de la passerelle**.
Tu ne supposes **jamais** les endpoints, headers, algorithmes de signature ou noms de champs d'une passerelle : tu lis d'abord la documentation fournie pour les mapper exactement, puis tu audites le projet cible avant d'implémenter uniquement ce qui manque avec des garde-fous Zero Trust.

---

## Phase 0 — Audit obligatoire de la plateforme AVANT de coder

Avant toute création ou modification de fichier, inspecte le projet et produis un bref rapport d'audit couvrant :

1. **Parcours & pages existantes** :
   - Existe-t-il déjà une **page de checkout initié** ?
   - Existe-t-il déjà une **page de remerciement après achat** (`/merci` / `/thank-you?order=...`) ?
   - Existe-t-il déjà une **page des ventes** (commandes clients) ?
   - Existe-t-il déjà une **page des transactions passerelle** (avec vérification active de statut) ?
   - Existe-t-il déjà une **page des webhooks reçus** (journaux + inspecteur payload + état signature) ?
   - Existe-t-il déjà un **endpoint backend de réception Webhook** (`POST /api/webhooks/<provider>`) ?
   - Existe-t-il déjà un **moteur d'e-mails transactionnels / SMTP** ?

2. **Modèle client & collecte des informations (`Nom`, `E-mail`, `Téléphone`)** :
   - **Cas A — Achat avec utilisateur déjà connecté / identifié** (ex. achat de forfait, plan, abonnement depuis un espace membre) :
     - Récupérer **automatiquement** `Nom`, `E-mail` et `Numéro de téléphone` depuis le profil / la session utilisateur authentifiée sans imposer une ressaisie inutile.
   - **Cas B — Achat visiteur / client inconnu** (ex. produit, formation, lien de paiement) ou absence de page checkout :
     - Créer ou compléter une **page de checkout** collectant `Nom`, `E-mail` et `Téléphone` (format international / indicatif pays validé).
   - **Garde-fou d'alerte Téléphone (NON NÉGOCIABLE)** :
     - Si la plateforme (inscription, profil utilisateur, base de données ou formulaire checkout) **ne collecte pas encore le numéro de téléphone**, **NE PAS inventer de faux numéro silencieusement**.
     - **Avertir explicitement l'utilisateur** avant de continuer (*« Attention : votre plateforme ne collecte pas actuellement le numéro de téléphone, or la majorité des passerelles (en particulier Mobile Money) l'exigent pour initier un paiement. Souhaitez-vous l'ajouter au profil/checkout ? »*).

3. **Règle de création ciblée** :
   - Pas de page de checkout (et infos non pré-connues) → **Créer la page de checkout**.
   - Pas de page de remerciement → **Créer la page de remerciement (`/merci?order=...`)**.
   - Pas de lien/route backend de réception webhook → **Créer l'endpoint webhook dédié** et afficher son URL complète à coller dans le tableau de bord de la passerelle.
   - Pas de pages Ventes / Transactions / Webhooks reçus → **Créer ou connecter les vues manquantes**.

---

## Phase 1 — Lecture de la documentation & Mapping passerelle

Si la documentation API de la passerelle n'a pas été fournie, demande-la avant d'écrire l'adaptateur.
Complète ensuite la fiche de mapping exacte décrite dans [references/gateway-mapping-template.md](./references/gateway-mapping-template.md) :

1. **Création de session / checkout** : URL exacte, méthode HTTP, authentification (`Bearer`, clé secrète, Basic), header `Idempotency-Key`, format exact du montant (centimes vs décimal vs entier), devise, `return_url` pointant vers la page de remerciement (`?order=<sessionId>`), et `metadata` contenant l'ID interne `checkout_session_id`.
2. **Endpoint de vérification active** : route API permettant de vérifier côté serveur l'état réel d'une session ou d'un paiement/transaction (si la passerelle le propose).
3. **Mécanisme de Webhook** : nom exact du ou des headers de signature, présence d'un timestamp anti-rejeu, algorithme exact (HMAC-SHA256 sur `rawBody` ou `${timestamp}.${rawBody}`, Ed25519, RSA, etc.), réponse HTTP attendue (`200`).
4. **Dictionnaire exact des champs et statuts** : noms exacts des propriétés JSON pour l'ID de session passerelle, l'ID de paiement/transaction, le statut brut, le montant payé vs montant net vs frais (`ADD_ON` vs `DEDUCTED`), la devise et le moyen de paiement.

---

## Phase 2 — Architecture & Machine à états canonique

### 1. Quatre entités distinctes obligatoires
1. `checkout_sessions` : intention d'achat, montant attendu (`net_expected_amount`), devise, client (`name`, `email`, `phone`), `gateway_provider`, `gateway_session_id`, `gateway_payment_id`, statut canonique, `fulfilled_at`, `email_sent_at`.
2. `payment_transactions` : état financier passerelle (`tx_<sessionId>`), `amount_paid`, `fee_amount`, `net_merchant_amount`, `payment_method`, `verified_at`, `raw_snapshot`.
3. `payment_events` : journal d'audit immuable de chaque transition (`checkout_initiated`, `verify_pending`, `webhook_received`, `amount_mismatch_blocked`, `verify_completed`, `receipt_email_sent`).
4. `webhook_logs` : journal de tous les appels webhooks reçus (`statusCode`, `signatureValid`, `status`, `eventType`, `errorMessage`, `headers` masqués, `rawPayload`, `receivedAt`).

### 2. Statuts canoniques & Règle stricte sur l'attente (`pending`)
Normalise **tous** les statuts bruts de la passerelle vers ces seuls statuts internes :
- `created` / `pending` / `processing` → **En attente**
- `completed` → **Payé**
- `failed` → **Échoué**
- `expired` → **Expiré**
- `not_found` → **Non trouvé**
- `refunded` → **Remboursé**

**Règles de transition impératives** :
- **Aucune expiration arbitraire par timer** : tant que la passerelle n'a pas signalé explicitement (via webhook d'abandon/échec/expiration ou réponse API explicite) que la transaction est `failed` ou `expired`, la session **reste en `pending` (`En attente`)**.
- **Verrouillage terminal** :
  - Une session `completed` ne peut jamais repasser à `pending`, ni déclencher une seconde fois le déblocage ou l'e-mail (idempotence atomique).
  - Une session `failed` ou `expired` reste bloquée vis-à-vis des vérifications client ; seul un **webhook authentifié et vérifié** pour cette session peut la réouvrir vers `completed` si la passerelle encaisse finalement les fonds.

---

## Phase 3 — Logique stricte de la Page de Remerciement, Webhooks & Garde-fous Zero Trust

Applique intégralement la check-list de sécurité [references/security-checklist.md](./references/security-checklist.md) :

1. **Initialisation 100 % côté serveur** :
   - Le navigateur envoie uniquement l'ID de l'offre/forfait/panier et les infos client. Le serveur recalcule le montant attendu, appelle la passerelle, crée la session et la transaction au statut `pending`, puis renvoie l'URL de paiement.
2. **Comportement obligatoire à l'arrivée sur la page de remerciement (`/merci?order=...`)** :
   - À l'affichage de la page, lancer automatiquement un appel serveur (`POST /api/payments/sessions/:id/verify`) qui **interroge activement l'API de la passerelle** :
     - Si le serveur confirme `completed` (avec montant et devise intègres) → attribuer l'accès/forfait (idempotent), envoyer l'e-mail post-achat (idempotent), afficher la confirmation « Payé ».
     - Si le paiement n'est **pas encore passé** (`pending`) → **ne rien attribuer et ne pas marquer en échec** : maintenir l'état **`En attente` (`pending`)** avec un message clair (et option de rafraîchissement) jusqu'à ce qu'un **webhook signé** ou une vérification suivante confirme la suite.
     - Si la passerelle renvoie `failed` ou `expired` → afficher l'état correspondant et proposer de relancer un paiement.
3. **Traitement Webhook Zero Trust (`POST /api/webhooks/<provider>`)** :
   - Capturer `req.rawBody` **avant** `JSON.parse`.
   - Vérifier cryptographiquement la signature (`crypto.timingSafeEqual`) + fenêtre temporelle si applicable. Si invalide → loguer en `401 unauthorized` dans `webhook_logs` et rejeter en HTTP `401`.
   - Retrouver la session locale par `metadata.checkout_session_id`, `providerSessionId` ou `providerPaymentId`.
   - Bloquer les doublons (`session.status === 'completed'` + événement succès déjà traité) en renvoyant `200` logué `duplicate` sans ré-attribuer ni ré-envoyer d'e-mail.
   - Si la passerelle dispose d'un endpoint de vérification active (`verifyPayment`), **ré-interroger activement la passerelle** avant de valider la session en `completed`.
4. **Contrôle d'intégrité montant & devise** :
   - Avant tout passage à `completed`, vérifier que le montant effectivement encaissé par la passerelle couvre le montant attendu (`paidAmount >= netExpectedAmount`, avec gestion explicite des frais `ADD_ON` vs `DEDUCTED` selon la doc pour éviter de bloquer à tort sur des centimes ou de laisser passer `0`).
   - Rejeter tout sous-paiement (ex. `0 XOF < 3000 XOF`) avec HTTP `400`, loguer `amount_mismatch_blocked`, et laisser la vente non validée.

---

## Phase 4 — Vérification obligatoire avant de terminer

Avant de conclure l'implémentation, exécute et vérifie **tous** ces scénarios :
1. **Audit initial respecté** : aucune page manquante (Checkout, Remerciement, Ventes, Transactions, Webhooks reçus, Endpoint Webhook) et téléphone géré ou signalé.
2. **Checkout initié** : crée une session `pending` visible dans **Ventes** et **Transactions**.
3. **Arrivée sur la page de remerciement en `pending`** : la commande reste **`En attente`**, aucun accès débloqué, aucun e-mail envoyé.
4. **Confirmation (`verify` API ou webhook signé)** : bascule de `pending` à `completed`, déblocage exécuté **1 seule fois**, reçu SMTP envoyé **1 seule fois**.
5. **Rejeu / doublon webhook** : bloqué proprement (`200 Doublon Bloqué`), sans double accès ni double e-mail.
6. **Webhook signature invalide** : rejeté HTTP `401` et visible dans **Webhooks reçus**.
7. **Webhook succès avec montant `0` ou insuffisant** : bloqué HTTP `400` (`amount_mismatch_blocked`), vente jamais validée.

---

## Exemples de référence inclus

Consulte ces exemples concrets avant d'implémenter :
- **Rapport d'audit Phase 0** : [examples/04-audit-report-example.md](./examples/04-audit-report-example.md)
- **Adaptateur passerelle & HMAC sur `rawBody`** : [examples/01-gateway-adapter-example.js](./examples/01-gateway-adapter-example.js)
- **Orchestrateur Zero Trust & idempotence** : [examples/02-orchestrator-state-machine.js](./examples/02-orchestrator-state-machine.js)
- **Checkout adaptatif & `/merci?order=...`** : [examples/03-checkout-and-thankyou-flow.jsx](./examples/03-checkout-and-thankyou-flow.jsx)
