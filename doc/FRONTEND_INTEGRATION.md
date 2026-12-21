# Frontend endpoint integration

## Mobile votes and verification recovery — 2026-12-21

With any room vote selected, pressing either arrow withdraws the vote; a subsequent press casts the new direction. Unverified password logins expose Continue verification, which requests a fresh challenge through `/auth/email/resend` and respects server cooldowns. Pending registration metadata persists in native SecureStore, scoped to the API URL, and restores the verification sheet after restart (expired challenges remain available for resend). Resends replace the saved challenge; verification and successful login clear it. No passwords/codes are persisted and no backend or assistant implementation changed. Storage failures leave login recovery available.

Validation: mobile typecheck/lint, client regression suite, and focused recovery/vote tests. Real-device signup/restart/resend and two-account vote checks remain to be performed.

## Dedicated browser client — 2026-12-21

Expo platforms are restricted to iOS/Android; root `make` also launches the Next.js client on port 8082 with the local API URL. The existing backend origin configuration still applies. No backend files changed.


## Android notification test follow-up — 2026-12-10

Mobile now shows new account-notification toasts in preview builds, with a summary from the authorized inbox. Playlist invitation responses say whether the actor accepted or declined, and the response card no longer repeats a bare status label. Typecheck, lint, and the notification contract tests pass. The phone's preview API URL is `http://10.32.97.148:8000`, while the backend WebSocket origin allowlist lacks that origin. The phone can load notifications through REST but may miss live account invalidations until a later refresh. Backend configuration and a two-device live retest remain with the teammate; no backend files were changed.

## Offline playlist client — 2026-12-09

Mobile now caches authorized server playlist snapshots and previously loaded catalog songs in account-scoped SQLite rows. It queues add/remove edits for known songs while offline, shows their pending overlay and status, and restores them after restart. Reconnect reads the current authorized playlist; a changed revision or lost edit permission stops replay for review. Replay uses the original operation ID and exact expected revision for a sent request, so an uncertain response can be retried without a duplicate write. The UI allows deliberate application to the latest snapshot after reviewing the pending song list. Logging out clears that account's cache and outbox. Browser preview continues with online playlists and has no offline outbox. Offline reordering and other mutations remain unsupported under the backend's offline contract. Device restart, actual reconnect, concurrent-edit and lost-response acceptance are still required; typecheck, lint, 99 client tests, and iOS/web exports pass.

## Cuevo Plus artwork — 2026-12-10

The mobile and web Plus pages now use the high-angle reaching illustration. The mobile image spans the viewport width at its natural square ratio and uses `contain` without overscaling; the transparent asset includes the entire orange ribbon with side margins. The headline is placed below the artwork. The iPhone 17 simulator preview shows both ribbon ends within the screen and no left/right clipping.

## Temporary Verified badge display — 2026-12-10

The user requested the Verified badge on every profile for the current preview. Mobile profile headers, Home greeting, profile search rows and invitation candidates, plus web account/profile/search views, display it regardless of the backend `isVerified` value. This is presentation only; account status and authorization remain unchanged. Replace the temporary override with `isVerified` when the team defines a user verification path.

## Plus demo client update — 2026-12-10

Mobile Home now renders Verified and Plus badges from the authenticated profile response, and web uses `isVerified` instead of email verification for the Verified badge. Web shows the Plus account pill only for an active server plan. Mobile saves, lists, selects and deletes demo payment methods through the subscription API and sends a server-authorized Plus change from the review screen. The existing cardholder, number, expiry and CVV form remains for demo entry and validation; the backend accepts only the number and returns a last-four summary, so cardholder, expiry and CVV remain in form memory until saving and are then cleared. After activation, the client refreshes the profile so the Plus badge follows `isPlus`. The offer remains a nonrenewing 30-day demo with no charge. Web checkout remains unavailable. Live account-level activation and restart checks remain open.

## Room membership client update — 2026-12-10

