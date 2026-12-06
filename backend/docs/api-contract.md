# Proposed shared API contract

This document records shared conventions for frontend review. The F01 contract slice implements the common error envelope; the email/password account routes are implemented separately under `/api/v1` and documented in the [auth lifecycle contract](./auth-lifecycle.md). Profile, privacy, music preference, friendship and avatar contracts are implemented under `/api/v1` and documented in the [profile/friendship contract](./profile-and-friendship.md). That contract also defines authenticated, privacy-filtered username/display-name profile search and the public default for newly created profiles. The recipient-scoped in-app notification API is implemented under `/api/v1` and documented in the [notification contract](./notifications.md). The collaborative playlist routes and their resource-specific WebSocket contract are implemented under `/api/v1` and documented in [`playlists.md`](./playlists.md). Other product routes, DTOs, and resource rules are not approved merely because they appear here or in generated OpenAPI. Preserve `GET /health`; it remains outside the `/api/v1` product namespace and retains its current readiness response. The Music Track Vote queue, score/ranking semantics, mutation revisions, eligibility boundary and queue realtime invalidations are documented in the [voting contract](./voting.md). Authenticated client-action ingestion and safe request logs are documented in the [security and operations guide](./security-and-operations.md).

## HTTP and JSON conventions

| Concern | Proposal |
| --- | --- |
| Product paths | `/api/v1`; preserve `/health` |
| JSON property names | camelCase |
| IDs | Opaque strings; UUIDs may be used but clients must not depend on their format |
| Timestamps | UTC RFC 3339 |
| Durations | Integer milliseconds with an `Ms` suffix, for example `durationMs` |
| Pagination | `{ "items": [], "nextCursor": null }`; page size is bounded and ordering is stable and documented |
| Retryable mutations | Send the expected resource revision and an operation/idempotency ID; server-side atomicity and deduplication policy are specified per operation |
| Capabilities | Include viewer-specific `permissions`; enforce authorization again on each operation |

These are proposed wire conventions, not a promise that every product DTO or route already exists. Date-only values, limits, cursor expiry, retry retention, and individual resource permissions require review with the frontend teammate.

## Client actions

`POST /api/v1/actions` requires a bearer access token and accepts exactly one allowlisted `actionName`, `platform` (`ios` or `android`), `deviceModel` (1–64 restricted characters), and `appVersion` (1–48 restricted characters). Unknown fields are rejected, the complete body is limited to 1,024 bytes, and account/IP submission limits are enforced. The response contains a server `eventId` and server `receivedAt`. The authenticated account and internal request ID are derived by the backend; clients cannot supply them. No arbitrary event payload is accepted. Platform/device/version values are untrusted diagnostic declarations and never affect authentication, authorization, roles, entitlements, or policy decisions.

Mobile requests should also send `X-Client-Platform`, `X-Client-Device`, and `X-Client-App-Version` headers so the backend request audit includes the metadata for all HTTP actions and WebSocket connections. The request ID header is a correlation value, not an actor or authorization credential. Current action names and client-coverage limitations are listed in the [security and operations guide](./security-and-operations.md).

## Public song catalog

The implemented catalog routes are `GET /api/v1/songs` and `GET /api/v1/songs/{songId}`. Search accepts optional `q` (up to 100 characters), exact `genre` (up to 80 characters), `limit` (1–50, default 20), and `cursor` (up to 160 characters). Text searches title, artist, and album; genre matching is case-insensitive. Results are ordered by normalized title, normalized artist, then opaque internal UUID. The cursor is bound to the normalized filters and is not an authorization credential. Search responses contain `items` and `nextCursor`; no total count is returned.

The response `id` is the server's opaque internal song ID. Provider name and track ID appear only in each `sources` object and are never accepted as a song ID. Provider uniqueness is case-insensitive by provider name and exact by provider track ID. The catalog is globally public and contains no viewer-specific or private records; search applies its complete filters in the database before returning items. Missing songs use the common privacy-safe `404 NOT_FOUND`. A missing or retired provider mapping is omitted from `sources`; it does not make the metadata a playable asset.

OpenAPI includes a response example using the approved Levitating metadata. For example, `GET /api/v1/songs?q=Levitating&genre=Pop&limit=20` returns an `items` array of song objects and `nextCursor`; detail uses the same song object. Invalid filters, cursor formats, or cursors from another filter set return `422 INVALID_CURSOR` for cursor errors or the standard `422 VALIDATION_ERROR` envelope for query validation.

The source is static approved metadata from Apple's iTunes Search API, with the artifact and no-refresh policy recorded in the [song catalog documentation](../data/SONG_CATALOG.md). No artwork files or artwork URLs are served, no provider calls occur at request time, and no playback provider or SDK is implied. Migrations leave the catalog empty; the guarded development import and F07 fixture are separate additive operations.

