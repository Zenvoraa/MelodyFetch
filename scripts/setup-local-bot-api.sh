#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

APP_DIR="/opt/melodyfetch"
ENV_FILE="$APP_DIR/.env"
PREFIX="$APP_DIR/.local"
SERVICE="melodyfetch-telegram-api"
RELEASE_TAG="telegram-bot-api-prebuilt"
ASSET="telegram-bot-api-linux-x86_64.tar.gz"
RELEASE_URL="https://github.com/Zenvoraa/MelodyFetch/releases/download/$RELEASE_TAG"
TMP="$(mktemp -d /var/tmp/melodyfetch-bot-api.XXXXXX)"
cleanup(){ rm -rf "$TMP"; }
trap cleanup EXIT

log(){ printf '\n[MelodyFetch][INFO] %s\n' "$*"; }
die(){ printf '\n[MelodyFetch][FAIL] %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Run as root."
[[ -f "$ENV_FILE" ]] || die "Missing $ENV_FILE."
# systemd runs this service as melodyfetch; ensure it can traverse APP_DIR.
chmod 755 "$APP_DIR"
command -v curl >/dev/null || die "curl is required."
command -v tar >/dev/null || die "tar is required."
command -v sha256sum >/dev/null || die "sha256sum is required."
ARCH="$(uname -m)"
[[ "$ARCH" == "x86_64" ]] || die "Prebuilt Telegram Bot API is currently provided for x86_64 only (detected: $ARCH)."

get_env(){ sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1 | sed 's/^"//;s/"$//'; }
API_ID="$(get_env TELEGRAM_API_ID)"
API_HASH="$(get_env TELEGRAM_API_HASH)"
BOT_TOKEN="$(get_env BOT_TOKEN)"
[[ -n "$BOT_TOKEN" ]] || die "BOT_TOKEN is missing from .env."
if [[ ! "$API_ID" =~ ^[0-9]+$ || "$API_ID" -le 0 || ! "$API_HASH" =~ ^[a-fA-F0-9]{32}$ ]]; then
  echo "Local Bot API requires your own Telegram API credentials from https://my.telegram.org (API development tools)."
  read -r -p "Telegram API ID: " API_ID </dev/tty
  read -r -s -p "Telegram API Hash: " API_HASH </dev/tty; echo
  [[ "$API_ID" =~ ^[0-9]+$ && "$API_HASH" =~ ^[a-fA-F0-9]{32}$ ]] || die "Invalid Telegram API ID or API Hash."
  TMP_ENV="$(mktemp)"
  awk '!/^TELEGRAM_API_ID=/ && !/^TELEGRAM_API_HASH=/ && !/^TELEGRAM_API_ROOT=/' "$ENV_FILE" > "$TMP_ENV"
  printf '\nTELEGRAM_API_ID=%s\nTELEGRAM_API_HASH=%s\n' "$API_ID" "$API_HASH" >> "$TMP_ENV"
  mv "$TMP_ENV" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
fi

log "Downloading the precompiled official Telegram Bot API binary from the GitHub Release."
curl -fL --retry 3 --connect-timeout 20 "$RELEASE_URL/$ASSET" -o "$TMP/$ASSET" || die "Could not download the precompiled binary. Check the GitHub Actions build and release."
curl -fL --retry 3 --connect-timeout 20 "$RELEASE_URL/$ASSET.sha256" -o "$TMP/$ASSET.sha256" || die "Could not download the binary checksum."
(cd "$TMP" && sha256sum -c "$ASSET.sha256") || die "Precompiled binary checksum verification failed."

rm -rf "$PREFIX"
mkdir -p "$PREFIX"
tar -xzf "$TMP/$ASSET" -C "$PREFIX" || die "Could not extract the precompiled Telegram Bot API."
[[ -x "$PREFIX/bin/telegram-bot-api" ]] || die "The downloaded archive does not contain the expected executable."
id melodyfetch >/dev/null 2>&1 || die "The melodyfetch system user does not exist."
mkdir -p "$APP_DIR/.telegram-bot-api-data"
chown -R melodyfetch:melodyfetch "$APP_DIR/.telegram-bot-api-data" "$PREFIX"

cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch Local Telegram Bot API
After=network-online.target
Wants=network-online.target
[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
WorkingDirectory=$APP_DIR/.telegram-bot-api-data
EnvironmentFile=$ENV_FILE
ExecStart=$PREFIX/bin/telegram-bot-api --local --http-ip-address=127.0.0.1 --http-port=8081 --dir=$APP_DIR/.telegram-bot-api-data
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=$APP_DIR/.telegram-bot-api-data $PREFIX
UMask=0077
[Install]
WantedBy=multi-user.target
EOF

chown melodyfetch:melodyfetch "$ENV_FILE"
chmod 600 "$ENV_FILE"
systemctl daemon-reload
systemctl enable "$SERVICE"
systemctl restart "$SERVICE"
# Wait for the actual Bot API health endpoint, not merely a listening socket.
# A TCP listener can appear before the API is ready to handle requests.
API_READY=false
for n in $(seq 1 90); do
  if curl -fsS --max-time 5 "http://127.0.0.1:8081/bot${BOT_TOKEN}/getMe" -o "$TMP/getme.json" 2>/dev/null \
    && grep -q '"ok":true' "$TMP/getme.json"; then
    API_READY=true
    break
  fi
  if ! systemctl is-active --quiet "$SERVICE"; then
    systemctl restart "$SERVICE" || true
  fi
  sleep 2
done
[[ "$API_READY" == true ]] || {
  systemctl status "$SERVICE" --no-pager -l >&2 || true
  journalctl -u "$SERVICE" -n 40 --no-pager >&2 || true
  die "Local Bot API health check did not succeed on 127.0.0.1:8081; refusing to log out the hosted API."
}

ROOT="$(get_env TELEGRAM_API_ROOT)"
if [[ "$ROOT" != "http://127.0.0.1:8081" ]]; then
  LOGOUT="$(curl -fsS --max-time 20 -X POST "https://api.telegram.org/bot${BOT_TOKEN}/logOut")" || die "Could not log the bot out from Telegram's hosted Bot API; local mode was not enabled."
  grep -q '"ok":true' <<< "$LOGOUT" || die "Telegram logOut did not succeed: $LOGOUT"
  TMP_ENV="$(mktemp)"
  awk '!/^TELEGRAM_API_ROOT=/' "$ENV_FILE" > "$TMP_ENV"
  printf '\nTELEGRAM_API_ROOT=http://127.0.0.1:8081\n' >> "$TMP_ENV"
  mv "$TMP_ENV" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
fi
systemctl restart "$SERVICE"
sleep 2
LOCAL_ME="$(curl -fsS --max-time 20 "http://127.0.0.1:8081/bot${BOT_TOKEN}/getMe")" || die "Local Bot API health request failed."
grep -q '"ok":true' <<< "$LOCAL_ME" || die "Local Bot API getMe failed: $LOCAL_ME"
log "Precompiled Local Bot API is healthy at 127.0.0.1:8081 (2,000 MB maximum upload)."
