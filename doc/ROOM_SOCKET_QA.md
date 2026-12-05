# Three-account room QA handoff

Deferred on 2026-12-05 for a future QA agent. The tester confirmed upvoting and music playback. A browser suggestion appeared in the other Brave session. Browser-to-simulator suggestion delivery still needs an end-to-end check after the mobile fix.

## Setup

Use MusicRoom Dev on the iOS simulator as host, regular Brave as member B, and private Brave as member C. Sign in to three distinct verified test accounts. Create a fresh public test room, join from both browsers, and keep all three room screens open. Use the same API and an allowed LAN origin. Start the Next.js development preview for live edits. See [local development](LOCAL_DEVELOPMENT.md) and [web setup](../web/README.md).

Use the seeded Audius tracks Mercy In The Dirt, Golden Falcon, and Unchained [electronic beat instrumental]. Record the room ID, account roles, actions, expected and observed values, and time to update on each client. Keep tokens and passwords out of the report.

## Deferred checks

| Check | Action | Expected result |
| --- | --- | --- |
| Live suggestion | B suggests one track while the simulator and C watch the queue. | Both receive the same entry once without refresh. Correlate the room WebSocket event and revision with the queue read on the simulator. A UI update alone can also come from the 2.5-second reconnect fallback. |
| Automatic advance | Play one track. Suggest the other two and give the lower-ranked track a clear lead. Let playback finish naturally. | The winner starts once, all three agree on its title, and audio plays on the host. |
| Vote changes | Record the starting score. B upvotes, withdraws, downvotes, then switches directly to upvote. | The three scores change by +1, 0, −1, +1 relative to baseline. C’s own vote stays unchanged. |
| Host controls | The host pauses, resumes and skips. Check both member interfaces. | All clients agree on playback state and current track. Only the host can control playback. |
| Refresh and reconnect | Hard-refresh C during playback. Separately interrupt C’s network, make a queue change from B, then reconnect C. | C keeps its account and room, catches up to the current track and queue, and appears once in the roster. |
| Leave and rejoin | B leaves and rejoins while A and C watch. | Participant count goes from 3 to 2 to 3. B sees the current queue. |
| End room | B leaves again. Host ends the test room while C remains inside. | C sees the ended state and loses vote and suggestion controls. B cannot rejoin it as active. |

## Friend requests on hold

Defer the stranger-to-friend discovery and notification flow until the backend teammate supplies the profile search contract and the clients integrate it. Existing search covers the viewer, friends and pending requests. An authenticated search endpoint by display name or username is still needed to discover an unrelated account. The existing request-by-account-ID feature has separate coverage.
