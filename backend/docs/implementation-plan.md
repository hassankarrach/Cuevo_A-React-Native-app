# Cuevo Backend Implementation Plan

## 1. Findings and review scope

### Project context

- **Specified:** The official subject is *Music Room*, Version 6. It describes a mobile, connected and collaborative music application. The repository and team handoff call the product **Cuevo**. Use Cuevo in the repository and API title, and note the Music Room subject name where traceability is useful.
- **Agreed:** The frontend is React Native + Expo; the handoff selects iOS as the first mandatory target. The current global README describes a mobile UI with mock/local state, not an integrated production client.
- **Agreed:** The backend is the authoritative source for accounts, permissions, memberships, votes, ordering, revisions, entitlements and playback state. Keep backend delivery separate from mobile API wiring and screen redesign.
- **Agreed:** The two selected mandatory services are **Music Track Vote** and **Music Playlist Editor**. **Music Control Delegation** is deferred, subject to the evaluation ambiguity in the open-decision register.
- **Agreed:** Host-only playback: the host phone plays audio, optionally through a speaker; participant phones do not play synchronized audio.
- **Agreed:** The backend is a single service used by the mobile application and, if selected later, a responsive web client. Do not create a second backend.
- **Current UI (handoff-reported):** Authentication/onboarding, profiles, playlist editing, rooms, queue/voting, playback controls, notifications, Plus previews, offline playlist snapshots and simulated nearby discovery are represented in the client. The handoff explicitly says these are not proof of backend behavior.
- **Repository state reviewed:** The checked-out `backend` branch is at `2a87116` (`F11 — Complete security, mobile-action logging, CI and load evidence`). Current backend features include email/password and Google auth, profiles/friendships/avatar storage, song catalog, notifications, playlists, rooms, voting, provider-neutral playback state and action logging. Migrations run through `0012_client_action_logs`. The current checkout has no mobile/iOS source, so actual client-side flows and hardware/provider playback cannot be verified from this branch.
- **Source-state caveat:** The backend/frontend handoffs and original `message.txt` live in `backend/docs/`; catalog provenance is in `backend/data/SONG_CATALOG.md`. The bonus handoff is an untracked draft, explicitly “not sent”; it is used as proposed input because the user supplied it for this planning update. Several referenced frontend planning files are absent here, as noted below.
- **Verification references:** Per-feature implementation and test evidence is documented in the current contracts, [`foundation-verification.md`](./foundation-verification.md), and [`security-and-operations.md`](./security-and-operations.md). This planning update did not rerun tests. The backend documents Python 3.12 as its baseline; verify the fresh mandatory acceptance gates with the frontend rather than treating prior backend-only tests as proof of end-to-end completion.

### Sources reviewed

1. [`en.subject.pdf`](../../en.subject.pdf), Version 6: Objectives; IV.1–IV.2; V.1–V.8; VI.1–VI.4; VII. Relevant page/section citations are used below.
2. [`BONUS_BACKEND_HANDOFF.md`](./BONUS_BACKEND_HANDOFF.md), dated 2026-12-01 and explicitly marked “Draft for the user to share; not sent.” Treat its bonus details as frontend-proposed input, not final product/evaluator approval. It proposes offline playlists, IoT discovery, multiplatform support and subscriptions, excludes Control Delegation for this handoff, and says AI work remains held until explicitly resumed.
3. [`BACKEND_TEAMMATE_HANDOFF.md`](./BACKEND_TEAMMATE_HANDOFF.md), prepared 2026-11-24: especially §§1–15. Its status labels (**Agreed**, **Current UI**, **Proposed**, **Open**) are retained; the new bonus handoff is more specific for bonus implementation but is still a draft.
4. [`message.txt`](./message.txt): initial frontend phases and authentication/profile ownership requests; superseded by later handoffs where more specific.
5. [`README.md`](../../README.md): project purpose, current mock/local UI scope, mobile setup and documentation links.
6. [`backend/README.md`](../README.md), [`backend/pyproject.toml`](../pyproject.toml), [`backend/requirements.txt`](../requirements.txt), [`backend/requirements-dev.txt`](../requirements-dev.txt), [`backend/.env.example`](../.env.example), the current app/database/migration modules and `backend/tests/`: current foundation and setup conventions.
7. [`FRONTEND_TEAMMATE_HANDOFF.md`](./FRONTEND_TEAMMATE_HANDOFF.md) and [`SONG_CATALOG.md`](../data/SONG_CATALOG.md): frontend integration context and the summarized metadata catalog/provenance.

The bonus handoff references `doc/BONUS_FRONTEND_PLAN.md`, `doc/PROJECT_PLAN.md`, `doc/FRONTEND_INTEGRATION.md`, `doc/AI_ASSISTANT.md`, and `doc/TEAM_RESPONSIBILITIES.md`; those files are absent from this checkout. Their contents and the stated AI hold rationale cannot be independently reviewed here. The draft's requirements below therefore retain explicit approval and hold gates rather than treating every proposal as settled.

### Responsibility boundaries

- **Backend teammate:** infrastructure, API/authentication, email/provider verification, catalog, playlist and room services, voting/playback state, realtime, server entitlements, synchronization APIs, proximity lookup, security, logs, tests, CI and measured performance evidence.
- **Frontend developer:** mobile screens/navigation, native provider integration, client credential storage, API/realtime integration, offline client, proximity detection and later web client.
- **Ownership update (2026-11-26):** The earlier handoff exception assigning the profiles/friendships backend feature to the frontend developer is superseded. The backend teammate implements the feature and authors/owns its migration; the frontend developer owns client integration. Reuse F02 account/auth/database conventions; do not create competing profile/friend models.
- **Shared:** API/error/event contracts, policy decisions, provider and playback choices, acceptance demonstrations, and later real-client integration testing.

### Current implementation update (2026-11-25)

F02 now implements email/password registration, verification, login, opaque access and rotating refresh sessions, logout, reset/change-password, and resumable account onboarding state. The auth-specific policy decisions originally listed under D-10 and D-11 were resolved for this slice and are recorded in [`auth-lifecycle.md`](./auth-lifecycle.md); authenticated TLS SMTP delivery is implemented, with provider and deployment credentials still to be configured. The slice passed 31 tests on Python 3.13.1 with real PostgreSQL integration and a fresh Alembic migration check. Profile/friendship implementation and migration ownership have moved to the backend teammate; mobile integration remains a client task. See [`profile-and-friendship.md`](./profile-and-friendship.md) for the approved profile/friendship and PostgreSQL avatar-storage contracts.

### Current implementation update (2026-11-27)

F07 now implements the collaborative playlist editor and its [`playlists.md`](./playlists.md) HTTP/WebSocket contract. D-05 playlist policy decisions and the playlist-specific portion of D-07 are recorded as resolved; the separate voting decisions in D-07 remain open for F09. The new `0008_playlists` migration was applied to an isolated fresh PostgreSQL database at `0008_playlists` (head), and Alembic reported no schema drift. Playlist/seed integration tests passed (12 passed); the complete backend suite passed on isolated PostgreSQL (141 passed, one existing Starlette deprecation warning). WebSocket fan-out is process-local; multi-worker deployments need a shared event broker before claiming cross-process delivery. The current mobile private create default remains a frontend integration fix.

F08 implemented the room lifecycle/access contract in [`rooms.md`](./rooms.md) and added the `0009_rooms` migration. The 2026-11-27 baseline allowed public visitors to read/vote without joining; the owner superseded the public-vote rule on 2026-12-09, as recorded below. An accepted private invitation grants read access, while code redemption requires an accepted invite and never grants private access itself. Codes are six cryptographically random characters from the approved 32-symbol alphabet, HMAC-digested at rest, expire after 24 hours, rotate/revoke immediately, and throttle failures per account and IP. Host is implicit, host-only end is terminal, and room visibility is distinct from vote eligibility. Licensed invitee-only voting is represented but not enabled absent a room-policy entitlement; location/time policy and evidence remain deferred. The existing development seed command adds stable create-if-absent public/private demo rooms. Room changes publish after commit and active WebSocket access is revalidated. Focused/full verification for this implementation is recorded in the delivery response; multi-worker fan-out remains process-local.

### Current implementation update (2026-12-01)

F09 now implements room queue suggestions, removals, set/withdraw votes, server-ranked snapshots and committed queue invalidations. The [`voting.md`](./voting.md) contract records the user-confirmed `-1/0/1` values, net-score ranking with insertion-order ties, current-track exclusion, duplicate/re-suggest rules, suggester/host removal, and room-lifetime history retention. A new migration adds stable queue-entry occurrences, unique per-entry votes, operation idempotency, and a queue sequence. Public/everyone and private accepted-invite access follow F08; invitee-only voting remains disabled until a separate room-policy entitlement is approved/implemented, and location/time eligibility remains unresolved under D-06. F10 now provides a provider-neutral host-authoritative state contract with room-locked commands, idempotent transitions, committed invalidations and integration coverage. Provider/SDK, playable IDs, host-failure and provider-completion decisions, plus real-device proof, remain open under D-08. On Python 3.13.1 and isolated PostgreSQL 16, the focused queue/playback integration tests passed (11 tests), the full backend suite passed (159 tests), and a fresh migration through `0011_host_playback_state` plus `alembic check` reported no schema drift. Pytest reported one existing Starlette deprecation warning.

### Current implementation update (2026-12-09)

The owner confirmed that public active rooms remain readable and previewable by signed-in visitors, while joining is required before queue suggestions and votes. `voteEligibility: "everyone"` means every joined participant; the host remains eligible. Visitors receive `canVote: false`, and direct suggestion/vote writes return `403 ROOM_JOIN_REQUIRED`. Leaving immediately removes that eligibility. Private access still requires the host or an accepted invitee, and accepted invitees also join before queue mutations. This supersedes the 2026-11-27 public-vote-without-Join rule recorded below.