## Error behavior

Implemented HTTP failures use this envelope:

```json
{
  "error": {
    "code": "REVISION_CONFLICT",
    "message": "The resource has changed. Refresh and try again.",
    "requestId": "00000000-0000-4000-8000-000000000000",
    "details": {
      "currentRevision": "opaque-revision"
    }
  }
}
```

`fieldErrors` is optional and contains only `{ field, code, message }`; submitted values and Pydantic error context are never returned. `details` is optional and must contain only explicitly safe, public values. Do not copy exception text, database errors, query text, credentials, bearer/refresh tokens, challenge material, or secrets into a public message or details. Resource-specific codes and safe details can be added for domain behavior. For private resources, missing and inaccessible resources must share the same public `404` code, message, and response behavior; do not use details or distinct codes to reveal existence.

| Status | Stable default code | Default safe message |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | The request could not be processed. |
| 401 | `AUTHENTICATION_REQUIRED` | Authentication is required. |
| 403 | `FORBIDDEN` | You are not allowed to perform this action. |
| 404 | `NOT_FOUND` | The requested resource was not found. |
| 405 | `METHOD_NOT_ALLOWED` | This method is not allowed for the resource. |
| 409 | `REVISION_CONFLICT` | The resource has changed. Refresh and try again. |
| 413 | `PAYLOAD_TOO_LARGE` | The request body is too large. |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | The request media type is not supported. |
| 422 | `VALIDATION_ERROR` | Request validation failed. |
| 429 | `RATE_LIMITED` | Too many requests. Try again later. |
| 503 | `SERVICE_UNAVAILABLE` | The service is temporarily unavailable. |
| 500 | `INTERNAL_ERROR` | An unexpected error occurred. |
| Other framework HTTP status | `HTTP_ERROR` | The request could not be completed. |

`Retry-After` may be returned for a `429` when the server has a safe retry delay. The auth challenge, `Authorization: Bearer` header, auth rate limits, and auth-specific error codes are approved for F02 and documented in the [auth lifecycle contract](./auth-lifecycle.md). Other resource-specific catalog entries (such as `ROOM_ENDED`, `VOTING_NOT_ELIGIBLE`, and `PROVIDER_UNAVAILABLE`) remain proposals. Do not expose account-enumeration details unless the product security policy explicitly permits them.

The `requestId` in the envelope is also sent as `X-Request-ID`. A canonical UUID supplied in `X-Request-ID` is accepted as a correlation ID; malformed values are replaced with a generated UUID. It is not an authenticated user, account, or authorization identity and must never be treated as one. Unknown exceptions produce a generic `500` envelope; only the request ID and exception type are logged by the generic error boundary, not exception messages or tracebacks. `Retry-After`, when supplied for `429`, is expressed in seconds.

`GET /health` is intentionally an exception to the general 503 error envelope: its existing 503 payload describes database readiness and remains unchanged. The middleware still adds `X-Request-ID` to health responses.

The email/password account slice uses `Authorization: Bearer` with opaque, server-tracked access tokens. Its error codes, expiry, rotation, replay, and rate-limit policies are specified in the [auth lifecycle contract](./auth-lifecycle.md). Authentication behavior for profile/friendship routes uses the same authenticated F02 principal. Their approved schemas, privacy rules, relationship states and routes are documented in the [profile/friendship contract](./profile-and-friendship.md); other product routes remain subject to their own reviewed contracts.

## Proposed WebSocket event envelope

Realtime payloads should use a common envelope, subject to frontend review:

```json
{
  "eventId": "opaque-event-id",
  "type": "resource.updated",
  "occurredAt": "2026-01-01T12:00:00Z",
  "resource": {
    "type": "resource-type",
    "id": "opaque-resource-id",
    "revision": "opaque-revision"
  },
  "data": {}
}
```

`data` is a resource-specific payload and must be authorized and privacy-filtered for each subscriber. Event ordering, replay/resume cursors, delivery guarantees, reauthentication, reconnect/resync, and acknowledgement behavior are unresolved and must not be inferred from this example. Event IDs are opaque and are not operation IDs or proof of authorization.

## OpenAPI and approval boundary

Generated OpenAPI publishes reusable response examples for the shared status mapping, implemented authentication routes, and approved profile/friendship, avatar and playlist routes. Playlist revision, idempotency, authorization and WebSocket behavior are specified in the [playlist contract](./playlists.md); they are implemented for playlists only and do not establish contracts for other product routes. Root-level `x-proposed-api-conventions` and `x-proposed-websocket-event-envelope` extensions remain proposals for those other routes. Avatar storage and access are approved and documented in the profile/friendship contract.