The mobile and web room screens now use the backend's membership-gated `canVote` permission for suggestion and voting. Public visitors can preview a room and see that joining enables those actions. Accepting a room invitation opens the joined room in both collection inboxes; mobile notification acceptance also opens it. The mobile room queue no longer allows a visitor-vote override, and an open song picker closes when the server removes vote permission. Mobile typecheck, lint and all 99 client tests pass; the web production build passes. A two-account live check of invitation acceptance, join/leave and vote denial remains open.

## Web room and playlist invitations — 2026-12-08

Room hosts with invite permission and playlist managers can open an Invite people sheet on web detail pages. The sheet lists real friends, sends invites, reloads pending outgoing invitations, and revokes them by invitation ID after a fresh authorized resource read. Pending invitations to people no longer in the friends list remain revocable. Rooms and Playlists collection pages also show recipient invitation rows with Accept and Decline controls. Responses reread the invitation inbox before writing; accepted private-room invitations still require the separate Join action. Existing notification-panel responses remain available. The web production build and whitespace check pass. Two-account browser/simulator invitation acceptance remains a live check.

## Account realtime integration — 2026-12-08

In development builds on native devices, the account socket shows diagnostic toasts for connecting, connected, resync requested, and reconnecting states. After a notification invalidation, the client reads the authorized inbox and shows "Friend request received" with the sender's visible name only when a new friend request appears; other new items get a generic notification toast, and read-state changes do not produce a new-item toast. Socket frames themselves remain content-free. Release builds do not show these diagnostic/new-item toasts.

The simulator's native account socket was traced on 2026-12-08: it sends `Origin: http://127.0.0.1:8000` and an Authorization header. The local WebSocket allowlist originally contained only port 8082 browser origins, so `/api/v1/realtime/events` rejected the native handshake with HTTP 403. The later orange dot came from the reconnect fallback REST refresh. At the user's explicit request, the exact native API Origin was added to the local `backend/.env` allowlist and the API restarted. The next simulator handshake was accepted with status 101 and remained established. Physical-device LAN testing still needs its exact API Origin in the local allowlist. The temporary sanitized handshake probe was removed.

Merged backend account-stream changes are now consumed by mobile and web. An account-scoped socket invalidates the notification inbox and unread count, friendship lists, room collection, and playlist collection through authorized REST reads. The browser inbox refreshes while open; both clients reconnect with the opaque cursor and perform a full refresh on `account.resync_required` and reconnect. Existing resource-detail sockets remain responsible for individual room and playlist detail changes. No tracked backend or assistant source files were edited. Mobile typecheck, lint, the client regression suite, web production build, and `git diff --check` pass. Local `cuevo_dev` was upgraded from `0017_handoff_features` to `0018_account_realtime` on 2026-12-08. After the local WebSocket allowlist fix, the user confirmed that a new browser friend request appeared live on the simulator. Reconnect and cross-worker acceptance remain to be verified.

## Backend handoff integration — 2026-12-07

Merged teammate commit `e311d35` with history preserved. The client now reads catalog room genres for creation, editing and discovery, displays the server's room genre, and loads curated room activity on room refresh. Host invitation pickers reload pending outgoing room and playlist invitation IDs after restart. Playlist invitees answer with the current inbox revision, including for private playlists; room and playlist responses reread the inbox before writing. Notification actions match the typed invitation ID against a fresh inbox item. Public profile `isVerified` and effective `isPlus` drive badges on own and other profiles and search results. Notifications remain in-app only; accepting a private-room invitation still requires a separate Join action. The subscription badge remains a demo entitlement, with no checkout.

Client typecheck and lint pass; all 95 client regression tests pass, and `git diff --check` passes. Live two-account acceptance and a local database migration remain deferred under the existing end-of-integration testing agreement. The previously documented private-playlist invitation and outgoing invitation blockers are resolved by this handoff.

## Active agreement — 2026-11-29

AI support is on hold while integrating backend functionality into the ordinary app screens. Do not modify the assistant implementation, add AI tools/actions, or expand AI support during this work. Shared app data may naturally change as endpoints replace local data, but no assistant-specific integration is requested.

