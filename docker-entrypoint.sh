#!/bin/sh
# Starts as root only long enough to fix ownership of the data folder and
# join the Docker socket's group, then drops to PUID:PGID for the app.
set -e
PUID="${PUID:-1000}"
PGID="${PGID:-1000}"

if [ "$(id -u)" = "0" ]; then
  group_by_gid() { awk -F: -v g="$1" '$3==g {print $1; exit}' /etc/group; }
  user_by_uid() { awk -F: -v u="$1" '$3==u {print $1; exit}' /etc/passwd; }

  [ -n "$(group_by_gid "$PGID")" ] || addgroup -g "$PGID" app
  GROUP_NAME="$(group_by_gid "$PGID")"
  [ -n "$(user_by_uid "$PUID")" ] || adduser -D -H -u "$PUID" -G "$GROUP_NAME" app
  USER_NAME="$(user_by_uid "$PUID")"

  mkdir -p /app/server/data
  chown -R "$PUID:$PGID" /app/server/data

  # Docker socket: use whatever group owns it, no DOCKER_GID setting needed.
  if [ -S /var/run/docker.sock ]; then
    SOCK_GID="$(stat -c %g /var/run/docker.sock)"
    if [ "$SOCK_GID" != "0" ]; then
      [ -n "$(group_by_gid "$SOCK_GID")" ] || addgroup -g "$SOCK_GID" dockersock
      addgroup "$USER_NAME" "$(group_by_gid "$SOCK_GID")" 2>/dev/null || true
    fi
  fi

  # User name only (no ":group"): with an explicit group su-exec drops all
  # supplementary groups, which would lose access to the Docker socket.
  exec su-exec "$USER_NAME" "$@"
fi

exec "$@"
