# AI assistant: implementation and learning guide

Reviewed on 2026-11-29 against local `main`, including the uncommitted working tree on `feature/ai-assistant`. This is the current-state guide; [AI_ASSISTANT.md](AI_ASSISTANT.md) and [LEARNING_NOTES.md](LEARNING_NOTES.md) preserve the chronological experiments. Where they differ, use the implementation and this guide. GPTato is the frontend assistant working on this codebase; the product UI brands the feature as Cuevo AI.

## 1. What the feature does

The assistant supports conversation, room/playlist/song/profile discovery, selected resource cards, playlist track questions, and reviewed actions on authenticated server resources. A model may prepare an action; only the user's native Confirm button can execute it. Opening a discovery card does not join a room, play music, or send a friendship request.

Discovery is a mixture of local demo snapshots and authorized cached server rooms. Server actions use real server IDs and authenticated API reads. These are distinct data sources, and a demo ID cannot be converted into a server ID by matching names.

## 2. Code map and suggested reading order

Paths below are relative to `mobile/`.

| Read | File | Responsibility and learning concepts |
| --- | --- | --- |
| 1 | `src/features/assistant/assistant.ts` | Protocol types, system instructions, dependency injection, async function calling, bounded loops, cancellation, transactional history, Gemini REST transport |
| 2 | `src/features/assistant/roomTool.ts` | Room snapshot search, validated arguments, filtering and bounded results |
| 3 | `src/features/assistant/playlistTool.ts` | Playlist snapshot search, genre filtering and track-count ordering |
| 4 | `src/features/assistant/resourceTools.ts` | Song/profile search, accent-insensitive matching, paginated playlist details, explicit card selection and deduplication |
| 5 | `src/features/assistant/AssistantScreen.tsx` | React orchestration: messages, draft, refs, snapshot getters, tools, cancellation, rendering, confirmations and receipts |
| 6 | `src/app/(main)/assistant.tsx` | Router entry and account-keyed component lifetime |
| 7 | `src/features/assistant/actionService.ts` | Action allowlist, validation, authorized reads, immutable prepared requests, state machine, revisions and idempotency |
| 8 | `src/features/assistant/ActionConfirmation.tsx` | Review UI, Confirm/Cancel, pending and terminal outcomes |
| 9 | `src/features/assistant/ActionResourceDetails.tsx` | Read-only server destination details for notification actions |
| 10 | `src/api/session.ts`, `src/state/AuthContext.tsx` | Serialized authenticated requests and account-pinned execution |
| 11 | `src/api/serverRooms.ts`, `src/state/ServerRoomsContext.tsx` | Runtime DTO validation, revision ordering, server room cache and foreground refresh |
| 12 | `src/screens/rooms/ServerRoomScreen.tsx`, `src/screens/rooms/RoomScreen.tsx` | UUID-based server routing and fresh authorization when opening a real room |
| 13 | `src/features/assistant/AssistantSearchResults.tsx`, `src/screens/home/components/SearchResultRow.tsx` | Shared song/profile rows and existing detail navigation |
| 14 | `src/screens/home/components/HomeRooms.tsx`, `HomePlaylists.tsx`, `src/screens/playlists/components/PlaylistCard.tsx` | Reuse Home cards with explicitly ordered assistant resource IDs |
| 15 | `src/features/assistant/TypewriterReply.tsx` | Timer cleanup, Unicode code points, accessibility and reduced motion |
| 16 | `src/features/assistant/AssistantOrb.tsx` | Video lifecycle, first-frame visibility, layering, theme-aware blend/fade and decorative accessibility |
| 17 | `src/app/(main)/_layout.tsx`, `src/app/_layout.tsx`, `src/components/navigation/MainHeader.tsx`, `src/screens/home/components/HomeHeader.tsx` | Route registration, provider wiring, hidden bottom controls, Home exit and shared header |
| 18 | `src/screens/home/HomeScreen.tsx`, `src/screens/home/components/SearchModal.tsx` | Home/server-room integration and extraction of reusable global search presentation |

## 3. Follow one message through the system

