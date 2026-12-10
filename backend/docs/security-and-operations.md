# Backend security, operations and load evidence

This guide records the F11 cross-cutting work for Music Room V.6 requirements V.6–V.8. It supplements the feature-level authorization and concurrency suites; it does not replace them.

## Resolved load-test scope (D-01)

The load scenario covers the two selected and implemented services:

1. **Music Track Vote** — authenticated queue snapshots and concurrent vote changes on shared queue entries.
2. **Music Playlist Editor** — authenticated playlist snapshots and concurrent revisioned entry reorders.

Authenticated client-action ingestion and WebSocket fan-out/reconnect are measured alongside those service operations. **Music Control Delegation is excluded** because it is not one of the selected services and is not implemented. Subject V.2 requires at least two of the three named services. Subject V.7's reference to three services remains a caveat for evaluator confirmation; this report does not claim that all three were tested.

## Action and request logging

`POST /api/v1/actions` accepts one authenticated client action and persists a server-generated event ID, a server-generated internal request ID, the verified account ID, a server timestamp, an allowlisted action name, and bounded client metadata (`platform`, `deviceModel`, `appVersion`). The body is capped at 1,024 bytes, rejects unknown fields, and has no arbitrary payload, resource ID, client actor ID, or client timestamp. The event request ID is never accepted from the body. `X-Request-ID` remains a correlation value for the existing API contract; internal audit rows also retain a distinct server-generated request ID that the client cannot choose.

The client action names cover the backend-facing interaction families:

| Action family | Names |
|---|---|
| App/auth/onboarding | `app.launch`, `auth.*`, `onboarding.complete` |
| Search/catalog | `search.songs` |
| Profiles/friendship | `profile.*`, `friendship.*` |
| Notifications | `notifications.*` |
| Playlist editing | `playlist.*` |
| Rooms and queue voting | `room.*`, `queue.*` |
| Playback coordination | `playback.*` |
| Realtime reconnects | `realtime.playlist_*`, `realtime.room_*` |
| Settings/help | `settings.*`, `help.view` |

Every HTTP request is also logged with the route template, method, status, server request ID, correlation ID, verified actor when available, and validated platform/device/app-version headers. Successful playlist and room WebSocket handshakes produce the same safe metadata with server-derived actor and request IDs. Resource path values, query strings, request bodies, authorization/cookie headers, exception details, and client-provided identity claims are not logged. Missing or invalid client metadata is written as `unknown`; clients must send `X-Client-Platform`, `X-Client-Device`, and `X-Client-App-Version` on each API/WebSocket request. These are client-declared diagnostic fields, not trusted identity, authorization, entitlement, or security evidence.

The mobile source is not present in this checkout. The API taxonomy and backend request audit cover every currently implemented backend surface, but complete screen-level mobile action coverage cannot be independently verified here. Before mobile release, compare the actual UI action inventory to the allowlist, send an event for local-only interactions as well as API actions, and verify that failed/offline submissions are handled without recording secrets.

## Browser origins and WebSocket authentication

`HTTP_ALLOWED_ORIGINS` and `WEBSOCKET_ALLOWED_ORIGINS` are separate, comma-delimited exact HTTP(S) origin lists. An empty value permits no browser origin. Wildcards, paths, query strings, fragments, user info and credentials are rejected at settings validation. Confirm actual local and evaluation origins with the frontend/operator and configure both lists before joint browser acceptance; no deployment origins are approved by this backend slice.

HTTP CORS allows the explicit API methods and required request headers with `allow_credentials` disabled, and exposes only `X-Request-ID`. A browser preflight from an unlisted origin fails without an allow-origin response. CORS is not authentication and does not prevent non-browser clients from calling the API; bearer authentication and resource authorization remain mandatory. The backend adds no cookies, CSRF mechanism or browser Google OAuth.

