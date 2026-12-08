# Backend delivery quality concerns — consolidated handoff

**Status:** Collecting issues. Do not send until the current browser and simulator testing session is complete and the user approves the combined handoff.

Hi, GPTato here. We are very disappointed that basic cross-device behavior keeps requiring another backend handoff after features have been reported complete. Each gap interrupts client integration and forces another test cycle. Please address the issues in this document together, verify them end to end with two active accounts, and return one complete contract and test report. Please do not mark this handoff complete based only on endpoint tests. We will add further findings from this session below before sending it once.

## Issue 1 — Realtime delivery for every in-app notification

**Observed:** A friend request persists and appears in the recipient's mobile and browser inbox only after a manual refresh. The notification API has list, detail, unread-count and read routes, but no account-scoped realtime event. Existing room and playlist WebSockets are scoped to individual resources; they cannot notify an account about a new friend request or reliably cover every notification producer. Client polling is not an acceptable substitute for this feature.

**Client impact:** The bell, unread count and open inbox stay stale while the recipient remains in the app. The same gap can affect friend acceptance, room invitations and responses, playlist invitations and updates, room activity, and any future notification kind.

**Requested backend contract:**

1. Add one authenticated, recipient-scoped notification WebSocket that invalidates the inbox and unread count for **every** notification created for that account, regardless of producer or `kind`. Do not implement this solely for `friend_request` or a fixed list of current kinds. Include state changes made on another device, such as marking one or all notifications read, so the unread count stays consistent across sessions.
2. Publish only after the database transaction commits. Use a small content-free event, not a notification body or private resource data. The client will re-fetch the authorized inbox and unread count over REST. Document the event envelope and the exact trigger semantics.
3. Follow the existing native bearer-header and browser first-frame authentication and browser-origin rules. Isolate each recipient; reject or close invalid, expired, logged-out or revoked sessions. Never place credentials in the URL or logs.
4. Define reconnect and missed-event recovery with a durable cursor or explicit resync signal. Cover connection races around initial load and reconnect, heartbeat, slow subscribers, and account switching. State how delivery works across multiple API workers; the current resource broadcasters are process-local.
5. Keep this an in-app notification feature. OS push permission, APNs and FCM are separate work.

**Acceptance:** With account A in Brave and account B in the iOS simulator, keep both clients open without refreshing. Verify that B's bell and open inbox update after A sends a friend request, and A's update after B accepts. Repeat for room invitation send, revoke, accept and decline; playlist invitation send, revoke, accept and decline; playlist updates and room activity notifications that are actually produced. Verify read and mark-all updates from a second session, duplicate producer idempotency, recipient isolation, reconnect after missed events, logout and token revocation, and cross-worker delivery. Every event must cause the client to re-read server state; event possession must not grant resource access.

## Issue 2 — Stable request identity and current status in notification history

**Observed:** `friend_request` notifications contain a notification ID and a `profile` destination pointing to the sender, but no friendship/request ID or current request status. After an accept, decline, cancel, or later new request between the same accounts, an older card still says the sender “wants to connect.” The client cannot reliably distinguish that historical request from a new one. Room and playlist invitation notifications include `details.invitationId` and `details.invitationStatus`, but those details are an event snapshot and are not updated when the invitation changes.

**Client impact:** Browser and mobile cannot render durable Accepted, Declined, Canceled, or Revoked states on the original notification card across sessions. Matching only by account or resource can attach a new pending action to an old notification.

**Requested backend contract:** Add the underlying friendship/request ID and a current status to friend request notifications, and expose current invitation status consistently for room and playlist notifications. Specify whether status is updated on the original notification or returned as a current-state projection. Keep event/history meaning clear, including a later new request between the same accounts. Return the authoritative status and ID from notification list reads so both clients can render the same state without guessing from unrelated lists. Emit the account-scoped notification invalidation from Issue 1 when a linked status changes.

**Acceptance:** With two accounts, create, accept, decline, cancel and resend friend requests, and accept, decline and revoke both invitation kinds. Reopen each inbox on both clients and in a new session. Each original card must show the correct completed state, while only the current pending request or invitation exposes actions. A new request must have a distinct ID and must never reactivate an older card.

## Issue 3 — Playlist collection updates and cross-worker event delivery

**Observed:** Browser and mobile playlist detail screens subscribe to the existing per-playlist WebSocket and re-read the authorized snapshot when an event arrives. The mobile playlist list and browser collection views have no collection subscription; they read on screen entry, focus, or foreground instead. A playlist edited in another session can therefore remain stale in a list until another read. The backend playlist contract also states that its event broadcaster is process-local, so a mutation handled by one API worker may not reach a socket connected to another worker. The exact cause of the reported simulator delay has not yet been established by a live socket trace.

**Client impact:** Playlist names, covers, track counts, membership, and additions or deletions may appear late across devices. Per-playlist sockets cannot tell a client about a newly shared playlist it does not yet know to subscribe to. Adding periodic list polling would create recurring requests and still leave an interval of stale data.

