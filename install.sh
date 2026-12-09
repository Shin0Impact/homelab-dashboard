#!/usr/bin/env bash
#
# Homelab OS installer for Debian and Ubuntu.
#
#   curl -fsSL https://raw.githubusercontent.com/Shin0Impact/homelab-dashboard/revamp/install.sh | sudo bash
#
# Installs Docker if it is missing, lays out /opt/stacks and /opt/appdata, writes
# the compose file, starts the app and prints the address. Re-running it updates
# the app and leaves your compose file alone, unless you ask it to redo it:
#
#   curl -fsSL <url> | sudo RECONFIGURE=1 bash
#
# That detects your disks and drives again, writes a fresh compose file (keeping
# the old one as compose.yaml.bak and your JWT secret, if set) and restarts.
#
# Options (environment): BRANCH (default revamp), VERSION (pin a release, e.g. v1.0.0),
# PORT (default 3333), HOSTFS_WRITE=1 (let admins change system files), RECONFIGURE=1,
# DRY_RUN=1 prints the compose file it would write and changes nothing.
#
set -euo pipefail

BRANCH="${BRANCH:-revamp}"
# VERSION pins a release, e.g. VERSION=v1.0.0. It wins over BRANCH.
VERSION="${VERSION:-}"
REF="${VERSION:-$BRANCH}"
HOSTFS_WRITE="${HOSTFS_WRITE:-0}"
PORT="${PORT:-3333}"
OWNER_REPO="Shin0Impact/homelab-dashboard"
IMAGE="ghcr.io/$(echo "$OWNER_REPO" | tr '[:upper:]' '[:lower:]'):${VERSION#v}"
[ -n "$VERSION" ] || IMAGE="ghcr.io/$(echo "$OWNER_REPO" | tr '[:upper:]' '[:lower:]'):${BRANCH}"
STACK_DIR="/opt/stacks/homelab-dashboard"
DATA_DIR="/opt/appdata/homelab-dashboard/data"
OWNER="${SUDO_USER:-root}"
DRY_RUN="${DRY_RUN:-0}"
RECONFIGURE="${RECONFIGURE:-0}"

say()  { printf '%s\n' "$*"; }
good() { printf '\033[0;32m%s\033[0m\n' "$*"; }
dim()  { printf '\033[2m%s\033[0m\n' "$*"; }
fail() { printf '\033[0;31mError: %s\033[0m\n' "$*" >&2; exit 1; }

# The compose file. MODE is "image" (download) or "build" (from GitHub).
compose_file() {
  local mode="$1" ts="" dev="" caps="" roots="/opt/appdata=App data" vols="" m n d
  local tz jwt="" hostmode=":ro,rslave"
  [ "$HOSTFS_WRITE" = "1" ] && hostmode=":rslave"
  [ -n "${KEEP_JWT:-}" ] && jwt=$'      - JWT_SECRET='"${KEEP_JWT}"$'\n'
  tz="$(cat /etc/timezone 2>/dev/null || timedatectl show -p Timezone --value 2>/dev/null || echo UTC)"
  # Disk health: pass every physical disk through and allow raw SMART commands.
  # NVMe drives are passed as the controller (nvme0), which is what smartctl needs.
  while read -r n; do
    dev="${dev}      - /dev/${n}:/dev/${n}"$'\n'
  done < <(lsblk -dn -o NAME,TYPE 2>/dev/null | awk '$2=="disk"{print $1}' | grep -Ev '^(loop|ram|zd|sr)' | sed -E 's/^(nvme[0-9]+)n[0-9]+$/\1/' | sort -u)
  [ -n "$dev" ] && dev=$'    devices:\n'"$dev" && caps=$'      - SYS_RAWIO\n'
  # NVMe SMART needs the broader SYS_ADMIN capability; SATA disks do not.
  case "$dev" in *nvme*) caps="${caps}"$'      - SYS_ADMIN\n' ;; esac
  # Extra drives mounted under /mnt or /media show up as tabs in Files.
  while read -r m; do
    [ -n "$m" ] || continue
    d="$(basename "$m")"
    roots="${roots},${m}=${d}"
    vols="${vols}      - ${m}:${m}"$'\n'
  done < <(findmnt -rno TARGET 2>/dev/null | grep -E '^/(mnt|media)/[^/]+$')
  if [ -S /var/run/tailscale/tailscaled.sock ] && [ -x /usr/bin/tailscale ]; then
    ts=$'      - /var/run/tailscale/tailscaled.sock:/var/run/tailscale/tailscaled.sock\n      - /usr/bin/tailscale:/usr/bin/tailscale:ro\n'
  fi
  echo "# /opt/stacks/homelab-dashboard/compose.yaml, written by the Homelab OS installer."
  echo "# Data lives in /opt/appdata/homelab-dashboard/data."
  echo "services:"
  echo "  homelab-dashboard:"
  if [ "$mode" = "build" ]; then
    echo "    build:"
    echo "      context: https://github.com/${OWNER_REPO}.git#${REF}"
    echo "    image: homelab-dashboard:local"
  else
    echo "    image: ${IMAGE}"
  fi
  cat <<EOF
    container_name: homelab-dashboard
    restart: unless-stopped
    network_mode: host
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    # Only what the entrypoint needs to fix ownership and drop privileges.
    cap_add:
      - CHOWN
      - FOWNER
      - DAC_OVERRIDE
      - SETUID
      - SETGID
