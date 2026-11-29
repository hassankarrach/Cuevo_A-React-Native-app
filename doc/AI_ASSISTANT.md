> Current implementation and learning-session map: [AI_ASSISTANT_LEARNING_GUIDE.md](AI_ASSISTANT_LEARNING_GUIDE.md). The entries below are chronological and include superseded experiments.

# Optional Cuevo assistant

Branch: feature/ai-assistant. Worktree: /private/tmp/MusicRoom-ai-assistant.
Based on committed main at 015f6e8. Existing uncommitted work stays in the original checkout. No backend changes; nothing is merged or pushed automatically.

## First slice

mobile/src/features/assistant/assistant.ts provides instructions, a Gemini REST transport and a transactional conversation loop. roomTool.ts searches an injected, authorized room snapshot. No React/native dependencies or UI wiring yet.

Each turn sends history and tool declarations, executes allowlisted tools, returns results, then asks Gemini again. Full model parts (including thought signatures and call IDs) are preserved. Results contain IDs for resolving existing room cards. Limits: five model requests, eight tool calls per turn, 30-second request timeout, no automatic retries. Caller must prevent overlapping turns, abort on unmount and clear in-memory history on logout/account changes. Add a fresh-chat action and a conversation budget before extended sessions.

Search supports text, exact genre (case insensitive) and listener sorting, returning up to 12 rooms. Location and friend activity are unavailable. Supply only discoverable room display fields, never complete account/state objects. This is snapshot search, not a database-wide query. Mutating actions are not exposed.

## Key and model

Default: gemini-3.5-flash-lite. Direct text and function-call smoke tests succeeded on 2026-11-28. Access/quotas can change; 3.8 Flash returned 503 during testing.

Transport accepts a temporary key as an argument; no key is stored in this branch. Later UI can accept it into memory for the private demo. Client keys are extractable: do not distribute a keyed build, and revoke the key after recording. Use demo data; free-tier prompts/results go to Google. Never send app access/refresh tokens to Gemini.

## Next slice

Connect an account-scoped chat controller to current room state, add the bottom entry/full-screen UI and reuse room card rendering. Unit tests cover the result round trip, follow-up context, signatures, unknown tools, location rejection, loop limits and cancellation. A live multi-step test with actual room state remains. Current uncommitted playlist API work is not a dependency of this slice.

## Chat wiring — 2026-11-29

AssistantModal now calls runTurn with createGeminiGenerate and the room search tool. Enter a temporary Gemini key in the empty chat, then send a message. Replies and thinking/error states are rendered; failed sends restore the draft. Plus starts a fresh conversation and cancels pending work. Closing discards key/history; account changes remount the modal. History is capped at 80 content entries before another turn. No backend endpoint is used or changed.

Room discovery currently uses MockRoomsContext, matching the current client room source; ended rooms and private visitor rooms are excluded. Only room names, IDs, genres, listener counts and current track/artist reach the tool. No server-wide search or mutations are exposed. Live Gemini/device verification requires a temporary key and remains outstanding.

## Local key auto-loading — 2026-11-29

The chat now reads EXPO_PUBLIC_GEMINI_API_KEY from ignored mobile/.env.local; the key input has been removed. Full reload after environment changes. The local file is excluded from Git, but Expo embeds public values in the bundle. Do not distribute this keyed build. Server-side credential ownership is required before distribution. This supersedes the manual key-entry instructions above.

## Main-content chat route — 2026-11-29

AssistantModal has become AssistantScreen, rendered by /(main)/assistant.tsx. Shared MainHeader remains visible; the bottom navigation and action buttons hide on /assistant. Close navigates Home, and new-chat clears history. The composer reuses navigation glass styling. Route blur aborts pending work; history stays in mounted account-scoped memory until reset/unmount.

## Room result cards — 2026-11-29

Successful model replies now include native AssistantRoomCard components from the last search_rooms result in the turn. Data validation/deduplication happens in roomCardsFromResults; final empty/error searches suppress cards. The screen checks current room visibility/end state before rendering. Open Room pushes /room/[id] with the returned ID, without joining. Instructions request a fresh search when showing/recommending rooms and explain automatic cards. Data remains the authorized local app snapshot.

Room-card presentation correction: AssistantRoomCard was removed. AssistantScreen renders the shared HomeRooms horizontal carousel, passing final-search IDs in result order. Cards use live client room display state and the exact Home card design; tapping opens room details. The search result extraction/validation is unchanged.

## Playlist discovery and handwritten replies — 2026-11-29

search_playlists searches the accessible client snapshot by name/description and genre, with tracks_asc/tracks_desc sorting. Only IDs, names, descriptions, track counts and genres are returned. Private playlists require self ownership/collaboration. Assistant messages store final playlist-result IDs; HomePlaylists renders the shared cards with current state and visibility checks. No mutation support was added. Model reply text uses the bundled Caveat handwriting font; user message/card typography is unchanged. Offline tests cover filtering, ordering, result extraction, errors and invalid arguments. Live Gemini validation remains subject to the earlier approval block on transmitting app data.

Reply typography correction: model replies use the normal font with a client-side TypewriterReply reveal. This is presentation after the full Gemini response arrives, not network streaming. Reduced motion shows complete replies immediately; older messages do not replay. Playlist support is unchanged.

## Explicit resource presentation — 2026-11-29

