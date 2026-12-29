#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
OBS_DIR="$HOME/.config/obs-studio"

echo "=== 1. Đảm bảo Docker tuvi-tiktok-live đang chạy ==="
docker --context default compose -f "$PROJECT_DIR/docker-compose.yml" up -d

echo "=== 2. Tắt OBS cũ (nếu đang mở) trước khi đồng bộ Scene 9:16 ==="
pkill -x obs 2>/dev/null || true
sleep 1.5
mkdir -p "$OBS_DIR/basic/profiles/TuVi_TikTok_9x16" "$OBS_DIR/basic/scenes"
cp -f "$PROJECT_DIR/obs-config/global.ini" "$OBS_DIR/global.ini"
cp -f "$PROJECT_DIR/obs-config/basic/profiles/TuVi_TikTok_9x16/basic.ini" "$OBS_DIR/basic/profiles/TuVi_TikTok_9x16/basic.ini"
cp -f "$PROJECT_DIR/obs-config/basic/scenes/TuVi_TikTok_Live.json" "$OBS_DIR/basic/scenes/TuVi_TikTok_Live.json"
rm -f "$OBS_DIR/basic/scenes/TuVi_TikTok_Live.json.bak"

echo "=== 3. Mở cửa sổ Overlay 9:16 không viền (tự phát giọng đọc AI) ==="
CHROME_PROFILE="/tmp/tuvi-chrome-overlay-profile"
mkdir -p "$CHROME_PROFILE"
DISPLAY="${DISPLAY:-:0}" XDG_RUNTIME_DIR="/run/user/$(id -u)" \
  nohup google-chrome \
    --app="http://localhost:3456/overlay" \
    --window-size=540,960 \
    --autoplay-policy=no-user-gesture-required \
    --user-data-dir="$CHROME_PROFILE" \
    --no-first-run \
    --no-default-browser-check \
    >/tmp/tuvi_overlay_chrome.log 2>&1 &

sleep 1.5

echo "=== 4. Mở OBS Studio (Profile 1080x1920) ==="
DISPLAY="${DISPLAY:-:0}" XDG_RUNTIME_DIR="/run/user/$(id -u)" \
  nohup obs --profile "TuVi_TikTok_9x16" --collection "TuVi_TikTok_Live" \
  >/tmp/obs_launch.log 2>&1 &

echo "✅ Đã mở xong cửa sổ Tử Vi 9:16 + OBS Studio!"
