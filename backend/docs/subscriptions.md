# Subscription offers and entitlements

The backend exposes a deterministic, server-authoritative Free/Plus demonstration. It does not collect payment or represent a paid activation. Plus displays “First month free · 99 DH/month after”; the existing 30-day Plus demo is that free first month. After 30 days it expires to Free. The displayed 99 DH/month is informational only: there is no charge, automatic renewal, or paid renewal. Demo payment methods are required to activate Plus, but only masked summaries are stored; full card numbers, CVV, and cardholder input are never persisted or logged.

## Offers and lifecycle

`Free` is the default for every account. The `Plus (Demo)` offer only enables the optional `playlist_invited_edit` capability, which lets a playlist owner select the existing invited-only editing policy. Plus does not change playlist visibility, grant access to private playlists, change invitation status, override room access, or enable invitee-only voting. No mandatory feature is gated, and neither offer defines a usage limit.

Selecting Plus requires at least one saved demo payment method for the account, including when calling the plan-change REST endpoint directly. It takes effect immediately and lasts 30 days, then expires back to Free. Deleting a payment method while Plus is active does not cancel that existing 30-day entitlement; a later Free-to-Plus activation requires a currently saved method again. Selecting Free is immediate cancellation; existing playlists and invitations remain stored. After a downgrade, the owner can still manage existing playlists, but invited collaborators can no longer edit a playlist whose policy is `collaborators`. Private read access remains controlled by accepted invitations, independent of the offer. Profile responses expose the current effective demo entitlement as `isPlus`; it becomes false after expiry and is not evidence of payment.

Each account can save multiple demo methods. The first saved method is selected by default. A newly added method is not selected when a default already exists. The account can select another method; deleting a non-default method leaves the selection intact, while deleting the default promotes the newest remaining method. Deleting the last method leaves no default.

Offer definitions are stored in `subscription_plans`; each account's current plan, effective time, and optional expiry are stored on its account row. Plan changes lock that row and persist an operation record in the same transaction. The per-account `operationId` is idempotent: the same ID and target returns the original result, while reusing it for a different target returns `409 IDEMPOTENCY_CONFLICT`. A distinct request for the already-current offer is a successful no-op. Expiration is applied on the next subscription read/change or capability check, and the resulting Free state is persisted.

## API

All paths use the shared `/api/v1` JSON and error-envelope contract.

| Method and path | Authentication | Behavior |
|---|---|---|
| `GET /api/v1/subscriptions/offers` | None | List available persisted demonstration offers |
| `GET /api/v1/subscriptions/me` | Bearer access token | Return the caller's current offer, effective/expiry times, entitlements, and informational usage |
| `POST /api/v1/subscriptions/me/change` | Bearer access token | Idempotently switch the caller's offer |
| `POST /api/v1/subscriptions/me/payment-methods` | Bearer access token | Save a demo card number and return its masked summary |
| `GET /api/v1/subscriptions/me/payment-methods` | Bearer access token | List only the caller's masked summaries and selected method ID |
| `PATCH /api/v1/subscriptions/me/payment-methods/{paymentMethodId}/default` | Bearer access token | Select one of the caller's saved methods |
| `DELETE /api/v1/subscriptions/me/payment-methods/{paymentMethodId}` | Bearer access token | Delete one of the caller's saved methods |

Offer response example:

```json
{
  "mode": "demonstration",
  "paymentProcessing": false,
  "offers": [
    {
      "planId": "free",
      "name": "Free",
      "description": "Core Cuevo functionality with no payment required.",
      "billingMode": "demonstration",
      "paymentRequired": false,
      "paymentMethodRequired": false,
      "firstMonthFree": false,
      "postDemoPriceDisplay": null,
      "autoRenew": false,
      "capabilities": {"playlist_invited_edit": false},
      "limits": {},
      "demoDurationDays": null
    },
    {
      "planId": "plus",
      "name": "Plus (Demo)",
      "description": "30-day Plus demo; a saved demo payment method is required. The first month is free; 99 DH/month afterward is informational. No charge or automatic renewal follows.",
      "billingMode": "demonstration",
      "paymentRequired": false,
      "paymentMethodRequired": true,
      "firstMonthFree": true,
      "postDemoPriceDisplay": "99 DH/month",
      "autoRenew": false,
      "capabilities": {"playlist_invited_edit": true},
      "limits": {},
      "demoDurationDays": 30
    }
  ]
}
```

