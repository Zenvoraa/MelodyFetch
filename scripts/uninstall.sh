#!/usr/bin/env bash
set -Eeuo pipefail
APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
STATE_DIR="/var/lib/melodyfetch"
PACKAGE_MANIFEST="$STATE_DIR/apt-packages-installed-by-melodyfetch"
SOURCE_MANIFEST="$STATE_DIR/apt-source-files-created-by-melodyfetch"
[[ $EUID -eq 0 ]] || { echo "Run with sudo or as root."; exit 1; }
echo "This removes MelodyFetch and attempts to purge only APT packages first installed by its installer."
echo "Packages already present before installation, and packages still required by other apps, will be kept."
[[ -r /dev/tty && -w /dev/tty ]] || { echo "An interactive terminal is required."; exit 1; }
read -r -p "Type REMOVE to continue: " confirm </dev/tty
[[ "$confirm" == "REMOVE" ]] || { echo "Cancelled."; exit 0; }
systemctl disable --now "$SERVICE" 2>/dev/null || true
rm -f "/etc/systemd/system/$SERVICE.service"
systemctl daemon-reload
systemctl reset-failed "$SERVICE" 2>/dev/null || true
rm -rf "$APP_DIR"
if id melodyfetch >/dev/null 2>&1; then userdel melodyfetch 2>/dev/null || true; fi

# Remove only APT source/key files created by the MelodyFetch installer.
if [[ -f "$SOURCE_MANIFEST" ]]; then
  while IFS= read -r source_file; do
    [[ -n "$source_file" ]] && rm -f -- "$source_file"
  done < "$SOURCE_MANIFEST"
fi

# Purge only packages recorded as newly installed by this project.
# If another installed package depends on one, APT will refuse the removal.
packages=()
if [[ -s "$PACKAGE_MANIFEST" ]]; then
  mapfile -t packages < "$PACKAGE_MANIFEST"
  echo "Checking ${#packages[@]} packages installed by MelodyFetch..."
  for pass in 1 2 3; do
    remaining=()
    for pkg in "${packages[@]}"; do
      if ! dpkg-query -W -f='${db:Status-Status}' "$pkg" 2>/dev/null | grep -qx installed; then
        continue
      fi
      if apt-get purge -y "$pkg"; then
        echo "[removed] $pkg"
      else
        remaining+=("$pkg")
        echo "[kept] $pkg (APT could not safely remove it; another package may depend on it)"
      fi
    done
    packages=("${remaining[@]}")
    ((${#packages[@]} == 0)) && break
  done
fi
rm -rf "$STATE_DIR"
echo "MelodyFetch application, configuration, virtual environment and downloads removed."
echo "Only packages newly installed by MelodyFetch were considered. Pre-existing packages were not targeted."
if ((${#packages[@]} > 0)); then
  echo "Some packages were retained because APT could not safely remove them."
fi
