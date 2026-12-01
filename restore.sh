#!/usr/bin/env bash
# Puts a Homelab OS backup back on a server.
#
# The backup is made with:
#   sudo tar czf homelab-backup.tar.gz /opt/stacks /opt/appdata
#
# On a new machine: run install.sh first (it installs Docker), then:
#   sudo bash restore.sh /path/to/homelab-backup.tar.gz
# DRY_RUN=1 only checks the archive and lists the stacks it would start.
set -euo pipefail

ARCHIVE="${1:-}"
STACK_DIR="/opt/stacks/homelab-dashboard"

fail() { echo "Error: $*" >&2; exit 1; }
say() { echo "==> $*"; }

[ -n "$ARCHIVE" ] || fail "usage: sudo bash restore.sh /path/to/homelab-backup.tar.gz"
[ "$(id -u)" = 0 ] || fail "run it as root: sudo bash restore.sh $ARCHIVE"
[ -f "$ARCHIVE" ] || fail "no such file: $ARCHIVE"

say "Checking the archive"
LIST="$(tar tzf "$ARCHIVE")" || fail "the archive is damaged or not a .tar.gz"
echo "$LIST" | grep -q '^opt/stacks/' || fail "this does not look like a Homelab OS backup (no opt/stacks inside)"

STACKS="$(echo "$LIST" | sed -n 's#^opt/stacks/\([^/]*\)/.*#\1#p' | sort -u | grep -vx homelab-dashboard || true)"
echo "Stacks in the backup:"
echo "${STACKS:-  (none besides the dashboard)}" | sed 's/^/  /'

if [ "${DRY_RUN:-}" = "1" ]; then
  say "Dry run: nothing was changed."
  exit 0
fi

command -v docker >/dev/null 2>&1 || fail "Docker is not installed. Run install.sh first, then this script."
docker info >/dev/null 2>&1 || fail "Docker is installed but not running."

# The dashboard keeps its own compose file (written by install.sh for this machine's disks),
# so the one in the backup is skipped. Its data is restored.
if [ -f "$STACK_DIR/compose.yaml" ]; then
  say "Stopping the dashboard while its data is replaced"
  (cd "$STACK_DIR" && docker compose down) || true
fi

say "Restoring files"
tar xzf "$ARCHIVE" -C / --exclude='opt/stacks/homelab-dashboard/compose.yaml' --exclude='opt/stacks/homelab-dashboard/compose.yaml.bak'

start() {
  local dir="$1" f
  for f in compose.yaml compose.yml docker-compose.yaml docker-compose.yml; do
    if [ -f "$dir/$f" ]; then
      (cd "$dir" && docker compose up -d) && return 0
      return 1
    fi
  done
  return 0
}

FAILED=""
[ -d "$STACK_DIR" ] && { say "Starting the dashboard"; start "$STACK_DIR" || FAILED="$FAILED homelab-dashboard"; }
for s in $STACKS; do
  say "Starting $s"
  start "/opt/stacks/$s" || FAILED="$FAILED $s"
done

if [ -n "$FAILED" ]; then
  echo "These stacks did not start:$FAILED" >&2
  echo "Open the dashboard and check their logs." >&2
  exit 1
fi
say "Done. Everything from the backup is back."
