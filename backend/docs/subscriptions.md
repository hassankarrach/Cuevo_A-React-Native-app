# Subscription offers and entitlements

The backend exposes a deterministic, server-authoritative Free/Plus demonstration. It does not collect payment or represent a paid activation. There are no prices, currency, tax policy, billing periods, payment provider, payment SDK, webhooks, or card data.

## Offers and lifecycle

`Free` is the default for every account. The `Plus (Demo)` offer only enables the optional `playlist_invited_edit` capability, which lets a playlist owner select the existing invited-only editing policy. Plus does not change playlist visibility, grant access to private playlists, change invitation status, override room access, or enable invitee-only voting. No mandatory feature is gated, and neither offer defines a usage limit.

Selecting an offer takes effect immediately. A Plus demonstration lasts 30 days, does not renew, and expires back to Free. Selecting Free is immediate cancellation; existing playlists and invitations remain stored. After a downgrade, the owner can still manage existing playlists, but invited collaborators can no longer edit a playlist whose policy is `collaborators`. Private read access remains controlled by accepted invitations, independent of the offer. Profile responses expose the current effective demo entitlement as `isPlus`; it becomes false after expiry and is not evidence of payment.

Offer definitions are stored in `subscription_plans`; each account's current plan, effective time, and optional expiry are stored on its account row. Plan changes lock that row and persist an operation record in the same transaction. The per-account `operationId` is idempotent: the same ID and target returns the original result, while reusing it for a different target returns `409 IDEMPOTENCY_CONFLICT`. A distinct request for the already-current offer is a successful no-op. Expiration is applied on the next subscription read/change or capability check, and the resulting Free state is persisted.

## API

All paths use the shared `/api/v1` JSON and error-envelope contract.

| Method and path | Authentication | Behavior |
|---|---|---|
| `GET /api/v1/subscriptions/offers` | None | List available persisted demonstration offers |
| `GET /api/v1/subscriptions/me` | Bearer access token | Return the caller's current offer, effective/expiry times, entitlements, and informational usage |
| `POST /api/v1/subscriptions/me/change` | Bearer access token | Idempotently switch the caller's offer |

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
      "capabilities": {"playlist_invited_edit": false},
      "limits": {},
      "demoDurationDays": null
    },
    {
      "planId": "plus",
      "name": "Plus (Demo)",
      "description": "Demonstrates optional invited-only playlist editing; not a paid activation.",
      "billingMode": "demonstration",
      "paymentRequired": false,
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

`ownedPlaylists` is informational; no plan quota is enforced. `emailVerified` is not part of subscription status.

Change request:

```json
{
  "operationId": "b02bbd68-a785-4d10-a101-f515996e39e8",
  "planId": "plus"
}
```

The successful response includes `mode: "demonstration"`, `paidActivation: false`, the selected offer, `effectiveAt`, `expiresAt`, and whether the request changed the plan. Unknown/unavailable offer IDs return `404 OFFER_NOT_FOUND`; malformed bodies return the shared `422` validation envelope; idempotency-key reuse with a different target returns `409 IDEMPOTENCY_CONFLICT`. Missing offer configuration fails with `503 SUBSCRIPTION_UNAVAILABLE`.

## Authorization and replay

The Plus capability only participates in the existing server-side check for selecting and using the optional playlist `collaborators` edit policy. The private playlist's owner/invitation checks continue to control read access. The separate room-voting license remains required for invitee-only voting; Plus never supplies it.

Queued offline writes are reauthorized by the ordinary mutation route when replayed, using the current persisted offer and invitation state. A queued collaborator edit replayed after downgrade is rejected with `403 FORBIDDEN` and does not mutate the playlist. The existing offline contract limits queued writes to adding/removing known catalog songs; it does not add a separate offline entitlement API.

## Billing boundary

No payment is taken or verified. The demo offer response deliberately has no price, amount, currency, tax, or billing-period fields. A demo switch is not proof of payment or paid activation. Real billing, provider-managed payment collection, signed webhooks, refunds, and production subscription operations remain out of scope and require separate approval.
