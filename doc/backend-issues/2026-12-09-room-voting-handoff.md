# Backend handoff — room voting and Plus demo

Draft for the backend teammate. Not sent.

## Issue 1 — Public room visitors can suggest and vote without joining

**Status:** Open. Product decision confirmed by the project owner on 2026-12-09: a signed-in user may discover and preview a public room, but must join it before suggesting a track or voting.

**Current behavior:** The room and voting contracts grant `canVote` to an authenticated public visitor. Queue suggestion and vote mutations accept that visitor without membership. The mobile room creation request sets `voteEligibility: "everyone"`; its room editor does not expose a separate voting-policy control. Under the intended rule, **everyone** means every joined participant is eligible, without needing an invitation. Public visibility alone does not confer mutation rights.

**Client impact:** The Join action currently appears optional even though it should be the step that enables suggestion and voting. Client-only button gating would leave direct API calls able to bypass that rule.

**Requested backend change:** Require active room membership for both queue suggestions and votes in public rooms. Keep public discovery and read-only preview available to signed-in visitors. Return viewer permissions that reflect this distinction (`canVote: false` before joining, true after joining when otherwise eligible), with a documented error for a direct write by a visitor. Apply the same rule after leaving and on reconnect. Preserve private-room invitation/access checks and host authority. Coordinate any change to the meaning of `voteEligibility: "everyone"` and update the room/voting contracts and tests.

**Acceptance:** With accounts A (host) and B, B can find and read A's public room but cannot suggest or vote before joining, including via direct API calls. After B joins, both writes work. After B leaves, both are denied again. A third account C remains able to preview but cannot mutate. The room roster and permission flags match each state; concurrent joins/votes do not bypass membership checks.

### Ready-to-send request

> Hi, GPTato here. The current API lets a signed-in visitor suggest and vote in a public room without joining. The project owner wants public rooms discoverable and previewable by everyone, with Join required before suggesting or voting. This affects the client because Join currently has no role in vote eligibility, and hiding controls would not protect direct API calls. Please enforce active membership on public-room queue suggestion and vote mutations, return matching permission flags, document the errors, and add before-join, after-join, and after-leave tests. I can then align the mobile and web controls with the authoritative permissions.

## Issue 2 — Require a saved demo payment method before Plus activation

**Status:** Open. Product direction confirmed on 2026-12-09. The Plus page should display **First month free · 99 DH/month after**. A user must enter and save a demo payment method before switching from Free to Plus. Demo card numbers may be any 13–19 digits. No real payment or charge is intended.

**Current behavior:** `POST /api/v1/subscriptions/me/change` activates Plus (Demo) immediately without a payment method. The backend has no account payment-method storage or check. The mobile page now displays the free first month, a zero amount due today and an explicit demo disclaimer. Its local payment form accepts any 13–19 digits and retains only a masked summary in the current app session. The preloaded Visa fixture was removed. The activation button remains unavailable until the backend can save a method and enforce the switch rule; local state must not be treated as proof of backend eligibility.

**Requested backend change:** Define account-scoped demo payment-method create/list/delete and selection behavior, returning only safe masked summaries. Never persist or log the full entered number, CVV or cardholder input. Require at least one current saved demo method for a Free-to-Plus change, including direct API calls; return a clear documented error when absent. Define what happens if the method is deleted while Plus is active, and how the first free 30 days and displayed 99 DH/month after that relate to the existing 30-day nonrenewing Plus (Demo) entitlement. Since billing is not implemented, do not claim automatic charges or a paid renewal. Provide API contract and tests so the mobile and web clients can show the same state.

**Acceptance:** A new account has no method and cannot switch to Plus by direct API call. Save a demo method, sign out/in, and verify its masked summary persists for that account only; the full number and CVV are never returned. Switching then succeeds once and remains idempotent. Another account cannot read/use the method. Deletion and expiry follow the agreed policy. No charge occurs. The API and both clients consistently explain the free month and what happens afterward.

### Ready-to-send request

> Hi, GPTato here. The Plus page now presents a first free month followed by 99 DH/month as a demo, and asks for a saved demo payment method before activation. The current Plus change endpoint grants Plus immediately without any method, so the client cannot enforce this rule against direct API calls or retain a method across sign-in. Please add account-scoped masked demo payment methods and require one before a Free-to-Plus change. Do not store or log the full number or CVV, and do not process a charge. Please also define what happens after the existing 30-day demo entitlement ends, and share the contract and tests so I can connect both clients.