The owner also confirmed a saved demo payment method before Free-to-Plus activation, including direct REST requests. The backend persists only an account-scoped masked summary; it never stores/logs the full card number, CVV or cardholder input and takes no payment. Plus offers display “First month free · 99 DH/month after”; the existing 30-day demo is that free month, then expires to Free without renewal or automatic charge. Deleting methods does not cancel an active demo; a method is required for a new activation after expiry. The API, migration and integration tests are in [`subscriptions.md`](./subscriptions.md). Migration `0019_demo_payment_methods` was applied to a fresh PostgreSQL 16 database and `alembic check` reported no drift; the complete backend suite passed (195 tests, one existing Starlette deprecation warning).

### Bonus readiness notes (2026-12-02)

F07–F10 and the development demo fixtures now exist; the current docs describe sample playlist/room data, revisioned WebSocket invalidations and provider-neutral playback state. This does not by itself clear the bonus gate. The draft [`BONUS_BACKEND_HANDOFF.md`](./BONUS_BACKEND_HANDOFF.md) calls out private-playlist invitation acceptance/blockers, realtime reconnect/recovery, and end-to-end playback/voting as mandatory dependencies to verify before bonus acceptance. The backend documents snapshot recovery but WebSocket fan-out is process-local and provider audio playback/real-device proof are not included. Re-run the relevant acceptance scenarios with the frontend; the owner has authorized the B03 backend mapping/lookup slice independently. Do not claim bonus acceptance until mandatory functionality and the shared real-device demonstration are verified.

Subject VI.2 (p.12) describes an iBeacon-like mechanism as an example for delivering public-event information nearby; it does not establish that BLE signal strength proves presence or that discovery grants room access. The approved backend contract therefore treats the UUID only as an opaque lookup hint, applies existing room authorization, and leaves broadcast format, scanning and device feasibility with the frontend hardware spike.

## 2. Requirement inventory and traceability

“Feature” references point to the ordered prompts in §7. Classification is the subject/handoff classification, not a claim that the backend already implements it.

| ID | Source and location | Requirement | Class / owner | Planned feature(s) and acceptance evidence |
|---|---|---|---|---|
| R-01 | Subject V.1, p.7; handoff §§7, 14 | Account creation with email/password or social account; validate email for password accounts; forgotten-password flow; link a social account; persist public, friends-only and private profile information and music preferences. | Mandatory / shared | F02–F04; server-driven registration, verification, recovery, identity linking and privacy tests. Google-only approved; Facebook out of scope (D-02 resolved). |
| R-02 | Subject V.2, p.8; handoff §§2, 15 | Deliver at least two of Music Track Vote, Music Playlist Editor and Music Control Delegation. The handoff selects Track Vote + Playlist Editor and defers Delegation. | Mandatory scope / team + evaluator | F07–F10 implement the selected two. V.7's three-service load-test wording remains unresolved (D-01); do not silently add Delegation. |
| R-03 | Subject V.2.1, p.8; handoff §§9, 10 | Suggest or vote for next tracks; higher vote ranking plays earlier; public/private event visibility; default public and all joined participants can vote; license-enabled invited-only or location/time voting; handle competition/concurrent votes. | Mandatory / backend + shared policy | F05, F08–F10; concurrent-vote tests, deterministic ranking and access-policy tests. Room visibility, required Join before queue mutations, invitation access and default vote eligibility are resolved; vote mechanics and location/time remain open under D-06/D-07. |
| R-04 | Subject V.2.2, p.9; handoff §§2, 14 | Music-control delegation has per-device license and lets users delegate control to friends. | One of the three named services; deferred by team | Not in selected mandatory implementation. Confirm with evaluator because V.7 refers to three services (D-01). |
| R-05 | Subject V.2.3, p.9; handoff §§8, 10 | Real-time collaborative playlists; public by default and accessible to every user; private playlists accessible only to invited users; everyone may edit by default, with an invited-only edit option under the relevant license; handle competing edits. | Mandatory / backend + shared | F07; privacy, permissions, invitation, atomic revisioned edit, concurrency and reconnect tests. Current UI's private default conflicts with the subject (D-05). |
| R-06 | Subject V.3, p.10 | Backend stores service data and is the reference/source of truth. | Mandatory / backend | F02–F11; persistence, transaction and authorization tests; client state never overrides server truth. |
| R-07 | Subject V.4, p.10; handoff §§6, 10–11 | Document API methods, inputs and outputs; justify an API style; use/justify REST and JSON or an alternative. | Mandatory / backend + shared | F01 and each feature's OpenAPI updates; documented examples, stable errors and contract review. |
| R-08 | Subject V.5, p.10; handoff §§2–4 | Mobile clients act as remote controls; server address is configurable; social authentication is supported in the mobile application. | Mandatory / shared | Backend API support in F01–F03; client wiring is explicitly a later frontend task, not part of backend prompts. |
| R-09 | Subject V.6, p.11; handoff §13 | Protect user data from cross-account access and plan for brute force/session theft; identify practical protections. | Mandatory security / backend | F02–F11; object-level authorization, abuse, replay, privacy and redaction tests plus documented threat controls. |
| R-10 | Subject V.6, p.11; handoff §13 | Each mobile action generates backend logs containing platform, device and app version. | Mandatory operational / backend + frontend | F11; authenticated, bounded action ingestion and coverage evidence; client metadata is untrusted and secrets are redacted. |
| R-11 | Subject V.7, p.11; handoff §§13, 14–15 | Measure the number of simultaneous users supported by the services and record server characteristics. | Mandatory operational / backend | F11; reproducible load plan/results with environment, concurrency, duration, dataset, throughput, latency, errors, CPU/RAM and topology. Service-count ambiguity D-01 must be recorded. |
| R-12 | Subject V.8, p.11; handoff §13 | Work iteratively, test layers, integrate continuously, keep credentials/API keys/environment values out of Git. | Mandatory quality/security / backend | F00, F01, F11 and every feature prompt; CI, isolated tests, safe env templates, exact verified commands. |
| R-13 | Subject VI.1, p.12; handoff §§2, 12; bonus handoff §3 | Bonus responsive web client, using the same backend after mobile flows stabilize. | Bonus / frontend-led, backend support | B04 audits platform-neutral API/realtime, browser auth and explicit HTTP/WebSocket origins; frontend owns web UI and browser playback. |
| R-14 | Subject VI.2, p.12; handoff §12; bonus handoff §2 | Bonus IoT reflection and possible BLE broadcaster-to-room discovery. | Bonus / shared | B03 implements host-authorized opaque-ID mapping/rotation/revocation and access-filtered lookup; actual hardware demonstration remains required for bonus acceptance. BLE reception/signal strength does not prove presence or grant private access. |
| R-15 | Subject VI.3, p.12; handoff §12; bonus handoff §4; owner-confirmed refinement (2026-12-09) | Bonus Free/Plus offers, persistent plan switching and server-enforced capability differences. | Bonus / shared | B01 provides persistent demo-only plan switching and masked account-scoped demo payment methods; Plus grants only optional `playlist_invited_edit`. Display “First month free · 99 DH/month after” as informational copy; do not charge, renew, add arbitrary quotas or gate mandatory functionality. Keep resource access control separate from subscription entitlements. |
| R-16 | Subject VI.4, pp.12–13; handoff §12; bonus handoff §1 | Bonus offline playlist snapshots and safe synchronization; draft scope limits queued edits initially to adding/removing known catalog songs. Reordering, live votes and music downloads are excluded or deferred. | Bonus / shared | B02 reuses playlist operation IDs/revisions, defines duplicate-detection retention, sequential replay and explicit conflict/deletion/revocation outcomes. Frontend owns cache/outbox/restart UX. |
| R-17 | Handoff §§4, 10, 13–15; global README | Existing UI calls for profiles/search, invitations, in-app notifications, avatar, catalog, playlist/room discovery and setup/demo procedures. | Agreed integration scope / shared | F04–F08, F11; endpoint capability and demo acceptance. Handoff-reported UI types are not final backend schemas. |
| R-18 | Handoff §§2, 9, 11 | Host phone alone plays audio; WebSockets/REST are the transport direction; event schemas and playback provider are not finalized. | Agreed direction + open implementation detail / shared | F01, F07–F10; commit-before-broadcast and reconnect/resync tests; provider and host-failure decisions remain open (D-08). |
| R-19 | Handoff §§3, 10, 12, 14 | Optional native push is distinct from OS permission and in-app notification state. | Optional, not in subject bonus list / shared | Not planned as a required feature. Add only after team explicitly chooses provider, token lifecycle and consent contract. |
| R-20 | Frontend teammate update, 2026-11-26 | Provide persistent, documented development demo accounts via a rerunnable seed command; later extend the same command with sample playlists and rooms as those features land. Never duplicate, reset or delete existing data. | Agreed development/test support / backend | F02 establishes the guarded account seed command; F07 adds sample playlists using approved catalog IDs; F08 adds sample rooms. Repeated runs preserve existing and user-modified data. |
| R-21 | Draft bonus handoff §5, 2026-12-01 | Optional AI assistant for music/resource discovery and explicitly approved app actions; candidate for discretionary evaluator scope only, not a substitute for specified bonuses. Work is held until explicitly resumed. | Proposed / discretionary, backend + frontend | B05 is conditional and blocked until the AI hold is explicitly lifted, relevant product/data-sharing decisions are reviewed, and mandatory scope is accepted. |

### Mandatory vs. bonus gate

The subject states bonus work is assessed only when the mandatory part is “PERFECT,” meaning all mandatory requirements are complete and work without malfunctioning (VI.4, p.13). On 2026-12-02, the project owner authorized starting backend bonus implementation now and approved using the plan's recommendations for undecided implementation choices. This lifts the implementation-start gate, not the specification's bonus-evaluation gate: do not claim B01–B04 accepted until mandatory behavior, including private-playlist invitations, realtime reconnect/recovery and end-to-end playback/voting, is jointly demonstrated. Preparatory UI, a simulated nearby result, an entitlement field, or an offline snapshot alone does not count as a completed bonus. B05 remains discretionary AI work outside the explicit subject bonuses and is not included in this implementation scope.

