# Cuevo backend

Cuevo is the repository name for the project specified as **Music Room** in the project subject. The backend is the authoritative service-data layer for the React Native/Expo frontend.

## Requirements

- Python 3.12.16 (the documented and verified backend baseline)
- Docker with Docker Compose (recommended for PostgreSQL)
- PostgreSQL 16 (the supported database version)

## Linux/macOS setup

From the repository root:

```bash
cd backend
python3.12 --version
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements-dev.txt
cp .env.example .env
```

Use Python **3.12.16** only; the version check above must print `Python
3.12.16`. Python 3.13 and 3.14 are not supported or verified for this backend.

For local authentication, replace `AUTH_SECRET_KEY` in `.env` with a locally-generated key:

```bash
python -c 'import secrets; print(secrets.token_urlsafe(32))'
```

Keep the generated value private and do not commit `.env`.

Start the local development database:

```bash
docker compose up -d postgres
docker compose ps
```

For email/password auth development, also start the local-only Mailpit inbox:

```bash
docker compose up -d mailpit
```

The SMTP listener is bound to `127.0.0.1:1025`; view development messages at `http://127.0.0.1:8025`. No real email vendor is configured. If local ports conflict, set `POSTGRES_HOST_PORT`, `MAILPIT_SMTP_HOST_PORT`, or `MAILPIT_UI_HOST_PORT` when invoking Compose.

The Compose setup creates local `cuevo_dev` and isolated `cuevo_test` databases and publishes PostgreSQL only on localhost. The passwords and accounts are development-only placeholders. Do not use them outside local development or commit a real `.env` file.

Initialize and upgrade the development database:

```bash
alembic upgrade head
```

For a fresh, isolated PostgreSQL instance and test database, use a dedicated Compose project name and unused local port. Its volume is separate from the normal development database:

```bash
POSTGRES_HOST_PORT=55432 docker compose -p cuevo-auth-tests up -d --wait postgres
POSTGRES_HOST_PORT=55432 docker compose -p cuevo-auth-tests exec -T postgres pg_isready -U cuevo -d cuevo_test
ENVIRONMENT=test alembic upgrade head
```

In test mode, `TEST_DATABASE_URL` is mandatory and must target a different database from `DATABASE_URL`. Alembic and the application use only the test URL in that mode; a missing or identical target fails configuration instead of falling back to the development database. Set `TEST_DATABASE_URL` in the ignored `.env` to the same localhost port (55432 in this example) for Alembic. The test suite overwrites inherited database URLs with local-only values; use `CUEVO_TEST_DATABASE_PORT=55432 python -m pytest` to run it against this custom port. The test host and database name are fixed to `127.0.0.1` and `cuevo_test`.

Start the API:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

OpenAPI is available at `http://127.0.0.1:8000/docs`.

## API and authentication

The backend exposes F01's shared error envelope and request ID.

### Authentication and profiles

The email/password account lifecycle is implemented under `/api/v1`; its routes, DTOs, approved challenge/session rules, errors, rate limits and examples are documented in the [auth lifecycle contract](docs/auth-lifecycle.md). It is not wired to mobile screens or credential storage.

Google native ID-token verification, sign-in and explicit account link/unlink are implemented under `/api/v1`; configure the optional public Google client IDs in `.env` to enable them. The current checkout contains no iOS project or mobile source, so native SDK integration remains a client-side task. Facebook is not supported.

Authenticated profile/privacy, avatar, music-preference, friendship, relationship and privacy-filtered profile-search routes are implemented and documented in the [profile/friendship contract](docs/profile-and-friendship.md). Profile responses include the team-managed Verified flag and the effective Plus-demo state. Avatars use durable PostgreSQL storage, validated JPEG/PNG/WebP bytes, a 2 MiB cap, and profile-privacy-gated reads.

### Rooms and voting

Room lifecycle, public/private discovery, membership, host-managed invitations, protected six-character join codes, curated optional genres, paginated activity history and revisioned WebSocket invalidations are implemented in the [room contract](docs/rooms.md).

The Music Track Vote queue supports atomic suggestions, set/withdraw votes, server-ranked snapshots and committed queue invalidations. Score/order, operation IDs, eligibility, conflicts and playback cutoff boundaries are specified in the [voting contract](docs/voting.md).

