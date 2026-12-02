#!/usr/bin/env bash
# Switches the server to an app image and applies config changes from git.
#
# GitHub Actions runs it over SSH after migrating the database: the deploy
# key is restricted to this script in ~/.ssh/authorized_keys, and the image
# tag arrives as the SSH command (SSH_ORIGINAL_COMMAND). By hand:
#   ./deploy.sh sha-1a2b3c4   (or `latest`)
set -euo pipefail

# Wrapped in a function so bash reads the whole file before `git pull` can
# change it underneath.
main() {
  local tag="${SSH_ORIGINAL_COMMAND:-${1:-latest}}"
  if [[ ! "$tag" =~ ^(latest|sha-[0-9a-f]{7,40})$ ]]; then
    echo "Refusing to deploy unexpected tag: $tag" >&2
    exit 1
  fi

  cd "$(dirname "$(readlink -f "$0")")"
  local caddyfile_before
  caddyfile_before="$(sha256sum Caddyfile)"
  git pull --ff-only --quiet

  export APP_TAG="$tag"
  docker compose pull --quiet app
  docker compose up -d --remove-orphans
  # git replaces the file, and a single-file bind mount keeps the old one:
  # recreate Caddy only when its config changed.
  if [[ "$(sha256sum Caddyfile)" != "$caddyfile_before" ]]; then
    docker compose up -d --force-recreate caddy
  fi
  docker image prune -f >/dev/null

  echo "Deployed $tag"
}

main "$@"
exit
