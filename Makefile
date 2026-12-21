.PHONY: run

PYTHON ?= python3
VENV ?= backend/.venv

export PYTHON VENV

# Keep npm downloads off the quota-limited home filesystem.
export npm_config_cache := $(CURDIR)/.tools/npm-cache

# Keep shell newlines without requiring .ONESHELL (older macOS make lacks it).
define CUEVO_RUN_SCRIPT
fail() {
    echo "$$*" >&2
    exit 1
}

require_command() {
    command -v "$$1" >/dev/null || fail "$$1 is required."
}

find_cloudflared() {
    cloudflared_bin=$$(command -v cloudflared || true)
    if test -z "$$cloudflared_bin" && test -x "$$PWD/.tools/cloudflared"; then
        cloudflared_bin="$$PWD/.tools/cloudflared"
    fi
    test -n "$$cloudflared_bin" || fail 'cloudflared is not installed. Install it manually on PATH (or at .tools/cloudflared), then rerun make.'
}

install_dependencies() {
    case "$$VENV" in
        /*) venv_dir=$$VENV ;;
        *) venv_dir="$$PWD/$$VENV" ;;
    esac

    if ! test -x "$$venv_dir/bin/uvicorn"; then
        require_command "$$PYTHON"
        "$$PYTHON" -m venv "$$venv_dir"
        "$$venv_dir/bin/python" -m pip install -r backend/requirements.txt
    fi
    if ! test -x mobile/node_modules/.bin/expo; then
        (cd mobile && npm ci)
    fi
    if ! test -x web/node_modules/.bin/next; then
        (cd web && npm ci)
    fi
}

prepare_database() {
    docker compose -f backend/docker-compose.yml up -d --wait postgres mailpit
    (cd backend && "$$venv_dir/bin/alembic" upgrade head)
    (cd backend && "$$venv_dir/bin/python" -m app.dev_seed)
    (cd backend && "$$venv_dir/bin/python" -m app.catalog.importer)
}

cleanup() {
    for pid in "$$web_pid" "$$tunnel_pid" "$$api_pid"; do
        if test -n "$$pid"; then
            kill "$$pid" 2>/dev/null || true
            wait "$$pid" 2>/dev/null || true
        fi
    done
    if test -n "$$tunnel_log"; then
        rm -f "$$tunnel_log"
    fi
}

start_tunnel() {
    tunnel_log=$$(mktemp)
    "$$cloudflared_bin" tunnel --url http://127.0.0.1:8000 --no-autoupdate >"$$tunnel_log" 2>&1 &
    tunnel_pid=$$!
    echo 'Waiting for the API tunnel...'

    attempt=0
    api_url=
    while test "$$attempt" -lt 60; do
        api_url=$$(sed -n 's/.*\(https:\/\/[a-z0-9-]*\.trycloudflare\.com\).*/\1/p' "$$tunnel_log" | head -n 1)
        test -z "$$api_url" || break
        kill -0 "$$tunnel_pid" 2>/dev/null || break
        sleep 1
        attempt=$$((attempt + 1))
    done
    if test -z "$$api_url"; then
        cat "$$tunnel_log" >&2
        fail 'API tunnel failed to start.'
    fi
}

require_command docker
require_command npm
require_command node
find_cloudflared
install_dependencies
prepare_database

api_pid=
web_pid=
tunnel_pid=
tunnel_log=
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

(cd backend && exec "$$venv_dir/bin/uvicorn" app.main:app --host 0.0.0.0 --port 8000) &
api_pid=$$!

start_tunnel
echo 'Scan the Expo QR code below; your phone can use another network.'

(cd web && NEXT_PUBLIC_API_URL=http://127.0.0.1:8000 exec node node_modules/next/dist/bin/next dev --webpack -H 0.0.0.0 -p 8082) &
web_pid=$$!
echo 'Web (Next.js): http://localhost:8082'
echo "API: $$api_url"
(cd mobile && EXPO_PUBLIC_API_URL="$$api_url" npm run start -- --tunnel --clear --max-workers 2)
endef
export CUEVO_RUN_SCRIPT

# Start the API tunnel, Next.js, and the mobile server in tunnel mode.
run:
	@sh -eu -c "$$CUEVO_RUN_SCRIPT"
