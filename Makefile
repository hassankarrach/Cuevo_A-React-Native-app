.PHONY: run

# Override API_HOST if the selected address is not reachable from the phone.
API_HOST ?= $(shell ifconfig 2>/dev/null | awk '/inet / && $$2 != "127.0.0.1" { print $$2; exit }')

run:
	@set -eu; \
	command -v docker >/dev/null || { echo 'Docker is required.' >&2; exit 1; }; \
	command -v npm >/dev/null || { echo 'Node/npm is required.' >&2; exit 1; }; \
	test -x backend/.venv/bin/uvicorn || { echo 'Set up backend/.venv first (see backend/README.md).' >&2; exit 1; }; \
	test -f backend/.env || { echo 'Set up backend/.env first (see backend/README.md).' >&2; exit 1; }; \
	test -d mobile/node_modules || { echo 'Run npm ci in mobile/ first.' >&2; exit 1; }; \
	test -n '$(API_HOST)' || { echo 'Could not find a LAN address; use make run API_HOST=<your-ip>.' >&2; exit 1; }; \
	trap 'kill $$api_pid 2>/dev/null || true; wait $$api_pid 2>/dev/null || true' EXIT INT TERM; \
	docker compose -f backend/docker-compose.yml up -d --wait postgres mailpit; \
	(cd backend && .venv/bin/alembic upgrade head); \
	(cd backend && exec .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000) & api_pid=$$!; \
	echo "API: http://$(API_HOST):8000"; \
	echo 'Scan the Expo QR code below with a phone on the same network.'; \
	(cd mobile && EXPO_PUBLIC_API_URL='http://$(API_HOST):8000' npm run start -- --lan --max-workers 2)
