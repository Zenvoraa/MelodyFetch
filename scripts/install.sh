#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

REPO="https://github.com/Zenvoraa/MelodyFetch.git"
APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
ENV_FILE="$APP_DIR/.env"
STATE_DIR="/var/lib/melodyfetch"
PACKAGE_MANIFEST="$STATE_DIR/apt-packages-installed-by-melodyfetch"
SOURCE_MANIFEST="$STATE_DIR/apt-source-files-created-by-melodyfetch"
ARCHIVE_MANIFEST="$STATE_DIR/apt-archive-files-created-by-melodyfetch"
TMP=""
BACKUP=""
COOKIE_TMP=""
COOKIE_FILTERED=""
APT_CACHE_TMP=""
BEFORE_ARCHIVES=""
AFTER_ARCHIVES=""

log(){ printf '\n[MelodyFetch][INFO] %s\n' "$*"; }
ok(){ printf '[MelodyFetch][ OK ] %s\n' "$*"; }
warn(){ printf '[MelodyFetch][WARN] %s\n' "$*" >&2; }
die(){ printf '\n[MelodyFetch][FAIL] %s\n' "$*" >&2; exit 1; }
cleanup(){
  [[ -n "$TMP" ]] && rm -rf "$TMP"
  [[ -n "$BACKUP" ]] && rm -f "$BACKUP"
  [[ -n "$COOKIE_TMP" ]] && rm -f "$COOKIE_TMP"
  [[ -n "$COOKIE_FILTERED" ]] && rm -f "$COOKIE_FILTERED" "$COOKIE_FILTERED.stats"
  [[ -n "$APT_CACHE_TMP" ]] && rm -rf "$APT_CACHE_TMP"
  [[ -n "$BEFORE_ARCHIVES" ]] && rm -f "$BEFORE_ARCHIVES"
  [[ -n "$AFTER_ARCHIVES" ]] && rm -f "$AFTER_ARCHIVES"
}
on_error(){
  local code=$?
  printf '\n[MelodyFetch][FAIL] Installation stopped at line %s (exit %s). The installation is NOT marked successful.\n' "${BASH_LINENO[0]:-unknown}" "$code" >&2
  exit "$code"
}
trap cleanup EXIT
trap on_error ERR

[[ $EUID -eq 0 ]] || die "Run this installer with sudo or as root."
command -v apt-get >/dev/null 2>&1 || die "Only Ubuntu/Debian systems with apt are supported."
[[ -r /dev/tty && -w /dev/tty ]] || die "An interactive terminal is required."

log "Starting installation. Current root filesystem usage:"
df -h / || true

mkdir -p "$STATE_DIR"
BEFORE_PACKAGES="$(mktemp)"
AFTER_PACKAGES="$(mktemp)"
BEFORE_SOURCES="$(mktemp)"
AFTER_SOURCES="$(mktemp)"
BEFORE_ARCHIVES="$(mktemp)"
AFTER_ARCHIVES="$(mktemp)"
APT_CACHE_TMP="$(mktemp -d /var/tmp/melodyfetch-apt-cache.XXXXXX)"
mkdir -p "$APT_CACHE_TMP/partial"
find /etc/apt/sources.list.d /etc/apt/keyrings /etc/apt/trusted.gpg.d /usr/share/keyrings -maxdepth 1 -type f -print 2>/dev/null | sort -u > "$BEFORE_SOURCES" || true
find /var/cache/apt/archives -maxdepth 1 -type f -name "*.deb" -print 2>/dev/null | sort -u > "$BEFORE_ARCHIVES" || true
dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$BEFORE_PACKAGES"

record_new_apt_packages(){
  dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$AFTER_PACKAGES"
  comm -13 "$BEFORE_PACKAGES" "$AFTER_PACKAGES" >> "$PACKAGE_MANIFEST"
  touch "$PACKAGE_MANIFEST"
  sort -u -o "$PACKAGE_MANIFEST" "$PACKAGE_MANIFEST"
}

