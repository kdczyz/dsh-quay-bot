#!/bin/sh
# Gateway launcher for DSH BotScreen running inside the private Windows WSL2 distro (`dsh-botscreen`).
# Runs on fast ext4 (/var/lib/dsh-botscreen) for Chromium profiles/Xauthority/locks while exposing
# user-visible downloads/artifacts/audit directly to Windows via BOTSCREEN_HOST_ASSETS_ROOT.
set -u

export PATH="/opt/venv/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export HOME="/root"
export LANG="C.UTF-8"

GW_PORT="${BOTSCREEN_PORT:-6200}"
export BOTSCREEN_HOST="${BOTSCREEN_HOST:-0.0.0.0}"
export BOTSCREEN_PORT="$GW_PORT"
export BOTSCREEN_DATA_ROOT="${BOTSCREEN_DATA_ROOT:-/var/lib/dsh-botscreen}"
export BOTSCREEN_AUTO_INSTALL_DEPS="0"

mkdir -p "$BOTSCREEN_DATA_ROOT" /opt/dsh-botscreen /tmp /dev/shm 2>/dev/null || true
chmod 1777 /tmp /dev/shm 2>/dev/null || true

if [ -n "${BOTSCREEN_HOST_ASSETS_ROOT:-}" ]; then
  mkdir -p "$BOTSCREEN_HOST_ASSETS_ROOT" 2>/dev/null || true
fi

# Best-effort cgroup v2 mount so botscreen freeze/thaw and memory accounting work natively inside WSL2
if ! mountpoint -q /sys/fs/cgroup 2>/dev/null; then
  mount -t cgroup2 none /sys/fs/cgroup 2>/dev/null || true
fi
mkdir -p /sys/fs/cgroup/botscreen 2>/dev/null || true

# Self-heal DNS only when /etc/resolv.conf is missing or has no nameserver entries
if [ ! -s /etc/resolv.conf ] || ! grep -q '^nameserver ' /etc/resolv.conf 2>/dev/null; then
  {
    echo "nameserver 223.5.5.5"
    echo "nameserver 8.8.8.8"
  } > /etc/resolv.conf 2>/dev/null || true
fi

# Prefer synced live plugin code in /opt/dsh-botscreen, fallback to image-baked copy if present
BS_ROOT="/opt/dsh-botscreen"
if [ ! -f "$BS_ROOT/botscreen/__main__.py" ] && [ -f "/opt/botscreen-fallback/botscreen/__main__.py" ]; then
  BS_ROOT="/opt/botscreen-fallback"
fi

export PYTHONPATH="$BS_ROOT"
export BOTSCREEN_WEB_ROOT="$BS_ROOT/web"
cd "$BS_ROOT" 2>/dev/null || cd /

if [ ! -f "$BS_ROOT/botscreen/__main__.py" ]; then
  echo "dsh-wsl-init: ERROR botscreen package missing at $BS_ROOT" >&2
  exit 2
fi

exec /opt/venv/bin/python -m botscreen.gateway
