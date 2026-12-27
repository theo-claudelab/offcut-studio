#!/usr/bin/env bash
# Installs or updates the Offcut studio server in your home folder, then starts it.
# Guide: https://offcut-studio-seven.vercel.app/server.html
set -e
main() {
  dir="${OFFCUT_DIR:-$HOME/offcut-studio-main}"
  if [ -d "$dir/.git" ]; then echo "Using your copy in $dir."
  else
    echo "Putting Offcut in $dir"
    tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
    curl -fsSL --retry 3 -o "$tmp/o.tgz" "${OFFCUT_SRC:-https://github.com/theo-claudelab/offcut-studio/archive/refs/heads/main.tar.gz}"
    mkdir -p "$dir"; tar xzf "$tmp/o.tgz" -C "$dir" --strip-components=1
    rm -rf "$tmp"; trap - EXIT
  fi
  exec "$dir/start.sh"
}
main "$@"