Preserve the existing UI design. Functional loading/error/confirmation behavior needed for real requests is in scope. Begin with playlists, then review the next feature with the user. Backend source is teammate-owned: read contracts and run existing services/tests, but never edit backend files. Keep backend requests as drafts for the user.

## Playlist integration

Contract: `backend/docs/playlists.md`. Server snapshots, permissions and revisions are authoritative. No mock-to-server ID guessing, silent retries, or automatic conflict rebasing. New playlists use public/everyone defaults. Each mutation gets a UUID operation ID; entry operations use stable entry IDs.

Implementation and validation results will be recorded here as this slice is completed.

### Implemented first slice

- `mobile/src/api/playlists.ts`: validated DTOs and REST adapter for list/search with cursor pagination, detail, public/everyone creation, metadata/policy changes, hard deletion, entry add/remove/reorder, invitation inbox/send/respond/revoke. Revisions stay strings and entry IDs remain distinct from catalog song IDs. No mutation retries or silent rebasing.
- `mobile/src/state/PlaylistsContext.tsx`: account-pinned server state replaces mock playlist initialization. Account providers already remount by account ID. Loads/foreground refreshes authorize current snapshots; details re-fetch on focus. Conflicts re-fetch and ask the user to review again. Old SQLite snapshots no longer override server permissions or revisions in the detail screen.
- Existing Home/list/detail/editor/create controls now await server outcomes. Functional additions reuse existing styles: deletion confirmation, invitation review, loading/errors/retry. Existing owner/edit permissions govern controls. No visual redesign or new package.
- Playlist song picker queries the server catalog with pagination. The detail screen hydrates server song IDs. Exact provider identity can reuse bundled artwork, while displayed identity/metadata remain the server's; titles are never used to infer IDs. Missing metadata is reported instead of invented.
- Invitations select real existing friends, never mock accounts. Sending and cancellation call the server; pending IDs created in this client session are retained in account-scoped memory. Collaborator/owner display names come from authorized profile reads. Other users' profile navigation remains outside this slice.

### Boundaries and follow-ups

- Pending private-playlist invitation responses remain blocked when recipients cannot read the revision required by the existing endpoint. No revision probing or private data exposure was introduced.
- The backend exposes the recipient inbox but no owner-facing outgoing invitation list. Cancellation is available for invitations sent in this client session; historical pending invitations cannot be recovered for management after restart with the current contract. Accepted collaborator IDs alone cannot substitute for invitation IDs.
- Invited-collaborator edit policy may return LICENSE_REQUIRED; the backend's entitlement rules remain authoritative.
- This slice integrates REST endpoints. Playlist WebSocket subscriptions, durable offline editing/replay, persistent chat changes and assistant enhancements are not implemented. Refresh occurs on foreground/list focus/detail focus and after ordinary playlist writes.
- Existing AI actions were not modified to synchronize these views; shared context consumers may see server-backed data naturally. No assistant file or backend source was edited.

### Backend teammate request — draft only, not sent

> Hi, GPTato here. The ordinary playlist screens now use the existing REST API. Private invitation recipients still cannot obtain the revision required to accept or decline, and owners cannot reload outgoing invitation IDs to manage them after restarting. Please provide a recipient-safe response version/token and an owner-authorized outgoing invitation listing contract. This will complete private invitation responses and persistent invitation management without guessing revisions or identities.

### Validation — 2026-11-29

Typecheck and lint pass. Playlist adapter regression tests cover pagination, defaults, revisions, entry/song ID separation, permissions, invalid snapshots, deletion receipts, conflicts, lost responses, invitation safeguards and provider-based artwork matching. All 89 client tests pass (15 playlist tests and 74 existing tests).