record_new_apt_files(){
  find /etc/apt/sources.list.d /etc/apt/keyrings /etc/apt/trusted.gpg.d /usr/share/keyrings -maxdepth 1 -type f -print 2>/dev/null | sort -u > "$AFTER_SOURCES" || true
  comm -13 "$BEFORE_SOURCES" "$AFTER_SOURCES" >> "$SOURCE_MANIFEST"
  touch "$SOURCE_MANIFEST"
  sort -u -o "$SOURCE_MANIFEST" "$SOURCE_MANIFEST"
  find /var/cache/apt/archives -maxdepth 1 -type f -name "*.deb" -print 2>/dev/null | sort -u > "$AFTER_ARCHIVES" || true
  comm -13 "$BEFORE_ARCHIVES" "$AFTER_ARCHIVES" >> "$ARCHIVE_MANIFEST"
  touch "$ARCHIVE_MANIFEST"
  sort -u -o "$ARCHIVE_MANIFEST" "$ARCHIVE_MANIFEST"
}

export DEBIAN_FRONTEND=noninteractive
log "Installing/checking system prerequisites (APT, Node.js, Python, FFmpeg, Git)."
apt-get update
apt-get -o "Dir::Cache::archives=$APT_CACHE_TMP" -o "Dir::Cache::archives::partial=$APT_CACHE_TMP/partial" install -y ca-certificates curl git python3 python3-venv ffmpeg
record_new_apt_packages
record_new_apt_files
if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get -o "Dir::Cache::archives=$APT_CACHE_TMP" -o "Dir::Cache::archives::partial=$APT_CACHE_TMP/partial" install -y nodejs
  record_new_apt_packages
  record_new_apt_files
fi
rm -rf "$APT_CACHE_TMP"
APT_CACHE_TMP=""
node --version
npm --version
python3 --version
ffmpeg -version | sed -n '1p'

record_new_apt_packages
record_new_apt_files
NEW_APT_PACKAGES="$(comm -13 "$BEFORE_PACKAGES" "$AFTER_PACKAGES" || true)"
NEW_APT_COUNT="$(printf '%s\n' "$NEW_APT_PACKAGES" | awk 'NF{n++} END{print n+0}')"
rm -f "$BEFORE_PACKAGES" "$AFTER_PACKAGES" "$BEFORE_SOURCES" "$AFTER_SOURCES" "$BEFORE_ARCHIVES" "$AFTER_ARCHIVES"
ok "System prerequisites checked. Newly installed APT packages recorded this run: $NEW_APT_COUNT."
if [[ -n "$NEW_APT_PACKAGES" ]]; then
  while IFS= read -r pkg; do [[ -n "$pkg" ]] && printf '  [TRACKED FOR POSSIBLE UNINSTALL] %s\n' "$pkg"; done <<< "$NEW_APT_PACKAGES"
fi

if systemctl is-active --quiet "$SERVICE"; then
  log "Stopping the existing MelodyFetch service."
  systemctl stop "$SERVICE"
fi
if [[ -f "$ENV_FILE" ]]; then
  BACKUP="$(mktemp)"
  cp "$ENV_FILE" "$BACKUP"
  ok "Existing .env configuration will be preserved."
fi

id melodyfetch >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin melodyfetch
TMP="$(mktemp -d)"
log "Downloading the latest GitHub source."
git clone --depth 1 "$REPO" "$TMP/repo"
mkdir -p "$APP_DIR"
if [[ -f "$APP_DIR/package.json" ]]; then
  find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env' ! -name 'downloads' ! -name 'data' ! -name 'cookies.txt' -exec rm -rf {} +
fi
cp -a "$TMP/repo/." "$APP_DIR/"
mkdir -p "$APP_DIR/downloads" "$APP_DIR/data"

log "Creating the isolated Python environment and installing yt-dlp."
python3 -m venv "$APP_DIR/.venv"
"$APP_DIR/.venv/bin/pip" install --no-cache-dir --upgrade pip yt-dlp
ok "Python virtual environment and yt-dlp installed."

log "Installing Node.js project dependencies."
cd "$APP_DIR"
npm install --omit=dev --cache "$APP_DIR/.npm-cache"
ok "Node.js dependencies installed."

if [[ -n "$BACKUP" ]]; then
  cp "$BACKUP" "$ENV_FILE"
else
  cat > "$ENV_FILE" <<EOF
