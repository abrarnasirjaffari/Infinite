#!/usr/bin/env bash
# Save a lightweight git + state JSON checkpoint inside the Fly.io Sprite
set -euo pipefail

TAG="${1:-ckpt-$(date +%Y%m%d-%H%M%S)}"
mkdir -p .infinite/checkpoints

git add -A 2>/dev/null || true
git commit -m "checkpoint: ${TAG}" --allow-empty >/dev/null 2>&1 || true

cat > ".infinite/checkpoints/${TAG}.json" <<EOF
{
  "id": "${TAG}",
  "createdAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "gitHead": "$(git rev-parse --short HEAD 2>/dev/null || echo 'none')"
}
EOF

echo "Saved Sprite checkpoint: ${TAG}"
