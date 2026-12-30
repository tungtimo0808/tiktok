#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYTHON_BIN="${ROOT_DIR}/.venv-gpu/bin/python"

if [ ! -x "${PYTHON_BIN}" ]; then
  echo "[VieNeu-GPU] Thiếu .venv-gpu tại ${PYTHON_BIN}. Hãy cài PyTorch CUDA + vieneu trước." >&2
  exit 1
fi

export VIENEU_HOST="${VIENEU_HOST:-0.0.0.0}"
export VIENEU_PORT="${VIENEU_PORT:-8765}"
export VIENEU_DEVICE="${VIENEU_DEVICE:-cuda}"
export VIENEU_DTYPE="${VIENEU_DTYPE:-auto}"
export VIENEU_MAX_BATCH_SIZE="${VIENEU_MAX_BATCH_SIZE:-8}"
export VIENEU_MAX_STREAMS="${VIENEU_MAX_STREAMS:-4}"
export HF_HOME="${HF_HOME:-${HOME}/.cache/huggingface}"

exec "${PYTHON_BIN}" "${ROOT_DIR}/scripts/vieneu_server.py"
