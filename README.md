# Cuevo

Cuevo combines **cue/queue + vote**: people choose what plays next and build playlists together.

A React Native music app with live track voting and collaborative playlist editing.

This two-person project is in the mobile UI and backend implementation stage. Illustrated welcome/introduction, account recovery and verification UI, Home, grouped universal search, dedicated song details, room discovery/search/filtering, local creation/join flows, queue voting/lifecycle, profiles, notifications, playlist editing, Settings and Help are built. Private-room/invitation and location/time voting-policy UI remain unfinished. The backend implements email/password account lifecycle, PostgreSQL session state, profile/friendship APIs, durable in-app notifications, a public metadata catalog/search contract, the collaborative playlist editor, room lifecycle/access, membership-gated queue suggestions/voting with revisioned WebSocket invalidations, a provider-neutral host playback state contract, and persistent server-authoritative Free/Plus demonstration switching. Plus requires an account-scoped demo payment method and only enables the optional invited-only playlist editing policy; the API stores masked summaries only and processes no payment. The 30-day Plus demo is the free first month, with 99 DH/month shown as informational copy and no renewal. Three Audius source mappings are included in the guarded local demo seed; mobile playback integration and real-device playback proof are not complete. OS push delivery is not implemented. Production email can use an authenticated SMTP relay, but provider credentials and deployment settings still need configuration. See the [subscription contract](backend/docs/subscriptions.md) and [UI progress](doc/UI_PROGRESS.md) for details.

## Development

Primary environment: MacBook Air M1 with Xcode and an iOS Simulator.

After installing nvm, Xcode, and an iOS Simulator runtime:

```bash
cd mobile
nvm install
nvm use
npm ci
npm run start -- --localhost --max-workers 2
```

Routes live in `mobile/src/app/`; UI implementations live in `mobile/src/screens/`. Optional browser preview: `npm run web`.

Mac setup is complete; the current UI has been previewed in Expo Go on the iPhone 17 simulator (iOS 26.5). For Expo Go use `npm run start -- --localhost --max-workers 2`; `npm run ios` builds the native app. Press `i` in Metro to open the existing simulator. See the handoff before changing the simulator setup.

## Documentation

- [UI progress and remaining screens](doc/UI_PROGRESS.md)
- [Mock accounts and room test cases](doc/MOCK_ACCOUNTS.md)
- [Host-only playback decision](doc/PLAYBACK_DECISION.md)
- [Brand and color cheat sheet](doc/BRAND.md)

- [Local setup and Mac handoff](doc/LOCAL_DEVELOPMENT.md)
- [Current session handoff and next steps](doc/SESSION_HANDOFF.md)
- [Backend teammate handoff](backend/docs/BACKEND_TEAMMATE_HANDOFF.md)
- [Frontend teammate handoff and Google Sign-In notes](backend/docs/FRONTEND_TEAMMATE_HANDOFF.md)
- [Original project request](backend/docs/message.txt)
- [Song catalog and metadata provenance](backend/data/SONG_CATALOG.md)
- [Backend API contract](backend/docs/api-contract.md)
- [Profile, friendship and privacy-filtered search contract](backend/docs/profile-and-friendship.md)
- [In-app notification API contract](backend/docs/notifications.md)
- [Playlist and realtime API contract](backend/docs/playlists.md)
- [Room lifecycle and access contract](backend/docs/rooms.md)
- [Music Track Vote queue and voting contract](backend/docs/voting.md)
- [Host-authoritative playback coordination contract](backend/docs/playback.md)
- [Free/Plus demonstration offers and entitlements](backend/docs/subscriptions.md)
- [Project plan and requirements](doc/PROJECT_PLAN.md)
- [Team responsibilities](doc/TEAM_RESPONSIBILITIES.md)
- [Cuevo backend setup and migrations](backend/README.md)
- [Backend security, operations, CI and load evidence](backend/docs/security-and-operations.md)
- [Backend security, operations, CI and load evidence](backend/docs/security-and-operations.md)
- [Project subject](en.subject.pdf)

## Backend foundation

The backend is separate from the mobile UI and uses FastAPI and PostgreSQL. Follow the [backend setup and verification guide](backend/README.md) before making backend or database changes.

### Authentication and profiles

The email/password account lifecycle and its account/session migration are documented in the [auth lifecycle guide](backend/docs/auth-lifecycle.md). This does not wire mobile credentials.

Google native ID-token verification and explicit account linking are implemented in the backend and documented in the [auth lifecycle guide](backend/docs/auth-lifecycle.md). The current checkout contains no iOS project or mobile source, so native SDK integration remains a client-side task. Facebook is not supported.

Profile, friendship and authenticated username/display-name search behavior—including how privacy filters search result fields—is documented in the [profile/friendship contract](backend/docs/profile-and-friendship.md). Avatars use durable PostgreSQL storage with privacy-filtered access.

