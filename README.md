> **L'modir:** sawb README.md o zid fih tsawr, icons, o alwan

# tsawr

<p>
  <img src="mobile/assets/rooms/music-v3.png" width="220" alt="Orange music room artwork">
  <img src="mobile/assets/rooms/disco-v2.png" width="220" alt="Teal music room artwork">
  <img src="mobile/assets/rooms/rnb-v2.png" width="220" alt="Violet music room artwork">
</p>

# icons

Icons used by the app’s Liquid Glass component, exported from its bundled SVGs (Icons8, MIT). The app also uses Ionicons for its tabs and Font Awesome for toast symbols.

| Icon | Name | Icon | Name |
| --- | --- | --- | --- |
| <img src="doc/readme/icon-home.svg" width="32" height="32" alt="Home"> | Home | <img src="doc/readme/icon-music.svg" width="32" height="32" alt="Music"> | Music |
| <img src="doc/readme/icon-search.svg" width="32" height="32" alt="Search"> | Search | <img src="doc/readme/icon-groups.svg" width="32" height="32" alt="People"> | People |
| <img src="doc/readme/icon-appointment-reminders.svg" width="32" height="32" alt="Notifications"> | Notifications | <img src="doc/readme/icon-settings.svg" width="32" height="32" alt="Settings"> | Settings |
| <img src="doc/readme/icon-plus.svg" width="32" height="32" alt="Add"> | Add | <img src="doc/readme/icon-checkmark.svg" width="32" height="32" alt="Checkmark"> | Checkmark |
| <img src="doc/readme/icon-cancel.svg" width="32" height="32" alt="Close"> | Close | <img src="doc/readme/icon-trash.svg" width="32" height="32" alt="Trash"> | Trash |
| <img src="doc/readme/icon-share.svg" width="32" height="32" alt="Share"> | Share | <img src="doc/readme/icon-lock.svg" width="32" height="32" alt="Lock"> | Lock |
| <img src="doc/readme/icon-user.svg" width="32" height="32" alt="Profile"> | Profile | <img src="doc/readme/icon-bookmark.svg" width="32" height="32" alt="Bookmark"> | Bookmark |
| <img src="doc/readme/icon-edit.svg" width="32" height="32" alt="Edit"> | Edit | <img src="doc/readme/icon-exit.svg" width="32" height="32" alt="Exit"> | Exit |

[Icon license](mobile/src/components/icons/LICENSE.icons8-liquid-glass) · [Full icon mapping](mobile/src/components/icons/LiquidGlassIcon.tsx)

# alwan

## Orange-red

![Orange-red](doc/readme/color-primary.svg)

`#FF4D24` — `primary`

## White

![White](doc/readme/color-background.svg)

`#FFFFFF` — `background`

## Dark brown

![Dark brown](doc/readme/color-text.svg)

`#231B18` — `text`

## Warm gray

![Warm gray](doc/readme/color-textSecondary.svg)

`#716460` — `textSecondary`

---

# Cuevo

Cuevo combines **cue/queue + vote**: people choose what plays next and build playlists together.

A React Native music app with live track voting and collaborative playlist editing.

The mobile app uses FastAPI and PostgreSQL for authentication, profiles, friendships, playlists, catalog search, rooms, voting and in-app notifications. Room hosts can stream the three seeded Audius tracks, and Android can discover rooms advertised over Bluetooth LE. The backend supports a 30-day Plus demo with an account-scoped saved demo payment method; it stores masked summaries and processes no payment. Production email can use an authenticated SMTP relay once provider credentials and deployment settings are configured. Real-device host playback, realtime client subscriptions and final acceptance are still open. See [frontend integration](doc/FRONTEND_INTEGRATION.md), the [subscription contract](backend/docs/subscriptions.md) and the [session handoff](doc/SESSION_HANDOFF.md).

## Development

For a correction session, set up `backend/.env` using the [backend guide](backend/README.md), then run from the repository root with Python 3.12, Docker, and npm installed:

```bash
make run
```

