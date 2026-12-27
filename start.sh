#!/usr/bin/env bash
# Starts the Offcut studio. First run installs what it needs (a few minutes, about 3 GB).
set -e
cd "$(dirname "$0")"
command -v ffmpeg >/dev/null || { echo "Please install ffmpeg first (Mac: brew install ffmpeg. Linux: sudo apt install ffmpeg)."; exit 1; }
command -v deno >/dev/null || command -v node >/dev/null || echo "Note: YouTube links also need Deno or Node.js 22+ (https://deno.com)."
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q -r server/requirements.txt
.venv/bin/pip install -q -U "yt-dlp[default]" || true   # sites change often; keep this fresh
PORT="${PORT:-8000}"
export OFFCUT_APP="${OFFCUT_APP-https://offcut-studio-seven.vercel.app}"   # the hosted app that may use this server
if command -v cloudflared >/dev/null; then
  echo "Look for the https://….trycloudflare.com address below and open it on your phone."
  cloudflared tunnel --url "http://127.0.0.1:$PORT" & trap 'kill $!' EXIT
else
  echo "On this computer: http://localhost:$PORT   (install cloudflared to use it on your phone)"
fi
.venv/bin/python -m uvicorn app:app --app-dir server --host 127.0.0.1 --port "$PORT"
