# Profiles and friendships

The backend owns the profile/friendship feature and its Alembic migration. It reuses the existing F02 `accounts` and authenticated-session tables; it does not create another account, session, or provider model. All routes require the F02 bearer access token. The acting account always comes from authentication, never from a request-body actor ID.

## Profile contract

| Field | Rule |
| --- | --- |
| `displayName` | Required to create a profile; 1–40 characters after trimming |
| `username` | Required to create a profile; ASCII letters, digits and `_`; 3–30 characters; trimmed and normalized to lowercase |
| `bio` | Optional; at most 500 characters; empty input is stored as `null` |
| `location` | Optional; at most 100 characters; empty input is stored as `null` |
| `preferredGenres` | At most 20 unique values, each 1–50 characters after trimming; uniqueness ignores case |
| `privacy` | `public`, `friends` or `private`; new profiles default to `public` |

Migration `0016_profile_public_default` changes only the database default for new profiles; it does not rewrite privacy choices on existing profiles. Migration `0017_handoff_features` adds the team-controlled verification flag; existing accounts default to unverified.

Length limits count characters, not UTF-8 bytes. Usernames are globally unique after lowercase normalization. Users can change them at any time; the former username is released immediately. Duplicate usernames return `409 USERNAME_UNAVAILABLE`.

Display name, username and privacy are always visible on an existing profile. The profile privacy setting applies to bio, location and preferred genres:

| Viewer | `public` | `friends` | `private` |
| --- | --- | --- | --- |
| Profile owner | Visible | Visible | Visible |
| Accepted friend | Visible | Visible | Hidden |
| Stranger | Visible | Hidden | Hidden |

Hidden profile fields are omitted from the response, not returned as `null`. `avatarUrl` is the exception: it is always present and is `null` when the viewer cannot read an avatar or none is stored. The client must use the viewer-specific `permissions` and `relationshipStatus` fields and must not infer edit access from visible data. Email verification and `profileCompleted` remain separate account states; profile edits do not mark onboarding complete or verify an email.

Profile reads return an opaque `accountId`, never an email address. A missing profile and a profile that does not exist share the generic `404 NOT_FOUND`. Profile search returns only bounded result pages and does not return total counts or friend counts.

Profile responses include `isVerified` and `isPlus`. `isVerified` is a project-team-managed public badge and is never inferred from `emailVerified`; there is no user-facing route to grant or change it. `isPlus` is true only while the account's existing Plus demonstration entitlement has not expired. Neither field is a permission or proof of payment, and both are visible regardless of profile privacy.

### Routes

| Method and path | Behavior |
| --- | --- |
| `GET /api/v1/me/profile` | Read the authenticated user's profile |
| `PATCH /api/v1/me/profile` | Create or update display name, username, bio and location; creation requires display name and username |
| `PUT /api/v1/me/avatar` | Upload or replace the authenticated user's avatar as a raw image body |
| `DELETE /api/v1/me/avatar` | Delete the authenticated user's avatar |
| `GET /api/v1/profiles/{account_id}/avatar` | Read an avatar when allowed by profile privacy |
| `PATCH /api/v1/me/privacy` | Update the profile visibility setting |
| `PUT /api/v1/me/music-preferences` | Replace the preferred genre list |
| `GET /api/v1/profiles?q=...&limit=20&cursor=...` | Search profiles by username or display name |
| `GET /api/v1/profiles/{account_id}` | Read a profile with privacy filtering and viewer capabilities |

Profile search requires authentication. `q` is trimmed, case-insensitive, and matches a substring of either username or display name. It must contain 2–100 characters after trimming. The authenticated user's own profile is excluded. Results are ordered by opaque account ID and use keyset pagination: `limit` defaults to 20 and is bounded to 1–50; `cursor` is the account ID of the last item on the previous page. The response is `{ "items": [...], "nextCursor": null }`; it deliberately includes no result count.

Search visibility follows the established base-profile rule rather than hiding profiles based on privacy. Existing profiles remain discoverable by their display name and username, and return their opaque account ID, privacy, relationship status, and viewer-appropriate capabilities so a stranger can start a friend request. The `privacy` setting filters fields within each result: `public` includes bio, location, genres and an accessible avatar for all viewers; `friends` includes those fields only for accepted friends; and `private` omits bio, location, genres and avatar for everyone except the owner. As search excludes the viewer's own profile, a `private` search result contains only the always-visible display name, username, privacy, relationship/capabilities and account ID. Hidden values are omitted, not replaced with placeholders. Search does not return total counts, and matching is based only on the always-visible username/display name, never on a hidden field.