## 3. Open decisions and conflicts

Resolve the blocker items before finalizing affected contracts. The plan records proposals as proposals; no unresolved rule below is treated as settled.

| ID / severity | Positions and source | Impact | Owner / next action |
|---|---|---|---|
| **D-01 — Resolved for F11 measurement scope (2026-12-01); evaluator wording still open** | Subject V.2 (p.8) requires **at least two of three** services; V.7 (p.11) says measure simultaneous users using **three services**. Earlier handoff selects Track Vote + Playlist Editor and defers Control Delegation. The new bonus draft says AI does not replace an “explicit all-three-services bonus,” but that phrase is not defined in the subject text reviewed here; its referenced correction sheet is not present. | The F11 benchmark measures Track Vote and Playlist Editor, plus authentication, action logging and realtime fan-out. Control Delegation is excluded and untested. The draft wording may refer to a separate evaluator decision, but does not establish one. | Preserve the measured two-service scope and do not implement Control Delegation based only on this phrase. Ask the evaluator/team to identify the source and exact meaning of the claimed all-three-services bonus before claiming compliance. |
| **D-02 — Resolved for social-auth scope** | Subject V.1 (p.7) names Facebook or Google. Product/security owner explicitly approved Google-only and supplied iOS/server OAuth client IDs, bundle ID and reversed URL scheme. | The backend implements Google native ID-token verification; this checkout contains no iOS project/source, so native SDK wiring remains a client-side task. | Google-only is the approved provider set; Facebook remains unsupported. Do not implement browser OAuth or trust client-supplied profile/token claims. |
| **D-03 — Resolved 2026-12-02 by owner-approved recommendation** | Subject VI.3 (p.12) allows some functionality to be paid-only; the handoff §§2, 12 says mandatory defaults must remain usable. | Paywalling the mandatory playlist editor would jeopardize mandatory acceptance. | Keep every mandatory path available on Free. The only initial Plus capability is optional `playlist_invited_edit`; do not infer other paid-only features. |
| **D-04 — Resolved 2026-11-26: responsibility/migration ownership** | User confirmed the previous frontend-implementation/backend-review split is no longer current. | The backend teammate owns profile/friendship implementation and authors/owns its migration; frontend owns client integration. F02 account/auth tables remain shared and are not duplicated. | Resolved by explicit user decision; recorded in the handoff and this plan. No separate reviewer assignment was made. |
| **D-05 — Resolved 2026-11-27: playlist defaults and policies** | User confirmed the Music Room V.2.3 defaults: public visibility and everyone editing. Owner-only editing is also supported as an extra policy; invited-only editing remains a licensed owner-selected policy. For private playlists, only accepted invitees gain read visibility. | The mobile create screen reportedly defaults to private and must be corrected during later client integration; private mock fixtures are not server authorization. | F07 implements public/everyone defaults, owner-only policy, accepted-invitation visibility, and an active server-side `playlist_invited_edit` entitlement check. Frontend owns correcting its default; no mobile/private-fixture changes are part of F07. |
| **D-06 — Partially resolved; public visitor vote rule superseded 2026-12-09** | The 2026-11-27 decision allowed public visitors to vote without joining. On 2026-12-09, the owner confirmed public visitors may read/preview but must join before suggesting or voting; private read access requires accepted invitation, host controls invitations and ending, and ended is terminal. | Public/everyone now means every joined participant. Invitees-only remains disabled until a distinct room-policy license exists. Location/time policy, values and trusted client evidence limitations remain open. | See [room lifecycle/access contract](./rooms.md) and [voting contract](./voting.md). Do not use profile city or BLE as trusted GPS evidence. Resolve location/time values, consent/denial behavior, client evidence age/accuracy and entitlement before enabling that policy. |
| **D-07 — Resolved for F07/F09 on 2026-12-01: concurrency and voting mechanics** | F07 playlist rules remain as recorded above. For F09, user confirmed one current vote value `-1/0/1` per user/queue occurrence, net score descending then stable insertion order, no voting on current, reject duplicate active songs but permit re-suggestion after play/removal, suggester-or-host removal, and queue/vote history retained for the room lifetime but not exposed by this API. | Concurrent room mutations must preserve votes, order and retry idempotency; playback cutoff must serialize with votes. | F07 locks playlist rows and records operation IDs/events. F09 locks the room row, enforces database uniqueness, checks expected revision, records operation IDs and emits after commit. F10 must use the same room-row lock when atomically advancing current/upcoming state; provider and completion policy remain under D-08/F10. |
| **D-08 — Partially resolved 2026-12-04: Audius demo mapping and playback failure reporting; provider/device acceptance open** | The backend handoff reports a prototype using three public Audius track IDs; metadata and a one-byte stream check were verified on 2026-12-03. These are point-in-time checks only, not a stream guarantee, rights decision, production-provider selection or SDK contract. Mid-track failure now reuses the host acknowledgement route for the current transition. Host disconnect/transfer remains open. | Local catalog search/detail and provider-neutral F10 tests cover the demo mappings and failure-state transition, but do not prove mobile audio or end-to-end Track Vote. | The additive development fixture and API mapping are implemented; see [Audius handoff](./AUDIUS_BACKEND_HANDOFF.md) and [playback contract](./playback.md). Frontend/backend must still demonstrate queue playback on real phones and agree host absence, transfer/timeout and resume/end/restart semantics. Keep participant audio out of scope. |
| **D-09 — Resolved (2026-11-26)** | User approved username/field limits, `private` initial privacy, profile-field visibility, friend request transitions, unfriend effects and distinct-status-only Verified badge. Owner separately approved PostgreSQL avatar bytes, a 2 MiB limit, JPEG/PNG/WebP validation, and profile-matched read privacy. | Profile, friendship and avatar schema/API decisions are settled; migration `0005_profile_avatars` implements durable avatar storage. | Implemented and documented in the profile/friendship contract. Keep avatar optional for onboarding and do not accept device-local file paths. |
| **D-10 — Resolved for F02 (2026-11-25); production provider setup pending** | Auth lifecycle contract specifies challenge, password, access/refresh, rotation/replay, rate-limit and reset behavior. Local Mailpit/test delivery and authenticated TLS SMTP delivery are implemented; the provider and platform credentials are not yet configured. | Auth backend policies and generic SMTP transport are implemented; actual delivery needs the selected provider and host settings. | Reuse [`auth-lifecycle.md`](./auth-lifecycle.md); set provider credentials and a verified sender domain as platform secrets before production. |
| **D-11 — Resolved by owner-approved recommendation (2026-12-02); deployment origins configurable** | Native API contracts use opaque bearer sessions. The bonus handoff leaves browser token transport and origins open. | Cookie auth would add CSRF and cookie-policy complexity not needed for this client. | Preserve the same bearer sessions for web; frontend holds access tokens in memory and owns refresh-token storage. Browser WebSockets use the existing access token in a first auth frame after an allowlisted-origin connection because browser WebSocket APIs cannot set `Authorization`; native clients keep the header contract. Do not add cookie auth or browser Google OAuth. Configure explicit HTTP and WebSocket origin allowlists; an empty/unconfigured list does not authorize browser origins. Never use wildcard credentialed CORS or tokens in URLs. |
| **D-12 — Resolved (2026-11-27)** | Owner approved metadata-only reuse of the static `backend/data/songs.json` Apple iTunes Search API artifact, with no automatic refresh. The source artifact is present and validates to 40 distinct provider track IDs. | Do not use the artifact's slug IDs as server IDs, serve artwork, infer playable media, call/scrape Apple, or seed production by default. | `0006_song_catalog` and F05 implement opaque UUIDv5 IDs, a provider-name/track-ID mapping unique per provider, an additive guarded development import and documented F07 fixture. Attribution is the stored source provider, URL and retrieval date; refresh is manual only.
| **D-13 — Resolved for documented baseline** | [`foundation-verification.md`](./foundation-verification.md) and [`security-and-operations.md`](./security-and-operations.md) document Python 3.12 and PostgreSQL 16 plus isolated PostgreSQL/migration verification. Python 3.14 is explicitly unverified. | A wider interpreter compatibility claim is unsupported. | Use the documented Python 3.12 baseline and recorded fresh-database migration/test commands; expand support only after verification. |
| **D-14 — Resolved by owner-approved recommendation (2026-12-02)** | Subject VI.4 (pp.12–13) requires synchronization/conflict handling. The draft handoff limits queued edits to adding/removing known catalog songs and excludes live votes/downloads; reordering is deferred. | Existing F07 operations provide stable IDs, expected revisions, durable idempotency and authorized snapshots. | Use full snapshot recovery, not a new delta/sync API. Replay one add/remove operation at a time in order; use the acknowledged response revision for the next operation. On conflict, stop dependent writes and require user review; never auto-rebase. Retain operation keys while the playlist exists; playlist deletion/account deletion removes records, and future requests then return privacy-safe not-found. Clear client outbox on logout/account switch. Frontend owns persistence and restart UX. |
| **D-15 — Resolved for demo-only switching; refined 2026-12-09** | The 2026-12-02 recommendation excluded billing and price claims. On 2026-12-09, the owner confirmed display copy “First month free · 99 DH/month after” and required a saved demo method before Free-to-Plus activation. | A future-facing display price does not make the current demo paid or renewable. No real payment processing is authorized. | Persist only masked account-scoped method summaries; require a saved method at activation; Plus lasts 30 days (the free first month), expires to Free and never auto-renews. Method deletion does not revoke an active demo; reactivation requires a current method. Preserve the optional `playlist_invited_edit` capability and all prior downgrade/replay rules. |
| **D-16 — Backend contract resolved by owner-approved recommendation (2026-12-02); device acceptance pending** | Subject VI.2 (p.12) suggests iBeacon-like discovery; handoff requires an actual broadcaster and phone detection. | Backend lookup cannot prove radio availability or physical presence. Unknown, revoked, ended and private-inaccessible identifiers must not disclose room details. | Use a cryptographically random opaque UUID identifier, one active mapping per room, host-only assignment/rotation/revocation, and immediate invalidation on room end. Keep mapping active until explicit rotation/revocation or room end; no heartbeat/expiry is assumed. Require existing room authorization for lookup and rate-limit it. Discovery never joins a room or grants voting rights. Real-device broadcast/detection remains a frontend/shared acceptance dependency. |
| **D-17 — Resolved for F11 measurement (2026-12-01)** | Subject V.7 refers to three services; handoff §13 recommends realistic tests for the two selected services and detailed host/environment evidence. | Measured results are valid only for the recorded host, local single-process topology and dataset; they are not a production capacity claim. | The chosen topology, supported versions, repeatable load command and measured results are recorded in [security and operations](./security-and-operations.md). Re-run after any hardware, topology, dataset or service-scope change. |
| **D-18 — Low / optional scope** | Handoff §§4, 10, 14 mentions OS push registration/delivery as optional; the subject does not require push notifications. | Adding provider infrastructure and device credentials expands scope unnecessarily. | Defer push unless separately approved. In-app notification state and OS permission are not push delivery. |
| **D-19 — Deferred, not in approved bonus scope (2026-12-02)** | AI is described only as discretionary evaluator scope in the draft handoff, not one of subject VI.1–VI.4. The referenced `doc/AI_ASSISTANT.md` and original hold decision are absent. | AI provider/data sharing, retention and authorized tool actions need separate approval and are unnecessary for the specified bonus implementation. | Implement B01–B04 only. Do not start B05 unless the owner later requests it with explicit provider/data-sharing and product-policy approval. |

