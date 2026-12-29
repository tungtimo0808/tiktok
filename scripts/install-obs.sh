#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
OBS_DIR="$HOME/.config/obs-studio"

echo "=== 1. Cài đặt OBS Studio (nếu chưa có) ==="
if ! command -v obs >/dev/null 2>&1; then
  sudo apt-get update
  sudo apt-get install -y obs-studio
else
  echo "OBS Studio đã được cài sẵn: $(command -v obs)"
fi

echo "=== 2. Cài sẵn Profile 9:16 (1080x1920) & Scene TuVi TikTok Live ==="
mkdir -p "$OBS_DIR/basic/profiles/TuVi_TikTok_9x16" "$OBS_DIR/basic/scenes"
cp -f "$PROJECT_DIR/obs-config/global.ini" "$OBS_DIR/global.ini"
cp -f "$PROJECT_DIR/obs-config/basic/profiles/TuVi_TikTok_9x16/basic.ini" "$OBS_DIR/basic/profiles/TuVi_TikTok_9x16/basic.ini"
cp -f "$PROJECT_DIR/obs-config/basic/profiles/TuVi_TikTok_9x16/service.json" "$OBS_DIR/basic/profiles/TuVi_TikTok_9x16/service.json"
cp -f "$PROJECT_DIR/obs-config/basic/scenes/TuVi_TikTok_Live.json" "$OBS_DIR/basic/scenes/TuVi_TikTok_Live.json"

echo "=== 3. Đảm bảo container Docker tuvi-tiktok-live đang chạy ==="
docker --context default compose -f "$PROJECT_DIR/docker-compose.yml" up -d

echo ""
echo "✅ Hoàn tất! Đang mở OBS Studio với sẵn khung dọc 9:16 và Overlay Tử Vi..."
echo "   - Dashboard điều khiển: http://localhost:3456/dashboard"
echo "   - Trong OBS: vào Settings -> Stream -> dán Server URL & Stream Key của TikTok LIVE -> Start Streaming!"
nohup obs --profile "TuVi_TikTok_9x16" --collection "TuVi_TikTok_Live" >/dev/null 2>&1 &
