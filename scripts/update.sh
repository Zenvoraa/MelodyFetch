#!/usr/bin/env bash
set -Eeuo pipefail
[[ $EUID -eq 0 ]] || { echo "Run with sudo."; exit 1; }
APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
[[ -d "$APP_DIR/.git" ]] || { echo "MelodyFetch is not installed."; exit 1; }
systemctl stop "$SERVICE" 2>/dev/null || true
cd "$APP_DIR"
git fetch --depth 1 origin main
git reset --hard origin/main
npm install --omit=dev
"$APP_DIR/.venv/bin/pip" install --upgrade yt-dlp
chown -R melodyfetch:melodyfetch "$APP_DIR"
systemctl start "$SERVICE"
echo "MelodyFetch updated."