1. `AssistantScreen.submit` trims the draft, blocks duplicate/in-flight work, checks local connection configuration and the conversation budget, then creates an AbortController.
2. It creates tool instances with getters for current authorized data. Getters avoid freezing an old React render's room/playlist snapshot into a long-lived tool.
3. `runTurn` copies committed history and appends the user message. It sends contents, system instructions and function declarations to the injected `Generate` function.
4. Gemini returns text, function calls, or both. The engine preserves original model parts, thought signatures and function-call IDs rather than reconstructing only visible text.
5. Each requested function is looked up in the supplied allowlist. Unknown functions return an error. Tool exceptions become error results rather than fabricated success.
6. Function responses enter the next model request. The loop repeats until a final textual answer or a limit/error.
7. Only a successful turn replaces conversation history. A failed send restores the draft and cancels proposals prepared by that turn. Route blur aborts pending work and cancels pending proposals.
8. Structured `show_cards` results select native cards; prose is never parsed as resource IDs. The newest reply reveals its text before displaying cards/proposals.

**Concept: dependency injection.** `runTurn` receives `generate` and `tools` as arguments. Tests can use a fake model and controlled snapshots without network requests or model quota.

**Concept: transactional history.** Building a temporary conversation avoids committing a half-finished tool exchange. This does not roll back server mutations; mutation execution is a separate confirmed workflow.

**Concept: state versus refs.** State renders draft/messages/loading. Refs immediately guard overlapping requests and hold model history/current snapshots without requiring a render for each update.

Current bounds: 1–2000 input characters; at most five model requests and eight tool calls per turn; 30-second timeout per model request; 2048 requested output tokens. The screen refuses another turn when history already has at least 80 content entries. These are client limits, not server rate limits or a precise token budget.

## 4. Retrieval is separate from presentation

| Tool | Reads or prepares | Displays cards automatically? |
| --- | --- | --- |
| `search_rooms` | Accessible local rooms plus cached readable active server rooms | No |
| `search_playlists` | Accessible client playlist snapshot | No |
| `search_songs`, `search_profiles` | Client song catalog and mock profile display metadata | No |
| `get_playlist_details` | Accessible client playlist and actual known song metadata; offset/limit pagination | No |
| `show_cards` | Validates selected IDs against the currently available snapshot | Yes, selected IDs only |
| `lookup_action_data` | Authenticated server lists/details, friends, invitations, notifications and profiles by known ID | No |
| `propose_action` | Prepares an exact request for native review | A confirmation proposal, never execution |
| `get_action_status` | Local proposal state | No |
| `review_action_retry` | Health check and re-review of an uncertain idempotent request | Confirmation still required |

A request for one recommendation should select one ID. Informational follow-ups should read history/details without calling `show_cards`. Discovery suppresses previously shown IDs; explicit selection or redisplay may reuse them. Playlist details return counts for missing metadata and a next offset, so the assistant should not invent unavailable songs.

## 5. Confirmed action workflow

`lookup_action_data → propose_action → native review → Confirm → authenticated request → validated receipt`.

`ActionService` owns an explicit allowlist of arguments and API routes. The model cannot choose arbitrary hosts, HTTP methods, paths, owner IDs, revisions or operation IDs. Preparation fetches authorized server state, validates UUIDs, checks permissions and captures the reviewed target/body/revision. Conflicts require another review; they are not silently rebased.

| Area | Supported prepared operations |
| --- | --- |
| Playlists | Create, update metadata/privacy/edit policy, permanently delete, add songs, remove entry, reorder full entry IDs, invite, respond to invitation when required revision is readable |
| Rooms | Create, update, join, leave, end, invite, respond to invitation |
| Friends | Send/accept/decline/cancel request, remove friend |
| Profile | Update name/bio/location, privacy, replace preferred genres |
| Notifications | Mark one/all read, open authorized destination details |

**State machine.** `pending` may become `executing`, `cancelled` or `expired`; execution yields `succeeded`, `failed` or `uncertain`. Pending proposals expire after five minutes. Preparation limits pending proposals to five. Duplicate confirmations are blocked.

**Optimistic concurrency.** `expectedRevision` means “apply this change only to the version I reviewed.” A revision conflict protects against changing a resource that another user has already updated.

**Idempotency.** An operation UUID identifies a reviewed revisioned operation. Explicit recovery for eligible uncertain actions retains the same operation ID and exact request, checks health and requires another Confirm. It does not automatically retry a mutation. An uncertain result means the request may have succeeded even though the client cannot prove it.

