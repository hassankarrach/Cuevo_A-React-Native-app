# Test on a physical phone outside the school network

This setup runs Cuevo on the school machine and uses two temporary internet tunnels: Expo's tunnel serves the app to Expo Go, and a Cloudflare Quick Tunnel connects the phone to the local API. The API and PostgreSQL remain on the school machine. The tunnel address is public, so use development data only and keep API authentication enabled.

1. Install Expo Go on the phone. On the school machine, install the mobile dependencies with `npm ci` in `mobile/`. For an iPhone, sign in to the same Expo account in Expo Go and with `npx expo login`.
2. Follow [the backend setup guide](../backend/README.md) to configure a local development database and email service, apply migrations, and run the API on `127.0.0.1:8000`. A fresh database has no existing accounts. Development verification emails go to the local Mailpit inbox, not to a real mailbox. Keep secrets in the ignored backend environment file.
3. Run an official `cloudflared` client directly on the school machine:

   ```sh
   cloudflared tunnel --url http://127.0.0.1:8000 --no-autoupdate
   ```

   Copy the HTTPS `trycloudflare.com` address it prints. This is a temporary public URL, changes on restart, and does not require a Cloudflare account. Docker's rootless network gave the tunnel a separate localhost and could not reach the host API, so the client was run directly on the host.
4. Put the address in the ignored `mobile/.env` file:

   ```sh
   EXPO_PUBLIC_API_URL=https://YOUR-TUNNEL.trycloudflare.com
   ```

5. In `mobile/`, run `npx expo start --tunnel --go --clear`, then scan its QR code with Expo Go on Android or the camera on iPhone. Keep the API, Cloudflare tunnel, and Expo server running. If the API tunnel changes, update `mobile/.env` and restart Expo with `--clear`.

On the school machine used here, npm and Expo caches and Docker data were kept under `/goinfre/hkarrach` because the personal directory was full. Expo's shell-only `__UNSAFE_EXPO_HOME_DIRECTORY` setting pointed to a private directory on goinfre containing the Expo login state; never commit or share that state.

Expo Go loaded the app on an Android phone over the Expo tunnel. The first API tunnel failed because its container could not reach the host API; it was replaced by a host-run tunnel, but a successful login through that replacement was not confirmed. Expo Go also cannot run native modules absent from its bundled runtime; those features need a development build.
