# Audius playback backend handoff

This records the original frontend request. See the [implemented backend contract](../backend/docs/AUDIUS_BACKEND_HANDOFF.md) and [current mobile validation](FRONTEND_INTEGRATION.md#audius-rooms-and-android-nearby--2026-12-04).

## Issue

Hi, GPTato here. Cuevo can suggest songs, count votes, and rank the room queue. The backend also has F10 commands to select the winning queue entry and record what the host reports about playback. The missing link is a playable source for that selected entry. Our current catalog contains 40 songs sourced from iTunes Search metadata. Those records give us song names and provider references, but they do not give Cuevo a stream it can play. I searched Audius by title and artist for all 40 songs and found zero exact, publicly playable matches in the returned results. For example, searching for Dua Lipa’s “Levitating” returned covers and remixes. [Catalog documentation](../backend/data/SONG_CATALOG.md)

The evaluation checks third-party music integration and actual playback. For Track Vote, the highest-voted songs must play in rank order. For Playlist Editor, the playlist must be playable while it is being edited. We need a free playback path because nobody on the team has an Apple Music subscription. [Correction sheet, pages 3–4](../mobile/Intra%20Projects%20music-room%20Edit.pdf)

## Solution

Use a small demo catalog of public Audius recordings. The teammate’s backend will give each recording a stable Cuevo song UUID and an Audius track ID. When F10 selects the winning entry, the host’s phone resolves its Cuevo song UUID, streams the recording directly from Audius, and reports start, failure, or completion through the existing playback API. Other listeners continue using Cuevo to suggest and vote.

The client prototype streamed “Mercy In The Dirt” by yaneisy, Audius track `yNxE28E`, without an API key or subscription. We verified play, pause, resume, and the event at the end of the track on the iPhone 17 simulator. The fixed-track prototype is available in development at `cuevo://audius-preview`. The next acceptance check is playback through the real queue on a physical phone, including Android. [Client prototype](../mobile/src/app/audius-preview.tsx) · [Audius API](https://docs.audius.co/api/)

## Backend implementation

1. **Choose three to five distinct playable tracks.** Start with `yNxE28E` and add a few artist-published tracks. Fetch track details from Audius and confirm each record is available and publicly streamable without an Audius user session. Open each official `GET /v1/tracks/{trackId}/stream` endpoint and confirm that it serves audio after redirects. Capture the exact title, artist, duration, canonical Audius page, and UTC retrieval date. Include album, genres, and release date according to the catalog’s existing normalization rules. Use each recording’s own metadata and credits. [Audius API reference](https://docs.audius.co/api/) · [Audius track access](https://docs.audius.co/developers/guides/gate-release-access/)
2. **Add an idempotent development fixture.** Reuse the existing catalog models and guarded development import or seed workflow. Create stable internal UUIDs using the existing provider identity convention. Store the source as provider name `Audius`, the exact case-sensitive Audius ID, the canonical Audius page URL, and the retrieval date. Running the fixture twice should leave the same song UUIDs and one provider mapping per track. Keep the existing songs and all room, playlist, and vote references intact. [Catalog documentation](../backend/data/SONG_CATALOG.md)
3. **Return the mapping through the existing song endpoints.** `GET /api/v1/songs` and `GET /api/v1/songs/{songId}` already expose `sources`. Use that shape so we can ship the first demo without adding a playback lookup endpoint. For the agreed demo fixture, an active `Audius` mapping identifies a verified public stream. Keep `referenceUrl` as the canonical Audius page. The client will construct the official stream endpoint from the provider ID at playback time. Queue and playlist writes continue using Cuevo song UUIDs. [Catalog API contract](../backend/docs/api-contract.md)
4. **Keep the first demo scoped to those tracks.** Return the approved fixture’s Cuevo UUIDs and track IDs in the handoff so the client can offer a playable selection during the demo. The general catalog can continue serving its existing entries. If the team later needs paginated provider-only search, agree a filter and cursor semantics separately. The first demo can use the known fixture IDs.
5. **Confirm the F10 response contract against a seeded room.** The client needs the selected queue entry ID, its Cuevo song UUID, the latest shared room revision, the playback transition ID, and the supported provider failure codes. The existing queue and playback reads should provide the identities and revision. Confirm the commands accept a host start acknowledgement, a bounded failure report, and completion of the matching entry and transition. Verify completion advances exactly once, including after a duplicate request or a stale callback. [Track Vote contract](../backend/docs/voting.md) · [F10 playback contract](../backend/docs/playback.md)

Example `sources` entry for the prototype recording. Use the date of the teammate’s verification when seeding the fixture.

```json
{
  "providerName": "Audius",
  "providerTrackId": "yNxE28E",
  "referenceUrl": "https://audius.co/5d7a25d8/mercy-in-the-dirt",
  "retrievedOn": "2026-12-03"
}
```

## What to send back

- A branch or commit with the additive development fixture and the exact command to run it.
- The seeded tracks’ titles, artists, Cuevo UUIDs, and Audius track IDs, plus one sample song response.
- The F10 acknowledgement and completion request examples and supported failure codes, with any contract changes called out.
- Test results for fixture reruns, song detail and search responses, existing catalog compatibility, and duplicate or stale completion.

## Joint acceptance

1. Open a room using two accounts. Suggest at least two seeded Audius tracks and cast votes that make the winner unambiguous.
2. Start playback from the host phone. Verify the actual winning recording is audible on that phone and the other client shows the same current track.
3. Let the recording finish or seek near the end. Confirm the next ranked recording starts once and both clients see the new current entry.
4. Simulate an unavailable stream. Confirm the host can report a failure for the current transition and the clients show the resulting error state.
5. Open a collaborative playlist containing seeded Audius tracks. Play one while another account edits the playlist and verify that the editing and playback both work.
