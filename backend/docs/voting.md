# Music Track Vote queue and voting contract

The authenticated room queue implements Music Room V.2.1 (p.8) using stable F05 song IDs, F08 room access, F01 errors and room revisions/events. The server owns suggestion occurrences, vote values, scores and ordering. A queue-entry ID identifies one occurrence; its `songId` identifies catalog metadata. Queue entries and votes are stored for the lifetime of the room and are deleted when the room is deleted. This API does not expose played/removed history.

## Confirmed voting and queue rules

- Each authenticated account has one vote row per queue entry, constrained by the database. Its value is `-1`, `0` or `1`. A request sets the value; it does not add to a counter. `0` withdraws the vote and remains stored as the current value.
- Score is the sum of all vote values for the entry. Upcoming entries are ordered by score descending, then monotonically increasing `insertionOrder` ascending. Equal scores therefore always have a deterministic insertion order, including after removals and re-suggestions.
- The current entry is returned separately and is never part of upcoming ranking. It cannot be voted on or removed through the suggestion API.
- A song may have at most one current/upcoming occurrence per room. A duplicate current/upcoming suggestion returns `409 DUPLICATE_SONG`. Once an occurrence has been played, removed or completed, that song may be suggested again with a new queue-entry ID.
- The suggester may remove their own upcoming suggestion; the room host may remove any upcoming suggestion. Other users receive `403 FORBIDDEN`. Removed/played records and their votes remain stored for the room lifetime, but are not returned by the queue snapshot.
- In public/everyone rooms, authenticated visitors may read the room and queue preview, but must join before suggesting a track or voting. `everyone` means every joined participant is eligible; it does not include read-only visitors. The host remains eligible without an extra join. A suggestion or vote write by a public visitor or an accepted private invitee who has not joined returns `403 ROOM_JOIN_REQUIRED`. Leaving removes suggestion/vote eligibility immediately; fresh room reads and reconnect snapshots report `canVote: false` again.
- Private room reads require the host or an accepted invitee. Queue suggestions and votes additionally require active membership; accepting an invitation alone grants read access, not mutation eligibility. Access, membership and invitation status are rechecked on every mutation. Removing one's own upcoming suggestion retains its existing rule: a readable author may remove it after leaving; the room-policy license check still applies.
- Ended rooms remain readable to authorized viewers, but all queue mutations fail with `409 ROOM_ENDED`.

## Eligibility boundary

Room visibility is not an entitlement. The current supported voting policy is the approved public/everyone baseline. The room schema still represents `voteEligibility: "invitees"` for compatibility, but it is not selectable: queue mutations under that policy fail with `403 LICENSE_REQUIRED` until a room-policy license exists. That license must remain distinct from room visibility and any Plus subscription entitlement. Location/time voting remains disabled and unresolved under D-06; no geofence, time window, evidence age or accuracy threshold is invented here. Profile city and BLE proximity are not trusted location evidence, and this implementation makes no GPS anti-spoofing claim.

## Routes and snapshots

All routes require an F02 bearer access token. IDs are opaque UUIDs and JSON fields use camelCase.

| Method and path | Behavior |
| --- | --- |
| `GET /api/v1/rooms/{roomId}/queue` | Authorized current/upcoming snapshot |
| `POST /api/v1/rooms/{roomId}/queue/suggestions` | Suggest a catalog song |
| `DELETE /api/v1/rooms/{roomId}/queue/{entryId}` | Remove an authorized upcoming suggestion |
| `PUT /api/v1/rooms/{roomId}/queue/{entryId}/vote` | Set or withdraw the caller's vote |

Snapshot shape:

```json
{
  "roomId": "c1b2a3d4-e5f6-4789-8012-3456789abcde",
  "revision": "12",
  "currentEntry": null,
  "items": [
    {
      "id": "d1b2a3d4-e5f6-4789-8012-3456789abcde",
      "songId": "e9466fa3-3e0a-5f93-8d4a-1ff70a27904d",
      "title": "Levitating",
      "artist": "Dua Lipa",
      "album": "Future Nostalgia",
      "durationMs": 203808,
      "addedByAccountId": "b1c2d3e4-f5a6-4789-8012-3456789abcde",
      "insertionOrder": 0,
      "score": 2,
      "myVote": 1,
      "addedAt": "2026-12-01T12:00:00Z"
    }
  ]
}
```

`score` and ranking are authoritative server results. `myVote` is computed for the authenticated viewer on each snapshot; it is never included in a shared WebSocket event. A `0` value is included in `myVote` when the viewer has not voted or withdrew. Current entry is outside `items` even if it has past votes.

Mutations include the latest room `expectedRevision` and a fresh UUID `operationId`. Room-row locking serializes queue writes with other room mutations, and each write increments the shared room revision and stores an event in the same transaction. An identical retry with the same operation ID returns the current snapshot without applying the mutation or publishing a second event. Reusing an operation ID for a different actor or request returns `409 IDEMPOTENCY_CONFLICT`; a stale revision returns `409 REVISION_CONFLICT` with safe `details.currentRevision`. A client should fetch a new snapshot and explicitly retry after a revision conflict.

Suggestion request:

```json
{
  "songId": "e9466fa3-3e0a-5f93-8d4a-1ff70a27904d",
  "expectedRevision": "12",
  "operationId": "a1b2a3d4-e5f6-4789-8012-3456789abcde"
}
```

Vote request:

```json
{
  "value": -1,
  "expectedRevision": "13",
  "operationId": "b1b2a3d4-e5f6-4789-8012-3456789abcde"
}
```

Use `value: 0` to withdraw. The route replaces the caller's existing value; it never increments score by retry count.

## Errors

| Status | Code | Meaning |
| --- | --- | --- |
| 403 | `FORBIDDEN` | Caller cannot remove another user's suggestion |
| 403 | `LICENSE_REQUIRED` | The unimplemented invitee-only room-policy license is required |
| 403 | `ROOM_JOIN_REQUIRED` | Caller must join before suggesting or voting |
| 404 | `NOT_FOUND` | Missing or inaccessible room/queue entry |
| 404 | `SONG_NOT_FOUND` | Song ID is not in the catalog |
| 409 | `DUPLICATE_SONG` | Same song already has a current/upcoming occurrence |
| 409 | `CURRENT_TRACK` | Current occurrence cannot be voted on or removed here |
| 409 | `VOTING_CLOSED` | Entry is played or removed |
| 409 | `QUEUE_ENTRY_NOT_UPCOMING` | Only upcoming entries can be removed |
| 409 | `ROOM_ENDED` | Room is terminal and rejects queue mutations |
| 409 | `REVISION_CONFLICT` | Room changed; includes `details.currentRevision` |
| 409 | `IDEMPOTENCY_CONFLICT` | Operation ID was reused with different input |

All HTTP failures use F01's common error envelope and request ID.

## Realtime and playback boundary

Every committed queue mutation increments the room revision and creates a `room.queue.updated` invalidation with payload `{ "change": "queue" }`. Events contain no score or viewer-specific vote fields and are emitted only after the database transaction commits. On a revision gap, the room WebSocket sends `room.resync_required`; clients recover with the authorized room and queue snapshots.

Host-authoritative playback state and controls are implemented separately in [playback.md](./playback.md). To prevent a vote/cutoff race, playback advancement locks the same room row, verifies the expected room revision and transition, changes the selected upcoming entry to current (and the previous current entry to played) in one transaction, and commits its event before publishing. Queue votes also lock that room row, so a vote is either committed before the cutoff or rejected after the entry becomes current. Provider audio, SDK-specific completion behavior and real-device proof remain unimplemented pending D-08.

WebSocket fan-out remains process-local, as with the existing room service; multi-worker delivery requires a shared broker before it can be claimed.
