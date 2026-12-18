.PHONY: run

PYTHON ?= python3.12
VENV ?= .venv

# Override API_HOST if the selected address is not reachable from the phone.
API_HOST ?= $(shell ifconfig 2>/dev/null | awk '/inet / && $$2 != "127.0.0.1" { print $$2; exit }')

run:
	@set -eu; \
	command -v docker >/dev/null || { echo 'Docker is required.' >&2; exit 1; }; \
	command -v npm >/dev/null || { echo 'Node/npm is required.' >&2; exit 1; }; \
	test -f backend/.env || { echo 'Set up backend/.env first (see backend/README.md).' >&2; exit 1; }; \
	test -n '$(API_HOST)' || { echo 'Could not find a LAN address; use make run API_HOST=<your-ip>.' >&2; exit 1; }; \
	if ! test -x '$(VENV)/bin/uvicorn'; then \
		command -v '$(PYTHON)' >/dev/null || { echo 'Python 3.12 is required (see backend/README.md).' >&2; exit 1; }; \
		'$(PYTHON)' -m venv '$(VENV)'; \
		'$(VENV)/bin/python' -m pip install -r backend/requirements.txt; \
	fi; \
	if ! test -d mobile/node_modules; then (cd mobile && npm ci); fi; \
	docker compose -f backend/docker-compose.yml up -d --wait postgres mailpit; \
	(cd backend && '../$(VENV)/bin/alembic' upgrade head); \
	(cd backend && exec '../$(VENV)/bin/uvicorn' app.main:app --host 0.0.0.0 --port 8000) & api_pid=$$!; \
	trap 'kill $$api_pid 2>/dev/null || true; wait $$api_pid 2>/dev/null || true' EXIT INT TERM; \
	echo "API: http://$(API_HOST):8000"; \
	echo 'Scan the Expo QR code below with a phone on the same network.'; \
	(cd mobile && EXPO_PUBLIC_API_URL='http://$(API_HOST):8000' npm run start -- --lan --max-workers 2)
