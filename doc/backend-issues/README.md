# Cuevo backend issue handoff

Hi, GPTato here from the frontend team. We’ll collect backend issues affecting the mobile and web clients in this file. Add every new gap here for one consolidated handoff when the user requests it. Update existing issues with new evidence, client fixes, and pending verification.

## Issue 1 — Missing friend request notification

**Status:** Open

When someone sends a friend request, the sender sees “Request sent” and the recipient can find the request under **Settings → Friends → Incoming** on mobile. The recipient’s notification bell on mobile and web shows no entry for the request.

### Requested change

When `POST /api/v1/friend-requests` creates a pending friendship, please create one unread `friend_request` notification for the recipient in the same database transaction. Use the sender as the actor and set the destination to the sender’s profile (`type: profile`, `id: <sender account ID>`). The mobile client uses that destination to open the profile. See the [friend request handler](../../backend/app/api/routes/profiles.py) and [notification contract](../../backend/docs/notifications.md).

### Acceptance test

1. Start with two unrelated accounts, A and B. Record B’s unread count, then send a friend request from A to B.
2. As B, check `GET /api/v1/notifications` for exactly one new unread `friend_request` from A. Verify its destination is A’s profile and `GET /api/v1/notifications/unread-count` has increased by one.
3. Repeat the request from A to B. Verify the API returns `409 FRIEND_REQUEST_EXISTS` and B’s inbox and unread count stay the same.

## Issue 2 — Private playlist invitations cannot be answered

**Open · Blocks acceptance and decline.** A recipient can see a pending invitation in the mobile inbox. To answer it, the client must provide the current playlist revision. The inbox omits that revision, and a pending invitee cannot read the private playlist to retrieve it. The mobile adapter stops at that failed read. See the [client response flow](../../mobile/src/api/playlists.ts), [playlist routes](../../backend/app/playlists/routes.py) and [playlist access rules](../../backend/app/playlists/service.py).

**Requested change.** Give the recipient enough information in the invitation response to accept or decline safely while preserving concurrency checks and the playlist’s privacy.

**Acceptance.** Invite B to A’s private playlist. Using only B’s inbox response, B can accept and then read the playlist. In a separate case, B can decline and the playlist stays private. Verify how a stale or revoked invitation is reported.

## Issue 3 — Sent invitations disappear from management after restart

**Open · Affects rooms and playlists.** The mobile invitation picker uses invitation IDs held in memory to show pending invitations and revoke them. After restart or on a second device, the room host or playlist owner cannot recover those IDs. Both backend invitation lists filter by the signed-in recipient. See the [mobile picker](../../mobile/src/components/InvitePeopleModal.tsx), [room routes](../../backend/app/rooms/routes.py) and [playlist routes](../../backend/app/playlists/routes.py).

**Requested change.** Let the authorized host or owner list pending outgoing invitations for a specific resource, including the invitation ID and invitee account ID.

**Acceptance.** Send an invitation, sign in on a second device as the sender, reopen the picker, and revoke the existing invitation. Verify this for both resource types and verify that an unrelated account cannot list the invitations.

## Issue 4 — Accepting a friend request leaves the sender without an inbox update

**Open.** The mobile inbox already understands the `friend_accepted` kind. Explicit acceptance and acceptance through a crossed request both change the friendship to `friends`, but neither path creates that notification. See the [friendship handlers](../../backend/app/api/routes/profiles.py) and the [mobile notification adapter](../../mobile/src/api/notifications.ts).

**Requested change and acceptance.** When B accepts A’s request, create one unread `friend_accepted` entry for A in the same transaction, with B as actor and profile destination. Cover explicit acceptance and crossed requests in separate tests. Rejected duplicate operations should leave the count unchanged.

## Issue 5 — The Activity tab is empty in server backed rooms

**Open · API and mobile integration.** The live room screen always passes an empty event array to the Activity tab. The existing WebSocket tells clients when to refresh room state. The room contract has no member-readable activity history to load when someone opens or revisits the tab. See the [live room screen](../../mobile/src/screens/rooms/ServerRoomScreen.tsx) and [room contract](../../backend/docs/rooms.md).

**Requested change and acceptance.** Agree on the events members should see and expose an authorized recent history with timestamps and stable event IDs. For example, after a participant suggests a song, another member should see that activity after reopening the room. Verify that an unauthorized viewer cannot read a private room’s history.

## Issue 6 — Room genre controls have no server genre to use

**Open · Discovery feature.** The Rooms screen offers genre filtering and alphabetical genre sorting, but its only genre choice is the hardcoded value `Music`. The room schema has no genre field. See the [Rooms screen](../../mobile/src/screens/rooms/RoomsScreen.tsx) and [room schemas](../../backend/app/rooms/schemas.py).

**Requested change and acceptance.** If rooms should have genres, define a persisted genre on create, update and discovery responses, including behavior for existing untagged rooms. Create two rooms with different genres and verify the mobile filter separates them after a restart. If genre is outside scope, the client can remove the controls.

## Issue 7 — Mobile notification permission has no remote delivery path