## 4. Architecture and stack rationale

The proposal is to continue the simple modular FastAPI/PostgreSQL backend already present. The stack is an existing implementation direction and a user proposal, not a reason to add unneeded infrastructure.

| Choice | Status and responsibility | Fit and trade-offs |
|---|---|---|
| Python + FastAPI | Existing; continue | FastAPI provides typed HTTP routes and generated OpenAPI for the React Native contract. Keep a modular monolith; do not split services for a two-person team. Confirm supported Python versions in F00. |
| PostgreSQL | Existing; continue | Durable authoritative state, constraints and transactions fit identity, privacy, membership, ordered collections, votes and revisions. Isolate test DB from dev/prod; prove migrations on fresh PostgreSQL. |
| SQLAlchemy 2 + Alembic | Existing; continue | ORM/persistence and explicit migration history. Every domain feature owns its model/migration changes with agreed migration coordination; use constraints and transactions for cross-request invariants. |
| REST + JSON | Specified direction (V.4, p.10); implemented for current backend routes | Product APIs use `/api/v1`, camelCase JSON and the common documented error envelope; preserve `/health`. Review each new bonus DTO/path with the frontend; do not assume proposals in the shared contract are implemented routes. |
| WebSockets | Handoff-agreed direction; implemented for playlist/room/vote/playback invalidations | Authenticate and authorize each connection/subscription, publish only after commit, and recover via authorized snapshots. Current fan-out is process-local; multi-worker delivery needs a shared broker before being claimed. |
| Authentication tokens | Existing implementation uses opaque access bearer tokens and single-use rotating refresh tokens, tracked/revocable by the server; no JWT is used | Reuse the current auth/session contract. For browser support, decide transport/storage separately and specify CSRF/origins if cookies are chosen; do not migrate to JWT merely because the original user stack proposal mentioned it. |
| Pytest + HTTPX | Existing; continue | Existing dependencies/tests support unit and API checks. Use isolated PostgreSQL integration tests for persistence/concurrency and WebSocket tests for event behavior; do not rely only on mocked health tests. |
| Email and social providers | Required capability; Google native ID-token flow approved | Email adapter remains local-only. The backend verifies native Google ID tokens against the configured server audience; tests mock verification. No Web Client Secret or live credential belongs in source control. |
| Password hashing, throttling, file/media storage | Required capabilities; implementation details to choose during features | Use a maintained password-hashing mechanism and rate-limit sensitive operations. Decide storage only when avatar uploads or real media/provider integrations are specified. Do not choose an external storage/payment/mail vendor prematurely. |
| Redis, task queues, microservices, second database | Not proposed now | No demonstrated need in the current repository or two-person scope. Reconsider only if measured requirements or a selected external integration demand them. |

### Logical boundaries (proposals, not final schemas)

1. **HTTP routes/controllers** validate transport input and derive identity from verified credentials; schemas map to/from public DTOs.
2. **Services/domain operations** enforce permissions and product rules; they own transactional boundaries and prevent client-provided `creatorId`, `hostId`, role, score, badge or entitlement from becoming authoritative.
3. **SQLAlchemy persistence** stores account/session/challenge/provider identities; profile/privacy/friendship; catalog/provider track references; playlists/entries/invitations/revisions; rooms/memberships/queue/votes/playback revisions; notifications; approved entitlements; and security/audit events. These are logical areas only, not a frozen schema.
4. **Realtime delivery** publishes committed changes with resource revision and operation/event IDs. Viewer-specific fields such as `myVote` and permissions are returned per authorized viewer or fetched separately; never broadcast one user's private fields to every subscriber.
5. **Authoritative state:** backend owns identity, authorization, privacy, collection ordering, votes/scores, room membership, playback state, revisions, notification read state and entitlements. Client clocks may animate playback progress; local fixture state, client role claims and offline snapshots cannot overwrite server truth.
6. **External boundaries:** catalog metadata and playable media are distinct; payment provider, email provider, social identity provider, avatar storage, push and BLE radio are not interchangeable. Integrate only the explicitly selected service, validate its responses, and document failure behavior.

## 5. Proposed implementation order and dependencies

| Order | Feature | Prerequisite / gate | Parallel work |
|---:|---|---|---|
| 0 | F00 Foundation verification | Existing foundation; no new domain work | None until Python/test/DB/migration setup is reproducible. |
| 1 | F01 API conventions and errors | F00; frontend contract review | Contract review can run with planning of F02, but routes must follow the agreed shared envelope. |
| 2 | F02 Email/password account and session lifecycle | F01; D-10 decisions | F03 waits for account/session model. |
| 3 | F03 Google social login/linking | F02; approved native client IDs and account-link policy | Backend flow implemented; native iOS SDK wiring requires the iOS app source and does not block F04. |
| 4 | F04 Profiles and friendships | F01–F02; approved D-04/D-09 contract | Backend owns the profile, friendship and approved PostgreSQL avatar migrations; frontend handles client integration. F05 can run in parallel after F01/F00. |
| 4 | F05 Catalog and song search | F01; D-12 data source | Implemented; approved static catalog and deterministic development import exist. No playable-media assumption. |
| 5 | F06 In-app notifications | F02; notification DTO/access contract | Implemented; playlist/room invitation producers exist. Optional native push remains excluded. |
| 6 | F07 Collaborative playlist service | F01–F06 as needed; resolved playlist scope under D-05/D-07 | Implemented with seed playlist; reverify private invitation acceptance/revocation and WebSocket recovery jointly before bonus acceptance, as requested by the draft handoff. |
| 7 | F08 Room lifecycle and access | F01–F06; resolved D-06 and join-code contract | Implemented with seeded rooms; reverify access and reconnect recovery jointly before bonus acceptance. |
| 8 | F09 Track voting and queue | F05, F08; D-01/D-06/D-07 | Implemented; end-to-end acceptance with actual playback remains part of the mandatory gate. |
| 9 | F10 Host playback coordination | F08–F09; D-08 | Provider-neutral state contract implemented; provider audio and real-phone proof remain outstanding, so do not mark end-to-end playback complete. |
| 10 | F11 Security, action logging, CI and load evidence | All mandatory APIs; D-01/D-17 | Implemented and documented in `security-and-operations.md`; re-run CI after push and remeasure only if topology/scope changes. |
| Bonus | B02 Offline playlist synchronization | Existing F07 revisions/idempotency; D-14 resolved by owner-approved recommendation | Backend reuses existing mutations/snapshots; frontend owns persistent cache/outbox/restart UX. Bonus acceptance remains gated on mandatory acceptance. |
| Bonus | B01 Free/Plus offers and entitlements | D-03/D-15 resolved; D-15 refined 2026-12-09 | Demo-only switching; Plus grants only optional `playlist_invited_edit`; account-scoped masked demo methods are required for activation; display price copy only, no charge/renewal, arbitrary quotas or mandatory-feature gates. |
| Bonus | B03 IoT/nearby-room discovery | D-16 backend contract resolved; hardware proof remains required for bonus acceptance | Implement host-owned opaque-ID mapping and authorized lookup; frontend/shared owns broadcaster, scanner and real-device demo. |
| Bonus | B04 Responsive-web backend compatibility | D-11 resolved by owner-approved recommendation | Preserve bearer auth; explicit HTTP/WebSocket origins; frontend owns web UI and browser playback. Configure actual deployment origins before client acceptance. |
| Deferred discretionary | B05 AI assistant | Not part of explicit subject VI bonuses; separate explicit owner/provider/data-sharing approval required | Do not implement as part of B01–B04. |

## 6. Shared execution rules for every prompt below

Each feature prompt is intended to be copied and run independently. Repeat its local context and prerequisites; do not assume the coding agent has read the planning conversation.

- Work only on the existing `backend` branch and within existing repository conventions. Inspect the current code and applicable contracts first. Do not switch branches or overwrite unrelated work.
- Implement only the named slice. Do not wire mobile fetch calls, replace mock contexts, redesign screens, create a second backend, or add unapproved product behavior.
- Do not commit credentials, provider tokens, personal data or production configuration. Use ignored local `.env` files and safe placeholders in `.env.example`.
- Add focused tests and regression tests; run the focused tests and the backend suite (`cd backend && python -m pytest`) plus relevant PostgreSQL/migration/WebSocket checks. Report exact commands and results. If a required check cannot run, say why and do not claim the feature is complete.
- Update the global [`README.md`](../../README.md), [`backend/README.md`](../README.md) and relevant files under [`backend/docs/`](./) **as needed** when setup, architecture, database, API, auth, WebSockets, testing, performance or operations change. Keep docs aligned with code; do not make unrelated documentation edits.
- Report changed files, migration effects, environment variable names (never values), exact verification results, known limits, unresolved decisions and a deterministic demo procedure.