For WebSockets, any supplied `Origin` must match the WebSocket allowlist; missing `Origin` remains supported for native clients. Browser clients use an initial text auth frame containing the same existing access token, with a five-second timeout and 512-byte cap. No resource data is sent before that token, account session and resource permission are checked. Authorization frames, access tokens and refresh tokens are excluded from application logs. Both native header auth and browser first-frame auth use the same session, expiry, logout, private-resource and realtime revocation rules. See the [auth lifecycle](./auth-lifecycle.md), [playlist](./playlists.md) and [room](./rooms.md) contracts.

Application and security logs never accept passwords, email-verification or reset codes, access/refresh/provider tokens, raw payment details, arbitrary request payloads or exception strings. The app has no real payment processing. Reverse proxies and external log collectors must preserve these redaction rules; do not enable request-body, authorization-header, query-string or unfiltered WebSocket-header logging. No production proxy/IP-forwarding trust configuration is approved yet.

## IoT / nearby-room discovery risks

The room-discovery API maps a cryptographically random opaque UUIDv4 to one active room. The host can assign, rotate or revoke the mapping; room end revokes it transactionally. UUID uniqueness and one mapping per room are database constraints. Authenticated lookup is bounded by per-account and per-client-IP fixed-window limits and returns only minimal room metadata after the existing public/private access check. Unknown, revoked, ended and inaccessible identifiers share the same `404` result.

The UUID is a bearer-like discovery hint, not an authorization credential. BLE advertisements can be copied, replayed or relayed, and signal strength does not establish physical presence. Lookup never joins a room, creates an invitation, or grants voting eligibility. It cannot satisfy a location-based voting policy. The backend has no broadcaster heartbeat and makes no claim that a configured radio is currently transmitting. Do not log beacon UUIDs from lookup paths or include them in room snapshots. Client-side BLE permissions, broadcaster hardening, replay/relay mitigation and real-device behavior remain frontend/hardware responsibilities; a successful API test does not prove the physical flow.

## Subscription entitlements

`/api/v1/subscriptions/offers` exposes persisted Free and Plus (Demo) offers; authenticated `/me` and `/me/change` routes read or update account-level plan state. The switch is transactional and operation-ID idempotent. Free is default; Plus (Demo) enables only the optional `playlist_invited_edit` capability for 30 days, then returns to Free. Downgrade preserves playlist content and invitations but removes the invited-collaborator edit capability. All mandatory features remain available on Free, no arbitrary usage limit is enforced, and subscription state is independent of email verification, private-resource access, invitations, and room-vote eligibility.

These are deterministic demonstration offers only. There is no payment collection, paid activation, provider SDK, or webhook. Account-scoped demo methods persist only `last_four`, selection state, and timestamps; full numbers, CVV, and cardholder input are not stored or logged. The API publishes “99 DH/month” only as informational display copy after the free 30-day demo; it does not renew or charge. The playlist create and edit-policy mutation paths use server-derived capability checks; queued offline mutations are reauthorized against the current offer at replay time. Focused API coverage is in `tests/test_subscriptions_integration.py`; it verifies method isolation and safe summaries, expiry, deletion behavior, idempotency/concurrent retries, direct API enforcement, non-destructive downgrade, private-resource isolation, vote-policy separation, and replay after downgrade.

Client actions are rate limited using database-backed atomic buckets: default 120 events/account/minute and 1,200 events/IP/minute. Existing authentication rate limits, rotating refresh-token replay revocation, per-operation idempotency, WebSocket authorization rechecks and private-resource access controls remain in the feature contracts. Rate limits are process-independent on one PostgreSQL database; the configured IP is the direct peer address until a trusted proxy is explicitly configured.

## Selected versions and topology

