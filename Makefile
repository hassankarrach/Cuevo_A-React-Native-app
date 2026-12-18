.PHONY: run

PYTHON_VERSION ?= 3.12.12
VENV ?= backend/.venv

# Override API_HOST if the selected address is not reachable from the phone.
API_HOST ?= $(shell ifconfig 2>/dev/null | awk '/inet / && $$2 != "127.0.0.1" { print $$2; exit }')

run:
	@set -eu; \
	command -v docker >/dev/null || { echo 'Docker is required.' >&2; exit 1; }; \
	command -v npm >/dev/null || { echo 'Node/npm is required.' >&2; exit 1; }; \
	test -f backend/.env || { echo 'Set up backend/.env first (see backend/README.md).' >&2; exit 1; }; \
	test -n '$(API_HOST)' || { echo 'Could not find a LAN address; use make run API_HOST=<your-ip>.' >&2; exit 1; }; \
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
	trap 'kill $$api_pid 2>/dev/null || true; wait $$api_pid 2>/dev/null || true' EXIT INT TERM; \
	echo "API: http://$(API_HOST):8000"; \
	echo 'Scan the Expo QR code below with a phone on the same network.'; \
	(cd mobile && EXPO_PUBLIC_API_URL='http://$(API_HOST):8000' npm run start -- --lan --max-workers 2)

