#!/bin/sh
set -e

if [ "${ENABLE_VIENEU_LOCAL:-true}" = "true" ]; then
  echo "[Entrypoint] Starting local VieNeu-TTS v3turbo server on 127.0.0.1:8765..."
  python3 /app/scripts/vieneu_server.py &
fi

exec node dist/server.js
