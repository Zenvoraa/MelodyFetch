#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
POT_SERVICE="melodyfetch-pot-provider"
POT_VERSION="2.0.2"
POT_DIR="$APP_DIR/.pot-provider-src"
WAS_ACTIVE=0
POT_WAS_ACTIVE=0
ENV_BACKUP=""
COOKIE_TMP=""

log(){ printf '\n[MelodyFetch][INFO] %s\n' "$*"; }
ok(){ printf '[MelodyFetch][ OK ] %s\n' "$*"; }
warn(){ printf '[MelodyFetch][WARN] %s\n' "$*" >&2; }

prompt_youtube_cookies() {
  printf '\n[MelodyFetch] Do you want to add/replace YouTube cookies now? [y/N]: ' > /dev/tty
  local answer
  IFS= read -r answer < /dev/tty || answer=""
  [[ "$answer" =~ ^[Yy]$ ]] || { log "YouTube cookie entry skipped. You can upload/manage cookies later in the Telegram admin panel."; return 0; }

  while true; do
    COOKIE_TMP="$(mktemp /var/tmp/melodyfetch-cookies.XXXXXX)"
    chmod 600 "$COOKIE_TMP"
    printf '\nPaste the complete Netscape cookies.txt content. Finish with END_COOKIES on its own line.\nDo not paste your Telegram bot token here.\n' > /dev/tty
    local line first_line
    while IFS= read -r line < /dev/tty; do
      line="${line%die(){ printf '\n[MelodyFetch][FAIL] %s\n' "$*" >&2; exit 1; }
cleanup(){ if [[ -n "$ENV_BACKUP" ]]; then rm -f "$ENV_BACKUP"; fi; if [[ -n "$COOKIE_TMP" ]]; then rm -f "$COOKIE_TMP"; fi; }
on_error(){
  local code=$?
  printf '\n[MelodyFetch][FAIL] Update failed (exit %s). Success is NOT claimed.\n' "$code" >&2
  if [[ -n "$ENV_BACKUP" && -f "$ENV_BACKUP" ]]; then
    cp "$ENV_BACKUP" "$APP_DIR/.env" && chmod 600 "$APP_DIR/.env"
    echo "[MelodyFetch][INFO] Restored the existing .env configuration."
  fi
  if [[ "$POT_WAS_ACTIVE" == "1" ]]; then
    systemctl start "$POT_SERVICE" || echo "[MelodyFetch][WARN] Could not restart PO Token provider; inspect journalctl -u $POT_SERVICE."
  fi
  if [[ "$WAS_ACTIVE" == "1" ]]; then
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
command -v node >/dev/null 2>&1 || die "Node.js is missing."
[[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -ge 22 ]] || die "Node.js 22 or newer is required for the PO Token provider."
[[ -x "$APP_DIR/.venv/bin/pip" ]] || die "Project Python virtual environment is missing; refusing to reinstall it automatically."

ENV_BACKUP="$(mktemp /var/tmp/melodyfetch-env.XXXXXX)"
cp -p "$APP_DIR/.env" "$ENV_BACKUP"
systemctl is-active --quiet "$SERVICE" && WAS_ACTIVE=1 || true
systemctl is-active --quiet "$POT_SERVICE" && POT_WAS_ACTIVE=1 || true

log "Updating the existing installation in place. Project data and settings will be retained."
log "The .env file is backed up temporarily; data/, downloads/, cookies.txt and .venv are retained."
systemctl stop "$SERVICE" 2>/dev/null || true
systemctl stop "$POT_SERVICE" 2>/dev/null || true

git config --global --add safe.directory "$APP_DIR" || true
git config --global --add safe.directory "$POT_DIR" || true
cd "$APP_DIR"
git fetch --depth 1 origin main
git reset --hard origin/main
COMMIT="$(git rev-parse --short HEAD)"
cp "$ENV_BACKUP" "$APP_DIR/.env"
chmod 600 "$APP_DIR/.env"
ok "Source updated to commit $COMMIT; existing settings restored."

log "Updating Node.js application dependencies."
npm install --omit=dev --cache "$APP_DIR/.npm-cache"
ok "Node.js application dependencies updated."

log "Updating yt-dlp and installing the matching PO Token plugin."
"$APP_DIR/.venv/bin/pip" install --no-cache-dir --upgrade yt-dlp "bgutil-ytdlp-pot-provider==$POT_VERSION"
"$APP_DIR/.venv/bin/yt-dlp" --version
ok "yt-dlp and PO Token plugin installed."

log "Installing/building the local PO Token provider."
if [[ -d "$POT_DIR/.git" ]]; then
  git -C "$POT_DIR" fetch --depth 1 origin "refs/tags/$POT_VERSION:refs/tags/$POT_VERSION"
  git -C "$POT_DIR" checkout -f "$POT_VERSION"
  git -C "$POT_DIR" clean -fdx
else
  rm -rf "$POT_DIR"
  git clone --depth 1 --branch "$POT_VERSION" https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git "$POT_DIR"
fi
(
  cd "$POT_DIR/server"
  npm ci
  npx tsc
)
ok "Local PO Token provider built."

log "Writing the localhost-only PO Token provider service."
cat > "/etc/systemd/system/$POT_SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch YouTube PO Token Provider
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
WorkingDirectory=$POT_DIR/server
ExecStart=/usr/bin/node $POT_DIR/server/build/main.js --host 127.0.0.1 --port 4416
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=$POT_DIR/server
UMask=0077

[Install]
WantedBy=multi-user.target
EOF

cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch Telegram Bot
After=network-online.target $POT_SERVICE.service
Wants=network-online.target $POT_SERVICE.service

[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
ExecStart=/usr/bin/node $APP_DIR/src/index.js
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=$APP_DIR
UMask=0077

[Install]
WantedBy=multi-user.target
EOF

log "Checking application syntax and tests."
cd "$APP_DIR"
npm run check
npm test
ok "Application checks and tests passed."

prompt_youtube_cookies

log "Applying ownership and starting the provider and bot."
chown -R melodyfetch:melodyfetch "$APP_DIR"
chmod 600 "$APP_DIR/.env"
systemctl daemon-reload
systemctl enable --now "$POT_SERVICE"
systemctl is-active --quiet "$POT_SERVICE" || die "PO Token provider did not become active. Check journalctl -u $POT_SERVICE."
systemctl enable --now "$SERVICE"
systemctl restart "$SERVICE"
systemctl is-active --quiet "$SERVICE" || die "Service did not become active after update."
ok "PO Token provider and MelodyFetch service are active."

echo
ok "MELODYFETCH UPDATE COMPLETED SUCCESSFULLY."
echo "Updated commit: $COMMIT"
echo "YouTube cookie preference and data/settings.json were preserved; a new cookie can be entered above."
echo "Configuration, data/, downloads/ and the existing cookies.txt file were preserved."
echo "Status: systemctl status $SERVICE --no-pager"
echo "Provider: systemctl status $POT_SERVICE --no-pager"
echo "Logs: journalctl -u $SERVICE -n 50 --no-pager"
\\r'}"
      [[ "$line" == "END_COOKIES" ]] && break
      printf '%s\\n' "$line" >> "$COOKIE_TMP"
    done
    first_line="$(head -n 1 "$COOKIE_TMP" | tr -d '\\r' | sed 's/^\\xEF\\xBB\\xBF//')"
    if { [[ "$first_line" == "# Netscape HTTP Cookie File" ]] || [[ "$first_line" == "# HTTP Cookie File" ]]; } &&
      awk -F '\\t' 'BEGIN{IGNORECASE=1} !/^#/ && NF>=7 {d=$1; sub(/^#HttpOnly_/, "", d); sub(/^\\./, "", d); d=tolower(d); if(d=="youtube.com" || d ~ /\\.youtube\\.com$/ || d=="google.com" || d ~ /\\.google\\.com$/) n++} END{exit(n==0)}' "$COOKIE_TMP"; then
      install -d -m 700 "$APP_DIR/data"
      install -m 600 "$COOKIE_TMP" "$APP_DIR/data/youtube-cookies.txt"
      node - "$APP_DIR/data/settings.json" <<'NODE'
const fs = require('node:fs');
const file = process.argv[2];
let settings = {};
try { settings = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
settings.youtubeCookiesEnabled = true;
settings.youtubeCookiesUpdatedAt = new Date().toISOString();
fs.writeFileSync(file, JSON.stringify(settings, null, 2) + '\\n', { mode: 0o600 });
fs.chmodSync(file, 0o600);
NODE
      rm -f "$COOKIE_TMP"; COOKIE_TMP=""
      ok "YouTube cookies saved securely and enabled."
      return 0
    fi
    rm -f "$COOKIE_TMP"; COOKIE_TMP=""
    warn "Invalid Netscape cookies file or no YouTube/Google cookie entries were found."
    printf 'Try again? [y/N]: ' > /dev/tty
    IFS= read -r answer < /dev/tty || answer=""
    [[ "$answer" =~ ^[Yy]$ ]] || return 0
  done
}
die(){ printf '\n[MelodyFetch][FAIL] %s\n' "$*" >&2; exit 1; }
cleanup(){ if [[ -n "$ENV_BACKUP" ]]; then rm -f "$ENV_BACKUP"; fi; if [[ -n "$COOKIE_TMP" ]]; then rm -f "$COOKIE_TMP"; fi; }
on_error(){
  local code=$?
  printf '\n[MelodyFetch][FAIL] Update failed (exit %s). Success is NOT claimed.\n' "$code" >&2
  if [[ -n "$ENV_BACKUP" && -f "$ENV_BACKUP" ]]; then
    cp "$ENV_BACKUP" "$APP_DIR/.env" && chmod 600 "$APP_DIR/.env"
    echo "[MelodyFetch][INFO] Restored the existing .env configuration."
  fi
  if [[ "$POT_WAS_ACTIVE" == "1" ]]; then
    systemctl start "$POT_SERVICE" || echo "[MelodyFetch][WARN] Could not restart PO Token provider; inspect journalctl -u $POT_SERVICE."
  fi
  if [[ "$WAS_ACTIVE" == "1" ]]; then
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
command -v node >/dev/null 2>&1 || die "Node.js is missing."
[[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -ge 22 ]] || die "Node.js 22 or newer is required for the PO Token provider."
[[ -x "$APP_DIR/.venv/bin/pip" ]] || die "Project Python virtual environment is missing; refusing to reinstall it automatically."

ENV_BACKUP="$(mktemp /var/tmp/melodyfetch-env.XXXXXX)"
cp -p "$APP_DIR/.env" "$ENV_BACKUP"
systemctl is-active --quiet "$SERVICE" && WAS_ACTIVE=1 || true
systemctl is-active --quiet "$POT_SERVICE" && POT_WAS_ACTIVE=1 || true

log "Updating the existing installation in place. Project data and settings will be retained."
log "The .env file is backed up temporarily; data/, downloads/, cookies.txt and .venv are retained."
systemctl stop "$SERVICE" 2>/dev/null || true
systemctl stop "$POT_SERVICE" 2>/dev/null || true

cd "$APP_DIR"
git fetch --depth 1 origin main
git reset --hard origin/main
COMMIT="$(git rev-parse --short HEAD)"
cp "$ENV_BACKUP" "$APP_DIR/.env"
chmod 600 "$APP_DIR/.env"
# Cookie sessions expire and must not be a default dependency.
sed -i '/^YOUTUBE_USE_COOKIES=/d' "$APP_DIR/.env"
printf 'YOUTUBE_USE_COOKIES=false\n' >> "$APP_DIR/.env"
ok "Source updated to commit $COMMIT; existing settings restored and cookie use disabled by default."

log "Updating Node.js application dependencies."
npm install --omit=dev --cache "$APP_DIR/.npm-cache"
ok "Node.js application dependencies updated."

log "Updating yt-dlp and installing the matching PO Token plugin."
"$APP_DIR/.venv/bin/pip" install --no-cache-dir --upgrade yt-dlp "bgutil-ytdlp-pot-provider==$POT_VERSION"
"$APP_DIR/.venv/bin/yt-dlp" --version
ok "yt-dlp and PO Token plugin installed."

log "Installing/building the local PO Token provider."
if [[ -d "$POT_DIR/.git" ]]; then
  git -C "$POT_DIR" fetch --depth 1 origin "refs/tags/$POT_VERSION:refs/tags/$POT_VERSION"
  git -C "$POT_DIR" checkout -f "$POT_VERSION"
  git -C "$POT_DIR" clean -fdx
else
  rm -rf "$POT_DIR"
  git clone --depth 1 --branch "$POT_VERSION" https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git "$POT_DIR"
fi
(
  cd "$POT_DIR/server"
  npm ci
  npx tsc
)
ok "Local PO Token provider built."

log "Writing the localhost-only PO Token provider service."
cat > "/etc/systemd/system/$POT_SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch YouTube PO Token Provider
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
WorkingDirectory=$POT_DIR/server
ExecStart=/usr/bin/node $POT_DIR/server/build/main.js --host 127.0.0.1 --port 4416
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=$POT_DIR/server
UMask=0077

[Install]
WantedBy=multi-user.target
EOF

cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch Telegram Bot
After=network-online.target $POT_SERVICE.service
Wants=network-online.target $POT_SERVICE.service

[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
ExecStart=/usr/bin/node $APP_DIR/src/index.js
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=$APP_DIR
UMask=0077

[Install]
WantedBy=multi-user.target
EOF

log "Checking application syntax and tests."
cd "$APP_DIR"
npm run check
npm test
ok "Application checks and tests passed."

log "Applying ownership and starting the provider and bot."
chown -R melodyfetch:melodyfetch "$APP_DIR"
chmod 600 "$APP_DIR/.env"
systemctl daemon-reload
systemctl enable --now "$POT_SERVICE"
systemctl is-active --quiet "$POT_SERVICE" || die "PO Token provider did not become active. Check journalctl -u $POT_SERVICE."
systemctl enable --now "$SERVICE"
systemctl restart "$SERVICE"
systemctl is-active --quiet "$SERVICE" || die "Service did not become active after update."
ok "PO Token provider and MelodyFetch service are active."

echo
ok "MELODYFETCH UPDATE COMPLETED SUCCESSFULLY."
echo "Updated commit: $COMMIT"
echo "YouTube cookies are disabled by default; PO Tokens are generated by the local provider."
echo "Configuration, data/, downloads/ and the existing cookies.txt file were preserved."
echo "Status: systemctl status $SERVICE --no-pager"
echo "Provider: systemctl status $POT_SERVICE --no-pager"
echo "Logs: journalctl -u $SERVICE -n 50 --no-pager"
