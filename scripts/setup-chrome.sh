#!/usr/bin/env bash
set -Eeuo pipefail
APP_DIR="/opt/melodyfetch"
DATA_DIR="$APP_DIR/data"
PROFILE="$DATA_DIR/chrome-profile"
[[ $EUID -eq 0 ]] || { echo "Run as root." >&2; exit 1; }
id melodyfetch >/dev/null 2>&1 || { echo "MelodyFetch system user not found."; exit 1; }
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y curl gnupg ca-certificates sudo util-linux xvfb x11vnc novnc websockify
if ! command -v google-chrome >/dev/null 2>&1; then
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor --yes -o /etc/apt/keyrings/google-chrome.gpg
  chmod 644 /etc/apt/keyrings/google-chrome.gpg
  echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" >/etc/apt/sources.list.d/google-chrome.list
  apt-get update
  apt-get install -y google-chrome-stable
fi
install -d -o melodyfetch -g melodyfetch -m 700 "$PROFILE"
cat >/usr/local/bin/melodyfetch-chrome.sh <<'SH'
#!/usr/bin/env bash
set -Eeuo pipefail
exec /usr/bin/google-chrome \
  --user-data-dir=/opt/melodyfetch/data/chrome-profile \
  --password-store=basic \
  --no-first-run \
  --no-default-browser-check \
  --disable-dev-shm-usage \
  --disable-background-mode \
  --window-size=1500,850
SH
chmod 755 /usr/local/bin/melodyfetch-chrome.sh
cat >/usr/local/sbin/melodyfetch-ytdlp-chrome <<'HELPER'
#!/usr/bin/env bash
set -Eeuo pipefail
YTDLP="/opt/melodyfetch/.venv/bin/yt-dlp"
[[ -x "$YTDLP" ]] || { echo "MelodyFetch yt-dlp executable not found." >&2; exit 127; }
exec 9>/run/lock/melodyfetch-chrome-cookie-read.lock
flock 9
WAS_ACTIVE=0
systemctl is-active --quiet melodyfetch-chrome && WAS_ACTIVE=1 || true
restore_chrome() {
  if [[ "$WAS_ACTIVE" == "1" ]]; then
    systemctl start melodyfetch-chrome || logger -t melodyfetch "Could not restart Chrome after cookie extraction"
  fi
}
trap restore_chrome EXIT
if [[ "$WAS_ACTIVE" == "1" ]]; then
  systemctl stop melodyfetch-chrome
fi
set +e
runuser -u melodyfetch -- "$YTDLP" "$@"
RESULT=$?
set -e
exit "$RESULT"
HELPER
chmod 755 /usr/local/sbin/melodyfetch-ytdlp-chrome
cat >/etc/sudoers.d/melodyfetch-chrome <<'SUDOERS'
melodyfetch ALL=(root) NOPASSWD: /usr/local/sbin/melodyfetch-ytdlp-chrome
SUDOERS
chmod 440 /etc/sudoers.d/melodyfetch-chrome
visudo -cf /etc/sudoers.d/melodyfetch-chrome
cat >/etc/systemd/system/melodyfetch-xvfb.service <<'UNIT'
[Unit]
Description=MelodyFetch Virtual X Display
After=network.target
[Service]
Type=simple
ExecStart=/usr/bin/Xvfb :99 -screen 0 1600x900x24 -nolisten tcp
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT
cat >/etc/systemd/system/melodyfetch-chrome.service <<'UNIT'
[Unit]
Description=MelodyFetch Persistent Chrome Profile
After=melodyfetch-xvfb.service
Requires=melodyfetch-xvfb.service
[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
Environment=HOME=/opt/melodyfetch
Environment=DISPLAY=:99
ExecStart=/usr/local/bin/melodyfetch-chrome.sh
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
UNIT
cat >/etc/systemd/system/melodyfetch-vnc.service <<'UNIT'
[Unit]
Description=MelodyFetch Secure VNC
After=melodyfetch-chrome.service
Requires=melodyfetch-chrome.service
[Service]
Type=simple
ExecStart=/usr/bin/x11vnc -display :99 -localhost -rfbport 5900 -rfbauth /opt/melodyfetch/data/chrome-vnc.pass -forever -shared -noxdamage
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT
cat >/etc/systemd/system/melodyfetch-novnc.service <<'UNIT'
[Unit]
Description=MelodyFetch noVNC Web Access
After=melodyfetch-vnc.service
Requires=melodyfetch-vnc.service
[Service]
Type=simple
ExecStart=/usr/bin/websockify --web=/usr/share/novnc 127.0.0.1:6080 127.0.0.1:5900
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT
if [[ ! -s "$DATA_DIR/chrome-vnc.pass" ]]; then
  echo "Create a VNC password now (do not share it):"
  x11vnc -storepasswd "$DATA_DIR/chrome-vnc.pass"
  chown melodyfetch:melodyfetch "$DATA_DIR/chrome-vnc.pass"
  chmod 600 "$DATA_DIR/chrome-vnc.pass"
fi
systemctl stop melodyfetch-novnc melodyfetch-vnc melodyfetch-chrome melodyfetch-xvfb 2>/dev/null || true
systemctl daemon-reload
systemctl enable melodyfetch-xvfb melodyfetch-chrome melodyfetch-vnc melodyfetch-novnc
systemctl start melodyfetch-xvfb
systemctl restart melodyfetch-chrome
systemctl restart melodyfetch-vnc
systemctl restart melodyfetch-novnc
echo
echo "Chrome profile: $PROFILE"
echo "noVNC is bound to 127.0.0.1:6080 only. Connect through an SSH local tunnel."
echo "Open http://127.0.0.1:6080/vnc.html after forwarding local port 6080 to 127.0.0.1:6080."
echo "After signing in to YouTube, activate Chrome mode with:"
echo "bash $APP_DIR/scripts/youtube-cookie-mode.sh chrome"
