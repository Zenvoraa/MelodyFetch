#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
POT_SERVICE="melodyfetch-pot-provider"
LOCAL_API_SERVICE="melodyfetch-telegram-api"
STATE_DIR="/var/lib/melodyfetch"
PACKAGE_MANIFEST="$STATE_DIR/apt-packages-installed-by-melodyfetch"
SOURCE_MANIFEST="$STATE_DIR/apt-source-files-created-by-melodyfetch"
ARCHIVE_MANIFEST="$STATE_DIR/apt-archive-files-created-by-melodyfetch"
REMOVED_PACKAGES=()
KEPT_PACKAGES=()
FAILED_STEPS=()
NODE_DEPENDENCIES=()
PYTHON_DEPENDENCIES=()
DISK_BEFORE="$(df -B1 / | awk 'NR==2{print $4}')"

log(){ printf '\n[MelodyFetch][INFO] %s\n' "$*"; }
ok(){ printf '[MelodyFetch][ OK ] %s\n' "$*"; }
warn(){ printf '[MelodyFetch][WARN] %s\n' "$*" >&2; }
step_fail(){ FAILED_STEPS+=("$1"); warn "$1"; }

[[ $EUID -eq 0 ]] || { echo "Run with sudo or as root."; exit 1; }
[[ -r /dev/tty && -w /dev/tty ]] || { echo "An interactive terminal is required."; exit 1; }

echo "============================================================"
echo " MelodyFetch complete uninstaller"
echo " - Removes the app, .env, cookies, downloads, Python venv"
echo " - Removes the bot, PO Token provider and Local Telegram Bot API services"
echo " - Preserves system-level APT packages to protect other software"
echo " - Removes project-scoped npm/Python caches and tracked APT archives"
echo " - Does NOT run apt autoremove (to avoid removing unrelated apps)"
echo "============================================================"
echo
echo "Current free disk space:"
df -h /
echo
read -r -p "Type REMOVE to continue: " confirm </dev/tty
[[ "$confirm" == "REMOVE" ]] || { echo "Cancelled. Nothing was removed."; exit 0; }

log "Stopping and removing optional Chrome/VNC services."
for unit in melodyfetch-novnc melodyfetch-vnc melodyfetch-chrome melodyfetch-xvfb; do
  if systemctl disable --now "$unit" >/dev/null 2>&1; then
    ok "$unit stopped and disabled."
  else
    if systemctl is-active --quiet "$unit" 2>/dev/null; then step_fail "Could not stop $unit."; fi
  fi
  if rm -f "/etc/systemd/system/$unit.service"; then
    ok "Removed $unit unit file."
  else
    step_fail "Could not remove $unit unit file."
  fi
done
for file in /usr/local/bin/melodyfetch-chrome.sh /usr/local/sbin/melodyfetch-ytdlp-chrome /etc/sudoers.d/melodyfetch-chrome; do
  rm -f "$file" || step_fail "Could not remove legacy Chrome helper: $file"
done
# This APT source/key is created specifically by setup-chrome.sh.
rm -f /etc/apt/sources.list.d/google-chrome.list /etc/apt/keyrings/google-chrome.gpg
systemctl daemon-reload || step_fail "systemctl daemon-reload failed after Chrome cleanup."

log "Stopping and removing systemd service."
if systemctl disable --now "$SERVICE" >/dev/null 2>&1; then
  ok "Service stopped and disabled (or was already stopped)."
else
  if systemctl is-active --quiet "$SERVICE" 2>/dev/null; then
    step_fail "Could not stop service $SERVICE."
  else
    ok "Service was not running."
  fi
fi
if rm -f "/etc/systemd/system/$SERVICE.service"; then ok "Service unit file removed."; else step_fail "Could not remove systemd unit file."; fi

log "Stopping and removing the local YouTube PO Token provider service."
if systemctl disable --now "$POT_SERVICE" >/dev/null 2>&1; then
  ok "PO Token provider stopped and disabled (or was already stopped)."
else
  if systemctl is-active --quiet "$POT_SERVICE" 2>/dev/null; then
    step_fail "Could not stop PO Token provider service $POT_SERVICE."
  else
    ok "PO Token provider was not running."
  fi