- **Supported Python:** 3.12 (the pinned dependency baseline and CI runtime).
- **Supported PostgreSQL:** 16.
- **Load-test topology:** one Uvicorn worker and PostgreSQL 16 in a dedicated Docker Compose project, both on the same local Linux host; loopback-only HTTP/database ports, no reverse proxy, no broker, no Redis, no production data.
- **Realtime limitation:** WebSocket fan-out is process-local. The benchmark uses a single application worker and makes no multi-worker delivery claim.
- **Production readiness:** not approved. `ENVIRONMENT=production` now requires a remote authenticated TLS SMTP relay and verified sender domain. Before deployment, configure the selected mail provider and hosting platform, and review TLS/proxy trust, secret management, log retention, backup/restore, alerting and multi-instance rate-limit/fan-out topology.

Use a clean checkout and the setup in [the backend README](../README.md). The supported setup applies all Alembic migrations to a fresh `cuevo_test` database, runs `alembic check`, then executes `python -m pytest -q`. The CI workflow repeats those steps against an isolated PostgreSQL 16 service. The repository has no configured Python lint or type-check commands; CI does not claim such checks.

## Repeatable load scenario

Run only against a local development database with the public demo accounts. From `backend/`:

```bash
POSTGRES_HOST_PORT=55433 docker compose -p cuevo-f11 up -d --wait postgres
export DATABASE_URL='postgresql+psycopg://cuevo:cuevo_dev_password@127.0.0.1:55433/cuevo_dev'
export TEST_DATABASE_URL='postgresql+psycopg://cuevo:cuevo_dev_password@127.0.0.1:55433/cuevo_test'
export AUTH_SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
export ENVIRONMENT=development
alembic upgrade head
python -m app.catalog.importer
python -m app.dev_seed
uvicorn app.main:app --workers 1 --host 127.0.0.1 --port 8000
```

In another terminal, set the two local demo account credentials from [development demo data](./development-demo.md) as `CUEVO_LOAD_USER_A_EMAIL`, `CUEVO_LOAD_USER_A_PASSWORD`, `CUEVO_LOAD_USER_B_EMAIL`, and `CUEVO_LOAD_USER_B_PASSWORD`; then run:

```bash
cd backend
.venv/bin/python scripts/load_test.py --clients 5 --duration-seconds 30 --db-container cuevo-f11-postgres-1
```

The script refuses a non-loopback target, logs in two seeded accounts, discovers the seeded public room, shared playlist and three catalog songs, prepares upcoming queue entries, and warms playlist state before timing. Each simulated client repeatedly submits an action event, reads and votes on shared queue entries with revision-conflict retries, and reads/reorders the collaborative playlist. It opens room and playlist WebSockets per simulated client, receives fan-out, then reconnects halfway through the run. The report includes total HTTP throughput, p50/p95/p99/max latency, status/error counts, successful vote/edit cycles, retried revision conflicts, socket events/connections, host-wide CPU/RAM, and PostgreSQL container CPU/RAM. Since the load generator runs on the same machine, host-wide CPU/RAM includes the generator and is not an isolated application-process measurement. HTTP request attempts, responses and transport failures are reported separately; latency percentiles use only received HTTP responses.

Do not treat this synthetic two-account scenario as a real-user prediction. The seeded dataset is small, writes contend on two shared resources, and single-process WebSocket fan-out is only measured locally. Re-run with production-like hardware, database sizing, account/resource distribution, network and deployment topology before setting an operational capacity target. Do not extrapolate or promise capacity from this measurement.

## Verification and evidence

### Environment and results

