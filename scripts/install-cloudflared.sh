#!/bin/sh
set -eu

# Keep the download local to this checkout; no sudo or global installation.
destination=${1:?Usage: install-cloudflared.sh DESTINATION}
if test -x "$destination"; then
    exit 0
fi
command -v curl >/dev/null || { echo 'curl is required to download cloudflared.' >&2; exit 1; }
case "$(uname -s)" in
    Linux) platform=linux ;;
    Darwin) platform=darwin ;;
    *) echo 'Automatic cloudflared installation supports Linux and macOS only.' >&2; exit 1 ;;
esac
case "$(uname -m)" in
    x86_64|amd64) architecture=amd64 ;;
    arm64|aarch64) architecture=arm64 ;;
    *) echo 'Unsupported cloudflared architecture; install cloudflared manually.' >&2; exit 1 ;;
esac
asset="cloudflared-$platform-$architecture"
if test "$platform" = darwin; then asset="$asset.tgz"; fi
mkdir -p "$(dirname "$destination")"
work_dir=$(mktemp -d "$(dirname "$destination")/.cloudflared-install.XXXXXX")
trap 'rm -rf "$work_dir"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
echo 'Downloading cloudflared from the official Cloudflare release...'
curl --fail --location --retry 3 --connect-timeout 20 --max-time 300 \
    "https://github.com/cloudflare/cloudflared/releases/latest/download/$asset" \
    --output "$work_dir/download"
if test "$platform" = darwin; then
    tar -xzf "$work_dir/download" -C "$work_dir" cloudflared
else
    mv "$work_dir/download" "$work_dir/cloudflared"
fi
chmod 755 "$work_dir/cloudflared"
"$work_dir/cloudflared" --version
mv "$work_dir/cloudflared" "$destination"