fi
if rm -f "/etc/systemd/system/$POT_SERVICE.service"; then ok "PO Token provider unit file removed."; else step_fail "Could not remove PO Token provider unit file."; fi

log "Stopping and removing Local Telegram Bot API."
if systemctl disable --now "$LOCAL_API_SERVICE" >/dev/null 2>&1; then
  ok "Local Telegram Bot API stopped and disabled."
else
  if systemctl is-active --quiet "$LOCAL_API_SERVICE" 2>/dev/null; then step_fail "Could not stop Local Telegram Bot API."; else ok "Local Telegram Bot API was not running."; fi
fi
if rm -f "/etc/systemd/system/$LOCAL_API_SERVICE.service"; then ok "Local Telegram Bot API unit file removed."; else step_fail "Could not remove Local Telegram Bot API unit file."; fi

if systemctl daemon-reload; then
  ok "systemd daemon reloaded."
else
  step_fail "systemctl daemon-reload failed."
fi
# reset-failed returns non-zero on some systemd versions when the unit has
# no recorded failed state. That is not an uninstall failure.
if systemctl reset-failed "$SERVICE" "$POT_SERVICE" "$LOCAL_API_SERVICE" >/dev/null 2>&1; then
  ok "systemd failure state cleared."
else
  ok "No systemd failure state to clear (or unit was already unknown)."
fi

log "Inventorying project-managed dependencies before removing the application."
if [[ -x "$APP_DIR/.venv/bin/pip" ]]; then
  while IFS= read -r dep; do [[ -n "$dep" ]] && PYTHON_DEPENDENCIES+=("$dep"); done < <("$APP_DIR/.venv/bin/pip" list --format=freeze 2>/dev/null || true)
fi
if command -v npm >/dev/null 2>&1 && [[ -f "$APP_DIR/package.json" && -d "$APP_DIR/node_modules" ]]; then
  while IFS= read -r dep; do [[ -n "$dep" ]] && NODE_DEPENDENCIES+=("$dep"); done < <(cd "$APP_DIR" && npm ls --omit=dev --depth=0 --parseable 2>/dev/null | tail -n +2 | sed 's#^.*/node_modules/##' || true)
fi
if (("${#PYTHON_DEPENDENCIES[@]}" > 0)); then
  printf '  Python packages in project venv (%s):\n' "${#PYTHON_DEPENDENCIES[@]}"
  for dep in "${PYTHON_DEPENDENCIES[@]}"; do printf '    [WILL REMOVE WITH VENV] %s\n' "$dep"; done
fi
if (("${#NODE_DEPENDENCIES[@]}" > 0)); then
  printf '  Node.js packages in node_modules (%s):\n' "${#NODE_DEPENDENCIES[@]}"
  for dep in "${NODE_DEPENDENCIES[@]}"; do printf '    [WILL REMOVE WITH PROJECT] %s\n' "$dep"; done
fi

log "Removing application files, configuration, downloads, cookies and Python virtual environment."
if [[ -d "$APP_DIR" ]]; then
  if rm -rf -- "$APP_DIR"; then
    ok "Removed $APP_DIR (including .env, cookies, node_modules, .venv, downloads and data)."
    for dep in "${NODE_DEPENDENCIES[@]}"; do printf '  [REMOVED NODE DEPENDENCY] %s\n' "$dep"; done
    for dep in "${PYTHON_DEPENDENCIES[@]}"; do printf '  [REMOVED PYTHON DEPENDENCY] %s\n' "$dep"; done
  else
    step_fail "Could not completely remove $APP_DIR."
  fi
else
  ok "Application directory was already absent."
fi

log "Removing the dedicated system user."
if id melodyfetch >/dev/null 2>&1; then
  if userdel melodyfetch 2>/dev/null; then ok "System user melodyfetch removed."; else step_fail "Could not remove system user melodyfetch."; fi
else
  ok "System user melodyfetch was already absent."
fi

