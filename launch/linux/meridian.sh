#!/usr/bin/env bash
# Native Linux launcher for MERIDIAN (source checkout or portable Linux archive).
# Usage: ./meridian.sh [--live|--demo|--windowed|--desktop-only|--mobile-only|--configure|...]
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

if [[ -f "$SCRIPT_DIR/runtime/resources/app/src/main.cjs" ]]; then
  APP_DIR="$SCRIPT_DIR/runtime/resources/app"
  BUNDLED_ELECTRON="$SCRIPT_DIR/runtime/electron"
elif [[ -f "$SCRIPT_DIR/../../app/src/main.cjs" ]]; then
  APP_DIR="$(cd -- "$SCRIPT_DIR/../../app" && pwd)"
  BUNDLED_ELECTRON=""
else
  echo "MERIDIAN app files not found relative to $SCRIPT_DIR" >&2
  exit 1
fi

ELECTRON_BIN="${MERIDIAN_ELECTRON:-}"
if [[ -z "$ELECTRON_BIN" && -n "$BUNDLED_ELECTRON" && -x "$BUNDLED_ELECTRON" ]]; then
  ELECTRON_BIN="$BUNDLED_ELECTRON"
fi
if [[ -z "$ELECTRON_BIN" ]] && command -v electron >/dev/null 2>&1; then
  ELECTRON_BIN="$(command -v electron)"
fi
if [[ -z "$ELECTRON_BIN" || ! -x "$ELECTRON_BIN" ]]; then
  echo "Electron 45.8.2 binary not found. Set MERIDIAN_ELECTRON=/path/to/electron or add electron to PATH." >&2
  exit 1
fi

if [[ $# -eq 0 ]]; then
  set -- --live
fi

exec "$ELECTRON_BIN" "$APP_DIR" "$@"