## 7. Feature-by-feature implementation prompts

### F00 — Verify the existing backend foundation

**Copy-paste prompt**

> You are the backend engineer for Cuevo, the repository project specified as *Music Room* Version 6. Verify the existing backend foundation before adding domain features. The repository already contains FastAPI, PostgreSQL configuration, SQLAlchemy 2, Alembic, `GET /health`, and six unit/API tests. Do not rebuild it or add account/domain tables in this task.
>
> **Prerequisite and scope:** Work on the existing `backend` branch. Inspect `backend/README.md`, the current settings/database/Alembic files, Compose setup, `.env.example`, tests and Git worktree. Confirm the supported Python version rather than assuming the README's Python 3.11+ range: the handoff reports Python 3.12 verification and a dependency-install failure on Python 3.14. Verify that tests target the isolated test database and never development/production data.
>
> **Implement only necessary foundation corrections:** On a clean documented setup, install dependencies, run the existing test suite, start isolated PostgreSQL, apply the current migration on a fresh test database, and verify `/health` when PostgreSQL is ready and unavailable. Check that configuration fails safely and does not expose database credentials. Do not generate speculative domain migrations. If a prerequisite cannot run, report the exact environmental blocker and leave it unclaimed.
>
> **Tests and acceptance:** Run `cd backend && python -m pytest`; execute the documented Alembic upgrade against a fresh isolated PostgreSQL database and test health readiness/unavailability. Record the exact commands and outputs. Acceptance requires a reproducible documented setup, isolated test DB, successful migration on fresh PostgreSQL, correct health status codes, and no secret leakage. State if Docker/PostgreSQL was unavailable.
>
> **Execution constraints:** Follow the shared execution rules in the plan: no unrelated edits, no mobile integration, safe environment examples, and update the global README, backend README and backend docs as needed. Report changes, test results and unresolved environment/version questions.

### F01 — Freeze API conventions, OpenAPI and error handling

**Copy-paste prompt**

> You are the backend API-contract engineer for Cuevo/Music Room. Implement shared HTTP conventions in the existing FastAPI backend. The mobile UI is a separate React Native/Expo client; do not wire it in this task. Product route names and DTOs are proposals until recorded in OpenAPI and reviewed with the frontend teammate.
>
> **Prerequisites:** F00 has verified the existing app and test setup. Preserve `GET /health`. Before finalizing conventions, review the proposed handoff contract: product paths under `/api/v1`; JSON camelCase; opaque string IDs; UTC RFC 3339 timestamps; durations in milliseconds with an `Ms` suffix; bounded cursor pagination `{ items, nextCursor }`; stable ordering; expected resource revision and operation/idempotency ID for retryable mutations; viewer-specific `permissions`; and a consistent error envelope with safe code/message, optional field errors, request ID and safe details.
>
> **Scope:** Add shared response/error handling for FastAPI validation, authentication, authorization, not-found, conflict, rate-limit and temporary-unavailable errors. Document proposed status mapping (422, 401, 403, privacy-safe 404, 409, 429, 503) and stable codes. Preserve enough flexibility to represent resource-specific errors without leaking private resource existence. Add OpenAPI examples and document the proposed WebSocket event envelope; do not build domain routes or invent unresolved business rules.
>
> **Correctness/security:** Never return exception traces, SQL, tokens, challenge material or secrets. Ensure request IDs are generated/propagated safely and do not trust a client-supplied identity. Document which items remain proposals for frontend approval.
>
> **Tests and acceptance:** Add tests for validation/auth/not-found/conflict/throttling/unavailable mappings, response shape, request ID and secret redaction. Run focused tests and `cd backend && python -m pytest`. Acceptance requires stable documented API behavior, generated OpenAPI containing examples, preserved `/health`, and no undocumented exception behavior. Report exact commands/results and blocked checks.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and relevant backend docs as needed; do not make mobile changes or commit secrets.

### F02 — Implement email/password accounts and sessions

**Copy-paste prompt**

> You are implementing Cuevo's email/password account lifecycle in the existing FastAPI/PostgreSQL backend. The frontend is React Native/Expo and its mock flow is Welcome → Sign up → Verify email → Set up profile → Introduction → Home. The backend, not the client, must decide whether an email is verified and whether a session is valid.
>
> **Prerequisites:** F00 and F01. Use the approved account, error and token contracts. Before freezing challenge/token policy, resolve with the frontend/team the handoff's provisional six-digit numeric code, 15-minute challenge lifetime, 30-second resend delay, email/password input limits, attempt limits, password Unicode/byte-length rules, email delivery adapter, access-token lifetime, refresh rotation/reuse behavior and concurrent refresh behavior. These are not already-approved server security rules.
>
> **Scope:** Implement email/password registration; server-generated, purpose-bound email verification challenges; verify/resend; login; authenticated current-user lookup; renewal; logout/revocation; non-enumerating password-reset request and one-use reset confirmation; authenticated password change; and resumable account/onboarding state with `emailVerified` distinct from `profileCompleted`. Use a maintained password hash, protect challenge/refresh material at rest, and add database constraints for account and session invariants. Deliver a safe local email-development procedure; use a test adapter for tests and do not log active codes. Do not implement social-provider verification or profile/friendship ownership here.
>
> **Contracts:** Use F01's error envelope and the handoff's suggested route capabilities (`/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/me`, `/auth/email/verify`, `/auth/email/resend`, `/auth/password/reset/request`, `/auth/password/reset/confirm`, `/me/password`) unless the reviewed OpenAPI uses equivalent routes. Document request/response examples and challenge expiry/resend timestamps. Never return hashes or challenge secrets.
>
> **Security and tests:** Rate-limit authentication, resend and recovery operations; cap challenge attempts; expire, replace and consume challenges correctly; prevent reset/account enumeration; reject invalid/expired/reused codes; test duplicate email, invalid credentials, unverified login policy, expired/revoked session, refresh rotation/replay, logout and unauthorized access. Verify a refresh token cannot be reused after rotation under the approved policy. Use real PostgreSQL integration tests for transaction/uniqueness behavior.
>
> **Acceptance:** Registration → verification → login → `/me` → refresh → password reset/change → logout/revocation works from documented API examples; challenge state is server-enforced; stable errors and rate limits are documented; local email procedure and deterministic account-creation/demo procedure are reproducible.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update the global README, backend README and relevant auth/API/security docs as needed. Do not change mobile screens/storage or introduce a real email vendor without approval. Report exact tests and any policy decisions still blocking release.

### F03 — Add approved social identity and account linking

**Copy-paste prompt**

> Google is the only approved provider; Facebook and browser-based Google authentication are out of scope. The native iOS OAuth client, server audience client, bundle ID and reversed URL scheme have been approved and are recorded in the auth lifecycle guide. The server Web client is used only as the native ID-token audience.
>
> **Prerequisites:** F01/F02 account/session contracts. Provider scope, OAuth configuration, native ID-token exchange, email-collision policy, explicit link/unlink policy and session revocation behavior are approved; do not ask for those decisions again. Verify Google identity server-side and never trust client-supplied profile data.
>
> **Scope:** For each approved provider, accept the intended native client credential/token exchange and verify it server-side against the provider's issuer, audience, signature/metadata and expiry. Create/login only under an explicit collision policy. Add authenticated link/unlink operations; never silently merge accounts. Prevent unlinking the last usable login method. Keep provider IDs separate from email and internal account IDs. Do not perform native OAuth UI integration or trust a client-supplied email/profile as proof.
>
> **Security/tests:** Test valid/invalid/expired/wrong-audience tokens, provider outage, account collision, unauthenticated linking, linking an identity already owned by another account, unlinking the last login method and refresh/session revocation as agreed. Use provider test keys/fakes; no live credentials in tests or docs.
>
> **Acceptance:** Approved provider flows are documented in OpenAPI with safe examples; server identity verification and explicit link/unlink behavior pass automated tests; disabled/unapproved providers are not represented as working features.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and relevant auth docs as needed. Do not implement browser OAuth. If the checkout has no iOS source/project, do not fabricate a second app; document the native SDK setup and report that client integration is blocked by the missing source. Report providers tested and exact test commands/results.

### F04 — Implement profiles and friendships

**Copy-paste prompt**

> The backend teammate owns the profile/friendship backend slice and authors/owns its migration; the frontend developer owns client integration. Reuse the established F01/F02 account IDs, auth dependencies, database/model conventions and do not duplicate account/session/provider tables.
>
> **Approved contract:** Trim and lowercase usernames matching `[a-z0-9_]{3,30}`, globally unique and changeable with immediate release of the former name. Display name is 1–40 characters, bio 500, location 100, preferred genres are at most 20 unique values of 1–50 characters. New profile privacy is `private`; display name/username/privacy are always visible, while bio/location/genres follow `public|friends|private` and hidden fields are omitted. Crossed friend requests auto-accept; duplicate same-direction requests conflict; only the recipient accepts/declines, only the sender cancels; either friend may unfriend and a new request is required to reconnect. Verified badge requires a distinct verified-account status, not verified email.
>
> **Avatar boundary:** No object-storage provider or durable URL/access policy is approved. Defer avatar upload/replace/delete, media validation and image availability behavior; do not emit local `file://` URLs or invent an ephemeral storage contract.
>
> **Tests/security:** Test own/friend/stranger access for every privacy level, private-field omission, relationship state transitions and edge cases, cross-account mutation, and migration upgrade/downgrade only in an isolated database. Ensure profile output and any future search/count surfaces do not leak hidden profiles/fields. Avatar validation and inaccessible/deleted-image tests wait for approved storage.
>
> **Acceptance:** The implemented profile/friend contracts are in OpenAPI; only permitted fields are returned; relationship operations are deterministic and authorized; a reproducible disposable test account/profile procedure is documented. Avatar operations remain explicitly unimplemented until their storage contract is approved.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Backend teammate owns implementation and validates auth/database consistency and the migration chain. Update the global README, backend README and relevant profile/privacy docs as needed; do not modify mobile state or silently change ownership.