The Makefile handles setup, startup, and shutdown. npm downloads are cached in the ignored `.tools/npm-cache` directory to avoid filling the home-directory quota. The first run installs Python dependencies in `backend/.venv` and mobile/web dependencies if needed. It then starts PostgreSQL and Mailpit, applies database migrations, seeds demo data, starts the API and Next.js website at `http://localhost:8082`, and prints the mobile Expo QR code. Tunnel mode requires a manually installed `cloudflared` binary on your PATH or at `.tools/cloudflared`. If it is missing, `make` stops with an installation message; it does not download it. `make` always starts a temporary public API tunnel and Expo with `--tunnel`, so your phone can scan the QR code from another network. Keep the terminal open. Press Ctrl+C to stop Next.js, the API, the tunnel, and Expo; Docker services remain available for the next run. For a phone outside the same network, follow the [tunnel setup](doc/PHYSICAL_PHONE_SCHOOL_SETUP.md).

Primary environment: MacBook Air M1 with Xcode and an iOS Simulator.

After installing nvm, Xcode, and an iOS Simulator runtime:

```bash
cd mobile
nvm install
nvm use
npm ci
npm run start -- --localhost --max-workers 2
```

Routes live in `mobile/src/app/`; UI implementations live in `mobile/src/screens/`. Expo targets Android/iOS only. The browser client is the separate Next.js app in `web/`, started by root `make` or `npm --prefix web run dev` (see [web setup](web/README.md)).

Mac setup is complete; the current UI has been previewed in Expo Go on the iPhone 17 simulator (iOS 26.5). For Expo Go use `npm run start -- --localhost --max-workers 2`; `npm run ios` builds the native app. Press `i` in Metro to open the existing simulator. See the handoff before changing the simulator setup.

## Documentation

- [Recruiter demo plan: Appetize after project completion](doc/PROJECT_PLAN.md#recruiter-demo-after-project-completion)
- [Frontend integration and remaining API work](doc/FRONTEND_INTEGRATION.md)
- [UI progress and remaining screens](doc/UI_PROGRESS.md)
- [Mock accounts and room test cases](doc/MOCK_ACCOUNTS.md)
- [Host-only playback decision](doc/PLAYBACK_DECISION.md)
- [Brand and color cheat sheet](doc/BRAND.md)

- [Local setup and Mac handoff](doc/LOCAL_DEVELOPMENT.md)
- [Current session handoff and next steps](doc/SESSION_HANDOFF.md)
- [Backend teammate handoff](backend/docs/BACKEND_TEAMMATE_HANDOFF.md)
- [Frontend teammate handoff and Google Sign-In notes](backend/docs/FRONTEND_TEAMMATE_HANDOFF.md)
- [Original project request](backend/docs/message.txt)
- [Song catalog and metadata provenance](backend/data/SONG_CATALOG.md)
- [Backend API contract](backend/docs/api-contract.md)
- [Profile, friendship and privacy-filtered search contract](backend/docs/profile-and-friendship.md)
- [In-app notification API contract](backend/docs/notifications.md)
- [Playlist and realtime API contract](backend/docs/playlists.md)
- [Room lifecycle and access contract](backend/docs/rooms.md)
- [Project plan and requirements](doc/PROJECT_PLAN.md)
- [Team responsibilities](doc/TEAM_RESPONSIBILITIES.md)
- [Cuevo backend setup and migrations](backend/README.md)
- [Project subject](en.subject.pdf)

## Backend and catalog

Follow the [backend setup guide](backend/README.md) for local services, migrations and demo data. The
[room contract](backend/docs/rooms.md) covers visibility, invitations, join codes and Nearby access.
The [playback contract](backend/docs/playback.md) covers host controls and transition acknowledgements.

The development catalog can include 40 iTunes metadata entries and three Audius demo tracks.
Only the Audius entries have streams for the room player. The guarded demo seed adds these tracks
and representative rooms and playlists. See the [catalog documentation](backend/data/SONG_CATALOG.md)
and the [Audius backend handoff](backend/docs/AUDIUS_BACKEND_HANDOFF.md).

Authenticated users can search profiles by username or display name. New profiles default to public. See the [profile and friendship contract](backend/docs/profile-and-friendship.md) for search visibility and returned fields.

## Checks

Run inside `mobile/`:

```bash
npm run typecheck
npm run lint
node --test tests/*.test.cjs
```

Backend verification (from `backend/`):

```bash
python -m pytest
```

The backend tests require the isolated PostgreSQL `cuevo_test` database; see the [backend setup guide](backend/README.md) for the documented port override and migration procedure.

See the [session handoff](doc/SESSION_HANDOFF.md) for verified flows and remaining device checks.
