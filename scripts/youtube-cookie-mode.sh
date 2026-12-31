#!/usr/bin/env bash
set -Eeuo pipefail
APP_DIR="/opt/melodyfetch"
DATA_DIR="$APP_DIR/data"
SETTINGS="$DATA_DIR/settings.json"
MODE="${1:-}"
[[ $EUID -eq 0 ]] || { echo "Run as root: bash scripts/youtube-cookie-mode.sh manual|chrome|auto" >&2; exit 1; }
[[ "$MODE" =~ ^(manual|chrome|auto)$ ]] || { echo "Usage: bash scripts/youtube-cookie-mode.sh manual|chrome|auto"; exit 2; }
if [[ "$MODE" == "manual" ]]; then
  [[ -s "$DATA_DIR/youtube-cookies.txt" ]] || { echo "Manual cookies.txt not found. Upload cookies in Telegram first."; exit 1; }
fi
[[ -d "$APP_DIR" ]] || { echo "MelodyFetch is not installed at $APP_DIR"; exit 1; }
if [[ "$MODE" == "chrome" || "$MODE" == "auto" ]]; then
  [[ -d "$DATA_DIR/chrome-profile/Default" ]] || { echo "Chrome profile not found at $DATA_DIR/chrome-profile. Run setup-chrome.sh and sign in to YouTube first."; exit 1; }
fi
if [[ "$MODE" == "auto" ]]; then
  [[ -s "$DATA_DIR/youtube-cookies.txt" ]] || { echo "Auto mode requires a manual YouTube cookies.txt fallback. Upload it in Telegram first."; exit 1; }
fi
install -d -o melodyfetch -g melodyfetch -m 700 "$DATA_DIR"
node - "$SETTINGS" "$MODE" <<'NODE'
const fs = require('node:fs');
const file = process.argv[2];
const mode = process.argv[3];
let settings = {};
try { settings = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
settings.youtubeCookieMode = mode;
if (mode === 'manual' || mode === 'auto') settings.youtubeCookiesEnabled = true;
fs.writeFileSync(file, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
fs.chmodSync(file, 0o600);
NODE
chown melodyfetch:melodyfetch "$SETTINGS"
chmod 600 "$SETTINGS"
systemctl restart melodyfetch
echo "YouTube cookie mode set to: $MODE"
