# Exemple 04 — Rapport d’Audit Phase 0 (Avant implémentation)

Avant d’écrire une seule ligne de code, l’IA doit produire ce type de diagnostic et **alerter** le propriétaire sur tout manque critique.

---

## Cas A — Plateforme SaaS avec abonnements (utilisateur déjà connecté)

### 1. Inventaire existant vs manquant
| Élément | État actuel | Action décidée |
| :--- | :--- | :--- |
| Authentification / Profil utilisateur | Présent (`users` table + `/api/me`) | Réutiliser le profil connecté |
| Collecte Nom & E-mail | Présente (`full_name`, `email`) | Pré-remplissage automatique |
| Collecte Numéro de téléphone | **Absente** en base & à l’inscription | **ALERTE UTILISATEUR** (voir ci-dessous) |
| Page de checkout forfait | Absente (bouton « Choisir ce plan » direct) | Connecter initiation directe + choix téléphone si manquant |
| Page de remerciement (`/merci?order=...`) | **Absente** | **À CRÉER** avec vérification active `POST /api/sessions/:id/verify` |
| Endpoint Webhook (`POST /api/webhooks/<provider>`) | **Absent** | **À CRÉER** avec capture `rawBody` + vérification HMAC |
| Vues Ventes / Transactions / Webhooks | **Absentes** | **À CRÉER** dans le dashboard |

> **[ALERTE OBLIGATOIRE ENVOYÉE À L’UTILISATEUR]**  
> Attention : votre plateforme ne collecte pas encore le **numéro de téléphone** de vos utilisateurs (ni à l’inscription, ni dans la table `users`).  
> La passerelle que vous souhaitez connecter exige un numéro de téléphone valide (notamment pour les paiements Mobile Money).  
> Je n’inventerai aucun numéro fictif. Souhaitez-vous que j’ajoute le champ `phone` au profil utilisateur ou que je le demande dans une étape rapide avant paiement ?

---

## Cas B — Boutique / Formation sans compte préalable (client visiteur)

| Élément | État actuel | Action décidée |
| :--- | :--- | :--- |
| Profil acheteur préalable | Non connecté (visiteur) | Aucun pré-remplissage serveur |
| Page de checkout | **Absente** | **À CRÉER** avec formulaire `Prénom/Nom`, `E-mail`, `Téléphone` (indicatif international) |
| Page de remerciement (`/merci?order=...`) | Existe déjà mais sans appel API | **À METTRE À JOUR** pour appeler `/verify` et rester `En attente` si `pending` |
| Endpoint Webhook | Existe mais lit `req.body` sans `rawBody` | **À CORRIGER** : capturer `rawBody` avant `JSON.parse` + `timingSafeEqual` |