A profile response includes:

```json
{
  "accountId": "opaque-account-id",
  "displayName": "Alex Example",
  "username": "alex_example",
  "isVerified": false,
  "isPlus": false,
  "privacy": "friends",
  "relationshipStatus": "friends",
  "avatarUrl": null,
  "bio": "Live music fan",
  "location": "Wellington",
  "preferredGenres": ["Jazz", "Ambient"],
  "permissions": {
    "canEdit": false,
    "canViewPrivateFields": true,
    "canRequestFriendship": false,
    "canRespondToFriendRequest": false,
    "canRemoveFriend": true
  }
}
```

### Friend request notifications

Creating a pending request creates one unread `friend_request` notification
for the recipient in the same transaction. The sender is the actor and the
destination is the sender's profile. An identical pending request remains a
`409 FRIEND_REQUEST_EXISTS` and creates no additional notification.
Accepting a request creates one `friend_accepted` notification for its sender,
with the accepting account as actor and profile destination. The same
acceptance notification is created when a crossed request automatically
resolves the pair to friends. These are durable inbox notifications only;
they do not grant profile access or replace the friendship routes.

For the owner's authenticated profile, create or update it with `PATCH /api/v1/me/profile`:

```json
{
  "displayName": "Alex Example",
  "username": "alex_example",
  "bio": "Live music fan",
  "location": "Wellington"
}
```

Profile creation requires both `displayName` and `username`. A successful response includes the persisted profile fields and viewer permissions:

```json
{
  "accountId": "b1c2d3e4-f5a6-4789-8012-3456789abcde",
  "displayName": "Alex Example",
  "username": "alex_example",
  "isVerified": false,
  "isPlus": false,
  "avatarUrl": null,
  "privacy": "private",
  "relationshipStatus": "self",
  "bio": "Live music fan",
  "location": "Wellington",
  "preferredGenres": [],
  "permissions": {
    "canEdit": true,
    "canViewPrivateFields": true,
    "canRequestFriendship": false,
    "canRespondToFriendRequest": false,
    "canRemoveFriend": false
  }
}
```

For a stranger viewing a `friends` or `private` profile, `bio`, `location` and `preferredGenres` are absent from the JSON object. `avatarUrl` is a stable, relative API reference when the viewer may read the avatar; it is `null` when no avatar exists or privacy denies access, so the response does not disclose whether an inaccessible avatar is stored. The binary read endpoint repeats the privacy check and returns the same generic `404 NOT_FOUND` when missing or inaccessible.

### Approved avatar storage and access contract

Avatar bytes are stored durably in PostgreSQL in a dedicated `profile_avatars` table, not in an ephemeral app-server directory. The approved maximum is 2 MiB. The raw request body must be `image/jpeg`, `image/png`, or `image/webp`; the backend decodes/verifies the image and requires the detected format to match the declared content type. The schema also enforces the content-type allowlist and byte-size bound. SVG, GIF, empty/corrupt images, spoofed MIME types, and larger bodies are rejected. The stable response reference is `/api/v1/profiles/{accountId}/avatar`; clients must not send or store device-local `file://` paths as server references.

Avatar reads require authentication and follow the profile's privacy state:

| Profile privacy | Avatar readers |
|---|---|
| `public` | Any authenticated viewer |
| `friends` | Owner and accepted friends |
| `private` | Owner only |

`PUT /api/v1/me/avatar` accepts the image bytes directly, with the matching `Content-Type` header. It requires an existing profile and creates or replaces only the authenticated user's image:

```bash
curl -X PUT http://127.0.0.1:8000/api/v1/me/avatar -H "Authorization: Bearer <access-token>" -H "Content-Type: image/png" --data-binary @avatar.png
```

Success returns:

```json
{
  "avatarUrl": "/api/v1/profiles/b1c2d3e4-f5a6-4789-8012-3456789abcde/avatar"
}
```

`GET` the returned reference with an access token to receive the image bytes. `DELETE /api/v1/me/avatar` removes the current user's image and returns `204`; deleting an already-absent image is also successful. Upload before profile creation returns `404`. Invalid content and MIME mismatch return `415`, and oversized bodies return `413`; errors never include image bytes or database details. Binary responses set `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.

