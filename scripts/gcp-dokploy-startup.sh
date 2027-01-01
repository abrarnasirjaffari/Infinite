#!/usr/bin/env bash
set -euo pipefail

# GCP VM startup script — installs Docker + Dokploy once on first boot.
MARKER="/var/lib/infinite-dokploy-installed"
if [ -f "$MARKER" ]; then
  echo "Dokploy already installed."
  exit 0
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl ca-certificates gnupg

# Install Dokploy (installs Docker, Docker Swarm, Traefik, Postgres, Redis, and Dokploy UI on :3000)
curl -sSL https://dokploy.com/install.sh | sh

touch "$MARKER"
echo "Dokploy installation complete."