### F05 — Provide a stable song catalog and search API

**Copy-paste prompt**

> You are implementing Cuevo's backend song metadata/catalog and search contract for Music Track Vote and collaborative playlists. The frontend handoff reports 40 local metadata fixtures with Apple iTunes references, summarized in [`SONG_CATALOG.md`](../data/SONG_CATALOG.md). The checkout has no `mobile/` source; the owner-approved metadata-only artifact is now available at `backend/data/songs.json` (D-12). These records are not playable audio assets and do not establish a selected playback SDK.
>
> **Prerequisites:** F00/F01. The owner approved metadata-only reuse of the static `backend/data/songs.json` artifact, an additive checked-in JSON import with no automatic refresh, source-provider/URL/retrieval-date attribution, and uniqueness by normalized provider name plus exact provider track ID (D-12). Revalidate the artifact before importing. Do not fabricate songs, scrape a provider, serve unapproved artwork, or infer playback capability from metadata. F07's sample-playlist extension uses the stable IDs in [`SONG_CATALOG.md`](../data/SONG_CATALOG.md).
>
> **Scope:** Implement stable opaque internal song IDs, separate provider name/track IDs, documented metadata fields, song detail, text/genre search, bounded cursor pagination and deterministic ordering. Include relevant fields only when sourced and approved (for example title, artist, album, durationMs, genres, release date, artwork reference, provider source). Protect provider identifiers from being mistaken for internal IDs. Search privacy filtering must occur before results and counts; do not add unrelated grouped-search UI behavior.
>
> **Tests/security:** Test query validation, pagination boundaries/order, provider-ID uniqueness policy, metadata normalization, missing/retired provider records and unauthorized/private result filtering where applicable. Test migrations with the approved seed/import mechanism and prove the test fixture has documented provenance. If an approved dataset permits development fixtures, document a small deterministic fixture with stable song IDs for F07's additive demo seed; do not make those records production defaults without an explicit decision.
>
> **Acceptance:** Playlist/queue APIs can reference stable server song IDs; API docs explain metadata provenance and the explicit distinction between metadata and playable media; search output is reproducible and does not depend on fixture slugs. If F07 demo playlists are approved, their seed can resolve documented catalog IDs reproducibly.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and catalog/API docs as needed. Do not add a playback SDK/provider until D-08 is resolved; report the data source and exact test commands/results.

### F06 — Add durable in-app notifications

**Copy-paste prompt**

> You are implementing Cuevo's authenticated in-app notification API. The handoff reports a mobile list with friend-request/friend-accepted, room/playlist invitations, playlist updates and room activity, read state and destinations. It also distinguishes OS notification permission from server push delivery. Implement in-app data only unless push is separately approved.
>
> **Prerequisites:** F01/F02 account IDs, stable error/pagination contract and an agreed notification DTO. Resource-specific producers are added by the profile, playlist and room features; do not invent invitation acceptance rules here.
>
> **Scope:** Persist recipient-scoped notifications; list unread/read items with cursor pagination; expose unread count; mark one/all read; use server timestamps and authorized resource references rather than trusting display text or destination IDs. Define a safe extensible notification kind and make the recipient the only account allowed to read/update it. A notification must never grant access to the referenced profile, playlist or room; re-check resource authorization on navigation/action.
>
> **Security/tests:** Test cross-account read/mark-read rejection, pagination stability, duplicate producer delivery/idempotency policy, unavailable/deleted destination behavior, privacy-safe actor summaries and no disclosure of hidden resources. Ensure logs do not include tokens or private payloads.
>
> **Acceptance:** API can provide durable in-app unread/read state and resource references for later domain producers; OpenAPI examples use UTC server times; frontend can translate kinds without parsing hard-coded message strings. Do not claim OS push works.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and relevant API docs as needed. Defer native token registration and push-provider delivery; report tests and any producer contracts pending.

### F07 — Implement collaborative playlist editing

**Copy-paste prompt**

> You are implementing Cuevo's mandatory Music Playlist Editor backend. Music Room V.2.3 (p.9) specifies public-by-default playlists, access for every user when public, invited-only access when private, and everyone-editable by default with an invited-only licensed option. The handoff reports the current client create screen defaults to private; follow the subject for the server default and record the client mismatch for later integration. Do not expose private mock fixtures.
>
> **Prerequisites:** F01–F06 as needed, canonical accounts/friendships, song IDs, notification base and approved D-05/D-07 decisions. The approved rules are: support owner-only editing; private visibility starts only after invitation acceptance; reject duplicate songs; trim names/descriptions to 1–100/0–1000 characters; hard-delete playlists and cascade entries/invitations; allow invited-only editing only to owners with the active server-side license. F02/F04 provide the development-only additive seed command and persistent demo accounts; F05 provides approved catalog records usable by demo playlists.
>
> **Scope:** Implement create/read/list/search/update and agreed delete/archive; public/private visibility; effective owner/collaborator/everyone edit permissions; invitation send/respond/revoke; stable playlist-entry IDs; atomic add/remove/reorder; authorized snapshot with revision and updatedAt; and WebSocket updates for committed edits/invitations. Keep playlist ownership separate from entry-level authorship. Reject unauthorized private reads before returning records/counts. Validate all permission checks server-side. No last-write-wins replacement of the full playlist.
>
> **Development demo data (R-20):** Extend the F02 development seed command with a representative playlist owned/collaborated on by the persistent demo accounts and referencing only approved F05 catalog IDs. Seed only when absent using stable seed-owned identifiers/markers; rerunning must not duplicate, reset or overwrite user-modified demo resources and must not delete any data. Keep the command's development/local-database guard; never seed sample playlists in production or as part of migrations. If the F02 command is not yet available, coordinate its creation rather than adding a second competing seed mechanism.
>
> **Concurrency/realtime:** Mutations carry expected revision plus operation ID/idempotency key under the approved F01 contract. Commit domain state before broadcasting; order events per playlist and include revision/event ID. Detect stale edits with the agreed conflict response; on reconnect or revision gap the client fetches the latest authorized snapshot. Do not broadcast viewer-specific permissions as shared state.
>
> **Tests/security:** Integration tests with at least two accounts for public/private access, invitations/revocation, permissions, unauthorized operations, duplicate/retry behavior, simultaneous add/remove/reorder, stale revision, atomic rollback, websocket authorization/revocation, event order and reconnect/resync. Test migration on fresh PostgreSQL.
>
> **Acceptance:** Public/everyone defaults match the subject; private access is limited to authorized invitees; concurrent edits produce deterministic committed state or explicit conflicts; live clients can recover from a missed event via snapshot; examples and all errors are documented. Running the development seed command repeatedly creates at most one sample playlist and preserves all pre-existing or user-modified data.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and relevant playlist/realtime docs as needed. Do not change the mobile private default in this backend task; report the required frontend integration correction and exact tests/results.

### F08 — Implement room lifecycle, discovery and access

**Copy-paste prompt**

> You are implementing Cuevo's room/event lifecycle and access-control backend needed by Music Track Vote. The subject V.2.1 (p.8) specifies public events as discoverable and votable by all and private events as findable/votable only by invitees. The handoff reports a six-character join-code UI and leaves whether public visitors must explicitly join unresolved. Visibility and vote eligibility are separate concepts; do not conflate them.
>
> **Prerequisites:** F01/F02, F04 friendship/invitation coordination and F06 notification base. The current room contract is recorded in [`rooms.md`](./rooms.md): public visitors may read/preview but must join before suggesting or voting; accepted private invitations grant read access, with Join required for queue mutations; a code never grants private access; host-only invitations/end; terminal ended state; active public discovery; and separate visibility/vote eligibility. Codes use the approved alphabet, randomness, expiry, rotation, revocation and throttling contract. Reuse the F02/F04 development-only seed command and its persistent demo accounts.
>
> **Scope:** Implement authenticated create/read/update/end, public/private discovery and search, join/leave, participants/count, current viewer role/capabilities, invitation send/respond/revoke, and approved join-code redemption/rotation. Derive host from authenticated creator, not request payload. Public defaults to public per subject. Private search, counts, code errors, activity and WebSocket subscriptions must not reveal private-room existence to unauthorized users. Persist room state and membership transactionally.
>
> **Development demo data (R-20):** Extend the F02 development seed command with representative sample rooms hosted by the persistent demo accounts. Use stable seed-owned identifiers/markers and create-if-absent behavior; rerunning must not duplicate, reset or overwrite user-modified resources or delete any data. Exercise public/private access only according to approved room rules. Keep seeding restricted to a local development database, never production or migrations; coordinate with the existing seed command rather than creating a parallel mechanism.
>
> **Policy boundary:** Model visibility separately from vote eligibility so F09 can enforce the subject's default and licensed policies. Invitees-only eligibility is represented but not selectable without a room-policy entitlement. Location/time eligibility is unavailable until remaining D-06 values and client evidence limitations are approved. Do not use profile city text or BLE proximity as trusted GPS evidence.
>
> **Tests/security:** Test public discovery/join, private invite-only access, invalid/expired/reused/throttled codes under the approved contract, membership transitions, host permissions, participant privacy, ended rooms, cross-account access, and authorization revocation on active realtime subscriptions.
>
> **Acceptance:** Room lifecycle, membership, invitations and search are durable and authorized; responses do not leak private resources; documented examples work with opaque server IDs; room changes publish only after commit. Re-running the development seed command creates at most one of each sample room and preserves all pre-existing or user-modified data.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and relevant room/invitation docs as needed. Do not wire mobile screens or claim proximity/location voting until its decisions and device evidence exist; report exact test commands/results.