Public/everyone and private accepted-invite access follow F08. Invitee-only voting remains blocked pending a distinct room-policy license, and location/time voting remains unresolved under D-06.

### Web client compatibility

The same API supports a separately owned responsive web client through explicit browser origin allowlists.

Configure `HTTP_ALLOWED_ORIGINS` and `WEBSOCKET_ALLOWED_ORIGINS` in the backend environment before browser acceptance; blank values deny browser origins. HTTP uses non-credentialed CORS and WebSockets check the exact `Origin`.

The existing bearer account and resource permissions remain authoritative. The frontend owns token storage, web UI and browser playback. No actual local/evaluation origin is approved or configured by this backend change.

See the [auth lifecycle](docs/auth-lifecycle.md), [playlist contract](docs/playlists.md), [room contract](docs/rooms.md) and [security/operations guide](docs/security-and-operations.md).

### Nearby-room discovery

Host-managed nearby-room discovery uses persisted opaque UUIDv4 identifiers with assignment, rotation, revocation and automatic room-end invalidation.

Authenticated lookups are rate-limited and return minimal room metadata only after ordinary room access checks. See the discovery API and hardware limitations in the [room contract](docs/rooms.md).

BLE scanning and broadcast remain frontend/device work, and backend tests do not establish hardware acceptance.

### Playback

Host-authorized playback commands, shared revisioned snapshots, idempotent completion and committed realtime invalidations are implemented as a provider-neutral state contract. See the [playback contract](docs/playback.md).

A guarded local demo seed now includes three point-in-time checked Audius catalog mappings. The [Audius handoff](docs/AUDIUS_BACKEND_HANDOFF.md) records their IDs and limits.

There is no playback SDK or mobile integration, and real-device queue playback remains unverified, so playback is not end-to-end complete under D-08.

### Subscriptions

Persistent server-side Free/Plus demonstration switching is available under `/api/v1/subscriptions`.

Plus only enables the optional invited-only playlist editing policy. The offer publishes display-only text for “First month free · 99 DH/month after”; its 30-day demo expires to Free and does not renew. A saved demo payment method is required before activation, and only masked summaries are stored. No mandatory feature is paywalled, and no payment or paid activation is processed.

See the [subscription contract](docs/subscriptions.md) for lifecycle, idempotency, expiry, replay authorization and exact response shapes.

### Playlists and offline recovery

The [API contract](docs/api-contract.md) documents the shared envelope and remaining approval boundaries.

The [playlist and realtime contract](docs/playlists.md) documents CRUD/search, policy and invitation authorization, revisioned operations, idempotency, WebSocket events and snapshot resynchronization.

Its offline-playlist contract reuses the authorized snapshot and existing add/remove routes for ordered replay. Client-side persistent cache, outbox, account isolation and restart/recovery UX are not implemented here.

Offline reordering, live votes and music downloads are unsupported.

Bonus acceptance remains gated on mandatory acceptance, and backend tests do not establish client restart behavior.

### Notifications

Authenticated in-app notifications provide recipient-scoped durable unread/read state and typed resource references.

F07 and F08 produce notifications for playlist/room invitation changes.

Invitation notifications include typed invitation IDs/status metadata for recovery. The API does not send OS push notifications or register native device tokens. See the [notification contract](docs/notifications.md).

### Song catalog and development data

The public song catalog is available at `GET /api/v1/songs` and `GET /api/v1/songs/{songId}`.

Its source is the approved, static metadata artifact at `backend/data/songs.json`; it is not refreshed automatically. Migrations create an empty catalog.

The explicit `python -m app.catalog.importer` command imports the approved records into a guarded local development database only.

The `python -m app.dev_seed` command adds:
- Persistent demo accounts.
- The deterministic three-song Apple F07 playlist fixture.
- Three Audius playback-demo tracks.
- One collaborative playlist.
- Representative public/private rooms.

The Audius mappings were verified as streamable and ungated on 2026-12-03. Availability can change, and this does not establish long-term availability or redistribution rights.

The seed command is additive/idempotent and skips existing or user-modified demo resources. Neither command runs in production or from a migration.

