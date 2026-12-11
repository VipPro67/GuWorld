---
label: wayfinder:prototype
status: open
assignee: ""
blocks:
  - ./08-integration-and-ui.md
blocked_by:
  - ./04-domain-model.md
---

# [Prototype] Panel Cơ Duyên và tracker Truyền Thừa

## Question

Cần một bản thử rẻ, cụ thể để phản ứng trước khi chốt UI. Prototype là **lớp tổng hợp** trên các màn hình đã có (`SpatialRealmsModal`, `InheritanceAltarModal`, `DreamRealmView`, bản đồ), không phải màn hình mới thay thế chúng:

1. **Panel nhỏ**: hiển thị cơ duyên đang mở (loại, vị trí tương đối, thời gian còn lại), điềm báo Thiên Ý, và nút "xem trên bản đồ".
2. **Tracker Truyền Thừa**: tiến độ mảnh manh mối, mảnh còn thiếu, gợi ý nguồn, trạng thái điểm hẹn.
3. **Luồng claim**: màn hình/overlay khi bước vào cơ duyên — mô tả, lựa chọn, kết quả.
4. **Trạng thái**: có cơ duyên / không có / hết hạn / đang tranh / hoàn thành.
5. **Đặt ở đâu**: thử 2 phương án (gắn bản đồ vs panel Lobby) và ghi lại khác biệt.

Sản phẩm: 1 file HTML tĩnh (hoặc mock trong app) đặt tại `prototypes/`, kèm ghi chú ưu/nhược. Không cần nối backend.

## Resolution

<!-- điền khi đóng ticket -->
