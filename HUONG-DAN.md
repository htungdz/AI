# BOT SPIDERMAN AI — Hướng Dẫn Triển Khai & Sử Dụng (v18.0 · AI-8)

Hệ thống Bot Telegram dự đoán AI đa sảnh (Tài Xỉu, MD5, Sicbo, Baccarat Live, Xổ Số 3 Miền), phân tích mã Hash 4 tầng, Auto Cược LC79 và trang web xem 200 phiên gần nhất.

---

## 1. Cấu trúc tệp chính
- `may-chu.js`: Máy chủ trung tâm điều phối Bot Telegram, API lịch sử 200 phiên (`/lich-su`), đối soát nạp tiền QR, Check Bill và Auto Cược LC79.
- `bo-dieu-phoi-thuat-toan.js`: Bộ điều phối chấm điểm & backtest các mô hình thuật toán.
- `thuat-toan-tien-ich.js`: Chuẩn hóa phiên, EWMA, Z-score và học cầu liên tục.
- `thuat-toan-sanh-ngoai.js`: Thuật toán cho 15 sảnh Tài Xỉu & Sicbo (bao gồm cơ chế tự kiểm tra 200 phiên cho SunWin: tự chuyển thuật toán & tự chỉnh sửa trọng số khi gãy).
- `thuat-toan-auto-cuoc.js`: Thuật toán lọc tín hiệu chuyên biệt cho Auto Cược LC79.
- `thuat-toan-baccarat.js` & `thuat-toan-xo-so.js`: Phân tích cầu Baccarat Live & Xổ Số 3 Miền.
- `lich-su.html`: Giao diện web hiển thị 200 phiên dự đoán gần nhất của toàn bộ các sảnh.
- `bot-bien-dong-so-du.py`: Userbot Telegram đọc tin nhắn biến động số dư ngân hàng và đẩy webhook tự cộng tiền.

---

## 2. Cài đặt & Khởi chạy

### Bước 1: Tạo file `.env` từ `.env.example`
Điền các biến quan trọng:
- `TELEGRAM_BOT_TOKEN`: Token Bot lấy từ `@BotFather`.
- `TELEGRAM_ADMIN_CHAT_ID`: Chat ID Telegram của Admin.
- `KEY_SECRET` & `AUTO_BET_STORE_SECRET`: Chuỗi bí mật ngẫu nhiên (từ 32 ký tự trở lên).
- `RENDER_ORIGIN` (hoặc `PUBLIC_URL`): Link web Render của bạn để nút **📊 Xem 200 phiên** hoạt động.
- `TG_BDSD_CHAT_ID` & `BDSD_WEBHOOK_SECRET`: Cấu hình nếu dùng auto cộng tiền qua nhóm BDSD.

### Bước 2: Chạy trên máy hoặc Render
```bash
npm install
npm run check
npm start
```
Trên Render: dùng sẵn `render.yaml` (`npm install --omit=dev`, `node may-chu.js`) và gắn Persistent Disk vào `/var/data`.

---

## 3. Tính năng nổi bật trên Bot Telegram

### 🎮 Sảnh Game AI & Trang 200 Phiên
- **11 sảnh Tài Xỉu / MD5** & **4 sảnh Sicbo**: Chạy dự đoán ngầm 24/7; khi xem card trên Bot, cứ ra phiên mới Bot tự xóa card cũ và gửi card mới. Bấm **⬅️ Quay lại** để dừng tự động cập nhật.
- **Baccarat Live**: Chỉ hiển thị bàn đang hoạt động LIVE, cập nhật 1s/lần khi có người xem.
- **Xổ Số 3 Miền**: Tổng hợp cầu Bạch thủ Đề/Lô, Song thủ, Xiên 2, Chạm Đề, 3 Càng.
- **🔬 Phân tích Hash**: Tự nhận diện MD5 (32), SHA-1 (40), SHA-256 (64), SHA-512 (128), phân tích 4 tầng liên tục cho đến khi bấm **⬅️ Quay lại**.

### 🔥 Auto Cược LC79
- Hỗ trợ chọn **Bàn MD5**, **Bàn Hũ**, hoặc **Cả 2 bàn**.
- Mặc định khi bật là **Cược đều cố định**; khuyên dùng **🧠 Mode AI** (tự đọc số dư kể cả vốn < 5.000, gặp cầu đẹp auto đánh to tối đa 60% vốn bất kể chuỗi thắng/thua) và **⚡ Chế độ Turbo**.
- Tự động sửa tin nhắn cược thành **✅ ĐÚNG / ❌ SAI** kèm số dư thực mới nhất sau mỗi phiên.

### 💎 Gói VIP, Nạp QR & Check Bill
- 6 gói VIP đều mở **Full chức năng** (AI + Hash + Auto Cược). Nếu thiếu tiền mua gói, Bot báo số thiếu và cho chọn **Nạp thêm tiền** hoặc **Tạo QR thanh toán ngay** (tối thiểu 10.000đ).
- Khi nạp tiền thành công (tự động hoặc Admin duyệt), Bot tự động gửi phiếu **Check Bill** vào kênh đã cài đặt.
- User gửi **📝 Feedback** -> Admin bấm **✅ Duyệt & Đăng Feedback** -> Bot tự đăng lên Kênh Feedback.

### 🛠 Lệnh nhanh cho Admin (`/admin`)
- `/setbank [MA_BANK] [STK] [CHU_TK]`: Đổi tài khoản nhận QR.
- `/suagoi [id] [gia] [ngay]`: Sửa giá/số ngày gói VIP (`1d`, `3d`, `7d`, `30d`, `90d`, `lifetime`).
- `/setnhom [id] [link] [@username]`: Cài kênh/nhóm bắt buộc tham gia (+30p VIP cho user mới; gõ `off` để tắt). *Lưu ý: Thêm Bot làm Admin trong kênh/nhóm.*
- `/cong [chatId] [tien] [ngay]`, `/tru [chatId] [tien]`, `/huyvip [chatId]`: Quản lý số dư & VIP user.
- `/taogift [tien] [gio] [luot] [ghi_chu]` & `/thongbao [noi_dung]`: Tạo giftcode & gửi thông báo toàn hệ thống.

Hỗ trợ trực tiếp: **@saiginh200**