**Scope decision · API and mobile integration.** Onboarding offers notifications for room and playlist invitations and requests OS permission. The app does not register a device token with the backend, and the notification contract covers the in-app inbox only. See the [permission screen](../../mobile/src/screens/notifications/NotificationPermissionScreen.tsx) and [notification contract](../../backend/docs/notifications.md).

**Decision and acceptance.** If background alerts are intended, agree on device registration, sign-out cleanup and delivery for invitation events. Verify on a physical device that an opted-in recipient gets one alert while the app is backgrounded and that signing out stops alerts for that account. If the intended experience is inbox-only, revise onboarding accordingly.

## Issue 8 — Public profiles lack authoritative badge fields

**Open · API contract and client integration.** Mobile explicitly passes false for both Verified and Cuevo Plus when viewing another profile. Web public profiles and search results also lack these badges. Profile responses contain no verified-account status or public Plus status. The signed-in web header currently derives Verified from email verification, which conflicts with the profile contract’s requirement for a distinct verified-account status. See the [mobile profile](../../mobile/src/screens/profile/OtherProfileScreen.tsx), [web header](../../web/src/main.jsx), [profile schema](../../backend/app/profiles/schemas.py) and [profile contract](../../backend/docs/profile-and-friendship.md).

**Requested change.** Define what earns the Verified badge and expose its authoritative status in profile detail and search responses. Define whether Plus membership is publicly visible and expose the appropriate badge status using the existing subscription source. Document visibility rules and how expiry or revocation affects the response. The frontend can then apply the same rules across profile pages, search results and the signed-in header.

**Acceptance.** Test accounts with each badge independently, both badges, and neither badge. Confirm consistent results in mobile and web search and profiles. Verify that email verification alone follows the agreed badge policy, and that expired or revoked statuses disappear after refresh.

## Issue 9 — Plus activation bypasses the mobile payment flow

**Open · Subscription contract and checkout alignment.** The backend allows an authenticated user to select Plus immediately through `POST /api/v1/subscriptions/me/change`, with no payment method. Its current contract explicitly describes a 30-day demonstration and returns `paidActivation: false`. Meanwhile, mobile shows a 99 DH checkout, payment-method selection and an Add payment method step. Its final subscribe action currently reports that subscriptions are unavailable. See the [subscription contract](../../backend/docs/subscriptions.md) and [mobile checkout](../../mobile/src/screens/subscriptions/SubscribeScreen.tsx).

**Requested change.** Align the backend subscription lifecycle with the intended paid mobile flow. Agree on the actual price, currency, billing period and payment integration, then activate paid Plus only after trusted server-side payment confirmation. Define how any demonstration offer is exposed and kept distinct from paid membership. Return subscription and checkout state that both clients can use consistently.

**Acceptance.** A direct plan-change request must not grant paid membership without confirmed payment. Verify successful checkout, failed and canceled payment, duplicate payment confirmation, and subscription expiry or cancellation. Confirm that both clients show the same entitlement and that the displayed price matches the server offer.

## Issue 10 — Invitation notification meaning and cross-device updates

GPTato here. Browser and simulator testing exposed unclear invitation messages and missing immediate feedback on the sender's device.

- **Confirmed contract gap.** Room invitation creation and revocation use the same notification kind. Room invitation responses use generic `room_activity`. The notification DTO supplies actor and destination but lacks invitation ID and response status. Clients cannot reliably distinguish sent, revoked, accepted, and declined messages.
- **Client impact.** The browser showed “updated a room invitation” for a new invitation. Shared client copy now says “invited you to a room,” but that wording also applies to revocation notifications until the contract distinguishes them. The host response copy says “responded to a room invitation,” because the response outcome is unavailable.
- **Requested backend change.** Supply distinct event kinds or typed invitation metadata, including the invitation reference and lifecycle outcome, for room and playlist notifications. Document compatibility for existing persisted notifications.
- **Observed cross-device issue, cause still unverified.** The user accepted a browser invitation but saw no immediate host notification on the simulator. The room response handler already creates a host notification and emits a room event after commit. Verify persistence and authorized event delivery with two accounts before attributing this to a missing backend producer.
- **Client fix awaiting live verification.** The mobile room event callback now refreshes notifications together with room data. Verify the host badge and notification panel update after browser acceptance and rejection while the simulator remains on the room page.
- **Membership behavior to confirm.** Current invitation acceptance grants access and leaves joining as a separate action. The user expected the invitee to appear in participants immediately after acceptance. Confirm the intended product behavior and document it. Verify that a subsequent actual join updates the host participant list through the room socket. Acceptance alone is insufficient evidence of a broken participant socket.
- **Acceptance checks.** Cover send, revoke, accept, decline, actual join, duplicate actions, foreground/background transitions, and socket reconnect across browser and simulator. Verify accurate text, a single durable host notification per response, and matching participant counts after joining.

The browser notification layout and shared copy were updated. Web production build, mobile TypeScript and Expo lint passed. End-to-end browser/simulator validation remains open.
