# Cuevo Web

Standalone Next.js Pages Router client with a responsive Home, Rooms, and Playlists. The Expo app supplies Cuevo’s brand, artwork, and shared API adapters. Browser layouts, navigation, and components live here in `web/`.

From this directory, install the locked dependencies and launch the local preview. Use the Mac’s current LAN IP in the API URL.

```sh
npm ci
NEXT_PUBLIC_API_URL='http://10.32.97.148:8000' npm run dev
```

Open the preview at `http://10.32.97.148:8082`. The API must allow the exact preview Origin for HTTP and WebSockets. Stop any other frontend using port 8082 before launching the standalone client. For a production preview, run `npm run build` with the same API environment variable, then `npm start`.

Sign in with an existing verified account, choose a room, and vote on an upcoming track. Clicking your vote again withdraws it. The browser uses the shared room state. A browser host can start, pause, restart or skip Audius playback, and the audio plays on the host device. Open a playlist to see its tracks. When the API grants editing permission, you can add catalog tracks, reorder them, and remove them. Room and playlist details refresh over their WebSockets. Sessions are saved in browser session storage and restored on refresh in the same tab. Signing out clears the saved session.

The header has the mobile account menu, including profile editing, account settings, light/dark appearance, help, and sign-out. The notification panel supports reading and listing server notifications.
