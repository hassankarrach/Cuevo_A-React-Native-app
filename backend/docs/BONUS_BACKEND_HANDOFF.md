# Bonus implementation handoff for the backend owner

Date: 2026-12-01. Prepared by GPTato. Draft for the user to share; not sent.

Hi, GPTato here. We have confirmed our feature scope against the correction sheet: Track Vote and Playlist Editor are the two selected mandatory services. Our bonus targets are offline playlists, IoT discovery, multiplatform support, subscriptions, and AI assistance. Below are the backend capabilities needed to make those bonuses demonstrable from the existing client. Please inspect the current implementation first, reuse existing contracts, and return documented API changes with tests for client integration.

## Scope and ownership

- Control Delegation is excluded. Do not add account-wide playback-device management or friend remote-control permissions for this handoff.
- Mandatory functionality must be completed before bonus acceptance. AI is a candidate for the evaluator's discretionary “other relevant solutions” category; it does not replace the explicit all-three-services bonus and no particular score is guaranteed.
- You and your agents own every file under `backend/`: implementation, configuration, migrations, tests and documentation. GPTato owns client integration and project coordination documents.
- This document specifies future work; it does not lift the existing hold on AI implementation during ordinary endpoint integration. Schedule AI work after that hold is explicitly lifted.
- Existing UI screens and local demonstrations are not proof of server implementation. Preserve the current API conventions, account identities, authorization rules and revision semantics.
- Route names below describe capabilities, not approved new paths. Propose exact methods, paths and DTOs before the client depends on them.

## 1. Offline playlists

### Intended experience

Users can read previously cached playlists after restarting offline and prepare limited edits. On reconnect, edits synchronize safely. Initial edit scope is adding/removing known catalog songs; offline reordering requires explicit conflict semantics. Live votes and music downloads remain outside this bonus scope.

### Backend deliverables

1. Extend/reuse existing playlist mutation contracts with stable operation IDs, entry IDs and expected revisions. Inspect existing idempotency first; do not create an incompatible second mutation system.
2. Specify durable duplicate detection, its retention period, and safe behavior when a client retries after the server committed but the response was lost. Reusing an operation ID with different payloads must be rejected.
3. Provide an authoritative snapshot/revision recovery path after reconnect. Full snapshot recovery is acceptable; a delta API is not required unless justified.
4. Recheck current authentication, resource access, editing rights and applicable entitlements for every replayed write. Cached permissions never authorize a mutation.
5. Define sequential replay: an acknowledged edit supplies the next revision; a conflict stops dependent queued edits and returns enough authorized state for explicit user review. Do not silently overwrite, rebase or discard edits.
6. Document outcomes for deleted resources, removed entries, unavailable songs, revoked invitations, expired sessions, conflicting edits and expired idempotency records. Preserve private-resource non-disclosure.

### Acceptance evidence

Test lost-response retries without duplicate entries; restart/reconnect replay; two users editing the same playlist; revoked permission before replay; playlist deletion; and conflicting operation-ID reuse. Client owns persistent cache/outbox, account isolation, pending indicators and recovery UI. Backend tests alone do not prove offline app restart behavior.

## 2. IoT / nearby-room discovery

### Intended experience

A physical broadcaster advertises an opaque BLE identifier. A real phone detects it and asks the API for the corresponding room, subject to normal access rules. Current plan explores a Mac or second phone broadcaster; hardware feasibility and evaluator acceptance still need demonstration. A static map or nearby list is insufficient.

### Backend deliverables

1. Use the approved cryptographically random opaque UUIDv4 as the application identifier; coordinate its BLE advertisement representation with the client during the hardware spike. Never use a Bluetooth MAC address, personal information or account token.
2. Persist a host-authorized mapping from identifier to active room. Support assignment, rotation and revocation with defined uniqueness/lifecycle rules.
3. Provide authenticated lookup returning only room information the caller may already access. Unknown, revoked, ended-room and inaccessible identifiers must not leak private room existence or metadata.
4. Invalidate discovery mappings when rooms end. Document expiration behavior and bounded/rate-limited lookup requests.
5. Keep discovery separate from joining, invitations and voting authorization. A broadcast identifier can be copied; neither BLE reception nor signal strength proves physical presence for location-restricted voting.

### Acceptance evidence

Test host-only mapping management, public/private lookup, non-invitees, rotation/revocation and ended rooms. Joint demo: actual broadcast → actual phone detection → authorized lookup → correct room. Client owns broadcaster tooling, native scanning, permissions and hardware testing. Stopping a broadcaster stops new detections; the backend cannot infer radio availability without a separately specified heartbeat.

## 3. Multiplatform support

### Intended experience

A separate responsive web client uses the same backend as mobile. Web implementation remains scheduled after mandatory mobile flows stabilize. Do not create a second backend or assume browser preview proves the bonus.

### Backend deliverables

1. Audit API and realtime contracts for platform-neutral behavior and consistent account/resource state across mobile and web.
2. Document browser authentication, refresh/logout and Google login requirements separately from native assumptions. Agree token transport/storage with the web owner; if cookies are used, specify CSRF protection and cookie attributes.
3. Configure explicit environment-based browser origins and applicable HTTP/WebSocket origin checks. Do not use permissive credentialed CORS as a shortcut.
4. Support authorized realtime subscriptions, reconnect/snapshot recovery and permission revocation across both clients. Reuse the mandatory collaboration infrastructure.
5. Document local/evaluation URLs and secure deployment assumptions. Browser/native music-provider differences require a separate client feasibility check.

