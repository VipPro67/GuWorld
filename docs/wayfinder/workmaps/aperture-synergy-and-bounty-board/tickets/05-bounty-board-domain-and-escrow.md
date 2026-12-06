---
label: wayfinder:grilling
status: closed
assignee: antigravity
blocks:
  - ./06-bounty-anti-abuse-and-edge-cases.md
blocked_by:
  - ./02-audit-bounty-scouting-and-pvp-hooks.md
---

# [Grilling] Mô hình dữ liệu, ẩn danh và vòng đời Bảng Ủy Thác (Bounty Board)

## Question

Cần chốt mô hình dữ liệu và luồng trạng thái cho `bounty_orders`:
1. Cấu trúc chung cho 4 loại đơn (`SCOUT_TARGET`, `HUNT_PLAYER`, `BUY_ORDER`, `TRIBULATION_HELP`): đơn giá, tiền tệ hỗ trợ (Nguyên Thạch vs Tiên Nguyên Thạch), thời hạn tối đa, thuế sàn Bảo Hoàng Thiên.
2. Cơ chế **nhận đơn**: một đơn chỉ 1 người nhận tại một thời điểm (claim exclusive có thời hạn) hay mở tự do ai xong trước ăn trước?
3. Điều kiện nghiệm thu & giải ngân escrow: tự động hoàn tất từ server hook (`combat_finalize`, `scouting`, nộp item) hay cần người thuê duyệt tay?
4. Hợp nhất luồng `agreed_bounty_immortal_stones` của Tai Kiếp hiện tại về `bounty_orders` như thế nào để không phá vỡ dữ liệu đang chạy?

## Resolution

Đã chốt mô hình dữ liệu, ẩn danh và vòng đời cho Bảng Ủy Thác (`bounty_orders`):

1. **Escrow, Tiền tệ & Phí niêm yết:**
   - Hỗ trợ `primeval` và `immortal` theo pattern của `buyback_orders`: trừ thẳng `total_locked = reward_amount + upfront_fee` trên `players` trong `tx` khi tạo đơn (**phí niêm yết 4%** không hoàn lại khi hủy/hết hạn).
   - Thời hạn đơn tối đa **7 ngày**; worker `worker.RunEvery` với `FOR UPDATE SKIP LOCKED` tự hoàn `reward_amount` khi đơn hết hạn.
2. **Cơ chế nhận đơn theo loại:**
   - `HUNT_PLAYER` & `SCOUT_TARGET`: **Open Competition** (không giữ chỗ, ai hoàn thành điều kiện trước thì nhận thưởng).
   - `TRIBULATION_HELP`: Gắn với `tribulation_coop_participants`, giải ngân `agreed_bounty_immortal_stones` (escrow từ chủ khiếu) khi Địa Tai kết thúc thắng lợi và helper còn sống (`is_alive = true`).
   - `BUY_ORDER`: Tái sử dụng trực tiếp bảng/luồng `buyback_orders` trên UI Bảo Hoàng Thiên (mở rộng hỗ trợ Cổ Phương nếu cần).
3. **Nghiệm thu tự động trên server:**
   - `HUNT_PLAYER`: Tự động khóa row (`FOR UPDATE`) và giải ngân trong `tx` của `settleCombat` (`combat_auto_resolve.go`) khi mục tiêu bị hạ gục.
   - `SCOUT_TARGET`: Tự động nghiệm thu khi `ExecuteDivination` đạt `full` (hoặc `ApplyTrackingMark`) lên mục tiêu, gửi bản sao kết quả trinh sát qua `notifications` cho người thuê và giải ngân ngay.
4. **Ẩn danh Bảo Hoàng Thiên:**
   - API công khai không trả `creator_id` / tên thật, chỉ hiển thị **Bí danh Thần Niệm** theo `order_id` (ví dụ `Thần Niệm #7F2A`).
   - Mọi thông báo kết quả dùng bảng `notifications` (`notify.SendDeferred`) không chứa `sender_id`.
