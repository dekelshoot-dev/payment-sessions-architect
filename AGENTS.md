# Règles d’Architecture & Sécurité Paiement (Payment Architecture Guardrails)

Ces règles s’appliquent obligatoirement à toute intégration ou modification de système de paiement sur cette plateforme.

## 1. Audit préalable obligatoire
- Avant d'écrire la moindre ligne de code, auditer le projet pour recenser ce qui existe déjà vs ce qui manque :
  - Page de checkout initié
  - Page de remerciement après achat (`/merci?order=...`)
  - Endpoint backend de réception Webhook (`POST /api/webhooks/<provider>`)
  - Pages de suivi : **Ventes**, **Transactions** et **Webhooks reçus**
- Créer tout composant manquant parmi cette liste.

## 2. Collecte des informations client (`Nom`, `E-mail`, `Téléphone`)
- Si l'utilisateur est déjà authentifié (achat d'un forfait, plan, abonnement) : récupérer automatiquement **Nom**, **E-mail** et **Téléphone** depuis son profil/session.
- Sinon (client visiteur) : collecter ces informations sur la page de checkout.
- Si la plateforme ne collecte pas encore le numéro de téléphone : **ne jamais inventer de valeur fictive** ; avertir explicitement le propriétaire du projet avant de poursuivre.

## 3. Mapping strict sur la documentation passerelle
- Lire intégralement la documentation API de la passerelle fournie par l'utilisateur (ou la demander si absente).
- Ne jamais inventer d'endpoint, de header de signature ou de nom de champ (`amount`, `net_amount`, `status`, `session_id`, `payment_id`).
- Suivre la procédure du skill `.agents/skills/payment-sessions-architect/SKILL.md`.

## 4. Règle Zéro-Confiance (Zero Trust) & Machine à États
- **Initialisation 100 % serveur** : aucun prix, clé API secrète ou statut `paid` ne doit être accepté depuis le navigateur.
- **Aucune expiration arbitraire par timer** : une session reste en **`pending` (`En attente`)** tant qu'un webhook ou une réponse API explicite de la passerelle n'indique pas `completed`, `failed` ou `expired`/`abandoned`.
- **Page de remerciement (`/merci?order=...`)** : à l'arrivée, déclencher obligatoirement une vérification active côté serveur vers l'API passerelle. Si le paiement n'est pas encore passé, laisser l'écran en **`En attente`** jusqu'au webhook ou à la vérification suivante.
- **Signature Webhook** : vérifier la signature cryptographique sur `rawBody` brut avant `JSON.parse` (comparaison en temps constant `crypto.timingSafeEqual`). Rejeter en `401` si invalide.
- **Intégrité montant & devise** : bloquer en `400` tout montant encaissé inférieur au montant attendu (ex. `0 < 3000`).
- **Idempotence** : ne jamais accorder deux fois l'accès ni envoyer deux fois l'e-mail post-achat pour une même commande (`completed` verrouillé, rejeu webhook bloqué en `duplicate`).