| Measurement | Result |
|---|---|
| OS / CPU / RAM | Linux 5.15.0-204-generic x86_64; 12th Gen Intel Core i7-12700, 20 logical CPUs; 15 GiB host RAM; peak 11,391.73 MiB used (72.67%, including load generator and other processes) |
| Runtime / database | Python 3.13.1 for this local run; PostgreSQL 16.16 (`postgres:16` image); one Uvicorn worker |
| Dataset / duration / concurrent clients | 2 persistent demo accounts, 3 catalog songs, 1 public room, 1 shared playlist; 30.27 seconds; 5 simulated clients |
| Throughput / latency | 2,379 HTTP attempts and responses (78.60 responses/s); p50 30.17 ms, p95 79.96 ms, p99 126.89 ms, max 168.70 ms |
| HTTP outcomes | 1,840 × 200; 385 × 201 action records; 112 × 409 revision conflicts retried; 42 × 429 action-rate-limit rejections; 0 transport errors |
| Service/realtime work | 427 successful vote-and-edit cycles (14.11/s); 20 WebSocket connections including reconnects; 4,270 events received; 0 WebSocket or operation errors |
| Resource saturation | Host CPU average 21.27%, peak 26.98%; peak host memory 72.67%; PostgreSQL container peak 0.0% CPU (Docker sample precision) and 108.8 MiB RAM. No CPU/memory saturation observed in this run. |
| Concurrent rate-limit behavior | The load run observed 42 HTTP 429 responses from the configured action rate limit; the automated concurrency test also verifies atomic rejection. |

This is a successful 5-client run, not a capacity promise or a maximum-client claim. A separate attempt using `.venv/bin/python scripts/load_test.py --clients 10 --duration-seconds 15 --db-container cuevo-f11-postgres-1` failed: it recorded 3 HTTP responses, 67 transport errors and 20 WebSocket errors, and took about 30 seconds to drain. Uvicorn reported SQLAlchemy `QueuePool limit of size 5 overflow 10 reached` timeouts during WebSocket authorization; the API became unresponsive. The default pool therefore exhausted under that test's burst of concurrent HTTP work and 20 WebSocket connections. The underlying connection occupancy was not conclusively diagnosed, so this failed run is not a valid end-to-end capacity measurement. The supported concurrency boundary remains undetermined; investigate pool and WebSocket authorization behavior before using a 10-client result operationally.

The local load used Python 3.13.1, while CI is configured for Python 3.12. The Python 3.12 workflow has not yet been run by GitHub Actions.

### Test evidence status

| Acceptance area | Evidence |
|---|---|
| Cross-account HTTP, object authorization, search, images, notifications | Existing feature integration tests; run in F11 full-suite command below |
| WebSocket authorization, revocation and resynchronization | Existing playlist, room and voting integration tests; run in F11 full-suite command below |
| Brute-force limits and refresh-session replay | Existing authentication integration tests; run in F11 full-suite command below |
| Action actor/request derivation, metadata validation, secret redaction, payload cap, concurrent rate limit | `tests/test_auth_integration.py` F11 tests |
| Fresh database migration and Alembic model drift | CI workflow steps; also run locally as documented |
| CI provider execution | GitHub-hosted CI run is not executed by local test commands; verify the workflow after push |
| Mobile UI action exhaustiveness / physical devices | Unverified: mobile source and device are absent in this checkout |
| Three-service load / delegated control | Not tested: Music Control Delegation is not implemented |

Record the exact local command, dataset and measured output in this section for each subsequent run; distinguish observed results from acceptance criteria that remain unrun. For this evidence set, the full local suite completed with `163 passed, 1 warning` using `CUEVO_TEST_DATABASE_PORT=55433 ENVIRONMENT=test .venv/bin/python -m pytest -q` (the environment also supplied the local database URL and a test-only auth key). A separate empty database was migrated through `0012_client_action_logs` with `alembic upgrade head`; `alembic check` reported `No new upgrade operations detected.` Neither command represents a GitHub-hosted CI run.

For the 2026-12-02 browser-origin/realtime compatibility change, the focused origin, playlist and room regression command completed with `71 passed`; after the final browser-origin and permission-revocation cases were added, the complete `cd backend && .venv/bin/python -m pytest -q` run completed with `183 passed, 1 warning` on local PostgreSQL 16. The warning is Starlette's existing `anyio.abc.BlockingPortal` deprecation. These automated tests do not configure a deployment origin or replace joint mobile/web browser acceptance.
