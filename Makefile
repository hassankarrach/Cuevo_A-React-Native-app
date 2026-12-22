.PHONY: run

PYTHON ?= python3
VENV ?= backend/.venv
CLOUDFLARED_DIR ?= /goinfre/$(USER)/bin

export PYTHON VENV CLOUDFLARED_DIR

# Keep npm downloads off the quota-limited home filesystem.
export npm_config_cache := $(CURDIR)/.tools/npm-cache

# Keep Metro's cache in the repository's writable tool directory. Some shared
# environments leave stale, inaccessible entries under the system /tmp.
export TMPDIR := $(CURDIR)/.tools/tmp

# Keep shell newlines without requiring .ONESHELL (older macOS make lacks it).
define CUEVO_RUN_SCRIPT
fail() {
    echo "$$*" >&2
    exit 1
}

check_env() {
    if ! test -f backend/.env; then
        fail 'Missing backend/.env. Set it up first by running: cp backend/.env.example backend/.env — then add your secrets manually before rerunning make.'
    fi
}

require_command() {
    command -v "$$1" >/dev/null || fail "$$1 is required."
}

find_cloudflared() {
    cloudflared_bin=$$(command -v cloudflared || true)
    if test -z "$$cloudflared_bin" && test -x "$$CLOUDFLARED_DIR/cloudflared"; then
        cloudflared_bin="$$CLOUDFLARED_DIR/cloudflared"
    fi
    if test -z "$$cloudflared_bin" && test -x "$$PWD/.tools/cloudflared"; then
        cloudflared_bin="$$PWD/.tools/cloudflared"
    fi
    if test -z "$$cloudflared_bin"; then
        echo "Installing cloudflared into $$CLOUDFLARED_DIR..."
        mkdir -p "$$CLOUDFLARED_DIR"
        os=$$(uname -s)
        arch=$$(uname -m)
        case "$$os/$$arch" in
            Linux/x86_64|Linux/amd64) url='https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64' ;;
            Linux/aarch64|Linux/arm64) url='https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64' ;;
            Darwin/x86_64) url='https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-amd64.tgz' ;;
            Darwin/arm64) url='https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-arm64.tgz' ;;
            *) fail "Unsupported OS/architecture: $$os/$$arch" ;;
        esac
        tmp_dl=$$(mktemp "$$CLOUDFLARED_DIR/cloudflared.XXXXXX")
        if command -v curl >/dev/null 2>&1; then
            curl -fsSL "$$url" -o "$$tmp_dl" || { rm -f "$$tmp_dl"; fail 'Failed to download cloudflared.'; }
        elif command -v wget >/dev/null 2>&1; then
            wget -qO "$$tmp_dl" "$$url" || { rm -f "$$tmp_dl"; fail 'Failed to download cloudflared.'; }
        else
            rm -f "$$tmp_dl"
            fail 'curl or wget is required to download cloudflared.'
        fi
        case "$$url" in
            *.tgz)
                tar -xzf "$$tmp_dl" -C "$$CLOUDFLARED_DIR" cloudflared || { rm -f "$$tmp_dl"; fail 'Failed to extract cloudflared.'; }
                rm -f "$$tmp_dl"
                ;;
            *)
                mv "$$tmp_dl" "$$CLOUDFLARED_DIR/cloudflared"
                ;;
        esac
        chmod +x "$$CLOUDFLARED_DIR/cloudflared"
        cloudflared_bin="$$CLOUDFLARED_DIR/cloudflared"
    fi

    case ":$$PATH:" in
        *":$$CLOUDFLARED_DIR:"*) ;;
        *) export PATH="$$CLOUDFLARED_DIR:$$PATH" ;;
    esac

    if test -n "$${HOME:-}" && { ! test -f "$$HOME/.zshrc" || ! grep -Fq "$$CLOUDFLARED_DIR" "$$HOME/.zshrc"; }; then
        printf '\n# Added by cuevo Makefile\nexport PATH="%s:$$PATH"\n' "$$CLOUDFLARED_DIR" >> "$$HOME/.zshrc"
    fi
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

check_env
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
	@mkdir -p "$(TMPDIR)"
	@sh -eu -c "$$CUEVO_RUN_SCRIPT"

