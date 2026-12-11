---
label: wayfinder:grilling
status: open
assignee: ""
blocks: []
blocked_by:
  - ./04-domain-model.md
  - ./11-ui-panel-prototype.md
---

# [Grilling] Tích hợp hệ thống hiện có và bề mặt UI

## Question

Chốt cơ duyên xuất hiện ở đâu và chạm vào hệ thống nào:

1. **Bề mặt hiển thị**: đã có `SpatialRealmsModal`, `InheritanceAltarModal`, `DreamRealmView`, bản đồ popup và world feed. Panel "Cơ Duyên" mới thêm gì (tổng hợp theo lịch, trạng thái, gợi ý) thay vì lặp lại các màn hình đó? Trạng thái "có cơ duyên gần đây" hiển thị thế nào?
2. **Luồng nhận**: từ lúc thấy điềm báo → di chuyển → tương tác → nhận thưởng, gồm những bước nào? Có xác nhận hay tự động?
3. **Thông báo**: dùng `notifications` / `player_events` / chat thế giới cho loại sự kiện nào? Tránh spam.
4. **Tương tác hệ thống**: có gắn với nhiệm vụ ngày/tuần, thành tựu, leaderboard, Bảng Ủy Thác, Môn phái không? Gắn ở mức nào để không làm loãng?
5. **Panel nhỏ**: chứa gì (danh sách cơ duyên đang mở, tiến độ truyền thừa, gợi ý)? Đặt ở đâu trên Lobby/bản đồ? Hoạt động thế nào trên mobile? Làm sao để nó là **lớp tổng hợp** trên các modal hiện có, không phải màn hình thứ sáu?
6. **Trạng thái rỗng & lỗi**: khi không có cơ duyên, khi hết hạn, khi mất kết nối — hiển thị gì?

Trả lời kèm sơ đồ luồng và danh sách route/API dự kiến (chưa cần code).

## Resolution

<!-- điền khi đóng ticket -->