DEFAULT_LANGUAGE=fa
MAX_FILE_SIZE_MB=49
MAX_CONCURRENT_JOBS=2
DOWNLOAD_DIR=$APP_DIR/downloads
YTDLP_PATH=$APP_DIR/.venv/bin/yt-dlp
YOUTUBE_COOKIES_PATH=
SOUNDCLOUD_CLIENT_ID=
EOF
fi

if ! grep -q '^BOT_TOKEN=.' "$ENV_FILE"; then
  read -r -s -p "Telegram Bot Token (from @BotFather): " BOT_TOKEN </dev/tty; echo
  [[ -n "$BOT_TOKEN" ]] || die "BOT_TOKEN cannot be empty."
  sed -i '/^BOT_TOKEN=/d' "$ENV_FILE"
  printf 'BOT_TOKEN=%s\n' "$BOT_TOKEN" >> "$ENV_FILE"
fi
if ! grep -q '^ADMIN_CHAT_IDS=' "$ENV_FILE"; then
  read -r -p "Admin Chat ID(s), comma-separated (optional): " ADMIN_CHAT_IDS </dev/tty
  printf 'ADMIN_CHAT_IDS=%s\n' "$ADMIN_CHAT_IDS" >> "$ENV_FILE"
fi
if ! grep -q '^YOUTUBE_COOKIES_PATH=' "$ENV_FILE"; then
  printf 'YOUTUBE_COOKIES_PATH=\n' >> "$ENV_FILE"
fi

