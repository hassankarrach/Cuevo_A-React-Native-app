# Audius playback backend handoff

## Issue

Hi, GPTato here. Cuevo can suggest songs, count votes, and rank the room queue. The backend also has F10 commands to select the winning queue entry and record what the host reports about playback. The missing link is a playable source for that selected entry. Our current catalog contains 40 songs sourced from iTunes Search metadata. Those records give us song names and provider references, but they do not give Cuevo a stream it can play. I searched Audius by title and artist for all 40 songs and found zero exact, publicly playable matches in the returned results. For example, searching for Dua Lipa’s “Levitating” returned covers and remixes. See the [catalog documentation](../data/SONG_CATALOG.md).

The evaluation checks third-party music integration and actual playback. For Track Vote, the highest-voted songs must play in rank order. For Playlist Editor, the playlist must be playable while it is being edited. We need a free playback path because nobody on the team has an Apple Music subscription. The correction sheet and client prototype are frontend-owned assets and are not present in this backend checkout.

## Solution

Use a small demo catalog of public Audius recordings. The teammate’s backend will give each recording a stable Cuevo song UUID and an Audius track ID. When F10 selects the winning entry, the host’s phone resolves its Cuevo song UUID, streams the recording directly from Audius, and reports start, failure, or completion through the existing playback API. Other listeners continue using Cuevo to suggest and vote.