**Identity isolation.** The route remounts the screen by account ID. SessionManager checks the expected account inside its serialized queue, before and after session refresh. This protects a queued action from executing under a later login. Tokens remain inside the authenticated request layer.

**Receipts.** Only a validated server response is success evidence. Created/returned IDs support follow-up lookups/cards. Model text and chat messages cannot press Confirm. Successful profile actions refresh profile state; room snapshots are observed into the server cache. Playlist/friend/notification demo views still need client synchronization.

## 6. Real room integration

`parseServerRoom` validates UUIDs, visibility/status, positive numeric-string revisions, participant counts, roles and boolean permissions. `mergeServerRoom` compares revisions with BigInt so a stale snapshot cannot overwrite a newer room.

`ServerRoomsProvider` loads paginated rooms, refreshes on foreground and observes room snapshots from action responses. A version guard prevents an older list request from overwriting observations received while it was in flight. Loading is bounded to 20 pages of 50; it is a cache, not unlimited server search or continuous realtime subscription.

Real room cards route to `ServerRoomScreen`, which fetches the authorized room again, rejects mismatched IDs, removes unavailable cached rooms and optionally resolves the host profile. It displays real room metadata without attaching the demo queue. Local room cards keep their existing behavior.

## 7. Native presentation concepts

- Expo Router mounts the assistant inside the shared main layout. The shared top header remains visible, while bottom navigation/actions hide on the assistant route. The header Home action exits chat.
- KeyboardAvoidingView, measured content offset and safe-area insets keep the composer usable under the keyboard and device cutouts.
- TypewriterReply animates already-received text; it is not network streaming. Array.from preserves Unicode code points, timers stop on blur, long replies reveal in chunks, and reduced motion reveals the full answer immediately. Accessibility receives the full text.
- AssistantOrb uses the existing expo-video dependency and `orb.mp4`. It loops muted, pauses off-screen/in the background, hides until its first frame, and blends into light/dark backgrounds. The older untracked `orb.gif` is not the active video source.
- Home cards and shared search rows prevent a separate assistant-only design system. IDs are re-resolved against current display state.

Adjacent branch changes also include abbreviated header names and forced Verified/Plus header badges for preview. Those badges are presentation overrides, not authoritative account entitlements. The modified Plus illustration is separate visual work and should be reviewed deliberately before inclusion in a merge.

## 8. Configuration and present limitations

The current transport calls Gemini directly using `EXPO_PUBLIC_GEMINI_API_KEY` from ignored local environment configuration; its default model string is `gemini-3.5-flash-lite`. This describes code configuration, not a fresh verification of provider availability. Expo public configuration is embedded in the app bundle, so this remains a local-demo transport. No secret value is recorded here.

Model context includes selected app metadata and authorized tool summaries. App access/refresh tokens are not model inputs. A production backend gateway needs an explicit data policy, server-owned provider credentials, authentication, quotas and timeouts. Prompt instructions guide behavior; application validation and server authorization enforce permissions.

Conversation/proposals are in component memory, with no persistent chat store. The history-limit error currently asks for a new chat, but the final UI removed the earlier fresh-chat control; a clear reset path is frontend follow-up work. Real playlist, friend and notification changes can leave demo views stale. Neither issue proves a missing backend endpoint.

## 9. Backend needs ranked by necessity

**Accepted school-demo scope:** the user approved proceeding without these backend additions. They are deferred capability/production needs, not blockers for this demo merge. Use a temporary provider key and revoke it after the presentation; unsupported operations remain unavailable. Existing confirmation, identity and validation protections stay in place.

Scores are engineering priorities for the stated capability, not probabilities, completion percentages, measured incident rates, or values that should sum to 100. 100 means required before the stated release/capability can be considered ready.

