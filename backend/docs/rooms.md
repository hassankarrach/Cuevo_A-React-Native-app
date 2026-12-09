# Room lifecycle and access contract

The authenticated `/api/v1/rooms` API implements the room/event lifecycle for Music Track Vote. Queue suggestions and voting are implemented separately in the [voting contract](./voting.md); host playback remains F10. Visibility (`public`/`private`) and vote eligibility (`everyone`/`invitees`) are distinct server fields; public/everyone is the default. Optional room genres use the catalog's curated genre names; existing and new untagged rooms remain `genre: null`. `invitees` voting is represented but cannot currently be selected because no room-policy license entitlement has been implemented. Location/time eligibility remains deferred under D-06. Profile city text and BLE proximity are not GPS evidence.

All routes require an F02 bearer access token. IDs are opaque UUIDs. A host is derived from the authenticated account and cannot be supplied in a request. Room state and membership changes are stored transactionally. Private rooms that a viewer cannot access use the same `404 NOT_FOUND` behavior as a missing room; they do not appear in that viewer's search, participant lists or counts.

## Agreed behavior

- Public active rooms are discoverable and searchable by name. Any authenticated account may read and preview a public room. Joining is required before suggesting or voting; `voteEligibility: "everyone"` makes every joined participant eligible without an invitation.
- Room genre is optional and must match a genre in the static song catalog, case-insensitively; responses use the catalog's canonical spelling. Listing supports an exact genre filter. No genre is inferred for existing rooms.
- Private rooms are accessible only to the host and accounts with an accepted invitation. Accepting an invitation to an active room atomically adds the invitee as a participant in both public and private rooms. A public invitee who had already joined remains one participant. Declining creates no membership. Only the host can send/revoke an invitation; any existing account may be invited.
- A public visitor has the `visitor` role and is not included in participant counts. Counts include accepted participants (the host is one). Public room participant summaries include opaque account ID, role and join time. Private participants and counts are returned only to an authorized viewer.
- The host is an implicit participant and cannot leave; only the host can end the room. Ended is terminal. Ended rooms leave discovery, reject writes and remain readable to the host and existing participants/invitees.
- Hosts may assign one opaque UUID discovery identifier to an active room, rotate it, or revoke it. Rotation/revocation invalidate the previous value; room end revokes the active mapping in the same transaction. The identifier is an application UUID, not a Bluetooth address, personal information, or account token.
- Authenticated discovery lookup is rate-limited to 30 requests per account and 120 per client IP per fixed minute. It returns only the room ID, name, description, visibility, and active status after the normal room access check. Unknown, revoked, ended, and inaccessible identifiers all return `404 NOT_FOUND`. Discovery never joins a room, creates an invitation, or grants voting permission.
- An accepted invitation grants private-room access; accepting while the room is active also creates participant membership. The six-symbol join code is an additional check only for explicit code redemption; it never grants private access to a non-invitee. Public visitors may redeem a code to join, though they can also use the public Join endpoint without a code.
- Codes use the alphabet `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`, are six cryptographically random characters, are stored only as an HMAC digest using the configured auth secret, expire after 24 hours, and are returned only when issued or rotated by the host. Rotation replaces the previous code; host revocation disables it immediately. Repeated redemption while active is safe and does not create duplicate membership. Invalid, expired, revoked and private non-invitee redemption responses are indistinguishable `404`s. Failures are throttled at five per account and IP per fixed 15-minute window; further failures return `429 RATE_LIMITED`.

## Routes

| Method and path | Behavior |
| --- | --- |
| `POST /api/v1/rooms` | Create; `name`, optional `description`, `visibility` (default `public`), `voteEligibility` (default `everyone`), `operationId` |
| `GET /api/v1/rooms/genres` | Return the deduplicated curated genres from the static song catalog |
| `GET /api/v1/rooms?q=...&genre=...&limit=20&cursor=...` | Search/list active rooms visible to the caller; optional exact genre filter and keyset cursor ordered by opaque ID |
| `GET /api/v1/rooms/{roomId}` | Authorized room detail, roster, count, viewer role and capabilities |
| `GET /api/v1/rooms/{roomId}/activity?beforeRevision=...&limit=20` | Authorized recent room activity, newest first, with revision cursor |
| `PATCH /api/v1/rooms/{roomId}` | Host update with `expectedRevision` and `operationId`; fields `name`, `description`, `genre`, `visibility`, `voteEligibility` |
| `POST /api/v1/rooms/{roomId}/join` | Join public room or accepted-invitation private room |
| `POST /api/v1/rooms/{roomId}/leave` | Remove the caller's membership; host cannot leave |
| `GET /api/v1/rooms/{roomId}/participants` | Same privacy-filtered roster/count as room detail |
| `POST /api/v1/rooms/{roomId}/end` | Host-only terminal transition |
| `POST /api/v1/rooms/{roomId}/invitations` | Host invites an existing account by `inviteeAccountId` |
| `GET /api/v1/rooms/invitations` | Caller-owned pending invitation inbox |
| `GET /api/v1/rooms/{roomId}/invitations` | Host-only pending outgoing invitation list for restart/device recovery |
| `POST /api/v1/rooms/invitations/{invitationId}/respond` | Invitee accepts and joins an active room, or declines without joining |
| `DELETE /api/v1/rooms/{roomId}/invitations/{invitationId}` | Host revokes pending/accepted invitation and any membership |
| `POST /api/v1/rooms/{roomId}/join-code` | Host rotates/creates code; the response includes code and expiry once |
| `DELETE /api/v1/rooms/{roomId}/join-code` | Host revokes current code |
| `POST /api/v1/rooms/join-by-code` | Redeem `{ "code": "..." }`; joins a public room or an accepted-invitation private room |
| `POST /api/v1/rooms/{roomId}/discovery` | Host assigns an opaque UUID; repeating assignment returns the existing active identifier |
| `POST /api/v1/rooms/{roomId}/discovery/rotate` | Host rotates the identifier, invalidating the previous value |
| `DELETE /api/v1/rooms/{roomId}/discovery` | Host revokes the identifier; safe to repeat |
| `GET /api/v1/rooms/discovery/{identifier}` | Authenticated, rate-limited lookup; returns only authorized active-room metadata |
| `WS /api/v1/rooms/{roomId}/events?afterRevision=...` | Authorized room invalidations; reconnect with a snapshot on a revision gap |

