# Optional Cuevo assistant

Branch: feature/ai-assistant. Worktree: /private/tmp/MusicRoom-ai-assistant.
Based on committed main at 015f6e8. Existing uncommitted work stays in the original checkout. No backend changes; nothing is merged or pushed automatically.

## First slice

mobile/src/features/assistant/assistant.ts provides instructions, a Gemini REST transport and a transactional conversation loop. roomTool.ts searches an injected, authorized room snapshot. No React/native dependencies or UI wiring yet.

Each turn sends history and tool declarations, executes allowlisted tools, returns results, then asks Gemini again. Full model parts (including thought signatures and call IDs) are preserved. Results contain IDs for resolving existing room cards. Limits: five model requests, eight tool calls per turn, 30-second request timeout, no automatic retries. Caller must prevent overlapping turns, abort on unmount and clear in-memory history on logout/account changes. Add a fresh-chat action and a conversation budget before extended sessions.

Search supports text, exact genre (case insensitive) and listener sorting, returning up to 12 rooms. Location and friend activity are unavailable. Supply only discoverable room display fields, never complete account/state objects. This is snapshot search, not a database-wide query. Mutating actions are not exposed.

## Key and model

Default: gemini-3.5-flash-lite. Direct text and function-call smoke tests succeeded on 2026-11-28. Access/quotas can change; 3.8 Flash returned 503 during testing.

Transport accepts a temporary key as an argument; no key is stored in this branch. Later UI can accept it into memory for the private demo. Client keys are extractable: do not distribute a keyed build, and revoke the key after recording. Use demo data; free-tier prompts/results go to Google. Never send app access/refresh tokens to Gemini.

## Next slice

Connect an account-scoped chat controller to current room state, add the bottom entry/full-screen UI and reuse room card rendering. Unit tests cover the result round trip, follow-up context, signatures, unknown tools, location rejection, loop limits and cancellation. A live multi-step test with actual room state remains. Current uncommitted playlist API work is not a dependency of this slice.
