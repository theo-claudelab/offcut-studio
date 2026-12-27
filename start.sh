#!/usr/bin/env bash
# Starts the Offcut studio server. The first run installs what it needs (several GB).
set -e
cd "$(dirname "$0")"
PORT="${PORT:-8000}"
export OFFCUT_APP="${OFFCUT_APP-https://offcut-studio-seven.vercel.app}"   # the hosted app that may use this server

# Demucs needs a recent Python; the one that comes with a Mac is too old.
PY=""
for p in python3.13 python3.12 python3.11 python3.10 python3; do
  if command -v $p >/dev/null && $p -c 'import sys; sys.exit(not (3, 10) <= sys.version_info[:2] <= (3, 13))' 2>/dev/null; then PY=$p; break; fi
done
need=()
[ -n "$PY" ] || need+=(python@3.13)
command -v ffmpeg >/dev/null || need+=(ffmpeg)
command -v deno >/dev/null || need+=(deno)
command -v cloudflared >/dev/null || need+=(cloudflared)
if [ ${#need[@]} -gt 0 ]; then
  if command -v brew >/dev/null; then
    read -r -p "Offcut needs: ${need[*]}. Install with Homebrew now? [y/N] " a
    case "$a" in [yY]*) brew install "${need[@]}"; [ -n "$PY" ] || PY="$(brew --prefix)/bin/python3.13";; esac
  else
    echo "Missing: ${need[*]}"
    [ "$(uname)" = Darwin ] && echo "Install Homebrew from https://brew.sh, then run this again and it will offer to install them."
  fi
fi
[ -n "$PY" ] && command -v ffmpeg >/dev/null || { echo "Python 3.10 to 3.13 and ffmpeg are required, so Offcut can't start yet."; exit 1; }
command -v deno >/dev/null || command -v node >/dev/null || echo "Note: YouTube links won't work until Deno is installed (https://deno.com)."

[ -x .venv/bin/python ] || "$PY" -m venv .venv
echo "Checking the server's parts. The first time takes several minutes."
.venv/bin/python -m pip install -q --disable-pip-version-check -r server/requirements.txt
.venv/bin/python -m pip install -q --disable-pip-version-check -U "yt-dlp[default]" || true   # sites change often; keep this fresh

LOG="$(mktemp)"; pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true; rm -f "$LOG"' EXIT
trap 'exit 0' INT TERM
.venv/bin/python -m uvicorn app:app --app-dir server --host 127.0.0.1 --port "$PORT" --no-access-log & pids+=($!); server=$!
for _ in $(seq 60); do
  kill -0 $server 2>/dev/null || { echo "The server stopped. If port $PORT is busy, try: PORT=8010 ./start.sh"; exit 1; }
  curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1 && break; sleep 1
done
URL=""
if command -v cloudflared >/dev/null; then
  cloudflared tunnel --url "http://127.0.0.1:$PORT" >"$LOG" 2>&1 & pids+=($!)
  for _ in $(seq 40); do URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG" | grep -v '//api\.' | head -1 || true)"; [ -n "$URL" ] && break; sleep 1; done
  [ -n "$URL" ] || { echo "Couldn't get a phone address:"; tail -3 "$LOG"; }
fi
echo; echo "  Offcut is running. Keep this window open; press Ctrl+C to stop."
echo "  On this computer: http://localhost:$PORT"
if [ -n "$URL" ]; then
  echo "  For your phone:   $URL"; echo
  .venv/bin/python -c 'import segno, sys; segno.make(sys.argv[1]).terminal(compact=True)' "$URL" || true
  echo "  In the Offcut app: palette button, Studio server, paste the phone address, Connect."
  echo "  Or scan the code to use Offcut right there. The address is new each time, so don't post it."
fi
wait $server