This supersedes automatic final-search card rendering. Search tools retrieve information only. show_cards selects roomIds/playlistIds/songIds/profileIds against the currently accessible snapshot, deduplicates IDs and suppresses previously shown discovery results. Explicit selection or redisplay may show a previous resource again. Informational follow-ups must not call show_cards. Model instructions enforce one selected ID for a request for one resource.

get_playlist_details resolves an accessible playlist and returns its description plus up to 20 actual songs per page (default 10), title/artist/album/genres, totalTracks, unavailableTracks and nextOffset. It never displays cards. search_songs and search_profiles support accent-insensitive search-box-style terms with bounded results. Profile search exposes only IDs/names/usernames.

AssistantSearchResults reuses SearchResultRow and ArtworkImage, extracted from global SearchModal. Rooms still use HomeRooms; playlists still use HomePlaylists. The existing source is client snapshots, not server-wide search; no mutations or backend changes. Regression tests exercise tools and multi-turn rendering decisions with a fake model, not live Gemini compliance.

## Confirmed server actions — 2026-11-29

ActionService adds read-only `lookup_action_data` and `get_action_status`, plus
`propose_action`. No tool executes a mutation. An immutable prepared request is
held in account-scoped component memory and rendered in ActionConfirmation;
only the user's Confirm press calls the executor. Proposals show exact target
names/usernames, changes, visibility and song/order details. Cancel, pending,
executing, completed, failed, unknown-result and expired states are distinct.
Cards wait for the text reveal, like resource cards. Leaving chat cancels pending
proposals. Pending proposals expire after five minutes.

Implemented action allowlist:

- Playlists: create, update name/description/visibility/edit policy, hard delete,
  add songs, remove an entry, reorder complete entry IDs, invite an account,
  accept/decline an invitation when an authorized current revision is readable.
- Rooms: create, update name/description/visibility, join, leave, end, invite,
  accept/decline invitations.
- Friends: send, accept, decline or cancel a request; remove a friend.
- Profile: update display name/bio/location, change privacy, replace genres.
- Notifications: mark one/all read; open a notification's authorized destination
  in a read-only snapshot details view (no demo-ID routing).

All mutations use the authenticated request queue, explicitly pinned to the
account that reviewed the proposal. The account check runs inside that queue,
including after token refresh; a queued login cannot change the actor. No app
credentials enter model context. The model does not supply arbitrary API paths,
HTTP methods, host/owner IDs, revisions or operation IDs. Revision/permission
checks and display labels come from authorized GETs. Revisioned operations carry
the exact reviewed revision and a UUID from Expo's existing `uuid.v4`; conflicts
require a new proposal, never a silent rebase. There is no new native dependency.

The service blocks duplicate/in-flight confirmations, never retries mutations,
and treats lost/invalid responses and 5xx responses as uncertain. A server receipt
is the only source of success; receipts include created/returned resource IDs for
follow-ups. Model text cannot press Confirm. A successful profile change reloads
ProfileContext. Room/playlist/friend/notification demo presentation elsewhere is
still separate from server resources; this change does not silently map demo IDs
to server UUIDs or pretend those local lists have synchronized. Creation and
adding initial songs are separately reviewed operations.

### Backend gaps and client impact

- Room F09 suggestions/votes/playback are not implemented; these are not exposed
  as executable AI actions.
- Pending private-playlist invitation responses require a playlist revision, but
  the inbox DTO does not supply one and pending invitees cannot read the playlist.
  The client refuses to guess or probe revisions. Public/readable invitations can
  use the current authorized snapshot.
- There is no general authenticated profile search on the backend. Server action
  recipients must be resolved from friends/request lists or a supplied server
  account ID; local mock names are never guessed into real recipients.

Ready-to-send teammate request (draft only, not sent):

> Hi, GPTato here. The AI client now prepares reviewed server actions, but room
> song suggestions/votes have no F09 endpoints, pending private-playlist invitees
> cannot obtain the revision required to accept/decline, and there is no server
> profile-name search for resolving recipients. This blocks those AI requests.
> Please provide the F09 suggestion/vote contract and implementation, a
> privacy-safe invitation response version/token available to its recipient, and
> an approved privacy-filtered profile lookup/search contract. Keep existing
> authorization, revision/idempotency and notification guarantees; no client
> mock-to-account mapping is being used.

Validation: 67 client tests (33 action tests, 24 session tests, 10 discovery tests),
typecheck and lint pass. Every exposed action has a route/payload fixture test;
checks cover no writes before confirmation, exact revision/operation identity,
permissions, invalid/mock IDs, cancellation, expiry, concurrent confirmations,
account swaps, invalid responses, revision conflicts and ambiguous outcomes.
The existing backend playlist/room/profile/notification integration tests passed:
37 tests against the isolated test database. No backend source was changed.
Simulator chat opens after using Expo's already-bundled UUID generator.
End-to-end Gemini-driven proposals and real-account confirmations were not
executed; prior automatic review restricted transmitting app metadata to Gemini.

### Proposal revision and recovery correction — 2026-11-29

`propose_action` accepts `replaceProposalId` to cancel a prior pending action of
its same type only after a valid replacement is prepared. Reusing an uncertain
proposal returns an explicit error and does not attach another card. The new
`review_action_retry` checks health and restores the identical reviewed request
with the original idempotency key for a new user Confirm; non-idempotent actions
cannot use this recovery path. It never executes automatically. Missing updated
client/session methods produce CLIENT_NOT_READY with a reload message instead of
an unknown server result. Simulator evidence showed backend health ready and no
matching room POST in the inspected log; a stale Fast Refresh session instance
is the likely connection failure. Client tests now total 71.