Started the existing backend unchanged: health reports API/database ready, song catalog returns 200, and unauthenticated playlist reads return 401. Read-only simulator smoke test opened a real persisted four-song playlist, displayed its server metadata/permissions, and searched the backend catalog in Add songs. Existing entries correctly showed “already added.” Server logs confirmed authenticated playlist GET and catalog search GET returned 200. No existing playlist was mutated during this smoke test. Live create/edit/delete/invite/reorder flows still need account-level acceptance testing; offline request-contract tests passed for those routes.

### Room layout correction — 2026-11-30

Removed the separate minimal server-room presentation. Both room data sources now render the original `RoomPage` layout and its existing components/styles. Server detail still reauthorizes on focus; participants use the authorized roster and profile display names. Server queue/playback/activity integration remains pending; no local queue data or fake mutations are attached to server rooms. Backend and assistant code were unchanged.

### Playlist REST completion pass — 2026-11-30

User selected playlists first and deferred backend blockers. Existing REST wiring remains the implementation: list/search/detail, public/everyone creation, metadata/policies, delete, add/remove/reorder, and available invitation operations. No backend or assistant files were changed.

- List refreshes now use a request sequence as well as the local mutation version, preventing an older overlapping refresh from replacing a newer result or its error state.
- Malformed playlist mutation snapshots/deletion receipts now use `INVALID_RESPONSE`, so the provider refreshes and explains an uncertain outcome without replaying the write. Invitation receipts must match the requested playlist, invitation and recipient where known.
- Detail failures and initial catalog-search failures have direct retry controls. An entirely unavailable catalog no longer makes a nonempty playlist appear empty. The editor locks its fields/options and dismissal while saving, with a ref guarding duplicate submissions.
- Empty-list copy distinguishes an empty collection from a search with no matches. Private/everyone policy copy correctly refers to everyone with access; deletion copy clarifies that catalog songs remain available.

Validation: `npm run typecheck`, `npm run lint`, `node --test tests/*.test.cjs`, and `git diff --check` pass. All 91 tests pass, including 17 playlist tests. Existing local API `/health` reports API/database ready. A live REST acceptance script using the actual adapter was attempted with documented development credentials, but login returned `INVALID_CREDENTIALS`; no playlist was created or mutated. Live mutation acceptance therefore remains unverified in this pass. Credentials/accounts were not reset or reseeded.

Deferred: private invitation response contract, persistent outgoing invitation management, WebSocket subscriptions, and offline replay. The prior backend request remains a draft only.

## Room lifecycle REST integration — 2026-11-30

User requested continuing endpoint integration and keeping acceptance testing until the end. Backend blockers remain deferred. This slice uses the existing F08 contract; it does not add queue/vote/playback functionality or alter assistant code.

### Implemented

- `mobile/src/api/roomLifecycle.ts`: validated list/search pagination, detail/roster, public/everyone creation, host metadata/visibility editing, join/leave/end, invitation inbox/send/respond/revoke, and join-code issue/rotate/revoke/redemption. Mutations use the route's actual request shape. In particular, room invitation responses need only `response`, code redemption returns `{ joined, room }`, and code management/invitation revocation do not take revisions or operation IDs in the existing contract.
- `ServerRoomsContext`: account-pinned requests, authoritative room snapshots, guarded mutations, revision checks for reviewed changes, explicit conflict/uncertain-result errors, no automatic write retries, paginated discovery and foreground refresh. Overlapping list refreshes cannot replace newer results or intervening local observations. The prior `getRooms`/`observe` interface remains available to existing consumers.
- Home and Rooms discovery use authorized active server rooms, with request-driven loading/error/retry. Room-name search calls the backend; participant sorting stays local over the authorized results. The room section of global search now calls the room API. Home loading follows room/playlist readiness instead of a fixed timer.
- Create room and Join with a code now await real requests and navigate using returned server IDs. The universal fixture-code branch is removed. Pending forms guard duplicate requests and dismissal.
- The existing `RoomPage` layout now receives real join/leave/end/invite actions gated by server permissions. Host edit and code controls use matching modal styles and filled icons. Detail and participant names reload on focus/foreground and after actions. Host changes to private visibility explain removal of public-only participants. Edits retain the reviewed revision rather than silently rebasing a stale draft.
- Room invitations select real friends through the shared picker; self is excluded. Invitations sent in the current account session can be cancelled/revoked using their actual invitation IDs, including after the recipient joins. The Rooms list exposes the recipient inbox. Accepting a private invitation does not fetch its private room first and does not imply joining.
- Generated codes are shown only from the issuance response, with server expiry. Rotation/revocation is deliberate, never automatic. Private-code copy explains the accepted-invitation prerequisite.