### Acceptance evidence

Demonstrate mobile and web accounts seeing committed playlist/room changes, consistent permissions, reconnect recovery and independent logout behavior. Test disallowed origins and private-resource access. Frontend owns the actual web UI and browser playback integration.

## 4. Free / Plus subscriptions

### Intended experience

Users inspect offers, switch plans and see persistent, server-enforced capability differences. Current payment screens are previews. Plan names, exact limits and billing mode require an agreed product decision; do not invent prices or start charging users.

### Backend deliverables

1. Persist plan definitions, account subscription state and explicit capabilities/limits. Expose available offers and authenticated current plan, usage and entitlements.
2. Implement a documented plan-change lifecycle with idempotency, effective time and clear failure behavior. Distinguish demonstration switching from actual paid activation in contracts and documentation.
3. Enforce limits atomically on relevant mutations, including simultaneous creation requests. Client plan labels are never authorization.
4. Define non-destructive downgrade behavior: preserve existing content and block additional over-limit creation as agreed. State how pending offline writes are evaluated after a plan change.
5. Keep subscriptions separate from resource access. Plus never grants access to someone else's private room/playlist or bypasses invitations and vote eligibility. Required service functionality must remain demonstrable.
6. If real billing is selected later, use provider-managed payment collection, verified/idempotent webhooks and server-confirmed activation. Never store raw card details or accept a client claim that payment succeeded. Document cancellation and failed-payment behavior before implementation.

### Acceptance evidence

Test persistence after relogin, upgrade/downgrade, concurrent limit enforcement, direct API attempts bypassing the UI, replay after downgrade and private-resource separation. Demonstration switching must be identified honestly; evaluator acceptance of that scope is not established.

## 5. AI assistant — deferred until the AI hold is lifted

### Intended experience

The existing assistant helps users discover music/resources and may support explicitly approved app actions. Read `doc/AI_ASSISTANT.md` and inspect current tool definitions before proposing the integration. Existing client-side model access is not a production backend integration.

### Backend deliverables once resumed

1. Move model-provider credentials to server-only environment configuration. Never require a provider secret in an `EXPO_PUBLIC_*` variable or ship it in mobile/web bundles. Coordinate removal of the existing client transport when integrating.
2. Provide an authenticated assistant turn API with bounded input/history, timeouts, request IDs, account quotas/rate limits, cancellation behavior and predictable provider-error responses. Streaming is optional; specify it only if needed.
3. Resolve search/read tools against currently authorized backend data. Model-supplied IDs and user text are untrusted; the model cannot decide authorization or invent accessible resources.
4. Start with useful discovery/read operations. For any approved mutation tools, reuse normal domain services, revisions and idempotency, with a review/confirmation contract for consequential changes. Do not build a parallel permission system.
5. Return structured, validated resource references for existing client cards. Reauthorize resources when opened and avoid leaking private data through generated text, tool results or logs.
6. Define conversation retention and deletion. Do not persist history by default without an agreed need. Never forward app passwords, session tokens or unnecessary profile data to the model provider. Document transmitted fields and usage costs.
7. Bound tool loops and output sizes, allowlist tool names/arguments, and prevent arbitrary URL fetching, SQL or code execution. Provider or model failures must not break ordinary app flows.

### Acceptance evidence

Test cross-account/private-resource isolation, forged IDs, malicious instructions in resource descriptions, expired authentication, quota/provider failures and duplicate action requests. Demonstrate useful assistance with real authorized app data. Live provider transmission remains subject to existing data-sharing authorization; do not infer approval from this planning document.

## Delivery order and required handoff

1. Finish mandatory dependencies, including existing private-playlist invitation blockers, realtime recovery and actual playback/voting. Do not hide mandatory gaps behind bonus work.
2. Agree offline replay semantics and subscription capability definitions; deliver these as independently testable slices.
3. Implement the approved IoT mapping/lookup backend while the frontend evaluates hardware feasibility; backend completion does not replace the required joint device demonstration.
4. Prepare browser-compatible contracts for the later web client.
5. Resume AI only after the hold is lifted.

For each slice, provide:

- Implemented versus deferred behavior, migrations and environment-variable names with safe templates.
- Updated URL-accessible OpenAPI and realtime/tool documentation: methods, DTO examples, authorization, errors, revisions, idempotency and recovery semantics.
- Reproducible tests using isolated data, plus short two-account integration scenarios and setup instructions for evaluation.
- Explicit remaining frontend/hardware/provider dependencies. Do not label a bonus complete based solely on endpoints or mock tests.
- A history-preserving backend branch/merge handoff. Coordinate any backend-file conflicts with the owner; GPTato will not patch backend files.

## References

- `doc/BONUS_FRONTEND_PLAN.md`: established bonus boundaries and hardware proposal.
- `doc/PROJECT_PLAN.md`: project acceptance checklist.
- `doc/FRONTEND_INTEGRATION.md`: current integrations and backend blockers.
- `doc/AI_ASSISTANT.md`: current assistant implementation and deferred work.
- `doc/TEAM_RESPONSIBILITIES.md`: ownership rules.
- `backend/docs/playlists.md` and `backend/docs/rooms.md`: existing authoritative contracts to extend.

This is an implementation handoff, not a claim that the bonuses currently work or a guarantee of evaluator scoring.