### F09 — Implement atomic track suggestions, voting and queue ranking

**Copy-paste prompt**

> You are implementing the mandatory Music Track Vote queue/voting backend for Cuevo. The subject says users may suggest or vote for the next track and a track with many votes moves earlier; it explicitly calls out competition between simultaneous votes (V.2.1, p.8). The handoff proposes `-1/0/1`, one vote per room/queue entry/user, descending net score then insertion order, stable queue-entry IDs distinct from song IDs, and no voting on the current track. Confirm these proposed details and re-suggest/duplicate/suggestion-removal rules before treating them as final.
>
> **Prerequisites:** F01, F05 stable song IDs, F08 room/membership/access policy and a resolved eligibility matrix D-06. Subject defaults everyone can vote; a license may narrow eligibility to invited users or location/time. Keep any license/entitlement authorization distinct from room visibility and from the Plus subscription bonus.
>
> **Scope:** Implement suggest, remove only under approved policy, set/withdraw vote, authoritative ranked queue snapshot and viewer-specific `myVote`. Resolve actor from authentication. A vote request sets the user's current value and must never increment repeatedly on retry. Enforce uniqueness and score/order updates transactionally; establish deterministic insertion tie-break ordering. Queue entry ID is an occurrence; song ID identifies catalog metadata. The current track is excluded from upcoming ranking unless an approved rule states otherwise.
>
> **Concurrency/security:** Use a database constraint and transaction/locking strategy so simultaneous same-track and different-track votes cannot double-count or lose ranking updates. Recheck room membership, invitation/license and policy on every mutation. Handle vote/cutoff races with playback advancement in F10. Apply revisions/operation IDs and safe 409/eligibility errors from F01.
>
> **Tests:** Real PostgreSQL concurrency tests for repeated requests, simultaneous votes, one-user vote changes, withdraw, tie ordering and queue mutations; access tests for public/private/invited/location-time policy; current-track and ended-room restrictions; websocket committed event and resync tests. Do not use only mocked DB tests for race guarantees.
>
> **Acceptance:** Ranked results are stable, server-authoritative and reproducible; concurrent requests preserve invariants; viewer-only fields are not broadcast to other users; API documents score and ordering semantics, eligibility and conflict errors.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and relevant voting/realtime docs as needed. Do not invent geofence values or claim GPS anti-spoofing; report exact tests/results and unresolved policy decisions.

### F10 — Coordinate host-authoritative playback state

**Copy-paste prompt**

> You are implementing Cuevo's host-authoritative playback coordination. Agreed handoff rule: only the host phone plays audio, optionally through a speaker; participant phones suggest/vote and observe shared state but do not play synchronized audio. The backend is authoritative for playback state, but no music provider/SDK, playable catalog mapping or host-disconnect behavior has been selected.
>
> **Prerequisites:** F01, F08 room lifecycle, F09 ranked queue, and explicit D-08 decisions for provider identity/SDK, playable IDs, host availability, transfer/timeout, end/restart and completion acknowledgment. If provider decisions are still open, implement only the agreed provider-neutral state contract and clearly mark actual audio playback incomplete; do not claim end-to-end readiness.
>
> **Scope:** Provide host-authorized play/pause/seek/skip/remove/end commands and a versioned playback snapshot with current queue-entry ID, status, positionMs, serverTime and revision (or the approved equivalent). Require expected revision/transition or idempotency IDs. A completion/skip retry must not advance twice; client clocks may animate elapsed time but cannot advance tracks authoritatively. Publish state after transaction commit. Include explicit idle/empty/ended behavior.
>
> **Security/correctness:** Only the current authorized host can issue playback commands. Recheck host/session validity on each request and subscription. Reject stale transition/completion events and handle provider errors without falsely marking a track as playing. Do not add synchronized participant audio or infer a playable asset from catalog artwork metadata.
>
> **Tests and acceptance:** Test host/non-host permissions, stale revision, duplicate completion, concurrent skip/completion, empty queue, ended room, host session revocation and realtime state ordering. Jointly demonstrate the selected provider on a real phone before calling provider playback complete; record device/OS/provider/account prerequisites and failure behavior.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and playback/realtime docs as needed. Do not select a provider, billable account or client integration without approval; report exact commands/results and remaining blockers.

### F11 — Complete security, mobile-action logging, CI and load evidence

**Copy-paste prompt**

> You are completing cross-cutting mandatory security, audit/action logging, CI and performance evidence for Cuevo's backend. This work supplements feature-level tests; it must not substitute for them. The Music Room subject V.6 requires protecting user data and backend logs for every mobile action with platform, device and application version; V.7 requires a measured capacity estimate and server characteristics; V.8 requires tests/continuous integration and secret-safe configuration.
>
> **Prerequisites:** F00–F10 are implemented to their accepted contracts. Resolve D-01 (whether the selected two services or all three must be included in load tests) and document the actual tested scope. Select and record the deployment/test topology and supported Python/PostgreSQL versions.
>
> **Scope:** Add or complete authenticated, validated client-action ingestion with bounded payloads and server actor/request IDs; define coverage so every mobile action is represented without treating client metadata as trusted. Redact passwords, verification/reset codes, access/refresh/provider tokens, raw payment details and other secrets from application/security logs. Add CI for backend tests/lint/type checks already supported by the repository, using isolated PostgreSQL where required. Verify clean-clone dependency/setup/migration instructions and safe production configuration. Build a repeatable load scenario for authenticated actions, simultaneous votes, playlist edits and WebSocket fan-out/reconnect.
>
> **Measurement:** Record CPU, RAM, OS, topology, database, dataset, duration, concurrent clients, throughput, latency percentiles, errors and resource saturation. Report measured limits and test methodology; do not promise a capacity number without results or extrapolate beyond the environment. Confirm rate-limit and abuse protections under concurrent load. Do not add Redis/brokers solely to improve a synthetic result.
>
> **Tests/acceptance:** Cross-account and object-level authorization suite across HTTP/search/WebSockets/images/notifications; brute-force/session replay/rate limit checks; action-log completeness/redaction; fresh-database migration; CI run; and repeatable load results. Report exact commands, test data, environment and failures. Acceptance requires all mandatory feature criteria to pass and the test report to distinguish verified evidence from unrun tests.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and security/operations/testing docs as needed. No secrets, production data or unrelated refactors; report changed files and exact results.

## 8. Bonus implementation prompts — implementation authorized; acceptance gated

The project owner authorized starting B01–B04 implementation on 2026-12-02 and approved the plan's recommendations for undecided implementation choices. Implement and verify backend slices now, but do not claim a bonus complete or accepted until every mandatory requirement works and the applicable frontend/device acceptance evidence is demonstrated, as required by subject VI.4.

### B01 — Add free/paid offers and server entitlements

**Copy-paste prompt**

> You are implementing the optional Free/Plus offers and server-enforced entitlements for Cuevo. The owner confirmed the 2026-12-09 demo rules: Free is the default, Plus grants only optional `playlist_invited_edit`, and a saved account-scoped demo method is required before Free-to-Plus activation. Store only a masked summary; never persist/log the full card number, CVV or cardholder input. Display “First month free · 99 DH/month after”; the existing 30-day Plus demo is the first free month and expires to Free. Do not charge, claim a paid renewal or auto-renew. Removing a method does not cancel an active demo; future activation requires a saved method. Keep mandatory functionality available and access checks separate from subscription entitlements. Bonus acceptance remains gated on mandatory acceptance.
>
> **Prerequisites:** F02 authentication and F07 playlist entitlement checks exist. Use the approved recommendation: Free and Plus plans, immediate idempotent demo switching, and only the existing `playlist_invited_edit` capability for Plus. No billing, price, arbitrary quotas or mandatory-feature gates. Keep email verification separate from plan status. Ensure plan entitlements never grant access to another user's private resources or bypass room invitation/voting policy.
>
> **Scope:** Persist Free/Plus plan definitions and account plan state, including the Plus `playlist_invited_edit` capability. Provide documented APIs for available offers and the authenticated current plan/capabilities. Implement immediate idempotent demonstration switching with clear failure behavior. Client plan labels are not authorization; backend capability checks remain authoritative. Do not invent usage quotas. Downgrade preserves existing content and immediately removes only the optional invited-edit capability. Offline writes are checked against the current plan at replay time.
>
> Do not add real billing or payment-provider integrations in this feature. Label plan changes as demonstration state, not payment or paid activation.
>
> **Tests/acceptance:** Test persistence across logout/login, plan changes, direct API attempts bypassing UI, non-destructive downgrade, current-plan entitlement checks during offline replay, and private-resource/vote-eligibility separation. Acceptance requires server-derived capabilities and documented deterministic demo switching. State clearly that no payment or paid activation is provided.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and subscription/security docs as needed. Do not add a payment SDK/provider or commit payment credentials. Report exact tests/results and clearly identify the demo-only behavior.

### B02 — Support safe offline playlist replay with existing APIs

**Copy-paste prompt**