| Necessity | Need and evidence | Client impact / requested outcome | Scope |
| --- | --- | --- | --- |
| 100% before distribution | Server-owned AI transport; client currently reads a public Gemini key in AssistantScreen | Replace bundled provider credentials with an authenticated gateway, defined context policy, quotas/rate limits, timeouts and safe errors; preserve reviewed actions | New backend capability plus frontend transport integration |
| 95% for private invitation responses | PlaylistInvitationRespond requires expectedRevision; invitation inbox DTO omits it; pending invitees may lack playlist read access (`backend/app/playlists/schemas.py`, invitation routes, client prepare guard) | Supply a recipient-authorized response token/version or equivalent contract so accept/decline does not require reading private playlist contents | Confirmed contract gap |
| 85% for finding action recipients by name | Profiles routes offer known-ID lookup and friendship lists, not general authenticated profile-name search | Provide privacy-filtered, bounded/paginated profile search with stable IDs and enough permitted metadata to disambiguate people | Missing discovery capability; known-ID/friend-list actions already work |
| 80% for room music operations | `backend/docs/rooms.md` explicitly excludes F09 suggestions/votes, queue ranking and playback | Define and implement suggestion/vote/queue/playback contracts, authorization, revisions, duplicate handling and authoritative state/events | Missing room capability; metadata/membership actions already work |
| 60% for resilient action recovery | Client keeps receipts/proposals only in memory and supports same-key recovery only for eligible operations | Agree whether operation-status/receipt lookup and retention guarantees are needed across restart; document existing idempotency behavior before adding endpoints | Hardening request, not a proven existing server defect |

Do not count demo synchronization as a backend blocker: playlist/friend/notification APIs already exist. Replacing local data sources, applying receipts, invalidating/refetching views and consuming existing events are frontend integration work. Likewise, stale Fast Refresh session methods are a client reload issue, not evidence that room creation is broken on the server.

### Ready-to-send teammate request — draft only

> Hi, GPTato here. The AI frontend can discover resources and prepare authenticated actions for native confirmation. Before distribution we need server-owned Gemini credentials behind an authenticated, quota-controlled gateway with a clear context-data policy. Private playlist invitation responses are blocked because the recipient cannot obtain the required revision; please provide a recipient-safe response version/token. Recipient lookup by name also needs a privacy-filtered profile search contract, and room suggestions/votes/queue/playback need the F09 API contract and implementation. Please also confirm idempotency retention and whether operation-status lookup is available for uncertain results. These gaps limit the corresponding AI flows; existing room and playlist actions should retain their current authorization, revisions and operation identities.

## 10. Learning-session plan

1. **Engine and promises:** trace one fake-model test through runTurn; draw the request/function-response loop. Exercise: explain why failed turns should not replace history.
2. **Tools and contracts:** read roomTool, playlistTool and resourceTools. Exercise: trace a single playlist recommendation followed by “which songs?” without redisplaying its card.
3. **React Native orchestration:** inspect AssistantScreen state/refs and account-keyed route. Exercise: explain what happens when navigating Home during a request.
4. **Safe actions:** trace create_room from lookup to proposal to Confirm to receipt. Exercise: compare revision conflict, definite failure and uncertain outcome.
5. **Authentication and races:** read requestForAccount and queue checks. Exercise: explain why checking account identity only before enqueueing is insufficient.
6. **Server data and navigation:** trace a created UUID into room cache, HomeRooms and ServerRoomScreen. Exercise: explain why a cached card still needs fresh authorization on open.
7. **Presentation and accessibility:** read TypewriterReply/AssistantOrb and shared rows. Exercise: distinguish text reveal from streaming and explain timer/player cleanup.
8. **Testing and merge review:** inspect tests, identify mocked boundaries, list what requires a real account/device/provider run, then review adjacent visual changes.

## 11. Verification and merge boundary

Relevant regression suites are `mobile/tests/assistant.test.cjs`, `assistant-actions.test.cjs`, `session.test.cjs` and `server-rooms.test.cjs`. They cover fake-model tool flow, discovery/card rules, reviewed action requests, failures/recovery, account isolation and server-room validation/revision handling. They cannot establish live Gemini behavior, native rendering, backend authorization correctness or full end-to-end success.

Run from mobile: `npm run typecheck`, `npm run lint`, and `node --test tests/*.test.cjs` (use the installed package runner; Bun was unavailable in this review environment). Fresh verification on 2026-11-29: typecheck passed, lint passed, and all 74 tests passed (0 failures). No live provider calls, native-device checks or backend tests were run in this documentation review.

At review start local main was an ancestor of this branch with two feature commits ahead and no main-only commits. Many feature files and assets were modified/untracked; these must be reviewed and committed before a merge can include them. Remote freshness was not checked. No merge, push or backend-file edit is part of this documentation step.
