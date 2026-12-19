.PHONY: run

PYTHON_VERSION ?= 3.12.12
VENV ?= backend/.venv

# Tunnel mode works across networks; use make MODE=lan for local Wi-Fi.
MODE ?= tunnel

# Override API_HOST if the selected address is not reachable from the phone.
API_HOST ?= $(shell ifconfig 2>/dev/null | awk '/inet / && $$2 != "127.0.0.1" { print $$2; exit }')

run:
	@set -eu; \
	command -v docker >/dev/null || { echo 'Docker is required.' >&2; exit 1; }; \
	command -v npm >/dev/null || { echo 'Node/npm is required.' >&2; exit 1; }; \
	test -f backend/.env || { echo 'Set up backend/.env first (see backend/README.md).' >&2; exit 1; }; \
	case '$(MODE)' in \
		tunnel) cloudflared_bin=$$(command -v cloudflared || true); \
			if test -z "$$cloudflared_bin"; then \
				cloudflared_bin="$$PWD/.tools/cloudflared"; \
				sh scripts/install-cloudflared.sh "$$cloudflared_bin"; \
			fi ;; \
		lan) test -n '$(API_HOST)' || { echo 'Could not find a LAN address; use make MODE=lan API_HOST=<your-ip>.' >&2; exit 1; } ;; \
		*) echo 'MODE must be tunnel or lan.' >&2; exit 1 ;; \
	esac; \
	case '$(VENV)' in /*) venv_dir='$(VENV)' ;; *) venv_dir="$$PWD/$(VENV)" ;; esac; \
	if ! test -x "$$venv_dir/bin/uvicorn"; then \
		command -v pyenv >/dev/null || { echo 'pyenv is required (install it and run: pyenv install $(PYTHON_VERSION)).' >&2; exit 1; }; \
		pyenv versions --bare | grep -Fqx '$(PYTHON_VERSION)' || { echo 'Python $(PYTHON_VERSION) is not installed in pyenv (run: pyenv install $(PYTHON_VERSION)).' >&2; exit 1; }; \
		pyenv local '$(PYTHON_VERSION)'; \
		py_bin="$$(PYENV_VERSION='$(PYTHON_VERSION)' pyenv which python)"; \
		"$$py_bin" -m venv "$$venv_dir"; \
		"$$venv_dir/bin/python" -m pip install -r backend/requirements.txt; \
	fi; \
	if ! test -d mobile/node_modules; then (cd mobile && npm ci); fi; \
	docker compose -f backend/docker-compose.yml up -d --wait postgres mailpit; \
	(cd backend && "$$venv_dir/bin/alembic" upgrade head); \
	(cd backend && exec "$$venv_dir/bin/uvicorn" app.main:app --host 0.0.0.0 --port 8000) & api_pid=$$!; \
	tunnel_pid=; tunnel_log=; \
	cleanup() { \
		if test -n "$$tunnel_pid"; then kill "$$tunnel_pid" 2>/dev/null || true; wait "$$tunnel_pid" 2>/dev/null || true; fi; \
		kill "$$api_pid" 2>/dev/null || true; wait "$$api_pid" 2>/dev/null || true; \
		if test -n "$$tunnel_log"; then rm -f "$$tunnel_log"; fi; \
	}; \
	trap cleanup EXIT; trap 'exit 130' INT; trap 'exit 143' TERM; \
	api_url='http://$(API_HOST):8000'; \
	if test '$(MODE)' = tunnel; then \
		tunnel_log=$$(mktemp); \
		"$$cloudflared_bin" tunnel --url http://127.0.0.1:8000 --no-autoupdate >"$$tunnel_log" 2>&1 & tunnel_pid=$$!; \
		echo 'Waiting for the API tunnel...'; \
		attempt=0; api_url=; \
		while test "$$attempt" -lt 60; do \
			api_url=$$(sed -n 's/.*\(https:\/\/[a-z0-9-]*\.trycloudflare\.com\).*/\1/p' "$$tunnel_log" | head -n 1); \
			test -z "$$api_url" || break; \
			kill -0 "$$tunnel_pid" 2>/dev/null || break; \
			sleep 1; attempt=$$((attempt + 1)); \
		done; \
		if test -z "$$api_url"; then cat "$$tunnel_log" >&2; echo 'API tunnel failed to start.' >&2; exit 1; fi; \
		echo 'Scan the Expo QR code below; your phone can use another network.'; \
	else \
		echo 'Scan the Expo QR code below with a phone on the same network.'; \
	fi; \
	echo "API: $$api_url"; \
	(cd mobile && EXPO_PUBLIC_API_URL="$$api_url" npm run start -- --$(MODE) --clear --max-workers 2)
