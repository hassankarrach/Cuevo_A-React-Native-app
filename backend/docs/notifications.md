# In-app notification API

The authenticated `/api/v1/notifications` API stores durable in-app notifications for one recipient account. It is not a native notification or push service: OS permission prompts, device-token registration and push-provider delivery are not implemented. The mobile app can translate `kind` identifiers to localized presentation; it must not parse a server message string.

All endpoints require the F02 `Authorization: Bearer` access token. The recipient account comes only from the authenticated principal. Notification IDs are not authorization credentials; reads and updates are always filtered by the recipient. A cross-account or missing notification uses the same privacy-safe `404 NOT_FOUND`.

## Routes

| Method and path | Behavior |
| --- | --- |
| `GET /api/v1/notifications?status=all&limit=20&cursor=...` | List notifications; `status` is `all`, `unread`, or `read` |
| `GET /api/v1/notifications/{notificationId}` | Read one notification owned by the caller |
| `GET /api/v1/notifications/unread-count` | Return the caller's unread count |
| `PATCH /api/v1/notifications/{notificationId}/read` | Mark one notification read; idempotent |
| `PATCH /api/v1/notifications/read` | Mark all caller-owned unread notifications read |
| `WS /api/v1/realtime/events` | Account-scoped invalidations for inbox and room/playlist collections |

Page size is 1–50, defaults to 20, and uses a keyset cursor ordered by `createdAt` descending and ID descending. Cursors are bound to the selected status and invalid cursors return `422 INVALID_CURSOR`. New notifications created ahead of a cursor do not move the cursor boundary. Concurrent read state changes can naturally move an item between `unread`, `read`, and `all` views. The response shape is `{ "items": [], "nextCursor": null }`.

## DTO

```json
{
  "id": "c1b2a3d4-e5f6-4789-8012-3456789abcde",
  "kind": "friend_request",
  "actor": {
    "accountId": "b1c2d3e4-f5a6-4789-8012-3456789abcde",
    "displayName": "Alex Example",
    "username": "alex_example"
  },
  "destination": {
    "type": "profile",
    "id": "b1c2d3e4-f5a6-4789-8012-3456789abcde"
  },
  "action": {
    "type": "friend_request",
    "id": "a1b2c3d4-e5f6-4789-8012-3456789abcde",
    "status": "pending"
  },
  "details": { "friendRequestId": "a1b2c3d4-e5f6-4789-8012-3456789abcde", "friendRequestStatus": "pending" },
  "createdAt": "2026-11-27T14:00:00Z",
  "readAt": null
}
```

`kind` is a validated lowercase identifier, not a closed enum; consumers must gracefully handle unknown future kinds. Initial planned kinds include `friend_request`, `friend_accepted`, `room_invitation`, `playlist_invitation`, `playlist_updated`, and `room_activity`. Producers for friendship and room events are implemented with those resource features. Playlist invitation and invitation-state producers are implemented with F07.

The optional `details` object carries only typed, non-secret producer metadata.
`action` is the current-state projection for an actionable history card. Friend
request actions carry the original friendship/request row ID and one of
`pending`, `accepted`, `declined`, or `canceled`. Invitation actions carry the
original invitation ID and its current `pending`, `accepted`, `declined`, or
`revoked` state. The projection is read from the underlying row; `details`
repeats the ID and current status for compatibility. A missing invitation row
projects as `revoked`. A deleted friendship row uses status preserved on its
original notification. A later friend request has a new ID and does not change
an older card. Clients should render actions only while status is `pending`;
the mutation endpoint remains authoritative.

Notifications are durable inbox records only. The backend does not request
OS notification permission, register device tokens, or send push messages.
The client may request OS permission independently, but it should not imply
that a notification was pushed.

Actor summaries include only the account ID, display name and username that the current profile contract makes visible to profile viewers. They exclude bio, location, genres, email, and arbitrary producer text. If the actor account or profile is gone, `actor` is `null`.