Search `limit` is 1–50, defaults to 20. Cursors are bound to the normalized search query and genre; malformed or mismatched cursors return `422 INVALID_CURSOR`. Search includes active public rooms plus private rooms for their host/accepted invitees. Private resources are filtered before pagination. The genre filter is exact and case-insensitive; a value outside `GET /api/v1/rooms/genres` returns `422 INVALID_ROOM_GENRE`. Fetch the genre list route for valid choices.

Room creation and updates accept an optional catalog genre:

```json
{
  "name": "Friday listening room",
  "genre": "Jazz",
  "operationId": "c1b2a3d4-e5f6-4789-8012-3456789abcde"
}
```

The response includes `"genre": "Jazz"`; omitting genre or explicitly clearing it with an empty string returns it to `null`. Legacy rooms remain untagged. Discovery lookup includes the same genre field.

Creation example (the creator becomes host; no host ID is accepted):

```http
POST /api/v1/rooms
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "name": "Friday listening room",
  "description": "Open listening session",
  "operationId": "c1b2a3d4-e5f6-4789-8012-3456789abcde"
}
```

The response includes an opaque server-generated `id`, `revision`, host ID, visibility, vote eligibility, participant count, `viewerRole`, and viewer-specific `permissions`. A signed-in public visitor can read and preview an active public/everyone room and has `canJoin: true`, while `canVote` remains false until they join. Joining makes `canVote` true for eligible rooms; leaving makes it false again. Host `canVote` remains true. `canLeave` is only true for a non-host participant; `canManage` and `canInvite` are host-only. A create `operationId` is idempotent for the same host and request fingerprint; using it for different input returns `409 IDEMPOTENCY_CONFLICT`.

The host-only outgoing invitation list returns pending invitation IDs and
invitee account IDs. It rechecks active-room read access and host ownership;
pending invitees and unrelated viewers cannot use it to enumerate invitees.
Ended rooms cannot be managed and return `409 ROOM_ENDED`.

Join and leave requests include `expectedRevision` and a fresh `operationId`. Stale mutations return `409 REVISION_CONFLICT`. Updating a room to private removes existing public-only memberships while retaining the host and accepted-invitee memberships. Invitee revocation removes private-room access immediately, including any membership.

Accepting a pending invitation returns the existing `RoomInvitationResponse` with
`roomId` and `status: "accepted"`. The invitee is already a participant when
the response succeeds; the client can immediately fetch
`GET /api/v1/rooms/{roomId}` for its `viewerRole`, permissions, roster and count.
There is no second Join request. An identical repeated response returns `200`
without incrementing the room revision or adding another membership. Decline
returns `status: "declined"` and does not create membership. An invitation
cannot be accepted after its room has ended (`409 ROOM_ENDED`); responding to
an invitation already in another terminal status returns
`409 INVITATION_NOT_PENDING`.

The exact code request is:

```http
POST /api/v1/rooms/join-by-code
Authorization: Bearer <access-token>
Content-Type: application/json

{ "code": "7KQ3WX" }
```

The code is a temporary join aid, not a private-room discovery or read credential. A private non-invitee cannot use a valid code to learn the room ID, name, count or activity. The response is the standard room DTO only after the access check succeeds. Never log the submitted code.

## Nearby-room discovery

The host receives an opaque UUID from assignment/rotation to configure the client-owned physical BLE broadcaster. The UUID is generated using Python's cryptographically secure UUIDv4 implementation and persisted with a unique constraint; one mapping row is retained per room. Repeated assignment returns the current active identifier, while rotation creates a new UUID and makes the old UUID unresolvable. Revocation retains the row as revoked; a later assignment generates a new identifier. The host can retrieve the current value again by repeating assignment. An active identifier does not expire automatically; it remains active until rotation, revocation or room end. Do not expose it in room snapshots or public room lists.