> You are implementing the backend synchronization contract for Cuevo's offline-playlist bonus. Subject VI.4 (pp.12–13) calls out conflict/concurrency and obsolete client data. The project owner authorized backend bonus implementation on 2026-12-02 and approved the plan's recommendation: restartable snapshot recovery and an ordered offline outbox limited to adding/removing known catalog songs. Live votes, reordering and music downloads are out of scope. The frontend owns persistent cache/outbox, account isolation, pending indicators and recovery UX; do not implement those client features. Bonus acceptance remains gated on mandatory acceptance.
>
> **Prerequisites:** F07's stable entry IDs, expected revisions, operation IDs, idempotency records, common errors and snapshot endpoint already exist. Reuse those; do not introduce a parallel mutation/idempotency mechanism or add a new sync/delta endpoint. The approved replay policy is one operation at a time, in order; logout/account-switch clears the client outbox; server deduplication lasts while the playlist exists.
>
> **Scope:** Prefer the existing authorized playlist snapshot/revision API for reconnect recovery; a delta API is unnecessary unless evidence justifies it. Reuse or extend existing add/remove mutation routes for sequential replay. Every operation must include the stable operation ID, playlist/entry or catalog song IDs, expected base revision and validated operation payload. Deduplicate durably; identical retries after a lost response return the original result, while reusing an ID with different actor or payload is rejected. Reauthorize current authentication, private-resource access, edit permission and any applicable entitlement on every replay; cached permissions never authorize writes.
>
> Replay in order. An acknowledged operation provides the revision for the next dependent operation. On conflict, stop dependent queued edits and fetch a snapshot only if currently authorized; require explicit user review. Do not silently overwrite, rebase or discard queued edits. A deleted playlist or revoked private access returns privacy-safe `404 NOT_FOUND`; unavailable catalog IDs return `404 SONG_NOT_FOUND`; expired sessions require reauthentication; operation records remain until playlist/account deletion.
>
> **Tests/acceptance:** Test add/remove retry after commit without duplicate effects; same operation ID with changed payload; sequential revisions; stale-revision conflict; revoked permission before replay; deleted playlist; unavailable song; and expired authentication using existing session tests. Verify the client must stop dependent operations on conflict and that only an authorized snapshot can resolve it. Backend tests do not alone prove app restart behavior; frontend owns that acceptance evidence. There is no time-based operation-retention expiry: records last while the playlist exists.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and offline/sync docs as needed. Do not edit frontend SQLite code; report exact tests/results and any unsupported offline operation.

### B03 — Implement nearby IoT room lookup backend

**Copy-paste prompt**

> You are handling the optional IoT/nearby-room discovery bonus for Cuevo. Subject VI.2 (p.12) gives iBeacon-like discovery as an example. The 2026-12-01 bonus handoff expects an actual physical BLE broadcaster, a real phone detecting it, and an authenticated API lookup; a static map or nearby fixture is insufficient.
>
> **Prerequisites:** The project owner authorized backend bonus implementation on 2026-12-02 and approved the plan's recommendation: use a cryptographically random opaque UUID, one active mapping per room, host-only assignment/rotation/revocation, and invalidation on room end. Do not use a Bluetooth MAC address, personal information or account token. Frontend owns broadcaster tooling, scanning and device testing; a real-device hardware spike remains required for bonus acceptance.
>
> **Scope:** Add host-authorized assignment/rotation/revocation of a persistent mapping from opaque UUID to an active room, plus authenticated, bounded lookup returning only room information the caller is already permitted to access. Unknown, revoked, ended-room and inaccessible identifiers must not leak private-room existence or metadata. Invalidate mappings when a room ends. Discovery is not joining, invitation, or vote authorization. BLE reception/signal strength is not proof of physical presence and cannot satisfy location-restricted voting. Do not add a broadcaster heartbeat; backend cannot infer that a radio stopped.
>
> **Tests/acceptance:** Test host-only mapping management, uniqueness, rotation/revocation, room-end invalidation, active/ended rooms, public/private access, non-invitees, rate limits, enumeration/replay and minimal response fields. Jointly demonstrate actual broadcast → actual phone detection → authorized API lookup → correct room. Fixtures or API-only tests do not qualify as complete hardware evidence.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and IoT/security docs as needed. Do not implement mobile BLE code or invent identifiers/crypto policy; report reflection findings, exact tests and device evidence separately.

### B04 — Prepare the backend for a responsive web client

**Copy-paste prompt**

> You are preparing Cuevo's existing backend for the optional responsive web client described in subject VI.1 (p.12). The project owner authorized backend bonus implementation on 2026-12-02 and approved the plan's recommendation. This is backend compatibility work only; frontend owns web UI and browser playback. Use the same backend, accounts, resource IDs, authorization and realtime state; do not create a second backend or treat a browser preview as acceptance.
>
> **Prerequisites:** Preserve the existing bearer-token contract. Do not add cookie auth, CSRF machinery or browser Google OAuth in this slice. Implement explicit environment-configured HTTP and WebSocket origin allowlists; an empty/unconfigured list permits no browser origin. Frontend owns in-memory access-token use, refresh-token storage, web UI and browser playback. Configure actual local/evaluation origins before joint browser acceptance.
>
> **Scope:** Add explicit environment-based HTTP origin allowlists and matching WebSocket `Origin` checks; preserve existing bearer auth/session/refresh/logout behavior; and verify realtime authorization, reconnect/snapshot recovery and permission-revocation behavior remain consistent across clients. Document how operators configure local/evaluation origins. Do not use wildcard credentialed CORS, cookies, or bearer tokens in URLs.
>
> **Tests/acceptance:** Test allowed/disallowed HTTP and WebSocket origins, preflight behavior, bearer auth, private-resource access, logout, session expiry/revocation, realtime reconnect/recovery and regression of native API behavior. Jointly demonstrate mobile and web observing committed playlist/room changes with consistent permissions. This backend slice alone does not complete the responsive web bonus; frontend UI and any browser playback are separate acceptance items.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and deployment/auth docs as needed. Do not add a web framework or loosen CORS for convenience; report exact tests/results and approved origins/transport without exposing secrets.

### B05 — Resume the AI assistant backend integration (conditional/discretionary)

**Copy-paste prompt**

> You are implementing a possible evaluator-discretionary Cuevo AI assistant capability, not one of the explicit Music Room VI.1–VI.4 bonuses. The 2026-12-01 handoff explicitly places AI work on hold until the project owner lifts that hold. **Do not begin implementation until you receive explicit written authorization to resume AI work.** This slice must not replace required services or any specified bonus, and no evaluator score is guaranteed.
>
> **Prerequisites:** All mandatory requirements are demonstrated working. The project owner has lifted the hold and approved provider/data sharing, exact use cases, conversation retention/deletion, account quotas, allowed tools, and whether any mutation tools are in scope. Obtain the referenced AI/product guidance from the frontend team; `doc/AI_ASSISTANT.md` is absent from the current checkout. Agree exact routes/DTOs with the client before integration.
>
> **Scope:** Provide an authenticated, bounded assistant-turn API using server-only model-provider credentials. Start with useful music/resource discovery and read operations against currently authorized backend data. Return structured validated resource references suitable for existing client cards; clients must reauthorize when opened. If mutation tools are explicitly approved, call existing domain services with their normal authorization, revision/idempotency rules and a clear user confirmation contract. Do not create a parallel permission system or carry out actions merely because a model requests them.
>
> **Privacy/security:** Never ship provider credentials in `EXPO_PUBLIC_*` or web bundles. Do not persist conversation history by default without approval. Document exactly which user/resource fields are transmitted; do not send passwords, session tokens or unnecessary profile data. Treat model output, IDs, resource descriptions and user prompts as untrusted. Allowlist tool names/arguments, enforce account/resource authorization in domain services, bound tool loops/input/history/output/timeouts, and prevent arbitrary URL fetching, SQL or code execution. Provider failures must not break normal application flows.
>
> **Tests/acceptance:** Test cross-account/private-resource isolation, forged IDs, prompt injection in resource descriptions, expired authentication, quotas, provider timeout/failure, output limits, duplicate mutation requests and retention/deletion policy. Use provider fakes in automated tests; live provider transmission requires separate authorization. Acceptance requires a joint demonstration using real authorized app data and documentation of transmitted fields, retention, cost controls and remaining risks.
>
> **Execution constraints:** Follow the shared execution rules in the plan. Update global README, backend README and relevant AI/security/API docs as needed. Do not start before the hold is lifted, do not implement an unapproved provider or data-sharing behavior, and report exact tests/results. If written authorization or referenced product guidance is still missing, stop at documentation/questions and report the blocker rather than coding.

## 9. Dependency and completion summary

### Mandatory path

`F00 → F01 → F02; then F03 (when approved) and F04 + F05; then F06 → F07 + F08 → F09 → F10 → F11`

- F04 and F05 can proceed in parallel once F00/F01 and shared account/API conventions are stable, with coordinated migrations.
- F07–F10 and F11 are implemented in this checkout; their dependency order is retained above as implementation history. Do not schedule duplicate implementations.
- Before bonus acceptance, jointly reverify F07 private-playlist invitation acceptance/revocation and WebSocket recovery, F08 room access/reconnect, and F09/F10 end-to-end playback/voting. Provider audio and real-phone proof remain outstanding under D-08.
- F11 security, logging, CI and measured load evidence are documented; re-run CI after push and do not treat local single-worker results as production capacity or multi-worker realtime proof.

### Bonus path

Backend implementation of B01–B04 is authorized. The new draft handoff still requires joint verification of private-playlist invitation behavior, realtime reconnect/recovery and end-to-end playback/voting before bonus acceptance. Provider audio/real-device proof remains outstanding, and live client/device acceptance must be coordinated with the frontend.

Implement B02 first by reusing the existing playlist snapshot and revisioned add/remove operations; no parallel sync endpoint is warranted. Then implement B01's immediate Free/Plus demo switch and single optional capability. B03 backend mapping/lookup can be implemented with the approved opaque-ID contract, while its hardware demonstration remains shared acceptance work. B04 can be implemented with explicit origin configuration and existing bearer auth; the frontend supplies concrete test origins and the browser UI. B05 is not part of this approved scope. Optional push notifications remain outside the required plan unless the team explicitly adds them.

The 2026-12-01 bonus handoff is marked as a draft not yet sent. Treat its detailed feature requests as proposed frontend requirements for coordination, not final evaluator approval. The referenced correction sheet remains absent; resolve the “all-three-services bonus” wording with the evaluator before making claims about that separate issue.

### Definition of a ready slice

A slice is not frontend-ready just because its endpoint returns HTTP 200. It is ready only when its agreed OpenAPI/error/event contract, authorization and privacy behavior, migration path, focused automated tests, exact verification results, safe configuration, deterministic demo procedure and known limitations are documented and reviewed with the frontend teammate. Record unverified live PostgreSQL, provider, device, browser or load checks explicitly; do not claim them complete.
