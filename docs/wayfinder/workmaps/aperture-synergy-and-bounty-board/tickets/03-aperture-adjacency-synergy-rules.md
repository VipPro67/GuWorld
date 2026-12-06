---
label: wayfinder:grilling
status: closed
assignee: antigravity
blocks: []
blocked_by:
  - ./01-audit-aperture-grid-and-movement.md
---

# [Grilling] Quy tắc Cộng hưởng 4 ô kề trong Tiên Khiếu 20×20

## Question

Cần chốt quy tắc nghiệp vụ cho Cộng hưởng 4 ô kề trên lưới Tiên Khiếu:
1. Nhóm node nào tham gia cộng hưởng (mỏ tài nguyên, khu Dị Nhân, Lò Luyện/nhà lính, node đa ô `Cells`)?
2. Cách ánh xạ 45 lưu phái hiện có sang quan hệ **Đồng đạo / Tương sinh / Tương khắc** (dùng bảng nhóm Ngũ Hành + bổ sung cặp đặc biệt hay cấu hình tĩnh)?
3. Biên độ % cộng/trừ tối đa trên một node, và hiệu ứng cụ thể với khu Dị Nhân (tăng tốc độ sản xuất, tăng tỉ lệ Luyện Cổ, hay sinh sản)?
4. Có cập nhật realtime vào `aperture_projection.go` để UI preview trước khi đặt node không?

## Resolution

Đã chốt toàn bộ quy tắc Cộng hưởng 4 ô kề trong Tiên Khiếu 20×20:

1. **Dùng 1 nguồn Matrix duy nhất (`gamefx.GetCompatibility`):**
   - Tái sử dụng trực tiếp `groupCompatibilityMatrix` + `pairOverrides` trong `backend/internal/gamefx/dao_combat_profile.go` (khi implement sẽ chuẩn hóa lại các cặp `0.90–0.92` trong `groupCompatibilityMatrix` về `0.85` nếu trung tính hoặc `>= 0.94` nếu thực sự tương sinh để dùng chung một thang đo duy nhất cho cả `env_dao` và Tiên Khiếu).
   - 4 mức cộng hưởng theo kết quả `GetCompatibility(pathA, pathB)`:
     - **Đồng Đạo** (`pathA == pathB`): `+10%`/ô kề
     - **Tương Sinh** (`compatibility >= 0.94`): `+5%`/ô kề
     - **Trung Tính** (`0.80 < compatibility < 0.94`): `0%`
     - **Xung Khắc** (`compatibility <= 0.80`): `-8%`/ô kề
2. **Tách 2 lớp trên lưới 20×20:**
   - **Lớp Kinh Tế (`aperture_resource_points` + `aperture_variant_settlements`):** Chỉ tính điểm tài nguyên đang hoạt động (không tàn tích/cạn kiệt) và khu định cư Dị Nhân kề bên.
   - **Lớp Phòng Thủ (`aperture_resource_nodes` `DEFENSE`):** Công trình phòng thủ đa ô kề nhau (kiểm tra tiếp giáp qua `aperture_resource_node_cells`) chỉ cộng hưởng chỉ số phòng thủ cho nhau, **không** gây xung khắc giảm sản lượng điểm tài nguyên.
3. **Biên độ & Miễn nhiễm:**
   - Hệ số `synergyM` của một Điểm tài nguyên từ tối đa 4 ô kề được kẹp trong **`[0.75, 1.40]`** (`-25%` đến `+40%`) và nhân vào `gamefx.ComputeApertureYield`.
   - Chủ Tiên Khiếu có trạng thái **Đạo Ngân Không Xung Khắc** (`HasNonConflictingDao`) được **miễn nhiễm phần phạt `-8%`**, vẫn giữ nguyên thưởng Đồng Đạo / Tương Sinh.
4. **Di dời & Preview:**
   - Mở API **Di dời Điểm tài nguyên** sang ô trống khác trên lưới 20×20 (tốn phí + cooldown).
   - `GetApertureResourcePoints` trả thêm `synergy_multiplier` và chi tiết 4 ô kề để Frontend hiển thị preview khi đặt hoặc di dời.
