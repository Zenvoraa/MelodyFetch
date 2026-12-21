#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
WAS_ACTIVE=0
ENV_BACKUP=""

log(){ printf '\n[MelodyFetch][INFO] %s\n' "$*"; }
ok(){ printf '[MelodyFetch][ OK ] %s\n' "$*"; }
die(){ printf '\n[MelodyFetch][FAIL] %s\n' "$*" >&2; exit 1; }
cleanup(){ if [[ -n "$ENV_BACKUP" ]]; then rm -f "$ENV_BACKUP"; fi; }
on_error(){
  local code=$?
  printf '\n[MelodyFetch][FAIL] Update failed (exit %s). Success is NOT claimed.\n' "$code" >&2
  if [[ -n "$ENV_BACKUP" && -f "$ENV_BACKUP" ]]; then
    cp "$ENV_BACKUP" "$APP_DIR/.env" && chmod 600 "$APP_DIR/.env"
    echo "[MelodyFetch][INFO] Restored the existing .env configuration."
  fi
  if [[ "$WAS_ACTIVE" == "1" ]]; then
    echo "[MelodyFetch][INFO] Attempting to bring the service back up."
    systemctl start "$SERVICE" || echo "[MelodyFetch][WARN] Could not restart service; inspect journalctl -u $SERVICE."
  fi
  exit "$code"
}
trap cleanup EXIT
trap on_error ERR

[[ $EUID -eq 0 ]] || die "Run with sudo or as root."
[[ -d "$APP_DIR/.git" ]] || die "Git checkout not found at $APP_DIR. This updater does not reinstall the project."
[[ -f "$APP_DIR/.env" ]] || die "Existing .env file is missing; refusing to update without a configuration file."
command -v git >/dev/null 2>&1 || die "git is missing."
command -v npm >/dev/null 2>&1 || die "npm is missing."
[[ -x "$APP_DIR/.venv/bin/pip" ]] || die "Project Python virtual environment is missing; refusing to reinstall it automatically."

ENV_BACKUP="$(mktemp /var/tmp/melodyfetch-env.XXXXXX)"
cp -p "$APP_DIR/.env" "$ENV_BACKUP"
systemctl is-active --quiet "$SERVICE" && WAS_ACTIVE=1 || true

log "Updating the existing installation in place. No project data will be deleted."
log "The .env file is backed up temporarily; data/, downloads/, cookies.txt and .venv are retained."
cd "$APP_DIR"
git fetch --depth 1 origin main
git reset --hard origin/main
COMMIT="$(git rev-parse --short HEAD)"
cp "$ENV_BACKUP" "$APP_DIR/.env"
chmod 600 "$APP_DIR/.env"
ok "Source updated to commit $COMMIT; existing .env restored."

log "Updating Node.js dependencies."
npm install --omit=dev --cache "$APP_DIR/.npm-cache"
ok "Node.js dependencies updated."

log "Updating yt-dlp in the existing project virtual environment."
"$APP_DIR/.venv/bin/pip" install --no-cache-dir --upgrade yt-dlp
"$APP_DIR/.venv/bin/yt-dlp" --version
ok "yt-dlp updated."

log "Checking application JavaScript syntax."
cd "$APP_DIR"
npm run check
ok "Application syntax check passed."

log "Applying ownership and restarting the existing service."
chown -R melodyfetch:melodyfetch "$APP_DIR"
chmod 600 "$APP_DIR/.env"
systemctl restart "$SERVICE"
systemctl is-active --quiet "$SERVICE" || die "Service did not become active after update."
ok "Service is active."

echo
ok "MELODYFETCH UPDATE COMPLETED SUCCESSFULLY."
echo "Updated commit: $COMMIT"
echo "Configuration and project data were preserved."
echo "Status: systemctl status $SERVICE --no-pager"
echo "Logs: journalctl -u $SERVICE -n 50 --no-pager"