log "Removing only APT package archives created during MelodyFetch installation."
if [[ -f "$ARCHIVE_MANIFEST" ]]; then
  while IFS= read -r archive_file; do
    [[ -n "$archive_file" ]] || continue
    case "$archive_file" in /var/cache/apt/archives/*.deb) ;; *) warn "Ignoring unexpected archive path in manifest: $archive_file"; continue ;; esac
    if [[ -f "$archive_file" ]]; then
      if rm -f -- "$archive_file"; then ok "Removed tracked APT archive: $(basename "$archive_file")"; else step_fail "Could not remove APT archive: $archive_file"; fi
    fi
  done < "$ARCHIVE_MANIFEST"
else
  warn "No APT archive manifest found; no global APT cache files will be removed."
fi

log "Removing APT source/key files created by the installer."
if [[ -f "$SOURCE_MANIFEST" ]]; then
  while IFS= read -r source_file; do
    [[ -n "$source_file" ]] || continue
    if [[ -e "$source_file" ]]; then
      if rm -f -- "$source_file"; then ok "Removed APT source/key: $source_file"; else step_fail "Could not remove APT source/key: $source_file"; fi
    else
      ok "APT source/key already absent: $source_file"
    fi
  done < "$SOURCE_MANIFEST"
else
  warn "No APT source/key manifest found; no untracked source files will be removed."
fi

log "Leaving system-level APT packages installed for safety."
TRACKED_APT_COUNT=0
if [[ -s "$PACKAGE_MANIFEST" ]]; then
  TRACKED_APT_COUNT="$(grep -cve '^[[:space:]]*$' "$PACKAGE_MANIFEST" || true)"
fi
warn "Preserving $TRACKED_APT_COUNT APT packages. The install-time list includes transitive libraries and cannot safely prove that no other service uses them."
packages=()
KEPT_PACKAGES=()

log "Removing MelodyFetch dependency-tracking metadata."
if rm -rf -- "$STATE_DIR"; then
  ok "MelodyFetch tracking metadata removed."
else
  step_fail "Could not remove tracking metadata at $STATE_DIR."
fi

log "Uninstallation report"
printf '  Application directory: %s\n' "$([[ ! -e "$APP_DIR" ]] && echo "REMOVED" || echo "STILL EXISTS")"
printf '  systemd unit: %s\n' "$([[ ! -e "/etc/systemd/system/$SERVICE.service" && ! -e "/etc/systemd/system/$POT_SERVICE.service" && ! -e "/etc/systemd/system/$LOCAL_API_SERVICE.service" ]] && echo "REMOVED" || echo "STILL EXISTS")"
printf '  Python venv / Node dependencies: %s\n' "$([[ ! -e "$APP_DIR/.venv" && ! -e "$APP_DIR/node_modules" ]] && echo "REMOVED with app directory" || echo "STILL EXISTS")"
printf '  Node.js dependencies removed with project: %s\n' "${#NODE_DEPENDENCIES[@]}"
printf '  Python packages removed with virtualenv: %s\n' "${#PYTHON_DEPENDENCIES[@]}"
printf '  APT packages purged: 0 (system packages intentionally preserved)\n'

if (("${#FAILED_STEPS[@]}" > 0)); then
  printf '  Failed steps: %s\n' "${#FAILED_STEPS[@]}"
  for item in "${FAILED_STEPS[@]}"; do printf '    [FAILED] %s\n' "$item"; done
fi

DISK_AFTER="$(df -B1 / | awk 'NR==2{print $4}')"
DISK_DELTA=$((DISK_AFTER - DISK_BEFORE))
printf '\nDisk space before: '; numfmt --to=iec "$DISK_BEFORE"
printf 'Disk space after:  '; numfmt --to=iec "$DISK_AFTER"
if (( DISK_DELTA >= 0 )); then
  printf 'Space freed on /:  '; numfmt --to=iec "$DISK_DELTA"
else
  printf 'Free space change: -'; numfmt --to=iec "$((-DISK_DELTA))"
fi
df -h /

if [[ ${#FAILED_STEPS[@]} -eq 0 && ! -e "$APP_DIR" && ! -e "/etc/systemd/system/$SERVICE.service" && ! -e "/etc/systemd/system/$POT_SERVICE.service" && ! -e "/etc/systemd/system/$LOCAL_API_SERVICE.service" ]]; then
  echo
  ok "MELODYFETCH UNINSTALLED SUCCESSFULLY."
  echo "System-level APT packages were preserved to avoid removing dependencies used by other software."
else
  echo
  warn "UNINSTALL FINISHED WITH WARNINGS. Review the [KEPT]/[FAILED] items above; success is NOT claimed."
  exit 1
fi
