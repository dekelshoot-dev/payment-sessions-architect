# Payment Sessions Architect — Skill & Règles d'Intégration Paiement

Ce skill transforme n'importe quelle IA de code (**Antigravity**, **Claude Code**, **Cursor**, **Codex**) en **architecte paiement agnostique de la passerelle**.

Donnez-lui **ce skill + la documentation API de la passerelle de votre choix** (SasPay, Stripe, FedaPay, CinetPay, pawaPay, Wave, Paystack…) et elle auditera d'abord votre plateforme, puis mettra en place des sessions de paiement complètes et sécurisées.

---

## Installation rapide

### Via `skills` CLI (recommandé)
```bash
npx skills add dekelshoot-dev/payment-sessions-architect
```

### Installation manuelle (Antigravity / Claude Code / Cursor / Codex)
Copiez le dossier du skill et les règles à la racine de votre projet :
- `skills/payment-sessions-architect/` → `.agents/skills/payment-sessions-architect/` (ou `.claude/skills/`)
- `AGENTS.md` → à la racine de votre projet

---

## Ce que contient ce Skill

```text
payment-sessions-architect/
├── SKILL.md                                     # Procédure directrice (Phases 0 à 4)
├── README.md                                    # Ce guide
├── references/
│   ├── gateway-mapping-template.md              # Fiche de mapping exact sur la doc API
│   └── security-checklist.md                    # Les 9 pièges de production à bloquer
└── examples/
    ├── 01-gateway-adapter-example.js            # Exemple d'adaptateur + HMAC sur rawBody
    ├── 02-orchestrator-state-machine.js         # Exemple d'orchestrateur Zero Trust & idempotence
    ├── 03-checkout-and-thankyou-flow.jsx        # Checkout adaptatif + /merci?order=...
    └── 04-audit-report-example.md               # Exemple de rapport d'audit Phase 0
```

---

## Règles clés appliquées par le Skill

1. **Audit avant toute ligne de code (Phase 0)** :
   - Vérifie si **Checkout**, **Page de remerciement (`/merci?order=...`)**, **Endpoint Webhook**, **Ventes**, **Transactions** et **Webhooks reçus** existent déjà ; crée tout ce qui manque.
   - Si l'utilisateur est déjà connecté (achat de forfait / plan) : récupère automatiquement `Nom`, `E-mail`, `Téléphone`.
   - Si la plateforme ne collecte pas encore le téléphone : **avertit obligatoirement** le développeur au lieu d'inventer un faux numéro.
2. **Mapping strict de la documentation (Phase 1)** :
   - L'IA lit la doc de votre passerelle pour mapper les endpoints exacts, l'algorithme de signature webhook et le dictionnaire des champs (`amount` vs `net_amount`, `status`, `session_id`, `payment_id`).
3. **Statut `En attente` sans expiration arbitraire (Phase 2)** :
   - Aucune règle d'expiration forcée par timer : tant qu'un webhook ou la passerelle ne signale pas `failed` / `expired` / `abandoned`, la transaction reste en **`pending` (`En attente`)**.
4. **Sécurité Zero Trust (Phase 3)** :
   - À l'arrivée sur `/merci?order=...`, le serveur interroge activement l'API de la passerelle ; s'il n'est pas encore payé, la page reste en attente jusqu'au webhook.
   - Signature HMAC-SHA256 vérifiée sur `rawBody` brut avant `JSON.parse`.
   - Blocage strict des sous-paiements (`0 XOF < 3000 XOF` → HTTP `400`).
   - Idempotence complète sur l'attribution d'accès et l'envoi d'e-mails SMTP.

---

## Prompt prêt à utiliser avec votre IA

```text
Active le skill payment-sessions-architect et respecte strictement AGENTS.md.
Voici la documentation API de ma passerelle de paiement :
[COLLEZ ICI LE LIEN OU LE CONTENU DE LA DOC API]

1. Audite d'abord ma plateforme (pages checkout, remerciement, ventes, transactions, webhooks reçus, endpoint webhook et collecte Nom/E-mail/Téléphone).
2. Avertis-moi s'il manque la collecte du numéro de téléphone ou des pages clés.
3. Mappe la passerelle selon la doc, puis implémente toute l'architecture sécurisée et vérifie chaque scénario de bout en bout.
```
