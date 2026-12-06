---
label: wayfinder:grilling
status: closed
assignee: antigravity
blocks: []
blocked_by:
  - ./01-audit-aperture-grid-and-movement.md
---

# [Grilling] Thiết kế Cổ Trận Phòng Thủ bất đồng bộ trong Tiên Khiếu

## Question

Cần chốt thiết kế chi tiết cho Cổ Trận Phòng Thủ (`FORMATION`) khi chủ Tiên Khiếu có chủ đang offline hoặc không có mặt:
1. Cách sở hữu và đặt Cổ Trận (item/công thức mới hay tiêu hao Cổ trùng / Tiên Nguyên Thạch), giới hạn số lượng theo Rank hoặc diện tích?
2. Trạng thái ẩn (`hidden`): Thiên Cơ Các có thể quét/phát hiện bẫy trước khi dẫm phải không, hay phải dò từng ô?
3. Hiệu ứng khi khách lạ bước vào ô có Cổ Trận (trừ % HP/Chân Nguyên, áp debuff Trói Buộc/Chậm, gửi thông báo báo động cho chủ nhân, hay ép mở encounter PvE với Hộ vệ trận)?
4. Cơ chế `charges` (số lần kích hoạt), sửa chữa/nạp lại và trạng thái khi Cổ Trận bị phá hủy.

## Resolution

Đã chốt toàn bộ thiết kế Cổ Trận Phòng Thủ bất đồng bộ cho Tiên Khiếu có chủ:

1. **Đặt & Giới hạn Cổ Trận:**
   - Dùng chung luồng `PlaceApertureNode` (`NodeCategory = "DEFENSE"`, cấu hình qua `ApertureNodeTemplate.csv`: tiêu hao Tiên Nguyên Thạch + Cổ trùng mẫu).
   - Giới hạn tổng số Cổ Trận hoạt động theo Rank Tiên Khiếu: **Rank 6: 3 trận, Rank 7: 5 trận, Rank 8: 8 trận, Rank 9: 12 trận**.
2. **Trạng thái Ẩn & Thiên Cơ Các:**
   - Cổ Trận mặc định **ẩn (`is_hidden = true`)** trên `exploration_grid` đối với khách Xâm nhập Tiên Khiếu (trừ chủ nhân, `ASSISTANT` và đồng minh có `aperture_alliance_contracts` `is_active = true`).
   - Khách xâm nhập có thể dùng **Thiên Cơ Các (`ResonanceScan`)** bên trong Tiên Khiếu để soi vị trí Cổ Trận trong tầm nhìn (so sánh chỉ số Điều Tra với Trận Đạo của chủ khiếu).
3. **Kích hoạt khi Xâm nhập (`resolveCellArrivalWithInstance`):**
   - Khi khách lạ bước vào ô/vùng ảnh hưởng của Cổ Trận:
     1. Dừng bước đi nếu trận có `blocks_movement = true` và đánh dấu lộ diện trận pháp.
     2. Áp hiệu ứng theo loại trận: trừ % HP / Chân Nguyên (Sát Trận), áp debuff / trói chân (Khốn Trận), hoặc ép mở combat PvE với Ý Chí / Trận Linh (Hộ Vệ Trận).
     3. Gửi thông báo cảnh báo qua `notifications` cho chủ Tiên Khiếu (kèm danh tính kẻ xâm nhập nếu không ngụy trang).
4. **Cơ chế `charges` & Phá hủy:**
   - Tách `charges` (3–5 lượt kích hoạt) khỏi `hp/max_hp`. Khi `charges == 0`, trận tạm vô hiệu để chủ nhân nạp lại bằng Tiên Nguyên Thạch / sửa chung qua `RepairAllApertureNodes`; chỉ bị xóa (`is_destroyed = true`) khi bị đánh sập `hp <= 0` hoặc Tai Kiếp phá hủy.