## Profile and onboarding sequence

The client sequence is:

1. Verify the account email using the challenge ID and code received at the verified email address.
2. Read `GET /api/v1/me/profile`. A missing profile returns `404 NOT_FOUND`; create it with `PATCH /api/v1/me/profile` containing both `displayName` and `username`, or update the existing profile.
3. Optionally upload an avatar with `PUT /api/v1/me/avatar`. Avatar is not required for profile completion.
4. Explicitly call `POST /api/v1/me/onboarding/profile-completed`. This route requires a verified email and a saved profile with non-empty display name and username. It returns `422 VALIDATION_ERROR` if the profile is absent or incomplete; it never creates the profile or infers completion from a profile update.
5. Continue to Home only after the response reports `profileCompleted: true` and `onboardingStep: "HOME"`.

The completion operation is idempotent and returns the updated account state. Profile creation/update and avatar are separate from this state transition. The profile fields and avatar bytes are persisted in PostgreSQL; no device-local `file://` avatar paths are accepted or returned.

## Friendship contract

Only one relationship row exists per unordered account pair. `GET /api/v1/profiles/{account_id}` and `GET /api/v1/friends/{account_id}/relationship` report one of `self`, `friends`, `outgoing_pending`, `incoming_pending` or `none`. Relationship lookup returns `none` for an unknown account ID rather than distinguishing it from an unrelated existing account.

| Operation | Contract |
| --- | --- |
| Request | `POST /api/v1/friend-requests` with `targetAccountId`; self-requests are invalid |
| Duplicate outgoing request | `409 FRIEND_REQUEST_EXISTS`; no second request is created |
| Request when already friends | `409 ALREADY_FRIENDS` |
| Crossed requests | A new request in the opposite direction atomically accepts the pending request; result is `friends` |
| Accept | `POST /api/v1/friend-requests/{request_id}/accept`; only the recipient can accept |
| Decline | `POST /api/v1/friend-requests/{request_id}/decline`; only the recipient can decline |
| Cancel | `POST /api/v1/friend-requests/{request_id}/cancel`; only the requester can cancel |
| Remove/unfriend | `DELETE /api/v1/friends/{account_id}`; either friend may remove the relationship |

Accepting is valid only for a pending request. Declined, cancelled and removed relationships are deleted, so a later request creates a fresh relationship. Unfriending immediately changes relationship status to `none` and removes access to `friends`-visible fields; no unrelated account data is deleted. Actions on a request by an unrelated account return `404`; an action by the wrong participant returns `403`.

`GET /api/v1/friends`, `/api/v1/friend-requests/incoming` and `/api/v1/friend-requests/outgoing` return `{ "items": [], "nextCursor": null }`. Pages are ordered by counterpart account ID and accept `limit` from 1 to 50 (default 20), plus an optional opaque UUID cursor. Cards contain only account ID, display name and username; profile-private fields and counts are not included.

## Reproducible profile test accounts

From `backend/`, with the isolated PostgreSQL test database configured as described in the [backend setup guide](../README.md), run:

```bash
python -m pytest tests/test_profiles_integration.py
```

The integration fixture creates verified disposable users through the actual F02 registration/verification/login routes using an in-memory email adapter, creates profiles and friendships, and drops its test tables afterward. It covers owner/friend/stranger visibility for every privacy state, request transitions, cross-account mutation rejection, and invalid profile values. It does not create accounts in the development database.

For manual API use, start the API and Mailpit, register a reserved `@example.com` test address, retrieve the one-time code from Mailpit, verify it, and log in as documented in the [auth lifecycle guide](./auth-lifecycle.md). Use the returned access token with:

```bash
curl -X PATCH http://127.0.0.1:8000/api/v1/me/profile -H "Authorization: Bearer <access-token>" -H "Content-Type: application/json" -d '{"displayName":"Alex Example","username":"alex_example","bio":"Live music fan"}'

curl -X PUT http://127.0.0.1:8000/api/v1/me/music-preferences -H "Authorization: Bearer <access-token>" -H "Content-Type: application/json" -d '{"preferredGenres":["Jazz","Ambient"]}'

curl -X PATCH http://127.0.0.1:8000/api/v1/me/privacy -H "Authorization: Bearer <access-token>" -H "Content-Type: application/json" -d '{"privacy":"friends"}'
```

Never use a real or production account for tests or demos.