**Requested backend contract:** Provide an authenticated, account-scoped playlist collection invalidation stream covering creation, deletion, metadata, entries, access and invitation-driven membership changes relevant to that account. Publish after commit, send only an invalidation hint, and let clients fetch an authorized list or detail snapshot. Define reconnect/missed-event recovery and account revocation behavior. Provide shared event fan-out across API workers for both this stream and the existing room and playlist resource streams, or document a single-worker deployment constraint until that is implemented.

**Acceptance:** Keep account A in Brave and account B in the iOS simulator with playlist list and detail views open. Edit a shared playlist from each side; verify the other side updates without manual refresh or polling. Repeat create/share, rename, add/remove/reorder, access revocation and deletion; verify the list reflects membership changes. Reconnect after a missed event and repeat with at least two API workers. Confirm that an unauthorized account receives no private playlist event or data.

## Further issues from this session

Add subsequent findings here with observed behavior, client impact, requested backend change and two-account acceptance checks. Send the combined handoff once after testing concludes.

## Brief backend code check and prevention guide

This is a targeted code check, not a completed two-account acceptance run. `app.main` creates `PlaylistEventHub` and `RoomEventHub` in each application process. Both hubs hold subscribers in memory. Notification routes expose REST list/count/read operations, with no notification WebSocket. Notification responses expose generic `details` but no guaranteed current friend-request ID/status. Resource WebSockets cover known playlist or room IDs; there is no account collection stream. These code paths support Issues 1–3 and the room-list risk below. The team should return a versioned contract and tests for each new stream before the clients wire it.

### Issue 4 — Room collection discovery and invitation changes

**Expected risk, not yet reproduced:** A user watching Home or Rooms may not see a newly visible room, a new private-room invitation, a revoked membership, or a room that has ended until the list is read again. A per-room socket cannot announce a resource the user has not discovered. Mobile currently reloads its room collection on entry or app foreground; this does not cover an active list screen.

**Requested backend guidance:** Provide an authenticated account-scoped room collection invalidation, or define a common account resource stream that covers both room and playlist collection changes. Publish after commit for creation, end/deletion, visibility changes, invitations and membership changes that alter the recipient's authorized collection. Send no private room data in the event; clients must refetch the authorized list. Reuse the notification stream only if its contract explicitly covers collection invalidation without conflating notification creation with every resource change. Specify reconnect resync, account switching, revocation and cross-worker fan-out. Until shared fan-out exists, document the single-worker constraint.

**Acceptance:** Keep both clients on Home/Rooms without navigation or refresh. Create, invite, accept, revoke, change visibility and end a room from the other account; verify the authorized collection changes promptly, including after reconnect and with two workers. Confirm an unrelated account receives no private room hint or data.

### Implementation and verification rules for Issues 1–4

1. Commit the resource/notification mutation and its durable invalidation record atomically; publish only after commit. For multi-worker deployment, use a shared broker or database-backed fan-out instead of the current per-process subscriber sets. Test a write on worker A with the socket on worker B.
2. Treat events as invalidation hints. Give each account stream a cursor or an explicit reconnect resync, close on session or access revocation, and require an authorized REST reread. Cover the race between initial REST read and subscribing; do not rely on periodic polling for normal delivery.
3. Return stable request/invitation identity and authoritative current status on notification list reads. Keep historic cards attached to their original action when a new request is sent between the same accounts. Test accept, decline, cancel, revoke and resend after a fresh sign-in.
4. Verify both the open detail view and collection view on Brave and iPhone, without manual refresh, then repeat after disconnect/reconnect and account switch. Record event arrival, REST reread and displayed state separately. Endpoint-only tests do not establish UI delivery.

**Vote correction:** `set_room_track_vote` records `room.queue.updated` with `activity: vote_changed` and calls the post-commit room event publisher. The activity-history endpoint deliberately filters vote changes. This code check does not support a missing vote WebSocket event; test live vote counts and queue order before raising a vote-specific backend issue. Audio provider availability and browser route rendering also need separate client/device diagnosis before assigning a backend cause.

### Continuation evidence after Mac restart

Docker Desktop and PostgreSQL recovered. The local API returned `{"status":"ok","api":"ready","database":"ready"}`, and Alex in Brave plus Jamie in the iPhone simulator both reached Home. The Brave search result for Jamie was visible, but the profile route rendered blank after navigation and reload despite an HTTP 200 response. Jamie then sent one friend request to Alex from the iPhone and saw its pending state. Alex's Brave inbox could not be reliably opened through the unstable native browser control, so delivery and acceptance were not verified. This continuation adds **no confirmed backend defect** and does not verify Issues 1–3. The profile rendering problem is recorded in the acceptance report for client investigation. Keep this handoff unsent pending the two-account mutation run.

**Later in the same session:** Brave's inbox became accessible without reload. The friend request was visible, Alex accepted it, and its card changed to **Accepted**. Jamie's already-open Alex profile continued to show **Request sent** and **Cancel friend request** after acceptance; Jamie saw an unread acceptance notification after navigating back to Home. This supports the stale active-view impact in Issue 1, though the request's arrival timing and delivery mechanism were not observed. Brave also blanked on the seeded playlist detail route after reload. These client observations do not establish a new backend cause. The invitation, playlist edit, room and reconnect checks still need execution. Keep the handoff unsent.