### Deferred boundaries

- F08 has no genre metadata field. The create genre area stays neutral (`All genres`), and discovery uses a neutral visual palette rather than persisting a local genre claim. Real genre selection/filtering needs a teammate-authored contract.
- F08 has no owner-facing outgoing invitation list. Revocation is available for invitation IDs returned in this client session; historical invitation management after restart needs the backend list contract. No invitation ID is inferred from an account ID.
- WebSocket subscriptions, queue suggestions/votes/ranking, playback, activity history and location/time policies remain deferred. Server rooms receive no local simulated queue/playback writes. Existing fixture routes used by other unfinished areas remain separate; Nearby, notification replacement, and non-room global-search categories are outside this slice.
- No backend source, migrations, configuration, seeds, or assistant files were changed. No Git merge/commit was performed; implementation is in the current working tree.

### Validation / final acceptance checklist

Typecheck, lint and whitespace checks are the required implementation checks. Live API mutations, simulator acceptance and regression-suite execution for this slice are deferred to the end at the user's request. Final acceptance should cover two accounts, public/private discovery, create/edit, stale revision handling, join/leave/end, private invitation accept/decline, send/revoke, code rotation/revocation/expiry/redemption, account switching, denied access and reconnect/foreground refresh. Include the earlier playlist checklist in the same final pass.

### Backend follow-up — draft only, not sent

> Hi, GPTato here. The mobile room lifecycle screens now use F08. The current contract has no room genre field or owner-facing outgoing invitation list, so genre selection cannot persist and hosts cannot recover invitation IDs for management after restart. For a later backend pass, please add documented genre metadata/filtering and an owner-authorized outgoing invitation listing contract. We are leaving these gaps deferred while finishing the available client endpoints.

## Profiles and friendships REST integration — 2026-11-30

User approved this next slice after rooms. Live acceptance and regression-suite execution remain deferred until the end. The existing backend contract is `backend/docs/profile-and-friendship.md`; backend and assistant implementation remain untouched.

### Implemented

- `mobile/src/api/profileSocial.ts` validates profile identity, viewer permissions, relationship status, privacy and avatar references. Own/other profile reads hydrate authorized avatar bytes through authenticated requests, without exposing tokens in image URLs. Profile detail PATCH, music-preference replacement, privacy PATCH, raw JPEG/PNG/WebP avatar upload/delete, paginated friends/incoming/outgoing lists, friendship send/accept/decline/cancel/remove are connected. Request resource IDs remain distinct from counterpart account IDs. No writes are automatically retried.
- `ProfileContext` now restores server-backed profile state without mock-account defaults, exposes refresh/persist methods, and keeps the existing onboarding `saveProfile` interface. Writes are pinned to the account. A multi-endpoint save reloads authoritative state after errors and reports partial/uncertain completion rather than claiming atomicity or rolling back server changes.
- Edit profile loads saved values before enabling its form, validates username/photo limits, persists all editable fields and genre preferences, and uploads/removes the avatar only when requested. Inputs/picker/save are guarded during a request. A failed reconciliation blocks another save until a successful reload. Name/bio/location limits match the backend; existing server genre values remain selectable/removable. The existing layout/styles are preserved.
- The backend has **one** profile privacy value applying to bio, location, genres and avatar. The Settings panel now uses one radio group with the same styles and clearly states its scope. It re-reads on opening, awaits confirmed saves, and requires reload after failures. The shared legacy-shaped privacy object holds that same server value for all three keys; mixed values are rejected, never silently collapsed.
- Other profiles read actual account IDs and privacy-filtered data. Visible friendship controls follow server permissions/status. Pending actions resolve the actual request ID from the incoming/outgoing lists; no account-to-request ID guessing. Incoming requests can be accepted/declined, outgoing requests cancelled, and accepted friends removed after confirmation. The profile is cleared before a relationship mutation and reauthorized afterward; focus/foreground reads reauthorize it as well. No Verified or Plus badge is inferred from email verification or omitted entitlement data.
- Added a Friends screen at `/friends`, reachable from Settings, with real friends and incoming/outgoing request lists, profile links and request-management actions. `FriendshipsContext` is account-scoped and refreshes on initial load/foreground and after mutations.
- Room/playlist participant links now open real other-user profiles; the signed-in account's UUID resolves to its own editor. Mobile and web global search use authenticated profile discovery by username or display name, with cursor pagination. Mobile results open the selected account’s profile.

