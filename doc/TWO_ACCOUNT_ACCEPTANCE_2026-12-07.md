# Two-account browser and simulator acceptance — 2026-12-07

## Result

Blocked before sign-in. No friend, invitation, playlist, or room mutation was performed. None of those product scenarios passed or failed in this run.

## Environment evidence

- The iPhone 17 simulator was booted and displayed the Cuevo welcome screen.
- Brave was running, but the local web preview was not running on port 8082.
- The existing API was started on `127.0.0.1:8000`; `GET /health` returned `{"status":"unavailable","api":"ready","database":"unavailable"}`.
- Docker Desktop initially displayed “Engine running,” but its local API timed out and the configured PostgreSQL port closed connections unexpectedly. The documented PostgreSQL container could not be started or inspected.
- The data volume initially had about 3.3 GB free. Generated `web/.next` output and Cuevo's Xcode DerivedData were removed, leaving about 10 GB free; project files, simulator data and Docker volumes were preserved. The stalled Docker processes were stopped through Activity Monitor, but Docker Desktop relaunch timed out and its daemon remained unavailable. macOS then reported that Docker could not be opened because it was not responding. Docker's UI log shows local socket connection failures; this does not establish that storage was the sole cause.
- The browser automation bridge could not attach to Brave. Native app control was available for the simulator and Brave, but this did not overcome the unavailable database.

## Scenarios awaiting execution

1. Home on both accounts: rooms, playlists, unread bell, and account identity.
2. Friend request, acceptance, profile visibility, and notifications in both directions.
3. Room and playlist invitation send, accept, decline, revoke, and notification status.
4. Playlist creation, shared editing, track add/remove/reorder, list/detail synchronization, and reconnect.
5. Room creation, joining, song suggestion, voting, playback, participant/activity updates, and reconnect.

## Next run

Relaunch Docker Desktop and restore the existing local PostgreSQL container, confirm `/health` reports database ready, start the web preview and mobile development server if needed, then run the scenarios with two disposable development accounts. Capture each action, expected result, observed result, and whether updates arrived through WebSocket or a fallback read. Keep credentials and tokens out of the report.

## Continuation after Mac restart — 2026-12-07

**Result:** Environment restored and both development accounts reached Home. Cross-device mutation acceptance remains incomplete. Jamie sent one friend request to Alex from the iPhone; no invitation, playlist edit, room vote, or playback mutation was performed. No product scenario below is marked passed.

### Environment

| Check | Expected | Observed |
|---|---|---|
| Docker Desktop | Engine responds | `docker info` returned server version 28.3.3. The prior socket denial was due to the restricted shell; the authorized local check succeeded. |
| PostgreSQL | Development container healthy | `backend-postgres-1` restarted and was initially `health: starting`; API health subsequently confirmed database ready. Mailpit was healthy. |
| API | API and database ready | Existing FastAPI app started on `127.0.0.1:8000`; `GET /health` returned `{"status":"ok","api":"ready","database":"ready"}`. |
| Web preview | Brave login and Home available | Next.js started on port 8082 with its documented API URL. Brave signed in as Alex Demo and showed Home with rooms, playlists, and the notification bell. An initial launch without the documented environment variable showed “The web API address is missing”; restarting with the variable resolved it. |
| iPhone simulator | Jamie reaches Home | Expo Metro restarted on port 8081. The simulator retried Expo Go, signed in as Jamie Demo, completed the existing profile and notification onboarding, and showed Home with rooms, playlists, and the bell. OS notification permission was not requested. |

### Scenario log

| Scenario | Expected | Observed | Status |
|---|---|---|---|
| Home identity and collections | Alex in Brave and Jamie on iPhone each see their own identity, room and playlist cards, and bell. | Brave showed “Alex D.” and room and playlist cards, including Cuevo Demo Mix. iPhone showed “Jamie D.” and room and playlist cards, including Cuevo Demo Mix. Bells were visible on both. Unread counts and exact collection parity were not checked. | Partial observation; not passed |
| Friend request and acceptance | One account sends a request; the other receives it without refresh and accepts; both clients show the new friendship and notifications. | Brave search for Jamie returned the Jamie Demo profile. Clicking its result changed the URL to Jamie’s profile, but the displayed page remained the search page. Reloading the profile URL produced a blank gray content area while the route returned HTTP 200. From the iPhone, Jamie searched Alex, opened his profile, tapped **Send friend request**, and saw **Request sent** plus **Cancel friend request**. Acceptance was not performed. | Request creation observed only on sender; not passed |
| Notification delivery and read state | Bells and open inboxes update on both clients without refresh, including after reconnect. | Both bells were visible at Home. After Jamie sent the request, Alex’s Brave bell showed no visible badge change. Attempts to open the panel returned stale or invalid accessibility elements, so inbox state could not be established. No reconnect or read-state action was tested. | Inconclusive; not passed |
| Room and playlist invitations | Send, accept, decline and revoke invitations; both clients reflect each status without refresh. | No invitation action performed. | Not tested |
| Shared playlist editing | Both clients see edits, membership and list/detail changes without refresh and after reconnect. | Cuevo Demo Mix appeared in both Home collections. No detail view or edit was tested. | Not tested |
| Room join, suggestion, vote and playback | Both clients see participant, queue, vote and playback changes without refresh and after reconnect. | Room cards appeared in both Home collections. No join, suggestion, vote or playback action was tested. | Not tested |

### Reproducible issue and testing limit

1. **Brave profile navigation stalls or blanks:** From Alex’s Home, open Search, search `Jamie`, and select the Jamie Demo result. Brave’s URL changes to `/profile/<id>?q=Jamie`, but content initially remains the search page. Reloading leaves a blank gray page. A direct local GET of the profile route returned HTTP 200, so this does not establish a backend defect. Browser control later reported a ScreenCaptureKit capture failure while trying to recover. Recheck this path before classifying the cause or continuing friend acceptance.
2. The iPhone confirmed its own outgoing friend-request state. Initial attempts to inspect Alex’s Brave inbox returned invalid element or capture errors; the follow-up below eventually inspected it. Neither the event arrival time nor WebSocket versus fallback delivery was observed. Reconnect behavior was not observed.

### Follow-up verification in the same local session

Brave's notification panel eventually became accessible without a page reload. It showed Jamie's pending friend request, and Alex selected **Accept**. The card then read **Accepted**. The time and mechanism by which the pending card entered Brave were not observed, so this is evidence of eventual visibility, not immediate delivery.

The iPhone remained on Alex's profile while Alex accepted. After the Brave card changed to **Accepted**, the iPhone profile still showed **Request sent** and **Cancel friend request** without navigation. Jamie then returned to Home and opened the notification panel; it showed an unread **Alex Demo accepted your request** notification. The acceptance notification was observed after navigating to Home, so it does not establish a live update while the profile stayed open. Re-entering Alex's profile and reconnect behavior remain untested.

Opening the seeded shared playlist from Brave Home changed the URL to its detail route while Home content remained visible; reloading yielded a blank gray content area. This reproduces the earlier deep-route rendering problem on a second resource type and blocks a reliable browser playlist edit. It may be a client rendering issue or a limitation of the native browser control; no cause has been established. Invitation, shared playlist edit, and room mutation scenarios remain untested on both clients.