See [song catalog provenance and API contract](data/SONG_CATALOG.md) and [development demo data](docs/development-demo.md).

Provider IDs are metadata references, not internal song IDs or playable media. Artwork URLs and image files are not served, and no playback SDK is included.

## Environment variables

| Variable | Required | Purpose |
|---|---:|---|
| `DATABASE_URL` | Yes | PostgreSQL URL for the selected local development environment |
| `TEST_DATABASE_URL` | Test mode | Isolated PostgreSQL URL required when `ENVIRONMENT=test` |
| `ENVIRONMENT` | No | `development`, `test`, or `production`; defaults to `development` |
| `AUTH_SECRET_KEY` | Yes | Private random key (at least 32 characters) for keyed challenge, token and rate-limit digests |
| `EMAIL_SMTP_HOST` | No | SMTP relay hostname; defaults to local Mailpit at `127.0.0.1` |
| `EMAIL_SMTP_PORT` | No | SMTP relay port; defaults to Mailpit's `1025` |
| `EMAIL_SMTP_USERNAME` | Production | SMTP authentication username; store as a deployment secret |
| `EMAIL_SMTP_PASSWORD` | Production | SMTP authentication password/token; store as a deployment secret |
| `EMAIL_SMTP_TLS_MODE` | Production | `starttls` (usually port 587) or `ssl` (usually port 465); local Mailpit uses `none` |
| `EMAIL_FROM_ADDRESS` | No | Sender address on a domain verified with the mail provider; defaults locally to `no-reply@cuevo.local` |
| `GOOGLE_IOS_CLIENT_ID` | No | Public iOS OAuth client ID used to validate Google `azp` when present |
| `GOOGLE_SERVER_CLIENT_ID` | No | Public server OAuth client ID used as the Google ID-token audience |
| `HTTP_ALLOWED_ORIGINS` | No | Comma-separated exact HTTP(S) origins allowed by non-credentialed HTTP CORS; empty denies browser origins |
| `WEBSOCKET_ALLOWED_ORIGINS` | No | Comma-separated exact HTTP(S) origins allowed to open browser WebSockets; empty denies browser origins |
| `AUTH_RATE_LIMIT_*` | No | Development/test-only per-window request maxima (1–1000); defaults match the production policy |
| `CLIENT_ACTION_RATE_LIMIT_ACCOUNT_MINUTE` | No | Client-action submissions per authenticated account per minute (default 120) |
| `CLIENT_ACTION_RATE_LIMIT_IP_MINUTE` | No | Client-action submissions per IP per minute (default 1200) |

Example values in `.env.example` contain development-only placeholder credentials. The application fails startup configuration if `DATABASE_URL` is missing or is not a PostgreSQL URL. In test mode, `TEST_DATABASE_URL` is required and must not identify the same database as `DATABASE_URL`. Validation errors and health responses do not include database credentials. The example `AUTH_SECRET_KEY` is a placeholder and must be replaced with a fresh local value. Production requires a remote SMTP host, authenticated credentials, STARTTLS or implicit TLS, and a sender address on the provider's verified public domain. Configure these values as deployment secrets; never commit SMTP credentials. The selected platform must allow outbound SMTP to the provider's port.

Origin values are exact origins only, with no wildcard, path, query, user info or credentials. Enter comma-separated values such as `http://localhost:3000,https://web.example` after confirming the actual local or evaluation URLs with the frontend/operator; this example is illustrative, not an approved deployment list. Configure HTTP and WebSocket allowlists separately, normally with the same browser origins. An absent WebSocket `Origin` remains allowed for native clients; any supplied origin must match the WebSocket allowlist. CORS is not authentication: all protected routes still require the existing bearer access token and resource authorization.

The backend still has no complete production deployment profile. Production startup validates SMTP delivery settings and fails closed when they are absent, but TLS/proxy trust, log retention, backup/restore and rate-limit topology still require deployment review. Application logs contain only structured route/status/request and validated client metadata, never request bodies, authorization headers or query values. See [security and operations](docs/security-and-operations.md).

## PostgreSQL without Docker

Create separate development and test databases and users locally, then set matching `DATABASE_URL` and `TEST_DATABASE_URL` values in `backend/.env`:

```sql
CREATE DATABASE cuevo_dev;
CREATE DATABASE cuevo_test;
```

Keep the test database separate and do not run application migrations or tests against production data.

## Health and readiness

`GET /health` reports the API process and database readiness without exposing configuration:

```json
{
  "status": "ok",
  "api": "ready",
  "database": "ready"
}
```

It returns HTTP `200` when the database responds to `SELECT 1`. It returns HTTP `503` with `database: "unavailable"` if PostgreSQL cannot be reached.

## Migrations

Create migrations only after a domain model is introduced:

```bash
alembic revision --autogenerate -m "describe the schema change"
alembic upgrade head
alembic downgrade -1
```

The initial `0001_initial` migration establishes migration metadata only.

`0002_account_auth` adds the email/password account/authentication tables.

`0003_google_identity` adds provider identity mappings and allows passwordless Google accounts.

`0004_profiles_friendships` adds profile data and the deterministic friendship-request model without duplicating F02 account or session tables.

`0005_profile_avatars` adds bounded PostgreSQL avatar storage.

The `0004` downgrade drops profile and friendship data; the `0005` downgrade drops only avatar data.

Only test downgrades against an isolated disposable database.

To apply the migrations to the isolated test database, set `DATABASE_URL` to `cuevo_dev`, `TEST_DATABASE_URL` to `cuevo_test`, and run `ENVIRONMENT=test alembic upgrade head`.

`0006_song_catalog` adds empty song, genre, and provider-record tables; it does not seed metadata.

`0007_notifications` adds durable recipient-scoped notification records and idempotency keys; it creates no sample notifications.

`0008_playlists` adds collaborative playlists.

`0009_rooms` adds rooms, memberships, invitations, join-code digests and revisioned room events.

`0010_music_track_vote` adds queue/vote operations.

`0011_host_playback_state` adds host-authoritative playback state.

`0012_client_action_logs` adds authenticated, bounded client-action records.

`0013_demo_subscriptions` adds demonstration offers and account plan state.

`0014_playlist_ops_response` stores original add/remove results for safe retries and widens Alembic's version column for the descriptive revision ID.

`0015_room_discovery_mappings` adds unique, revocable room discovery identifiers.

`0016_profile_public_default` defaults new profiles to public visibility without changing existing rows.

`0017_handoff_features` adds team-managed profile verification, typed notification details, and optional catalog-backed room genres.

`0018_account_realtime` adds durable account-scoped invalidation cursors, transactional PostgreSQL notification triggers, cross-worker room/playlist event fanout, and playlist deletion recovery for connected clients. Apply it with `alembic upgrade head` before starting workers. All workers must use the same PostgreSQL database. See [notification and realtime contracts](docs/notifications.md).

`0019_demo_payment_methods` stores account-scoped demo payment-method summaries using only the last four digits and default-selection state. It contains no full card number, CVV, or cardholder fields. Apply it with `alembic upgrade head` before using the subscription payment-method API. See [subscription contracts](docs/subscriptions.md).

Migrations never seed demo data.

### Upgrading databases stamped with the original 0014 revision ID

The original 0014 revision ID, `0014_playlist_operation_responses`, was renamed to `0014_playlist_ops_response`. A database that completed that migration before the rename may still have the original ID in `alembic_version`; Alembic cannot resolve that old ID against the current revision files.

