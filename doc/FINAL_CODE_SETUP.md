# Final code setup for school evaluation

This is the release setup plan, not a claim that the current checkout is ready to ship. The evaluation sheet requires the group to set up the repository on the evaluation machine. Each correction session may use a fresh clone and a different Linux machine.

## One reusable Android APK

Before the final APK is built, add a **Server address** field to the native app before sign-in. It must accept the HTTPS URL of the evaluation machine's forwarded API port, validate it, save it locally, and use it for every API and account/resource WebSocket connection. Changing the address must clear the previous server's session and account-scoped cached data before connecting. Show the active address and provide a way to change it before login. Test login, a REST read, and a live room update after changing addresses.

The current `mobile/eas.json` preview build hardcodes a Mac LAN IP in `EXPO_PUBLIC_API_URL`; remove that dependency from the final evaluation build after the configurable address works. Build and install **one** APK, then reuse it in each correction session by entering that session's forwarded URL. A fresh VS Code port forward does not guarantee the same URL. Do not rebuild the APK for each evaluator.

## Setup on each evaluation machine

1. Clone the submitted repository. Create the required local `.env` files during evaluation; do not commit credentials or keys. Start PostgreSQL, apply existing migrations, and start the FastAPI service on port 8000. Verify `http://127.0.0.1:8000/health` on that machine.
2. In that machine's VS Code **Ports** panel, forward port **8000** and set **Port Visibility → Public**. Copy the generated HTTPS URL. Keep VS Code, the port forward, and the API running during the demo.
3. On the phone, enter the complete forwarded HTTPS URL in Cuevo's Server address field. Sign in and verify a room or playlist read. Use the web client on the evaluation machine with a second account for collaboration; test a vote or playlist edit between browser and phone.
4. Configure the backend's exact HTTP and WebSocket origin allowlists for the actual browser and native origins seen in this session. Backend configuration and any backend change belong to the backend teammate. Verify a live WebSocket update rather than assuming that REST access proves realtime access.

The first phone test can use a temporary `python3 -m http.server` on port 8000 to confirm the forwarded URL is reachable. Stop that server before starting the API. Microsoft's first-visit warning in a phone browser is expected; Cuevo's JSON API requests should bypass it, but verify this with the built APK. Do not expose repository files through the temporary file server.

## Final acceptance before shipping

- Rehearse from a fresh clone on a Linux machine with no preexisting project environment. Record the exact install, database, migration, API, web, and port-forward commands in this document once verified.
- Confirm the APK can switch between two forwarded URLs without rebuilding and cannot carry a prior server's credentials or cached account data to the new server.
- Verify registration/login, room voting and playback, playlist collaboration, reconnect, Plus demo activation, and offline restart/replay on the intended devices. Demonstrate BLE with real compatible hardware if claiming the IoT bonus.
- Run mobile typecheck, lint and client tests; web production build; backend tests and CI. Resolve failures and keep the known-limitations list accurate.

The evaluation requirements are in [`backend/docs/evaluation_sheet.pdf`](../backend/docs/evaluation_sheet.pdf); the current integration status is in [`FRONTEND_INTEGRATION.md`](FRONTEND_INTEGRATION.md).