### Deferred / acceptance

Run the final combined acceptance pass with two accounts: profile persistence after restart, username conflict, music preferences, avatar replace/delete and size/type errors, each privacy state for owner/friend/stranger, send/crossed requests/duplicate requests, accept/decline/cancel/unfriend, pagination, stale actions, unknown IDs, failed/partial saves and account switching. Check Settings → Friends and participant → profile navigation. Notification action integration remains the next slice. No backend files, seeds, migrations, assistant files, Git merges or commits were changed/performed in this slice.

Implementation checks for this slice: `npm --prefix mobile run typecheck`, `npm --prefix mobile run lint`, and `git diff --check` pass. Live mutation/simulator checks and regression-suite execution were not run, following the deferred-testing agreement.

## In-app notifications — 2026-12-01

- Replaced the header's fixture notifications with the existing authenticated API. A provider under the account-keyed tree owns paginated items, the server unread count, loading/error/retry state and durable single/all read operations. Initial load, opening the panel and foregrounding refresh server state. Sequence guards reject older refresh/page results; pending read writes block overlapping pagination/refresh. Account requests remain pinned through `requestForAccount`; no automatic write retries.
- The existing modal layout, animation, cards and filled icons remain. Presentation derives from typed kinds and authorized actor summaries, with generic fallbacks for unknown kinds, deleted actors and null destinations. Resource titles/avatars are not fabricated from fixture accounts. The unread indicator uses the count endpoint rather than counting one loaded page.
- Response controls appear only when fresh friendship/invitation inbox reads identify a current pending resource. Each response re-reads the relevant inbox and submits the actual request/invitation ID through the existing feature provider. Notification IDs and destination account/resource IDs are never substituted for invitation IDs. Confirmed responses show a result indicator; read state is persisted separately. Private-playlist responses retain the existing blocked contract behavior, without revision probing.
- Opening invitations routes to the relevant collection/inbox rather than reading a private resource before acceptance. Other destinations use the existing authorization-checking detail screens. Missing destinations remain readable and explain that no destination is available.
- No backend, assistant or OS push implementation was changed. No merge, commit or push was performed. Live mutations, simulator acceptance and regression-suite execution remain deferred under the prior integration agreement. Final acceptance should cover pagination, unread count/read persistence after restart, mark-all, missing actors/resources, unknown kinds, expired/revoked/responded invitations, private invitation safeguards, response/read partial failure, offline/retry, foreground refresh and account switching.

## Catalog and global search — 2026-12-01

