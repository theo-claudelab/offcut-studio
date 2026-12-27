#!/usr/bin/env bash
# Starts the Offcut studio server. The first run downloads what it needs into this folder.
set -e
cd "$(dirname "$0")"
PORT="${PORT:-8000}"
APP="https://offcut-studio-seven.vercel.app"
export OFFCUT_APP="${OFFCUT_APP-$APP}"   # the hosted app that may use this server
BIN="$PWD/.tools"; mkdir -p "$BIN"; export PATH="$BIN:$PATH"
has() { command -v "$1" >/dev/null 2>&1; }
get() { curl -fL --retry 3 --progress-bar -o "$2" "$1"; }
GH=https://github.com
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)  cf=linux-amd64;       dn=x86_64-unknown-linux-gnu;;
  Linux-aarch64) cf=linux-arm64;       dn=aarch64-unknown-linux-gnu;;
  Darwin-arm64)  cf=darwin-arm64.tgz;  dn=aarch64-apple-darwin;;
  Darwin-x86_64) cf=darwin-amd64.tgz;  dn=x86_64-apple-darwin; echo "Note: the AI splitter may not install on Intel Macs.";;
  *) echo "Offcut's server runs on Linux, on a Mac, or on Windows through WSL."; exit 1;;
esac

if ! has ffmpeg || ! has ffprobe; then
  echo "Installing ffmpeg. This may ask for your computer's password."
  if has brew; then brew install ffmpeg
  elif has apt-get; then sudo apt-get update && sudo apt-get install -y ffmpeg
  elif has dnf; then sudo dnf install -y ffmpeg-free
  elif has pacman; then sudo pacman -S --needed --noconfirm ffmpeg
  else echo "Please install ffmpeg first. On a Mac, install Homebrew from https://brew.sh, then run this again."; exit 1; fi
fi
if ! has uv; then
  echo "Getting uv, which installs Python and the server's parts."
  get $GH/astral-sh/uv/releases/latest/download/uv-installer.sh "$BIN/uv.sh"
  UV_UNMANAGED_INSTALL="$BIN" sh "$BIN/uv.sh" -q; rm -f "$BIN/uv.sh"
fi
echo "Checking the server's parts. The first time takes several minutes."
[ -x .venv/bin/python ] || uv venv -q --python 3.13 .venv
# "auto" picks the small build when there's no graphics card.
uv pip install -q -p .venv --torch-backend auto -r server/requirements.txt || { echo "Trying the larger download instead."; uv pip install -q -p .venv -r server/requirements.txt; }
uv pip install -q -p .venv -U "yt-dlp[default]" || true   # sites change often; keep this fresh
if ! has deno; then
  echo "Getting Deno, which YouTube links need."
  { get $GH/denoland/deno/releases/latest/download/deno-$dn.zip "$BIN/deno.zip" && .venv/bin/python -m zipfile -e "$BIN/deno.zip" "$BIN" && chmod +x "$BIN/deno"; } || echo "Couldn't get Deno, so YouTube links may fail."
  rm -f "$BIN/deno.zip"
fi
if ! has cloudflared; then
  echo "Getting cloudflared, which gives your phone a secure address."
  case $cf in
    *.tgz) get $GH/cloudflare/cloudflared/releases/latest/download/cloudflared-$cf "$BIN/cf.tgz" && tar xzf "$BIN/cf.tgz" -C "$BIN" || true;;
    *) get $GH/cloudflare/cloudflared/releases/latest/download/cloudflared-$cf "$BIN/cf.part" && chmod +x "$BIN/cf.part" && mv "$BIN/cf.part" "$BIN/cloudflared" || true;;
  esac
  rm -f "$BIN/cf.tgz" "$BIN/cf.part"
fi

export OFFCUT_CODE="${OFFCUT_CODE:-$(.venv/bin/python server/linkcode.py)}"
LOG="$(mktemp)"; pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true; rm -f "$LOG"' EXIT
trap 'exit 0' INT TERM
.venv/bin/python -m uvicorn app:app --app-dir server --host 127.0.0.1 --port "$PORT" --no-access-log --log-level warning & pids+=($!); server=$!
for _ in $(seq 60); do
  kill -0 $server 2>/dev/null || { echo "The server stopped. If port $PORT is busy, try: PORT=8010 ./start.sh"; exit 1; }
  curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1 && break; sleep 1
done
URL=""
if has cloudflared; then
  cloudflared tunnel --url "http://127.0.0.1:$PORT" >"$LOG" 2>&1 & pids+=($!)
  for _ in $(seq 40); do URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG" | grep -v '//api\.' | head -1 || true)"; [ -n "$URL" ] && break; sleep 1; done
  [ -n "$URL" ] || { echo "Couldn't get an address for your phone:"; tail -3 "$LOG"; }
fi
echo; echo "  Offcut is running. Keep this window open. Press Ctrl+C to stop."; echo
if [ -n "$URL" ]; then
  first="${OFFCUT_APP%%,*}"; link="$URL"; [ -z "$first" ] || link="$first/#server=$URL"
  .venv/bin/python -c 'import segno, sys; segno.make(sys.argv[1]).terminal(compact=True)' "$link" || true
  echo "  Scan this with your phone to open Offcut, then type the code."
  echo "  Or in Offcut: palette button, Link a server."; echo
  echo "  Address:  $URL"
else
  echo "  Address:  http://localhost:$PORT  (this computer only)"
fi
echo "  Code:     $OFFCUT_CODE"; echo
echo "  Both are new each time you start. Only share the code with people who may use your computer for this."
wait $server
