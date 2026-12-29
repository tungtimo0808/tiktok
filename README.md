# Tử Vi Của Tôi × TikTok Live (OBS Studio Integration)

Ứng dụng cầu nối giữa **TikTok Live** (sử dụng [`zerodytrash/TikTok-Live-Connector`](https://github.com/zerodytrash/TikTok-Live-Connector) v2) và hệ sinh thái **`Palm_tuvi` (`tuvicuatoi.com`)** cho **OBS Studio**.

## Tính năng chính
- **Tự động lưu xu người xem (SQLite):** Bắt sự kiện quà tặng (`WebcastEvent.GIFT`, xử lý chuẩn combo `repeatEnd` để không cộng trùng) và cộng dồn số dư xu theo `@uniqueId`.
- **Ghép 2 chiều Tặng Xu ↔ Comment ngày sinh:**
  - *Tặng xu trước → comment sau:* tự trừ xu và đẩy vào hàng đợi luận giải.
  - *Comment ngày sinh trước → tặng xu sau:* lưu tạm bình luận (mặc định 30 phút), hễ tặng đủ xu là tự động kích hoạt ngay.
- **Lập lá số & luận giải từ `Palm_tuvi`:** Gọi trực tiếp `/api/chart/generate`, `/api/tuvi/read` (hỗ trợ `x-internal-secret`) và tùy chọn `/api/ai/chat`.
- **Giọng đọc tiếng Việt tự động (Edge Neural TTS):** Hỗ trợ giọng `vi-VN-HoaiMyNeural` (Nữ) / `vi-VN-NamMinhNeural` (Nam) có cache MP3 và tự fallback sang giọng trình duyệt nếu mất mạng.
- **OBS Studio Browser Source (`/overlay`):** Hiển thị lá số 12 cung chuẩn Đông Phương, lời luận giải chạy theo giọng đọc, hàng đợi và hướng dẫn comment. Hỗ trợ `?transparent=1` để đè lên webcam.
- **Dashboard điều khiển (`/dashboard`):** Kết nối `@username`, chỉnh mốc xu, chọn giọng đọc và **Giả lập Tặng Xu / Comment** để test trọn bộ trước khi lên sóng.

## Cài đặt & Khởi chạy

### 1. Bật backend `Palm_tuvi`
Đảm bảo `node-engine` (`:1702`) hoặc gateway `Palm_tuvi` (`:6868`) đang chạy, hoặc trỏ `TUVI_API_BASE_URL=https://tuvicuatoi.com` trong `.env`.

### 2. Chạy bằng Docker (Khuyên dùng — 1 lệnh duy nhất)
```bash
cp .env.example .env
docker compose up --build -d
```
- Dừng container: `docker compose down`
- Xem log trực tiếp: `docker compose logs -f`
- Dữ liệu sổ xu SQLite và cache MP3 được lưu bền vững trong thư mục `./data`.
- Nếu muốn nối tới `Palm_tuvi` đang chạy local trên máy chủ thay vì `https://tuvicuatoi.com`, đặt `TUVI_API_BASE_URL=http://host.docker.internal:6868` trong `.env`.

### Hoặc chạy trực tiếp bằng Node.js (không cần Docker)
```bash
cp .env.example .env
npm install
npm run dev
```
- **Dashboard điều khiển:** `http://localhost:3456/dashboard`
- **OBS Overlay (9:16):** `http://localhost:3456/overlay`
- **OBS Overlay nền trong suốt:** `http://localhost:3456/overlay?transparent=1`

### 3. Thêm vào OBS Studio
1. Trong OBS Studio → **Sources** → `+` → **Browser**.
2. Nhập URL: `http://localhost:3456/overlay` (hoặc thêm `?transparent=1`).
3. Đặt kích thước `1080 × 1920` (khung dọc TikTok Live).
4. Tick chọn **"Control audio via OBS"** để âm thanh giọng đọc TTS phát thẳng lên phiên live.

## Mẫu bình luận cho người xem
- `15/08/1995 14h nam`
- `15-8-1995 8:30 nữ tình duyên`
- `15/08/1995 giờ ngọ nam al tài lộc` *(thêm `al` hoặc `âm lịch` nếu là ngày âm)*
