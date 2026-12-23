# Client-side learning session

Last updated: 2026-12-22.

## Goal and teaching approach

Help the frontend owner understand the whole Cuevo client: architecture, data flow, React Native behavior, and the reasoning behind the implementation, so they can explain it during project correction.

The user already knows React for the web, including Context. Do not teach basic React or spend time on trivial route exports. Explain unfamiliar TypeScript syntax when it appears.

Work conversationally in small steps. Explain one coherent piece, allow questions, and continue when the user says “ok.” Do not dump an entire feature or file at once.

Use dependency order: understand a dependency's contract and behavior before explaining the layer that consumes it. Starting with the root layout and describing unfamiliar imported services abstractly did not work well. Keep the layout as the architectural map, then return to it as its dependencies become familiar.

This is a school project, not a production application. Avoid adding complexity for speculative edge cases. Explain necessary behavior simply, and distinguish actual requirements from defensive overlap. A learning discussion is not automatic authorization to refactor code.

## Architectural map introduced

- `mobile/`: React Native / Expo client, the first learning focus.
- `web/`: separate React / Next.js client, to study later.
- `mobile/src/app/`: Expo Router routes and layouts.
- `mobile/src/screens/`: screen implementations.
- `mobile/src/components/`: reusable UI.
- `mobile/src/state/`: shared client state and providers.
- `mobile/src/api/`: backend communication and session management.
- `mobile/src/storage/`: device persistence.
- `mobile/src/theme/`: appearance and shared styles.

The backend owns authorization and committed shared state. The client presents data, handles interaction, and requests changes. Backend implementation belongs to the teammate; do not edit `backend/`.

## Root layout: introduced, not fully mastered yet

File: `mobile/src/app/_layout.tsx`.

Discussed font loading and splash-screen readiness, outer infrastructure providers, authentication/session gating, account providers, account events, and the navigation stack. Return to this file after understanding its dependencies.

Specific questions resolved:

- `SafeAreaProvider` supplies system inset measurements; it does not automatically pad the UI. Consumers use `useSafeAreaInsets` or the library's `SafeAreaView`. Removing the provider can make inset consumers fail.
- `AndroidNavigationBar` checks `Platform.OS` internally and returns `null` outside Android. It controls the Android system navigation bar, not the app tabs.
- `Stack` is a route navigator: push adds an entry, back usually pops, replace replaces. Not all navigation pushes; tabs behave differently. A hidden screen may remain mounted.
- The account ID key on the provider subtree remounts descendants when the account changes. This resets React state, not persistent device storage.

## SessionManager: covered foundations and main flows

File: `mobile/src/api/session.ts`.

### Contracts and data

- `Account`: authentication/onboarding account information, not the complete display profile.
- `Session`: account, access/refresh credentials, and expiry timestamps.
- `Storage`: an interface exposing asynchronous string read/write/remove. The manager decides to serialize sessions into it; the concrete implementation decides where/how to store strings. `SessionStorage` would be a more explicit possible name.
- `Request`: injectable backend request function; defaults to `apiRequest`.
- `AuthSnapshot`: observable UI state (`account`, `loading`, `error`) without full credentials.
- `parseAccount` and `parseSession`: runtime validation, because TypeScript types do not validate stored JSON or backend responses.

### Internal mechanics

- Constructor parameter properties (`private storage`, etc.) declare and assign instance properties.
- `session`: full in-memory session.
- `queue` / `run`: serialize asynchronous session operations. Returned result preserves failure; the queue catches failure so later operations can proceed.
- `listeners`, `subscribe`, `getSnapshot`, `publish`: a small observable store outside React. Subscribe returns an unsubscribe callback; publish replaces the snapshot and notifies listeners.
- `save`: persist first, then update memory and publish.
- `clear`: remove persistence, clear memory, publish signed-out state.

### Restoration and initialization

“Restoration” means recovering and checking the previous saved session after a fresh app start, when JavaScript memory starts empty.

`initialize`: publish loading → read stored record → validate backend URL and session shape → ensure usable credentials → fetch `/api/v1/me` → save/publish fresh account.