${caps}${dev}    environment:
      - NODE_ENV=production
      - PORT=${PORT}
      - STACKS_DIR=/opt/stacks
      - SELF_STACK=homelab-dashboard
      - TZ=${tz}
${jwt}\
      # More drives for the file manager: add them here as path=Label, comma separated.
      - FILE_ROOTS=${roots}
      - DISK_PATHS=/opt/stacks=System
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
${ts}      - /opt/stacks:/opt/stacks
      - /opt/appdata:/opt/appdata
      - ${DATA_DIR}:/app/server/data
${vols}      # The whole server, for the System tab in Files (admins only). Read-only unless
      # you installed with HOSTFS_WRITE=1. It is off in Settings until you turn it on.
      - /:/hostfs${hostmode}
EOF
}

if [ "$DRY_RUN" = "1" ]; then
  compose_file image
  exit 0
fi

echo "Homelab OS installer"
echo "===================="
[ "$(id -u)" -eq 0 ] || fail "run this as root: curl -fsSL <url> | sudo bash"
command -v curl >/dev/null 2>&1 || { apt-get update -qq && apt-get install -y -qq curl ca-certificates >/dev/null; }

# --- Docker ---------------------------------------------------------------
if ! command -v docker >/dev/null 2>&1; then
  say "Installing Docker..."
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker >/dev/null 2>&1 || true
if ! docker compose version >/dev/null 2>&1; then
  say "Installing the Docker Compose plugin..."
  apt-get update -qq && apt-get install -y -qq docker-compose-plugin >/dev/null
fi
docker info >/dev/null 2>&1 || fail "Docker is installed but not running."
if [ "$OWNER" != "root" ] && ! id -nG "$OWNER" | tr ' ' '\n' | grep -qx docker; then
  usermod -aG docker "$OWNER"
  dim "Added $OWNER to the docker group. Log out and back in for it to apply to your shell."
fi

# --- Folders --------------------------------------------------------------
mkdir -p "$STACK_DIR" "$DATA_DIR"
chown "$OWNER" /opt/stacks /opt/appdata "$STACK_DIR" 2>/dev/null || true

# --- Compose file and start ---------------------------------------------
cd "$STACK_DIR"
if [ -f compose.yaml ] && [ "$RECONFIGURE" = "1" ]; then
  say "Rewriting the compose file with everything this server has."
  cp compose.yaml compose.yaml.bak
  KEEP_JWT="$(sed -n 's/^ *- JWT_SECRET=//p' compose.yaml | head -1)"
  if grep -qE '^ *- (SSH_KEY_FILE|GITHUB_TOKEN)=' compose.yaml; then
    dim "Your old file set SSH_KEY_FILE or GITHUB_TOKEN. Both still work if you copy them over from compose.yaml.bak, but the app now handles them itself."
  fi
  # Keep a read-write system mount if the old file had one.
  grep -qE '^ *- /:/hostfs(:rslave)? *$' compose.yaml && HOSTFS_WRITE=1
  if grep -q '^\s*build:' compose.yaml; then MODE=build; else MODE=image; fi
  export KEEP_JWT
  compose_file "$MODE" > compose.yaml
  chown "$OWNER" compose.yaml 2>/dev/null || true
  if [ "$MODE" = build ]; then docker compose build --no-cache; else docker compose pull; fi
elif [ -f compose.yaml ]; then
  say "Existing install found: updating it."
  if grep -q '^\s*build:' compose.yaml; then
    docker compose build --no-cache
  else
    docker compose pull
  fi
else
  if docker pull "$IMAGE" >/dev/null 2>&1; then
    MODE=image
    say "Downloaded the ready-made image."
  else
    MODE=build
    say "No ready-made image available: it will be built from GitHub (a few minutes)."
  fi
  compose_file "$MODE" > compose.yaml
  chown "$OWNER" compose.yaml 2>/dev/null || true
fi
docker compose up -d

# --- Wait, then say where it is -----------------------------------------
say "Waiting for it to start..."
for _ in $(seq 1 60); do
  curl -fs -o /dev/null "http://127.0.0.1:${PORT}/" && break
  sleep 2
done

LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
good "Homelab OS is running."
echo
[ -n "${LAN_IP:-}" ] && echo "Open:  http://${LAN_IP}:${PORT}"
echo "  or:  http://localhost:${PORT}  (from this machine)"
echo
dim "The first person to open it creates the admin account, so do that now."
dim "Keep it on your home network or Tailscale. It can control Docker, so never expose it to the internet."
dim "To update later, run this command again."
