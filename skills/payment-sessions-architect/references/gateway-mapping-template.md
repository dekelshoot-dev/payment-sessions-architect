# Fiche de Mapping Passerelle (À remplir AVANT de coder l'adaptateur)

Lis intégralement la documentation de la passerelle fournie et remplis chaque ligne ci-dessous avant d'écrire une ligne de code :

```yaml
provider: "<ex: saspay | stripe | fedapay | pawapay | cinetpay>"
base_url: "<ex: https://api.saspay.me/api/v1>"

auth:
  type: "<Bearer | Basic | Header personnalisé>"
  secret_env_var: "<ex: SASPAY_API_KEY>"

create_checkout_session:
  endpoint: "<POST /...>"
  idempotency_header: "<ex: Idempotency-Key>"
  amount_format: "<decimal string '3000.00' | integer minor units 3000 | cents>"
  required_buyer_fields:
    name: "<champ API ex: customer_name>"
    email: "<champ API ex: customer_email>"
    phone: "<champ API ex: customer_phone | non requis>"
    country: "<champ API ex: country | optionnel>"
  return_url_field: "<ex: return_url (ex: https://app.domaine.com/merci?order={SESSION_ID})>"
  metadata_field: "<ex: metadata (doit embarquer checkout_session_id)>"
  response_paths:
    checkout_url: "<ex: data.checkout_url>"
    provider_session_id: "<ex: data.id>"
    provider_payment_id: "<ex: data.payment_id | null>"

active_verification:
  supported: "<true | false>"
  endpoints:
    - "<ex: GET /payments/{id}/verify/>"
    - "<ex: GET /transactions/{id}/>"
    - "<ex: GET /checkout-sessions/{id}/>"

webhook:
  signature_header: "<ex: x-webhook-signature | stripe-signature>"
  timestamp_header: "<ex: x-webhook-timestamp | intégré au header>"
  timestamp_tolerance_seconds: 300
  signature_algorithm: "<HMAC-SHA256 sur rawBody ou '${timestamp}.${rawBody}'>"
  expected_http_response: 200

field_mapping:
  session_id_paths: ["data.checkout_session_id", "data.session_id", "data.metadata.checkout_session_id"]
  payment_id_paths: ["data.payment_id", "data.transaction_id", "data.id"]
  status_paths: ["data.status", "event"]
  amount_paid_paths: ["data.amount", "data.net_amount"]
  fee_paths: ["data.fee_amount", "data.fee"]
  net_amount_paths: ["data.net_amount"]
  charged_amount_paths: ["data.charged"] # Attention : en mode ADD_ON, charged = amount + frais
  currency_paths: ["data.currency"]
  payment_method_paths: ["data.network", "data.payment_method"]

status_mapping:
  completed: ["SUCCESS", "SUCCEEDED", "PAID", "COMPLETED", "SETTLED"]
  pending: ["PENDING", "PROCESSING", "INITIATED", "CREATED"]
  failed: ["FAILED", "DECLINED", "CANCELLED", "REJECTED"]
  expired: ["EXPIRED", "ABANDONED", "TIMED_OUT"]
  refunded: ["REFUNDED", "REVERSED"]
```
