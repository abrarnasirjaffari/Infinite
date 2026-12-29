#!/usr/bin/env sh
# Infinite — Primary Agent Browser Installer (Blood Browser by Context.dev)
# https://github.com/context-dot-dev/blood-browser (MIT License)
#
# Installs the single 26 MB Blood Browser binary (HTML, Markdown, links,
# PNG screenshots, PDFs, Playwright/Puppeteer CDP, and built-in MCP server)
# inside the Fly.io Sprite VM or any Linux/macOS host.

set -eu

export BLOOD_BROWSER_NO_UPDATE_NOTIFIER=1
export PATH="$HOME/.local/bin:$HOME/.blood/bin:/usr/local/bin:$PATH"

find_blood_browser() {
  if command -v blood-browser >/dev/null 2>&1; then
    command -v blood-browser
    return 0
  fi
  for candidate in \
    "$HOME/.local/bin/blood-browser" \
    "$HOME/.blood/bin/blood-browser" \
    "/usr/local/bin/blood-browser" \
    "/home/sprite/.local/bin/blood-browser"; do
    if [ -x "$candidate" ]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

BIN="$(find_blood_browser || true)"

if [ -z "$BIN" ]; then
  echo "[Infinite] Installing Blood Browser (26 MB single binary, MIT)..."
  if curl -fsSL https://raw.githubusercontent.com/context-dot-dev/blood-browser/main/install.sh | sh; then
    BIN="$(find_blood_browser || true)"
  fi
fi

# Fallback to npm global package if direct release script was unavailable
if [ -z "$BIN" ] && command -v npm >/dev/null 2>&1; then
  echo "[Infinite] Falling back to npm @context-dot-dev/blood-browser..."
  npm install -g @context-dot-dev/blood-browser >/dev/null 2>&1 || true
  BIN="$(find_blood_browser || true)"
fi

if [ -z "$BIN" ]; then
  echo "[Infinite] ERROR: Blood Browser binary not found after install." >&2
  exit 1
fi

# Ensure symlink in ~/.local/bin for consistent PATH lookup
mkdir -p "$HOME/.local/bin"
if [ "$BIN" != "$HOME/.local/bin/blood-browser" ] && [ ! -e "$HOME/.local/bin/blood-browser" ]; then
  ln -sf "$BIN" "$HOME/.local/bin/blood-browser" 2>/dev/null || true
fi

# Auto-register Blood Browser MCP server for installed worker CLIs (best-effort)
if command -v claude >/dev/null 2>&1; then
  claude mcp add blood-browser -- "$BIN" mcp >/dev/null 2>&1 || true
fi
if command -v codex >/dev/null 2>&1; then
  codex mcp add blood-browser -- "$BIN" mcp >/dev/null 2>&1 || true
fi

VER="$("$BIN" --version 2>/dev/null | head -n 1 || echo 'unknown')"
SIZE_BYTES="$(stat -Lc%s "$BIN" 2>/dev/null || stat -Lf%z "$BIN" 2>/dev/null || echo 0)"
echo "BLOOD_BROWSER_BIN=$BIN"
echo "BLOOD_BROWSER_VERSION=$VER"
echo "BLOOD_BROWSER_SIZE_BYTES=$SIZE_BYTES"