Lookup requires a valid bearer session and passes through ordinary room visibility rules. Public active rooms can be looked up by any authenticated account. Private rooms require the host or an accepted invitee (including an authorized participant); pending invitees and other accounts receive the same not-found error as unknown identifiers. The endpoint does not include roster, participant counts, permissions, join codes, invitations, queue or playback state. Account/IP limits are enforced using the existing database-backed rate-limit buckets. No radio heartbeat or availability claim is stored.

BLE advertisements are copyable and reception or signal strength does not prove physical presence. Discovery does not join rooms, invite accounts or authorize location-restricted voting. Frontend owns broadcaster tooling, scanning and device permissions. Backend integration tests are not hardware acceptance: the bonus remains unverified until the team demonstrates an actual broadcast, detection on a real phone, authenticated lookup and correct room result.

Assignment and rotation return:

```json
{
  "identifier": "<server-generated UUIDv4>",
  "roomId": "<room UUID>"
}
```

The placeholders above are not usable identifiers.

Lookup returns only:

```json
{
  "roomId": "<room UUID>",
  "name": "Friday listening room",
  "description": "Open listening session",
  "genre": "Jazz",
  "visibility": "public",
  "status": "active"
}
```

Assignment is `200 OK` and returns the current identifier on a repeated request; rotation is `200 OK` and revocation is `204 No Content`. An unauthorized host-management request uses `403 FORBIDDEN` for a readable room and `404 NOT_FOUND` when the caller cannot access the room. Lookup is `404 NOT_FOUND` for unknown, revoked, ended or inaccessible IDs and `429 RATE_LIMITED` when an account or IP window is exceeded (`Retry-After` is included). No discovery identifier is included in room list/detail DTOs.

## Invitations, notifications and realtime

`GET /api/v1/rooms/{roomId}/activity` returns a newest-first page of durable
room events to a viewer who currently has room read access. `limit` is 1–50
(default 20); `beforeRevision` is the revision cursor returned as
`nextCursor`. The history is an allowlist of room creation/change/end,
membership join/leave, invitation lifecycle, queue suggestion/removal, and
playback-state events. Vote changes are not included. Each event includes its
stable event ID, revision, UTC timestamp, type, actor account ID when retained,
and a bounded structured payload; it never includes invitation codes, tokens,
free-form notification text, or private profile fields. Private-room access
uses the same `404 NOT_FOUND` behavior as room reads.

Invitation create/revoke and response use the existing F06 notification producer within the room transaction; notification destinations are opaque `room` references and do not grant access. Every destination is authorized again by the room API. Invitation records are recipient-scoped for response, while only the host may revoke them. Accepting a pending invitation commits a `room.invitation.updated` event, followed by `room.member.joined` when a membership was newly created. Revoking an accepted invitation commits `room.invitation.updated`, followed by `room.member.left` when membership was removed. These events have consecutive room revisions and publish in order only after commit. The join/leave event payload is `{ "change": "participants" }` so subscribers refresh roster/count. If already a member, acceptance emits only the invitation update. Decline emits only the invitation update. An idempotent repeated response with no state change emits no event.

Room changes are stored as revisioned `room_events`. WebSocket delivery begins only after commit and emits no private invitation payload or viewer-specific capabilities. Subscriptions re-check the account session and current room authorization on event delivery and heartbeat. A room access revocation closes that subscriber; ending a room publishes to remaining authorized subscribers and closes subscriptions. WebSocket fan-out is process-local, as with playlists; a multi-worker deployment needs a shared broker before claiming cross-process delivery.

WebSocket connections use the shared browser/native authentication contract in the [auth lifecycle guide](./auth-lifecycle.md): native clients send the bearer access token in `Authorization`; allowlisted browser clients send the same token in the first text frame after opening, before any room data is sent. Browser `Origin` must match `WEBSOCKET_ALLOWED_ORIGINS`; tokens are never put in the URL. Reconnect with the last observed `afterRevision`; when the server reports `room.resync_required`, fetch the current authorized room snapshot before resuming. Authorization and session revocation apply equally to both transports.

## Development fixture

Run the existing guarded `python -m app.dev_seed` command from `backend/`. It creates one public room hosted by Alex Demo and one private room hosted by Jamie Demo with Alex as an accepted invitee. Stable IDs and seed markers make each sample create-if-absent: reruns skip existing resources, preserving edits, and do not delete unrelated data. Seeding runs only against a local loopback `cuevo_dev` database in development, never at startup, in production, or in a migration. See [development demo data](./development-demo.md).

## Not included

Host-authoritative playback state and controls are specified in [playback.md](./playback.md). Room ending commits playback `ended` state in the same room revision/event; room end remains terminal. Provider audio playback, mobile API wiring, BLE broadcast/scanning, location/time eligibility, trusted GPS evidence, and OS push delivery are not implemented.
