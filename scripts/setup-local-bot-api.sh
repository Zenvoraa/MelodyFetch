#!/usr/bin/env bash
set -Eeuo pipefail
APP_DIR="/opt/melodyfetch"
ENV_FILE="$APP_DIR/.env"
STATE_DIR="/var/lib/melodyfetch"
PACKAGE_MANIFEST="$STATE_DIR/apt-packages-installed-by-melodyfetch"
SRC="$APP_DIR/.telegram-bot-api-src"
PREFIX="$APP_DIR/.local"
SERVICE="melodyfetch-telegram-api"
log(){ printf '\n[MelodyFetch][INFO] %s\n' "$*"; }
die(){ printf '\n[MelodyFetch][FAIL] %s\n' "$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "Run as root."
[[ -f "$ENV_FILE" ]] || die "Missing $ENV_FILE."
command -v apt-get >/dev/null || die "Ubuntu/Debian with apt is required."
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
  mv "$TMP_ENV" "$ENV_FILE"; chmod 600 "$ENV_FILE"
fi
mkdir -p "$STATE_DIR"
touch "$PACKAGE_MANIFEST"
BEFORE="$(mktemp)"
AFTER="$(mktemp)"
dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$BEFORE"
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends git build-essential cmake gperf libssl-dev zlib1g-dev
dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$AFTER"
comm -13 "$BEFORE" "$AFTER" >> "$PACKAGE_MANIFEST"
sort -u -o "$PACKAGE_MANIFEST" "$PACKAGE_MANIFEST"
rm -f "$BEFORE" "$AFTER"
if [[ ! -x "$PREFIX/bin/telegram-bot-api" ]]; then
  log "Building the official Telegram Bot API server. This may take several minutes and requires free disk space and RAM."
  rm -rf "$SRC"
  git clone --depth 1 --recursive https://github.com/tdlib/telegram-bot-api.git "$SRC"
  cmake -S "$SRC" -B "$SRC/build" -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$PREFIX"
  cmake --build "$SRC/build" --target install --parallel 1
fi
[[ -x "$PREFIX/bin/telegram-bot-api" ]] || die "Telegram Bot API binary was not built."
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
for n in $(seq 1 30); do
  if ss -ltn 2>/dev/null | grep -q '127.0.0.1:8081'; then break; fi
  sleep 2
done
ss -ltn 2>/dev/null | grep -q '127.0.0.1:8081' || die "Local Bot API did not open 127.0.0.1:8081; refusing to log out the hosted API."
# logOut must be called on Telegram's hosted Bot API only once, before switching endpoints.
ROOT="$(get_env TELEGRAM_API_ROOT)"
if [[ "$ROOT" != "http://127.0.0.1:8081" ]]; then
  LOGOUT="$(curl -fsS --max-time 20 -X POST "https://api.telegram.org/bot${BOT_TOKEN}/logOut")" || die "Could not log the bot out from Telegram's hosted Bot API; local mode was not enabled."
  grep -q '"ok":true' <<< "$LOGOUT" || die "Telegram logOut did not succeed: $LOGOUT"
  TMP_ENV="$(mktemp)"
  awk '!/^TELEGRAM_API_ROOT=/' "$ENV_FILE" > "$TMP_ENV"
  printf '\nTELEGRAM_API_ROOT=http://127.0.0.1:8081\n' >> "$TMP_ENV"
  mv "$TMP_ENV" "$ENV_FILE"; chmod 600 "$ENV_FILE"
fi
systemctl restart "$SERVICE"
sleep 2
LOCAL_ME="$(curl -fsS --max-time 20 "http://127.0.0.1:8081/bot${BOT_TOKEN}/getMe")" || die "Local Bot API health request failed."
grep -q '"ok":true' <<< "$LOCAL_ME" || die "Local Bot API getMe failed: $LOCAL_ME"
log "Local Bot API is healthy at 127.0.0.1:8081 (2,000 MB maximum upload)."