### Song catalog and playback

The approved static Apple iTunes metadata source is [backend/data/songs.json](backend/data/songs.json). Provenance and the backend catalog/search API are documented in the [song catalog documentation](backend/data/SONG_CATALOG.md).

These records are metadata only: they do not provide playable media or imply a playback SDK, and they are not production defaults. Artwork files are not included or served.

The guarded local demo seed also includes three Audius tracks whose public stream endpoints were verified on 2026-12-03. Availability may change; client integration and real-device queue playback remain outstanding.

The [playback contract](backend/docs/playback.md) documents host-authorized, versioned state transitions and realtime invalidations. A local demo seed includes three Audius catalog mappings, but provider SDK/client integration and real-phone queue playback remain unverified under D-08. No synchronized participant audio is implemented. See the [Audius backend handoff](backend/docs/AUDIUS_BACKEND_HANDOFF.md).

The song catalog routes are implemented and documented separately. The current mobile playlist create screen defaults to private and must be corrected to public/everyone when client integration resumes.

### Playlists and offline recovery

The shared HTTP/error contract is documented in the [backend API contract](backend/docs/api-contract.md). Playlist routes and revisioned WebSocket invalidations are implemented and documented in the [playlist contract](backend/docs/playlists.md), but are not wired to mobile.

The backend also supports offline playlist recovery through an authorized snapshot and sequential, idempotent adds/removes. Persistent client cache and outbox/restart behavior remain unimplemented and are required for bonus acceptance, which is gated on mandatory acceptance.

Offline reordering, live votes and music downloads are out of scope.

### Rooms, voting and discovery

Room lifecycle, public/private discovery, Join/leave, invitations, protected join codes and authorization-aware realtime are implemented and documented in the [room contract](backend/docs/rooms.md). These features are not wired to mobile.

Atomic queue suggestions and voting are documented in the [voting contract](backend/docs/voting.md). Room visibility is separate from vote eligibility; licensed invitee-only voting and location/time policies remain unavailable pending their policy/evidence gates.

Host-managed nearby-room discovery now maps an opaque UUIDv4 to an active room with rotation, revocation, access-filtered authenticated lookup and room-end invalidation.

BLE broadcast/scanning are frontend responsibilities. This backend implementation and its tests do not replace the required real-device broadcast, phone-detection and API-lookup demonstration. See the [room contract](backend/docs/rooms.md) and [security notes](backend/docs/security-and-operations.md).

### Web client compatibility

Backend compatibility for the optional responsive web client now includes explicit, non-credentialed HTTP CORS and WebSocket origin allowlists. Both default to no browser origins; operators must configure the confirmed local or evaluation origins before joint browser acceptance.

Existing bearer sessions, resource IDs and permissions remain shared with mobile.

The browser uses a first-message bearer authentication frame for WebSockets because its native WebSocket API cannot set `Authorization` headers. No bearer token is placed in a URL.

Web UI, token storage and browser playback remain frontend-owned and are not completed or accepted by this backend slice.

### Notifications and operations

The authenticated in-app notification API provides durable unread/read state and typed resource references. Playlist invitation producers are wired, while other resource producers and mobile wiring remain pending.

Native notification permission and server push registration or delivery are not implemented.

The development-only seed command now includes representative public/private rooms hosted by the persistent demo accounts. Its behavior is documented in [development demo data](backend/docs/development-demo.md).

Authenticated client-action ingestion and structured request audit logging are described in the [backend security and operations guide](backend/docs/security-and-operations.md).

### Backend reference documentation

- [Setup and verification](backend/README.md)
- [Authentication lifecycle](backend/docs/auth-lifecycle.md)
- [Profile and friendship](backend/docs/profile-and-friendship.md)
- [API contract](backend/docs/api-contract.md)
- [Playlist contract](backend/docs/playlists.md)
- [Room contract](backend/docs/rooms.md)
- [Voting contract](backend/docs/voting.md)
- [Playback contract](backend/docs/playback.md)
- [Security and operations](backend/docs/security-and-operations.md)

## Checks

Run inside `mobile/`:

```bash
npm run typecheck
npm run lint
```

Backend verification (from `backend/`):

```bash
python -m pytest
```

The backend tests require the isolated PostgreSQL `cuevo_test` database; see the [backend setup guide](backend/README.md) for the documented port override and migration procedure.

TypeScript and linting passed for the latest session changes on 2026-11-21. Mock account/membership seed integrity was checked. Selected flows have been inspected in Expo Go on iOS Simulator; full regression, later Settings/Help interactions and physical-device/Android behavior remain unverified. A native keyboard-language-switcher crash is documented in the handoff. Earlier web/native build checks do not validate the current full UI.

Home, room/playlist lists and universal search include two-second skeleton previews. Static Home header/banner stay visible. See the [session handoff](doc/SESSION_HANDOFF.md) for replay behavior and integration limits.
