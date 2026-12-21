#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
WAS_ACTIVE=0
UPDATED=0

log(){ printf '\n[MelodyFetch][INFO] %s\n' "$*"; }
ok(){ printf '[MelodyFetch][ OK ] %s\n' "$*"; }
die(){ printf '\n[MelodyFetch][FAIL] %s\n' "$*" >&2; exit 1; }
on_error(){
  local code=$?
  printf '\n[MelodyFetch][FAIL] Update failed (exit %s). Success is NOT claimed.\n' "$code" >&2
  if [[ "$WAS_ACTIVE" == "1" ]]; then
    echo "[MelodyFetch][INFO] Attempting to bring the service back up."
    systemctl start "$SERVICE" || echo "[MelodyFetch][WARN] Could not restart service; inspect journalctl -u $SERVICE."
  fi
  exit "$code"
}
trap on_error ERR

[[ $EUID -eq 0 ]] || die "Run with sudo or as root."
[[ -d "$APP_DIR/.git" ]] || die "Git checkout not found at $APP_DIR. Reinstall using the official installer."
command -v npm >/dev/null 2>&1 || die "npm is missing."
[[ -x "$APP_DIR/.venv/bin/pip" ]] || die "Python virtual environment is missing. Reinstall the project first."
systemctl is-active --quiet "$SERVICE" && WAS_ACTIVE=1 || true

log "Fetching the latest version from GitHub."
cd "$APP_DIR"
git fetch --depth 1 origin main
git reset --hard origin/main
COMMIT="$(git rev-parse --short HEAD)"
ok "Source updated to commit $COMMIT."

log "Updating Node.js dependencies."
npm install --omit=dev --cache "$APP_DIR/.npm-cache"
ok "Node.js dependencies updated."

log "Updating yt-dlp in the project virtual environment."
"$APP_DIR/.venv/bin/pip" install --no-cache-dir --upgrade yt-dlp
"$APP_DIR/.venv/bin/yt-dlp" --version
ok "yt-dlp updated."

log "Applying project file ownership and restarting service."
chown -R melodyfetch:melodyfetch "$APP_DIR"
systemctl restart "$SERVICE"
systemctl is-active --quiet "$SERVICE" || die "Service did not become active after update."
UPDATED=1
ok "Service is active."

echo
ok "MELODYFETCH UPDATE COMPLETED SUCCESSFULLY."
echo "Updated commit: $COMMIT"
echo "Status: systemctl status $SERVICE --no-pager"
echo "Logs: journalctl -u $SERVICE -n 50 --no-pager"