read -r -p "Configure YouTube cookies now? [Y/n]: " COOKIE_CHOICE </dev/tty
COOKIE_CHOICE="${COOKIE_CHOICE,,}"
if [[ -z "$COOKIE_CHOICE" || "$COOKIE_CHOICE" == "y" || "$COOKIE_CHOICE" == "yes" ]]; then
  COOKIE_TMP="$(mktemp)"
  COOKIE_FILTERED="$(mktemp)"
  printf '\n[MelodyFetch] You are now entering the cookie file.\n'
  printf '[MelodyFetch] Paste the ENTIRE Netscape cookies.txt content now.\n'
  printf '[MelodyFetch] Input is hidden: pasted lines will NOT appear on screen. This is expected.\n'
  printf '[MelodyFetch] When the paste is complete, press Enter, then type END_COOKIES on a NEW line and press Enter.\n'
  printf '[MelodyFetch] You will see a confirmation after END_COOKIES is received.\n\n'
  COOKIE_END_SEEN=0
  COOKIE_LINES=0
  while IFS= read -r -s COOKIE_LINE </dev/tty; do
    if [[ "$COOKIE_LINE" == "END_COOKIES" ]]; then COOKIE_END_SEEN=1; break; fi
    printf '%s\n' "$COOKIE_LINE" >> "$COOKIE_TMP"
    COOKIE_LINES=$((COOKIE_LINES + 1))
  done
  [[ "$COOKIE_END_SEEN" -eq 1 ]] || die "Cookie input ended before END_COOKIES. No cookie file was saved."
  printf '\n[MelodyFetch] END_COOKIES received. %s hidden input lines received. Validating format and filtering domains...\n' "$COOKIE_LINES"
  if [[ -s "$COOKIE_TMP" ]] && awk -F '\t' '
    BEGIN { print "# Netscape HTTP Cookie File"; valid=0; auth=0; }
    /^#/ && substr($0,1,10)!="#HttpOnly_" { next }
    NF == 7 {
      domain=$1; sub(/^#HttpOnly_/, "", domain); sub(/^\./, "", domain);
      allowed=(domain=="youtube.com" || domain=="google.com" || domain=="googlevideo.com" || domain=="youtube-nocookie.com" || domain=="googleusercontent.com");
      flags=($2=="TRUE" || $2=="FALSE") && ($4=="TRUE" || $4=="FALSE");
      if (allowed && flags && $3 ~ /^\// && $5 ~ /^[0-9]+$/ && $6 != "" && $7 != "") {
        print $0; valid++;
        if ($6=="SID" || $6=="HSID" || $6=="SSID" || $6=="APISID" || $6=="SAPISID" || $6=="__Secure-1PSID" || $6=="__Secure-3PSID" || $6=="__Secure-1PAPISID" || $6=="__Secure-3PAPISID") auth++;
      }
    }
    END { if (valid < 1 || auth < 1) exit 1; printf "%d %d", valid, auth > "/dev/stderr"; }
  ' "$COOKIE_TMP" > "$COOKIE_FILTERED" 2>"$COOKIE_FILTERED.stats"; then
    COOKIE_STATS="$(cat "$COOKIE_FILTERED.stats")"
    install -o melodyfetch -g melodyfetch -m 600 "$COOKIE_FILTERED" "$APP_DIR/cookies.txt"
    sed -i '/^YOUTUBE_COOKIES_PATH=/d' "$ENV_FILE"
    printf 'YOUTUBE_COOKIES_PATH=%s/cookies.txt\n' "$APP_DIR" >> "$ENV_FILE"
    ok "Cookie format validated. Kept only YouTube/Google media domains; $COOKIE_STATS accepted cookie/authentication fields."
    log "Live session validity cannot be guaranteed during installation; rejected or expired cookies will be reported clearly during download."
  else
    die "Cookie validation failed: no valid Netscape rows or no recognized YouTube authentication cookie was found. Nothing was saved. Export a fresh complete cookies.txt and retry."
  fi
else
  if [[ -f "$APP_DIR/cookies.txt" ]]; then
    sed -i '/^YOUTUBE_COOKIES_PATH=/d' "$ENV_FILE"
    printf 'YOUTUBE_COOKIES_PATH=%s/cookies.txt\n' "$APP_DIR" >> "$ENV_FILE"
    ok "Existing private YouTube cookie file preserved."
  else
    sed -i '/^YOUTUBE_COOKIES_PATH=/d' "$ENV_FILE"
    printf 'YOUTUBE_COOKIES_PATH=\n' >> "$ENV_FILE"
    log "Continuing without YouTube cookies. Some VPS IPs may be challenged by YouTube."
  fi
fi
grep -q '^SOUNDCLOUD_CLIENT_ID=' "$ENV_FILE" || printf 'SOUNDCLOUD_CLIENT_ID=\n' >> "$ENV_FILE"

if ! grep -q '^SOUNDCLOUD_CLIENT_ID=.' "$ENV_FILE"; then
  printf '\\n[MelodyFetch] SoundCloud uses its API Client ID; browser cookies are not a substitute.\\n'
  printf '[MelodyFetch] Enter the Client ID issued for your authorized SoundCloud API application.\\n'
  read -r -s -p "SoundCloud API Client ID (press Enter to skip): " SOUNDCLOUD_CLIENT_ID </dev/tty
  echo
  if [[ -n "$SOUNDCLOUD_CLIENT_ID" ]]; then
    sed -i '/^SOUNDCLOUD_CLIENT_ID=/d' "$ENV_FILE"
    printf 'SOUNDCLOUD_CLIENT_ID=%s\\n' "$SOUNDCLOUD_CLIENT_ID" >> "$ENV_FILE"
    unset SOUNDCLOUD_CLIENT_ID
    ok "SoundCloud API Client ID saved securely in the private .env file."
  else
    log "SoundCloud Client ID was skipped. YouTube will work normally; SoundCloud downloads remain unavailable until it is configured."
  fi
else
  ok "Existing SoundCloud API Client ID preserved."
fi

chmod 600 "$ENV_FILE"
chown -R melodyfetch:melodyfetch "$APP_DIR"
chmod 600 "$ENV_FILE"
cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch Telegram Bot
After=network-online.target
Wants=network-online.target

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

log "Enabling and starting the service."
systemctl daemon-reload
systemctl enable --now "$SERVICE"
systemctl is-active --quiet "$SERVICE" || die "Service did not become active. Check: journalctl -u $SERVICE -n 80"
ok "systemd service is active."
ok "Configuration file permissions: $(stat -c '%a %U:%G' "$ENV_FILE")."
log "Installation summary:"
printf '  App directory: %s\n  Service: %s\n  Newly installed APT packages tracked: %s\n  Tracked package total: %s\n' "$APP_DIR" "$SERVICE" "$NEW_APT_COUNT" "$(wc -l < "$PACKAGE_MANIFEST" | tr -d ' ')"
df -h /
printf '\n'
ok "MELODYFETCH INSTALLATION COMPLETED SUCCESSFULLY."
echo "Service status: systemctl status $SERVICE --no-pager"
echo "Logs: journalctl -u $SERVICE -f"
echo "Config: $ENV_FILE"