No saved session ends signed out. Authentication rejection clears the session. When a session remains but account verification fails temporarily, initialization exposes `account: null` plus a retryable error while retaining the internal session. It assigns that snapshot directly because `publish` would otherwise expose the retained account.

`ensureSession`: reject missing session; clear expired refresh credentials; reuse access credentials with more than 30 seconds remaining; otherwise renew through the backend. Old persistent credentials are removed before renewal because refresh tokens are single-use. Validate the renewed account, save, return; failed renewal publishes signed-out state.

### Login, requests, logout

- `login`: normalize email, call login, parse response, reject unverified email, save/publish. If saving fails, attempt server logout and report failure. Form submission loading is separate from restoration loading. Login itself does not navigate.
- `authenticatedRequest`: queue work, optionally check expected account, ensure usable session, attach access token, send request. Its request catch clears only on `401`, not ordinary permission/server/network failures. `ensureSession` has its own clearing behavior before that try block.
- `requestForAccount`: convenience wrapper binding a request to the account that initiated it.
- `logout`: retain temporary session reference, clear locally, then request server logout. Backend logout failure can propagate after local sign-out.
- `checkSession`: check/renew the in-memory session; does not read storage or fetch `/me`.

Google login, credential rotation/password changes, profile completion, and socket-token access have NOT been walked through in detail. Cover them with their associated features rather than blocking the core architecture walkthrough.

## Account-check discussion and simplification review

The user questioned complexity and repeated account-change checks.

Clarified: the expected-account check protects unfinished in-memory callbacks after logout/login as another account. It is not caused by phone persistence and does not imply account switching without logout.

Inspected callers: profile, rooms, playlists, settings, billing, friendships, notifications, assistant, and web bind requests to an account ID. A session test also checks a queued action for A after login as B; that test calls login directly rather than demonstrating the normal UI path.

Assessment: keep the initial account check as a small guard for stale work. The repeated expected-account check after `ensureSession` appears redundant given queued login/logout and the renewal account-consistency check. No refactor was performed by the assistant during this session.

At handoff creation, `git status` showed `mobile/src/api/session.ts` already modified. Those edits were not made by this walkthrough; inspect the current diff before assuming the file matches earlier snippets or changing it.

## Exact current stopping point

Active learning file: `mobile/src/state/AuthContext.tsx`.

Just covered:

1. Native session storage key `cuevo.auth.session.v1`.
2. `storage.read/write/remove`: native SecureStore versus browser module memory.
3. The iOS `WHEN_UNLOCKED_THIS_DEVICE_ONLY` storage setting at a high level.
4. Context holds a `SessionManager` instance, not the snapshot itself.
5. Lazy `useState(() => new SessionManager(storage, normalizedApiUrl))` creates one manager per provider mount; request defaults to `apiRequest`.
6. Construction alone does not start restoration; the initial snapshot remains loading.

**Resume with the `useEffect` inside `AuthProvider`.** Explain this actual code in a small step:

- `manager.initialize()` starts restoration; meaning of `void` if needed.
- Local `check` calls `manager.checkSession()` and catches its rejection.
- React Native `AppState`: foreground/background is different from mount/unmount.
- Recheck when state becomes `active`.
- The 60-second interval checks only while active; do not imply guaranteed timer execution in the background.
- Cleanup removes the listener and interval.

Then cover:

1. Returning the manager through `Context.Provider`.
2. `useAuth`: get manager, require provider, subscribe with `useSyncExternalStore`, return snapshot plus manager actions. Arrow-function methods preserve their manager binding when passed around.
3. `SessionGate`: loading/error/retry, route segments, signed-out redirect, rendering children.
4. Return to root layout and explain the now-familiar auth wrappers.
5. Inspect `src/app/(main)/_layout.tsx` for tabs within the root stack.
6. Follow one concrete feature from UI → provider/API → response → rendered update.

## Later learning path

Navigation and screen lifecycle; React Native layout/native capabilities where they differ from web; profile and playlists; room voting/playback; realtime events; offline storage; web-client relationships. Adjust pace based on the user's questions.

For a later assistant: read this handoff and the current source, resume at the effect rather than restarting the session. Follow applicable `AGENTS.md` instructions. No application tests were needed for this documentation-only handoff.