Destinations contain only a typed opaque reference, never a resource title, message, invitation payload, or permission. Supported types are `profile`, `playlist`, and `room`. A deleted profile destination is returned as `null`. Playlist resources now exist; F07 creates invitation notifications only after the owner-authorized operation commits its domain changes. Room resources now exist; F08 creates notifications transactionally for invitation send/respond/revoke changes. Every resource endpoint/navigation action must recheck current authorization; possessing a notification or reference grants no access. Missing or inaccessible resources must retain their resource feature's privacy-safe behavior. Destination visibility is not rechecked by the notification read API.

Unread count:

```json
{ "unreadCount": 2 }
```

Mark-all response:

```json
{ "updatedCount": 2 }
```

`createdAt` and `readAt` are generated by PostgreSQL in UTC and serialized as RFC 3339 timestamps. Marking an already-read item returns its original `readAt`; marking all affects only unread rows and returns the number changed. An account deletion cascades its recipient notifications; deletion of an actor clears the actor reference.

## Producer contract

There is deliberately no public notification-create endpoint. Domain producers call `app.notifications.service.create_notification` inside their transaction and supply the authenticated/authorized recipient, a stable producer event UUID, a supported kind, an optional actor account, and an optional typed destination. They must not accept client-authored notification text or treat an arbitrary client destination ID as authorized.

Idempotency is scoped to `(recipientAccountId, producerEventId)`. Re-delivery with the same key and identical actor/kind/destination returns the original notification and does not change timestamps or read state. Reusing the key with different notification data raises `NotificationIdempotencyConflict`; producers should log only the event ID/correlation metadata, not payloads. Different recipients may receive notifications for the same source event.

Profile/friendship, playlist, and room features still own their specific producer calls and resource access rules. In particular, this contract does not implement invitation acceptance/rejection behavior or authorize navigation to a playlist or room. Notification API logs do not include bearer tokens or notification payloads.

## Account invalidation WebSocket

Connect to `WS /api/v1/realtime/events`. Native clients send the access token in
the `Authorization: Bearer` header. Browser clients must use an allowed exact
`Origin`, omit the authorization header, and send the existing first-frame
authentication envelope `{ "type": "auth", "accessToken": "..." }` within
five seconds. Tokens are never accepted in the URL. The account is fixed for
the connection; reconnect under a different account requires a fresh
authorized REST read.

The server sends `account.resync_required` when there is no cursor or the cursor
belongs to another account. The client reads its authorized inbox and unread
count, and refreshes the relevant collection, then stores the returned cursor.
Subsequent frames have this shape:

```json
{ "type": "account.invalidated", "eventId": "<opaque-cursor>", "stream": "notifications", "cursor": "<opaque-cursor>" }
```

`stream` is `notifications`, `playlists`, or `rooms`. Frames contain no
notification text, actor, room, playlist, or membership data. `eventId` and
`cursor` are identical account-bound authenticated opaque cursors. Reconnect
with `?after=<cursor>` to replay committed invalidations in order. PostgreSQL
LISTEN is registered before the current cursor is read, so a racing mutation
is either in replay or queued for delivery. Backlogs over 500 events produce
`account.resync_required` with a current cursor. Heartbeats arrive every 25
seconds; a send blocked for 10 seconds closes with 1013. Expired or revoked
sessions close with 4401 at the next heartbeat. Event possession grants no
resource access; clients always re-read authorized REST state.

Every notification insert and read-state change, friendship transition, and
invitation state change writes a durable account event in the same transaction.
Playlist collection events cover creation, deletion, metadata and entry edits,
visibility, invitations, and membership changes. Room collection events cover
creation, end, visibility, invitations, and membership. Public collection
changes invalidate all accounts because the resource may be visible to all;
the event remains content-free. Per-account cursors are serialized in the
transaction. Event rows are retained for replay; PostgreSQL NOTIFY wakes workers
after commit and the durable rows are the recovery source.

## Shared resource WebSockets

The existing playlist and room resource WebSockets remain revisioned. Database
triggers send committed event IDs through PostgreSQL NOTIFY to every API worker.
Each worker reloads the durable event row and checks both session validity and
current resource access before delivery. A worker reconnect replays revisions
from each active local subscription; a gap results in the existing resync
signal. Bounded slow-subscriber queues close on overflow. All workers must use
the same PostgreSQL database and have migration `0018_account_realtime`
applied; these streams no longer depend on a single API worker.