Authenticated current-offer response:

```json
{
  "mode": "demonstration",
  "paidActivation": false,
  "currentOffer": {
    "planId": "free",
    "name": "Free",
    "description": "Core Cuevo functionality with no payment required.",
    "billingMode": "demonstration",
    "paymentRequired": false,
    "capabilities": {"playlist_invited_edit": false},
    "limits": {},
    "demoDurationDays": null
  },
  "effectiveAt": "2026-12-02T12:00:00Z",
  "expiresAt": null,
  "usage": {"ownedPlaylists": 2},
  "entitlements": {"playlist_invited_edit": false}
}
```

Change response example:

```json
{
  "mode": "demonstration",
  "paidActivation": false,
  "offer": {"planId": "plus", "name": "Plus (Demo)"},
  "effectiveAt": "2026-12-02T12:00:00Z",
  "expiresAt": "2027-01-01T12:00:00Z",
  "changed": true
}
```

`ownedPlaylists` is informational; no plan quota is enforced. `emailVerified` is not part of subscription status. `paymentRequired` remains false because no payment is taken. `paymentMethodRequired`, `firstMonthFree`, `postDemoPriceDisplay`, `autoRenew`, and `demoDurationDays` let clients present the same nonrenewing demo state.

Change request:

```json
{
  "operationId": "b02bbd68-a785-4d10-a101-f515996e39e8",
  "planId": "plus"
}
```

The successful response includes `mode: "demonstration"`, `paidActivation: false`, the selected offer, `effectiveAt`, `expiresAt`, and whether the request changed the plan. A Free-to-Plus change without a saved method returns `403 PAYMENT_METHOD_REQUIRED`; a same-operation retry replays the original result. Unknown/unavailable offer IDs return `404 OFFER_NOT_FOUND`; malformed bodies return the shared `422` validation envelope; idempotency-key reuse with a different target returns `409 IDEMPOTENCY_CONFLICT`. Missing offer configuration fails with `503 SUBSCRIPTION_UNAVAILABLE`.

Create a method with a 13–19 digit demo card number; no Luhn check is applied. There are no CVV or cardholder fields. Additional unknown fields are rejected. The stored table contains only account ID, last four digits, default-selection state, and creation time. Responses use `brand: "demo"`, `lastFour`, `isDefault`, and `createdAt`; list responses also include `defaultPaymentMethodId`. A method ID belonging to another account is indistinguishable from a missing ID and returns `404 NOT_FOUND`.

Example create request and safe response:

```http
POST /api/v1/subscriptions/me/payment-methods
Authorization: Bearer <access-token>
Content-Type: application/json

{ "cardNumber": "1234567890123" }
```

```json
{
  "id": "f5a9d57d-f3bb-4b6c-8735-0cbe54dbe32d",
  "brand": "demo",
  "lastFour": "0123",
  "isDefault": true,
  "createdAt": "2026-12-09T12:00:00Z"
}
```

## Authorization and replay

The Plus capability only participates in the existing server-side check for selecting and using the optional playlist `collaborators` edit policy. The private playlist's owner/invitation checks continue to control read access. The separate room-voting license remains required for invitee-only voting; Plus never supplies it.

Queued offline writes are reauthorized by the ordinary mutation route when replayed, using the current persisted offer and invitation state. A queued collaborator edit replayed after downgrade is rejected with `403 FORBIDDEN` and does not mutate the playlist. The existing offline contract limits queued writes to adding/removing known catalog songs; it does not add a separate offline entitlement API.

## Billing boundary

No payment is taken or verified. `postDemoPriceDisplay` is display copy for a future pricing direction, not a chargeable price or billing commitment. There is no automatic renewal or paid activation. Real billing, provider-managed payment collection, signed webhooks, refunds, and production subscription operations remain out of scope and require separate approval.
