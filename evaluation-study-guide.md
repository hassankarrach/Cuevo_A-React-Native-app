# Cuevo Evaluation Study Guide

This guide follows the checked-in evaluation sheet at [backend/docs/evaluation_sheet.pdf](backend/docs/evaluation_sheet.pdf) and the implementation/contracts in `backend/`. The sheet groups evaluation into solution setup and technical choices, API design, mobile application, selected services/teamwork, and optional bonuses. The first three sections below are the main evaluation surfaces; the later sections prepare you for questions that cross those boundaries.

## Video Budget

The **essential roadmap is 4 hours 13 minutes 38 seconds**. The optional videos add 25 minutes 37 seconds, for **4 hours 39 minutes 15 seconds total**, leaving 3 hours 20 minutes 45 seconds under the 8-hour limit. Durations were checked against YouTube watch-page metadata on 2026-12-05; availability and runtimes can change.

| Priority | Topic and video | Duration |
|---|---|---:|
| Essential | [What Is A RESTful API? Explanation of REST & HTTP](https://www.youtube.com/watch?v=Q-BpqyOT3a8) | 18:37 |
| Essential | [Python FastAPI Tutorial: Build a REST API in 15 Minutes](https://www.youtube.com/watch?v=iWS9ogMPOI0) | 15:16 |
| Essential | [Learn SQL In 60 Minutes](https://www.youtube.com/watch?v=p3qvj9hO_Bo) | 56:23 |
| Essential | [Alembic and SQLAlchemy Tutorial: Python Database Migrations](https://www.youtube.com/watch?v=TajZVh4heaM) | 6:52 |
| Essential | [What is a Database Transaction? Be ACID compliant!](https://www.youtube.com/watch?v=wHUOeXbZCYA) | 9:45 |
| Essential | [OAuth 2.0 Explained In 5 Minutes](https://www.youtube.com/watch?v=nP4a5GpRHBg) | 5:15 |
| Essential | [The ONLY Password Hash You Should Be Using (but NEVER heard about)](https://www.youtube.com/watch?v=0l0ygSCT_q8) | 12:50 |
| Essential | [WebSockets in 100 Seconds & Beyond with Socket.io](https://www.youtube.com/watch?v=1BfCnjr_Vjg) | 8:31 |
| Essential | [Please Learn How To Write Tests in Python… • Pytest Tutorial](https://www.youtube.com/watch?v=EgpLj86ZHFQ) | 33:09 |
| Essential | [OWASP API Security Top 10 Course – Secure Your Web Apps](https://www.youtube.com/watch?v=YYe0FdfdgDU) | 1:27:00 |
| Useful | [Latency vs Throughput: System Design Essentials](https://www.youtube.com/watch?v=84ZLMbHefJI) | 20:51 |
| Useful | [Docker in 100 Seconds](https://www.youtube.com/watch?v=Gjnup-PuquQ) | 2:07 |
| Useful | [Expo in 100 Seconds](https://www.youtube.com/watch?v=vFW_TxKLyrE) | 2:39 |

The security course is the longest item. If time gets tight, prioritize its sections on broken object-level authorization, broken authentication, unrestricted resource consumption, security misconfiguration, and logging. Do not follow extra playlists or courses; they are outside this budget.

## Learning Roadmap

### 1. HTTP, REST, JSON, and API contracts

**Priority: Essential**

**What to learn:** HTTP request/response basics; `GET`, `POST`, `PATCH`, `PUT`, and `DELETE`; JSON; headers; status codes; resource-oriented paths; and OpenAPI. An API contract says what a client may send, what the server returns, and how failures are represented.

**Why it matters:** Cuevo's product APIs live under `/api/v1`, use camelCase JSON and opaque IDs, and share a documented error envelope and request ID. FastAPI exposes the generated OpenAPI/Swagger UI at `/docs`. The readiness endpoint `/health` is intentionally outside `/api/v1`.

**What I should be able to explain:** Why REST/JSON fits account and resource operations; what makes `PUT` of a vote value safer than incrementing a counter; why a stale revision is a `409` while invalid input is a `422`; and how an evaluator can inspect the API documentation.

**YouTube:** [What Is A RESTful API? Explanation of REST & HTTP](https://www.youtube.com/watch?v=Q-BpqyOT3a8) (18:37).

### 2. FastAPI and the server request path

**Priority: Essential**

**What to learn:** Python modules and type hints, Pydantic validation, routing, dependency injection, middleware, exception handling, and how an ASGI server hosts an application. FastAPI is the web framework; Uvicorn runs it.

**Why it matters:** `backend/app/main.py` creates the FastAPI app, installs CORS and request logging middleware, registers shared error handling, and mounts feature routers. The backend is a modular monolith organized by domain, not a set of independently deployed microservices.

**What I should be able to explain:** Trace a request from route and schema through authentication/dependencies and domain service to the database and response; explain why validation does not replace authorization; and show `/docs` and `/health` during setup.

**YouTube:** [Python FastAPI Tutorial: Build a REST API in 15 Minutes](https://www.youtube.com/watch?v=iWS9ogMPOI0) (15:16).

### 3. PostgreSQL, ORM models, and migrations

**Priority: Essential**

**What to learn:** Relational tables, primary/foreign keys, unique constraints, indexes, and relations. An ORM maps application objects to database rows; it does not remove the need to understand SQL or schema constraints. A migration is a versioned schema change, not test/demo data.

**Why it matters:** PostgreSQL 16 holds durable authoritative state. SQLAlchemy 2 is the ORM/persistence layer; Alembic records and applies schema changes. The test environment requires a separate `TEST_DATABASE_URL`; application startup and Alembic use that test URL in test mode.

**What I should be able to explain:** Why account, permission, vote, and ordered-entry state belongs in durable storage; how database constraints protect uniqueness; why queue-entry IDs differ from song IDs; how `alembic upgrade head` applies schema changes; and why demo seeding is a separate guarded command.

**YouTube:** [Learn SQL In 60 Minutes](https://www.youtube.com/watch?v=p3qvj9hO_Bo) (56:23) and [Alembic and SQLAlchemy Tutorial: Python Database Migrations](https://www.youtube.com/watch?v=TajZVh4heaM) (6:52).

### 4. Transactions, concurrency, revisions, and retries

**Priority: Essential**

**What to learn:** ACID transactions, row locks, optimistic concurrency, revision/version checks, and idempotency keys. A transaction makes a group of database changes commit together or roll back together. A revision detects that a client's snapshot is stale. An idempotency key lets the same request be retried safely after a lost response.

**Why it matters:** Playlist edits and room/queue/playback state are shared by multiple accounts. Mutations check an expected revision, serialize on a locked playlist or room row, record the operation/event, and commit before realtime publication. The same operation ID with different request data is rejected.

**What I should be able to explain:** What happens when two users edit revision `r`; why one request gets a conflict after the other commits; how a retry differs from a new mutation; why votes replace a user's value rather than add to a counter; and how playback advancement and queue voting avoid racing at the cutoff.

**YouTube:** [What is a Database Transaction? Be ACID compliant!](https://www.youtube.com/watch?v=wHUOeXbZCYA) (9:45). The code-specific lock/revision rules are in [playlists.md](backend/docs/playlists.md) and [voting.md](backend/docs/voting.md).

### 5. Authentication, authorization, and password security

**Priority: Essential**

**What to learn:** Authentication answers “who is making this request?” Authorization answers “may this account perform this operation on this resource?” Learn bearer sessions, password hashing, access vs refresh tokens, token rotation/revocation, OAuth/OIDC terminology, and object-level authorization.

**Why it matters:** Cuevo uses opaque, server-tracked access tokens, not JWTs. Passwords use Argon2id. Refresh tokens rotate once; replay revokes the session family. Google ID tokens are verified on the server, and a Google identity colliding with an existing email requires explicit account linking. Every resource mutation derives its actor from the verified session and checks permissions again.

**What I should be able to explain:** Trace registration, email verification, login, a bearer-authenticated request, refresh, and logout; distinguish a Google ID token from a Cuevo access token; explain why the client cannot declare its own account ID, role, host status, vote score, or entitlement; and explain why an inaccessible private object returns the same privacy-safe `404` as a missing object.

**YouTube:** [OAuth 2.0 Explained In 5 Minutes](https://www.youtube.com/watch?v=nP4a5GpRHBg) (5:15) and [The ONLY Password Hash You Should Be Using (but NEVER heard about)](https://www.youtube.com/watch?v=0l0ygSCT_q8) (12:50). Use these for concepts; the implementation-specific rules are in [auth-lifecycle.md](backend/docs/auth-lifecycle.md).

### 6. API security and privacy

**Priority: Essential**

**What to learn:** Least privilege, input validation, brute-force protection, object-level access checks, non-enumerating responses, safe logging, secret management, CORS, and resource exhaustion. CORS is a browser-origin policy, not authentication. Client-supplied device/platform metadata is untrusted diagnostic input.

**Why it matters:** Cuevo applies endpoint/resource authorization, rate limits, exact HTTP and WebSocket origin allowlists, request-body limits where needed, common safe errors, and redacted request/audit logs. Passwords, bearer tokens, reset/verification codes, request bodies, query values, and exception details must not appear in logs. The production environment fails closed: production email delivery and required operational controls are not configured.

**What I should be able to explain:** How cross-account reads/writes are prevented; what CORS does and does not protect; why private-resource existence is hidden; why a request ID is a correlation value rather than a credential; what the rate limits mitigate; and which production safeguards remain outstanding.

**YouTube:** [OWASP API Security Top 10 Course – Secure Your Web Apps](https://www.youtube.com/watch?v=YYe0FdfdgDU) (1:27:00). Focus on the risks listed above and compare them with [security-and-operations.md](backend/docs/security-and-operations.md); do not assume every OWASP control is implemented just because you watched the course.

### 7. WebSockets and realtime recovery

**Priority: Essential**

**What to learn:** WebSockets keep a bidirectional connection open. Understand the difference between HTTP request/response and event delivery, why events are not automatically durable client state, and why a client needs snapshot recovery after a missed event or revision gap.

**Why it matters:** Playlist and room WebSockets publish committed revisioned invalidations. The client fetches the authorized snapshot after `resync_required` or reconnect. Connections re-check the session and resource access. Fan-out is process-local, so multiple server workers need a shared event broker before cross-process delivery can be claimed.

**What I should be able to explain:** Why use a WebSocket for collaboration rather than polling alone; why the server commits before broadcast; what a client does after missing revision `r+1`; how revocation closes an active connection; and the current single-process limitation.

**YouTube:** [WebSockets in 100 Seconds & Beyond with Socket.io](https://www.youtube.com/watch?v=1BfCnjr_Vjg) (8:31). The project-specific contract is in [playlists.md](backend/docs/playlists.md) and [rooms.md](backend/docs/rooms.md).

### 8. Testing and verification

**Priority: Essential**

**What to learn:** Unit vs integration tests, HTTP test clients, database fixtures, regression tests, and why real database tests are needed for constraints and concurrency. Know that automated tests prove only the behavior and environment they exercise.

**Why it matters:** The backend uses pytest and HTTPX, with PostgreSQL integration tests for persistence, authorization, retries, and concurrent mutations. Tests are isolated from the development database. The test suite cannot prove mobile integration, real-device BLE, provider audio output, production email delivery, or multi-worker WebSocket delivery.

**What I should be able to explain:** How to run `python -m pytest` from `backend/`; which database it uses; what an integration test gives confidence about; how migrations are checked; and why passing backend tests are not end-to-end mobile acceptance.

**YouTube:** [Please Learn How To Write Tests in Python… • Pytest Tutorial](https://www.youtube.com/watch?v=EgpLj86ZHFQ) (33:09). Then inspect examples in `backend/tests/`, especially playlist revision/concurrency and queue-voting integration tests.

### 9. Playlists and Music Track Vote

**Priority: Essential**

**What to learn:** Playlist visibility vs edit policy; accepted invitations; stable entry IDs; atomic ordered edits; room visibility vs voting eligibility; queue occurrence vs catalog song; one settable vote per account; score and tie-break rules; current-track cutoff.

**Why it matters:** These are the two selected mandatory services in project documentation: Music Playlist Editor and Music Track Vote. A new playlist defaults to public/everyone editing. Public rooms allow authenticated visitors to read and vote without joining; private rooms require accepted invitation or host access. Upcoming tracks rank by descending net vote score and then insertion order. Invitee-only voting and location/time eligibility are not enabled.

**What I should be able to explain:** Who can read/edit a playlist; what accepted invitation means; how simultaneous edits conflict; why score is a sum of `-1/0/1` values; why ties are deterministic; why a track may be suggested again after its previous occurrence ends; and how a `409` is resolved without silently overwriting someone else's work.

**YouTube:** Revisit [REST and HTTP](https://www.youtube.com/watch?v=Q-BpqyOT3a8) (18:37) and [database transactions](https://www.youtube.com/watch?v=wHUOeXbZCYA) (9:45) for the API and concurrency foundations; no additional watch time is required. Read [playlists.md](backend/docs/playlists.md), [rooms.md](backend/docs/rooms.md), and [voting.md](backend/docs/voting.md) for the actual rules.

### 10. Profiles, friendships, notifications, and catalog

**Priority: Essential concepts; no extra video time**

**What to learn:** Profile privacy (`public`, `friends`, `private`); friendship request state and actor permissions; avatar validation/storage; durable in-app notification state; and the difference between catalog metadata and playable media.

**Why it matters:** The evaluation sheet asks about personal information, preferences, friends, playlists, devices, and permissions. Cuevo reuses the authenticated account/session model; profile completion is separate from email verification. New profiles default to private. Bio, location, and preferred genres are filtered by privacy and relationship; hidden fields are omitted. Avatars are validated JPEG/PNG/WebP bytes stored in PostgreSQL with a 2 MiB limit. Notifications are recipient-scoped in-app records, not OS push. The static Apple catalog provides metadata, not audio or served artwork.

**What I should be able to explain:** Why profile visibility is enforced by the API rather than just hidden in the UI; who may accept/decline/cancel a friend request; why a notification destination does not grant resource access; how avatar uploads are validated; and why catalog provider IDs are separate from internal Cuevo song IDs and do not imply playback.

**YouTube:** Revisit [REST and HTTP](https://www.youtube.com/watch?v=Q-BpqyOT3a8) (18:37) and [OWASP API security](https://www.youtube.com/watch?v=YYe0FdfdgDU) (1:27:00) for the API-contract and access-control concepts. No additional video time is added. See [profile-and-friendship.md](backend/docs/profile-and-friendship.md), [notifications.md](backend/docs/notifications.md), and [SONG_CATALOG.md](backend/data/SONG_CATALOG.md) for the exact rules.

### 11. Infrastructure and load evidence

**Priority: Essential concepts; video is useful**

**What to learn:** Containers and Compose, environment configuration, throughput, latency percentiles, simulated concurrency, resource saturation, and the difference between a measured test result and a capacity guarantee.

**Why it matters:** The evaluation sheet asks about storage/server choices, backend security, and ramp-up. The documented load run used one Uvicorn worker and PostgreSQL 16 on one local Linux host. Five simulated clients ran for about 30 seconds, with roughly 78.6 HTTP responses/second and p95 latency around 80 ms. A ten-client attempt failed under connection-pool pressure; the supported concurrency boundary is not established. These are local observations, not production capacity claims.

**What I should be able to explain:** Start Postgres and the API; identify `DATABASE_URL` vs `TEST_DATABASE_URL`; describe the load test host/topology/workload/results; explain why five clients is not a maximum; and say what needs investigation before scaling (pool occupancy, WebSocket authorization, multi-worker event delivery, representative hardware/workload, and remeasurement).

**YouTube:** [Docker in 100 Seconds](https://www.youtube.com/watch?v=Gjnup-PuquQ) (2:07) and [Latency vs Throughput | System Design Essentials](https://www.youtube.com/watch?v=84ZLMbHefJI) (20:51). The measured evidence and exact caveats are in [security-and-operations.md](backend/docs/security-and-operations.md).

### 12. Mobile and external-provider boundaries

**Priority: Essential for the evaluation discussion; client implementation is not present in this checkout**

**What to learn:** Separate the mobile presentation layer, backend API, external identity provider, metadata catalog, and audio streaming SDK. Metadata references do not imply playable media. SDK/device integration needs client code and end-to-end device verification.

**Why it matters:** The evaluation sheet checks mobile setup, social SDK, music API/SDK, account management, and user experience. The root README describes React Native/Expo, but this checkout contains no `mobile/` source. The backend verifies native Google ID tokens but does not contain Google SDK wiring. The Apple-sourced catalog is metadata only. Three Audius mappings are seeded for local playback integration, but there is no playback SDK or physical-device proof here. F10 is a provider-neutral, host-authoritative playback state contract, not evidence that audio played.

**What I should be able to explain:** What the backend does and does not implement; what a provider mapping is; why only the host is expected to play; what the host's start/failure/completion reports mean; and what must still be demonstrated on real phones. Do not claim mobile acceptance, Google SDK integration, or real playback from backend tests alone.

**YouTube:** [Expo in 100 Seconds](https://www.youtube.com/watch?v=vFW_TxKLyrE) (2:39) is useful orientation only. It cannot replace missing source inspection or a real-device demonstration.

## Optional Study (No Video Time)

- Read the official subject PDF (`en.subject.pdf`) as well as the evaluation sheet. The sheet evaluates two of three named services, while its bonus section mentions “all 3 required functionalities.” The team documentation selects Track Vote and Playlist Editor; Music Control Delegation is not implemented. Ask the evaluator to clarify the ambiguity rather than claim all three.
- Follow [backend/README.md](backend/README.md) once: set local environment values, start PostgreSQL, apply migrations, run the API, check `/health`, and open `/docs`. Never use production credentials or point tests at a shared database.
- Trace one request in code: `backend/app/main.py` → router → schema/dependency → domain service → SQLAlchemy model → PostgreSQL → response schema. Good examples are a vote mutation or playlist reorder.
- Read [backend/docs/implementation-plan.md](backend/docs/implementation-plan.md) for decision history, owners, and scope boundaries. Read [backend/docs/foundation-verification.md](backend/docs/foundation-verification.md) for the supported Python 3.12 baseline and isolated-database verification.
- Practice a two-account demo: public room visitor votes without joining; two clients edit a public playlist; trigger a stale revision and show the conflict/recovery path. Use the documented local demo seed only on loopback `cuevo_dev`.
- Draw the architecture from memory: mobile client → FastAPI modular monolith → SQLAlchemy → PostgreSQL; REST for commands/snapshots; WebSockets for invalidations; Google/Audius as external boundaries.

## Evaluation Preparation

### Evaluation 1: Solution setup and technical choices

Likely questions:

- Show how to configure and start the project from a clean checkout. Which values belong in `.env`, and why must secrets not be committed?
- Why use PostgreSQL, FastAPI, SQLAlchemy, and Alembic? What does each component do?
- How do you keep tests away from development data? What if `TEST_DATABASE_URL` is missing or aliases the development database?
- Which component owns authoritative account, permission, room, vote, playlist, and playback state?
- What did the load test measure? Why is the five-client run not a capacity promise? What failed at ten clients?
- What prevents production deployment today, and what controls would be needed before production readiness?

Be ready to show the setup and explain that local `.env` values are not source-controlled, tests use a separate database, migrations do not seed data, and the backend intentionally rejects production mode while production email delivery and operational controls are unapproved.

### Evaluation 2: API design, consistency, and security

Likely questions:

- Why REST/JSON for resource operations and WebSockets for collaboration? Why are events invalidation hints instead of authoritative snapshots?
- How are routes, JSON fields, IDs, timestamps, pagination, errors, and request IDs kept consistent?
- Explain `401`, `403`, privacy-safe `404`, `409`, `422`, `429`, and `503` with examples from this API.
- How is a Google ID token different from a Cuevo bearer token? What happens on refresh-token replay?
- How are host/owner/actor IDs and permissions derived and checked? Why are client claims not trusted?
- What is protected by CORS, and what still requires authentication and authorization?
- What sensitive information is redacted from errors and logs? What is the current WebSocket multi-worker limitation?

Practice in `/docs` and be able to find a route's request/response schema, authorization requirement, stable errors, and related contract. The implementation uses opaque bearer sessions; it does not use JWTs.

### Evaluation 3: Mobile app and selected services

Likely questions:

- Demonstrate account management, social sign-in/linking, the music API/SDK integration, and the two selected services.
- What happens when two users edit a playlist at the same time? What does the second user see and do after a `409`?
- How are profile fields filtered for strangers versus accepted friends? Who may accept, decline, or cancel a friend request?
- Do notifications grant access to their destination? Are OS push notifications implemented?
- What does the song catalog contain, and does an Apple provider mapping mean a track is playable?
- Can a public visitor vote without joining? Does accepting a private invitation automatically add a participant?
- How do votes determine upcoming order? What breaks a tie? Why is the current track not votable?
- How does playback advancement avoid racing with votes? What does a failed stream report change?
- What is implemented for mobile/provider playback versus what still needs a client/device demo?
- Which of the three named services are implemented, and how do you interpret the evaluation sheet's three-service bonus wording?

Be precise: the backend implements the selected playlist and voting services plus provider-neutral playback coordination. This checkout does not contain the mobile app source, native Google integration, playback SDK, or physical-device proof. The static Apple catalog is metadata only; Audius stream availability is a time-bound demo mapping. State what's demonstrated and what's not.

### Teamwork and bonus questions

- How were decisions made, recorded, and revised? Who owned backend, client integration, security, and acceptance evidence?
- Which automated tests cover API, persistence, authorization, concurrency, and realtime behavior? Which are still client/device responsibilities?
- Are offline playlists, subscriptions, nearby-room IoT, or multiplatform support complete end to end?

The backend has playlist snapshot and sequential idempotent add/remove replay contracts, demo-only Free/Plus switching, opaque authorized nearby-room lookup, and browser-origin compatibility. These are not by themselves proof of client restart recovery, real payment, BLE hardware operation, or a completed responsive web client. Plus is not payment and grants only the optional invited-playlist-edit capability. Bonuses are gated on mandatory acceptance.

### Practical scenarios to rehearse

1. **Concurrent playlist edits:** Two clients read revision `r`; A commits `r+1`; B writes with `r`. Explain the `409`, authorized snapshot refresh, and explicit resolution. Never silently replace the whole playlist.
2. **Lost response:** Retry the exact request with its same operation ID. Explain why it does not duplicate the mutation and why changing the body under that key is rejected.
3. **Concurrent votes:** Explain one `-1/0/1` value per account/queue entry, net score, insertion-order tie-breaking, transaction/locking, and the event/snapshot recovery.
4. **Permission revoked during a WebSocket:** Explain access re-check, connection closure, and why reconnect must authorize again.
5. **Refresh-token reuse:** Explain one-use rotation and session-family revocation; clients must coordinate refreshes and not retry a stale token.
6. **Audius stream failure:** The host reports a sanitized failure for the active transition. The API records `error` and retains the current entry; it does not prove sound output or automatically select a replacement.
7. **Private room discovered nearby:** The opaque UUID is only a lookup hint. Lookup still checks normal access and never joins or grants voting rights. BLE reception/signal strength is not proof of physical presence.
8. **Load test overload:** Describe the observed connection-pool pressure at ten clients. Explain that pool occupancy and WebSocket authorization need investigation before tuning and rerunning a reproducible test.

### Final readiness checklist

- [ ] I can draw the architecture and identify which client/provider/device pieces are absent from this checkout.
- [ ] I can explain FastAPI, Uvicorn, PostgreSQL, SQLAlchemy, Alembic, pytest, and Docker Compose in one sentence each.
- [ ] I can run the documented API, migrations, tests, `/health`, and `/docs` without production credentials.
- [ ] I understand why test data is isolated and why migration and demo seeding are separate.
- [ ] I can trace an API request through validation, authentication, authorization, transaction, persistence, and response.
- [ ] I can explain bearer sessions, Argon2id, refresh rotation/replay, and server-side Google ID-token verification.
- [ ] I can distinguish authentication, resource authorization, subscription entitlement, room visibility, and vote eligibility.
- [ ] I can explain revisions, locks, idempotency, privacy-safe errors, and WebSocket snapshot recovery.
- [ ] I can demonstrate playlist and voting behavior with two accounts, or clearly state what environment/device prevents it.
- [ ] I can discuss load-test topology, results, limitations, and the failed ten-client attempt without claiming a production capacity.
- [ ] I do not claim client Google SDK integration, actual phone audio playback, BLE hardware, production email, payment processing, OS push, or cross-worker realtime unless separately demonstrated.
- [ ] I can explain which two services are implemented and ask for clarification about the three-service wording.

## Primary Project References

- [Backend setup and API documentation](backend/README.md)
- [Evaluation sheet](backend/docs/evaluation_sheet.pdf)
- [Implementation plan and decisions](backend/docs/implementation-plan.md)
- [API contract](backend/docs/api-contract.md)
- [Authentication lifecycle](backend/docs/auth-lifecycle.md)
- [Security, operations, and load evidence](backend/docs/security-and-operations.md)
- [Playlist contract](backend/docs/playlists.md)
- [Room contract](backend/docs/rooms.md)
- [Voting contract](backend/docs/voting.md)
- [Playback contract](backend/docs/playback.md)
- [Audius backend handoff](backend/docs/AUDIUS_BACKEND_HANDOFF.md)
- [Profile and friendship contract](backend/docs/profile-and-friendship.md)
- [Notifications contract](backend/docs/notifications.md)
- [Subscriptions contract](backend/docs/subscriptions.md)