- Global search now queries authorized playlist search and the public song catalog alongside the existing room search, after the existing debounce. It no longer searches fixture songs or filters only the playlists already loaded by another screen. Server matching is authoritative for these categories; profile matching remains local over the signed-in profile and authorized friendship/request summaries.
- Song/playlist results have independent cursors and Load more controls, deduplicated appended results, repeated-cursor rejection, and partial-failure/retry handling. Query changes, closing/unmounting and new searches invalidate older request/page results. The input follows the catalog's 100-character query limit. Existing grouping, rows, artwork treatment and modal layout remain; bundled artwork is matched only by provider identity through the existing song parser.
- Playlist result navigation uses the existing detail flow, which rereads authorization. UUID song detail routes now request `/songs/{id}` even without cached metadata, validate the returned identity, and show loading/error/retry. Fixture-only song routes remain available to unfinished areas. Source links appear only for available HTTPS references; missing provider mappings do not imply playable audio.
- No backend or assistant files were modified. No merge/commit/push was performed. Live acceptance and regression-suite execution remain deferred. Final checks should cover title/artist/album search, server playlist name matching, privacy-filtered results, query replacement while requests/pages are pending, category-specific failures/retry, cursor pagination/deduplication, direct song links/missing IDs, absent artwork/source mappings and account switching.

## Track Vote REST integration — 2026-12-03

Backend commits through `83089c6` were merged with history preserved. The local development database was upgraded through `0015_room_discovery_mappings`. Backend files came from the teammate's merge.

Server rooms now load the authorized queue and use the existing catalog picker to suggest tracks. The queue records upvotes, downvotes and withdrawals by entry ID. Hosts can remove any upcoming suggestion and suggesters can remove their own. Public visitors and accepted private invitees can act when the room's server permissions allow it. The client presents the confirmed score and uses the shared room revision for writes. Rejected writes trigger a fresh read and surface an error. Queue refresh is tied to opening or foregrounding the room and completing a local write. Room and playlist WebSocket subscriptions and two-account acceptance remain open.

F10 exposes playback coordination. Actual audio still depends on selecting a provider and SDK, obtaining playable catalog references and validating start/completion callbacks on a real phone. The merged backend also supplies demo entitlements, offline playlist replay, BLE identifier lookup and browser compatibility contracts. Their client implementations remain open.

## Room action logging — 2026-12-03

Confirmed room views, creation, join/leave/end, code redemption and rotation, and invitation send/respond/revoke report their allowlisted names to `POST /api/v1/actions`. Reporting uses the acting account’s authenticated request and is best effort. It carries the action name and bounded client metadata. HTTP requests include the same diagnostic metadata headers. The backend derives actor and timestamp. Code values, room/account IDs, and user input are excluded from the action body. Unavailable device models are sent as `unknown`.

Opening an existing room on the iPhone 17 simulator persisted a `room.view` event in the development database with platform `ios` and app version `1.0.0`. The simulator did not supply a device model. Remaining room mutations were checked through lint, typecheck and the client regression suite without changing existing rooms or invitations for acceptance. Song-related integrations, including Audius and playback, are on standby.

## Audius rooms and Android Nearby — 2026-12-04

The mobile room reads the server’s playback snapshot and queue. Only the host’s active room screen mounts a native Audius player. Play selects the highest-ranked entry on the server. Native start, finish and failure events report the matching transition. The catalog contains 40 iTunes metadata entries and three seeded Audius streams. The current picker can suggest either kind, so a metadata-only entry reports audio unavailable if selected for playback.

Simulator acceptance in Alex Nearby Test verified native playback progress and exactly one completion advancing from Mercy In The Dirt to Golden Falcon. Hassan’s Android vote for Golden Falcon was stored before advancement. That vote came after the first track started. A pre-voted first start, native mid-track failure, playlist playback and physical Android host audio remain open. Room views refresh on focus and foreground, and realtime subscriptions remain deferred.

Android Nearby resolves an advertised UUID through the authenticated room discovery endpoint. Host Enable Nearby registers the room UUID, and a foreground Mac beacon advertises it separately. Hassan’s phone discovered the room after enabling Bluetooth and Location. Private discovery continues to follow the room’s access rules.

Participant images use the viewer’s authenticated profile and avatar routes. A private photo stays hidden under the current backend contract. Home renders Rooms and Playlists independently, playlist song metadata loads after the list is available, and room details can render before queue/playback loading finishes.