Back up the database and stop application writes first. Using a private PostgreSQL connection string in `MIGRATION_PSQL_URL` (a libpq URL such as `postgresql://...`, not SQLAlchemy's `postgresql+psycopg://...` URL), inspect the target database. Set it in a secure shell environment; do not commit it or put credentials in shared logs:

```bash
psql "$MIGRATION_PSQL_URL" -v ON_ERROR_STOP=1 -c "SELECT version_num FROM alembic_version;"
psql "$MIGRATION_PSQL_URL" -v ON_ERROR_STOP=1 -c "SELECT table_name, column_name, data_type, character_maximum_length FROM information_schema.columns WHERE table_schema = current_schema() AND ((table_name = 'alembic_version' AND column_name = 'version_num') OR (table_name = 'playlist_operations' AND column_name = 'result_response')) ORDER BY table_name, column_name;"
```

Only continue if the database has exactly one Alembic version row containing `0014_playlist_operation_responses`, `alembic_version.version_num` is `character varying(64)`, and `playlist_operations.result_response` exists. These checks establish that migration 0014 completed; do not use this procedure to conceal a partial migration or an unexpected revision. Change only the revision stamp, not the application data or schema:

```bash
psql "$MIGRATION_PSQL_URL" -v ON_ERROR_STOP=1 -c "UPDATE alembic_version SET version_num = '0014_playlist_ops_response' WHERE version_num = '0014_playlist_operation_responses';"
```

Proceed only if psql reports `UPDATE 1`, then confirm the new stamp and run the normal migration upgrade using the application's configured target database. Ensure the Alembic configuration resolves to the same database as `MIGRATION_PSQL_URL` (`ENVIRONMENT=test` uses `TEST_DATABASE_URL`; other environments use `DATABASE_URL`):

```bash
psql "$MIGRATION_PSQL_URL" -v ON_ERROR_STOP=1 -c "SELECT version_num FROM alembic_version;"
alembic upgrade head
alembic current
```

The upgrade should apply every migration after 0014 that is not already present and report `0019_demo_payment_methods (head)`. If any precondition, row count, or output differs, stop and restore/inspect the backup rather than stamping or editing the schema speculatively. Databases already stamped with the renamed 0014 revision or a later revision need no stamp repair; run `alembic upgrade head` normally.

This repair path was validated on an isolated PostgreSQL 16 database through the then-current 0015 head by upgrading to 0014, simulating the old stored revision string, applying the guarded stamp update above, and running `alembic upgrade head`. The stamp repair changes no application rows or schema. The same normal upgrade command now also applies later revisions through `0019_demo_payment_methods`.

## Tests

Run the unit and API tests from this directory:

```bash
python -m pytest
```

Run this command inside the Python 3.12.16 virtual environment created above.

The test configuration forcibly selects the isolated `cuevo_test` database; the auth integration tests use real PostgreSQL transactions and constraints, never a development or production database. Test mode rejects a missing test URL or one that resolves to the same host, port and database as the primary URL. Tests inject an in-memory email adapter; they do not send mail or log active challenge codes.

See the [auth lifecycle guide](docs/auth-lifecycle.md) for local Mailpit, migration, request examples, and rate-limit policy. See [security and operations](docs/security-and-operations.md) for action/log coverage, the D-01 load-test scope, environment choices, CI and measured performance methodology/results. The repository has no configured Python linter or type checker; CI runs PostgreSQL migration consistency and the backend test suite, without claiming unsupported checks. See [profile/friendship contract](docs/profile-and-friendship.md) for profile limits/privacy, friendship transitions, and disposable integration-test accounts. See the [room lifecycle/access contract](docs/rooms.md) for visibility, invitations, Join, code and realtime behavior. See [local demo accounts](docs/development-demo.md) for persistent, guarded development-only seed instructions and credentials. See [foundation verification](docs/foundation-verification.md) for database isolation and environment verification. The moved [backend handoff](docs/BACKEND_TEAMMATE_HANDOFF.md) and [frontend handoff](docs/FRONTEND_TEAMMATE_HANDOFF.md) retain project context; the [original project request](docs/message.txt) records the initial requirements. [Song catalog documentation](data/SONG_CATALOG.md) records the approved static metadata source, field mapping, import commands, stable IDs, and search contract. Apple metadata records do not provide playable audio or an artwork license.

The previous F11 verification recorded 163 tests passing locally on Python 3.13.1 against isolated PostgreSQL 16, a fresh database migrated through `0012_client_action_logs`, and no Alembic model/schema drift. For the 2026-12-02 browser-origin/realtime compatibility change, the complete backend suite passed with 183 tests and one existing Starlette deprecation warning against the isolated local PostgreSQL test database. This automated backend evidence does not establish a joint browser demo or responsive web acceptance. CI is configured for the supported Python 3.12 and PostgreSQL 16 versions; a GitHub-hosted CI run remains pending. Python 3.14 is unverified. See [foundation verification](docs/foundation-verification.md) for the recorded environment checks.