The client prototype streamed “Mercy In The Dirt” by yaneisy, Audius track `yNxE28E`, without an API key or subscription. The frontend handoff reports play, pause, resume, and the event at the end of the track on the iPhone 17 simulator. The fixed-track prototype is available in development at `cuevo://audius-preview`. The next acceptance check is playback through the real queue on a physical phone, including Android. See the [Audius API](https://docs.audius.co/api/).

## Backend implementation

1. **Select playable tracks.** The backend fixture contains three tracks, beginning with `yNxE28E`. Audius metadata reported each available, streamable and not gated on 2026-12-03. Each official `GET /v1/tracks/{trackId}/stream?app_name=...` endpoint was checked after redirects with a one-byte range request and returned `206 Partial Content` with `audio/mpeg`. This is a point-in-time check, not a guarantee of later availability, artist identity, licensing or redistribution rights. [Audius API reference](https://docs.audius.co/api/) · [Audius track access](https://docs.audius.co/developers/guides/gate-release-access/)
2. **Keep the fixture additive and idempotent.** `python -m app.dev_seed` adds three Apple F07 records plus the three Audius demo records. Audius records use `backend/data/audius_demo_songs.json`, the existing catalog model, and UUIDv5 IDs derived from the exact case-sensitive Audius ID and normalized provider name. Reruns preserve existing records and metadata. No stream URLs, audio bytes, artwork or database migration are added.
3. **Return provider mappings through existing song routes.** `GET /api/v1/songs` and `GET /api/v1/songs/{songId}` return the Audius `sources` mapping; no new playback lookup endpoint is needed. The client constructs `https://api.audius.co/v1/tracks/{providerTrackId}/stream?app_name=<app-name>` at playback time. Use Cuevo UUIDs for queue and playlist writes. Availability may change after the retrieval date.
4. **Use known demo IDs.** The three Audius tracks and stable internal IDs are in the [catalog contract](../data/SONG_CATALOG.md). General catalog search remains unchanged; no provider-only filter was added.
5. **Use F10 as already implemented.** `GET /api/v1/rooms/{roomId}/queue` returns each `songId`; correlate `currentEntryId` in the playback snapshot with the queue's `currentEntry.id`. Both reads carry the room revision. `acknowledge` accepts a host report of `started` or `failed`; failure codes are client-provided strings matching `^[A-Za-z0-9._-]{1,80}$`, not a fixed enum. Use `result: "failed"` with the current transition ID to report a stream failure during playback. This leaves the entry current in `error`, invalidates stale callbacks, and requires a new `play`/start acknowledgement to retry. `complete` requires the current `entryId` and `transitionId`. Duplicate operations are idempotent; stale transition callbacks return `409 STALE_TRANSITION`. See the [Track Vote contract](./voting.md) and [F10 playback contract](./playback.md).

Example `sources` entry for the prototype recording:

```json
{
  "providerName": "Audius",
  "providerTrackId": "yNxE28E",
  "referenceUrl": "https://audius.co/5d7a25d8/mercy-in-the-dirt",
  "retrievedOn": "2026-12-03"
}
```

Example host start acknowledgement:

```http
POST /api/v1/rooms/{roomId}/playback/acknowledge
Authorization: Bearer <access-token>
Content-Type: application/json
```

```json
{
  "expectedRevision": "42",
  "operationId": "c1b2a3d4-e5f6-4789-8012-3456789abcde",
  "transitionId": "a1b2a3d4-e5f6-4789-8012-3456789abcde",
  "result": "started"
}
```

On a stream start failure, use `"result": "failed"` and a sanitized code such as `"AUDIO_UNAVAILABLE"`; the backend accepts any non-empty code matching the documented 80-character pattern and does not enumerate provider-specific codes. Completion uses `POST /api/v1/rooms/{roomId}/playback/complete`:

```json
{
  "expectedRevision": "43",
  "operationId": "d1b2a3d4-e5f6-4789-8012-3456789abcde",
  "entryId": "b1c2d3e4-f5a6-4789-8012-3456789abcde",
  "transitionId": "a1b2a3d4-e5f6-4789-8012-3456789abcde"
}
```

Use the latest room revision from the current snapshot/queue; the values above are illustrative. The backend contract and endpoints did not change for this fixture.

## Backend implementation status (2026-12-03)

The fixture, catalog source mappings and F10 integration tests are implemented. Backend tests verify fixture idempotency, song search/detail, queue mapping, host acknowledgement, completion advancement, duplicate completion and stale completion. This checkout does not contain the mobile app or a physical Android device. Therefore the client streaming integration, real queue audio on a physical phone, playlist editing during playback, and Android acceptance are still outstanding; backend tests do not claim those checks.

Verification ran on Python 3.12.16 against an isolated PostgreSQL 16 Compose project bound to `127.0.0.1:55434`; the test harness was pinned to `cuevo_test`. `pg_isready -U cuevo -d cuevo_test` reported that PostgreSQL was accepting connections.

```text
python -m pytest -q tests/test_catalog_importer.py tests/test_catalog_integration.py tests/test_queue_voting_integration.py
31 passed, 1 warning in 13.58s

python -m pytest
186 passed, 1 warning in 61.49s
```

The warning is an upstream Starlette deprecation for AnyIO's `BlockingPortal` alias. No Audius schema migration or playback API change was needed.

## Backend response

Run `python -m app.dev_seed` from `backend/` after following the [local development seed instructions](./development-demo.md). It requires `ENVIRONMENT=development` and a loopback PostgreSQL host with database name `cuevo_dev`; it is never run at startup or in tests.

| Track | Artist | Audius ID | Cuevo song UUID |
|---|---|---|---|
| Mercy In The Dirt | yaneisy | `yNxE28E` | `58699e55-0a32-53ce-b6b2-8e8962a04eb2` |
| Golden Falcon | Mike Shinoda | `z2Jgq` | `c1174071-5e0d-537d-9fa7-7b807d7be845` |
| Unchained [electronic beat instrumental] | HOMON MUSIC | `ZGYRq` | `2daa1b8c-07dd-5038-8c57-57e2240a565b` |

The existing catalog, queue and F10 playback API contracts are unchanged. Song response shape and acknowledgement/completion request examples are above. Failure acknowledgements require a sanitized code matching `^[A-Za-z0-9._-]{1,80}$`; the API does not have a fixed provider-code enum. Backend test results are recorded below. Real queue playback and playlist editing during audio playback still require joint mobile/device acceptance.

## Joint acceptance

1. Open a room using two accounts. Suggest at least two seeded Audius tracks and cast votes that make the winner unambiguous.
2. Start playback from the host phone. Verify the actual winning recording is audible on that phone and the other client shows the same current track.
3. Let the recording finish or seek near the end. Confirm the next ranked recording starts once and both clients see the new current entry.
4. Simulate an unavailable stream. Confirm the host can report a failure for the current transition and the clients show the resulting error state.
5. Open a collaborative playlist containing seeded Audius tracks. Play one while another account edits the playlist and verify that the editing and playback both work.
