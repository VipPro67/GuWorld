---
label: wayfinder:research
status: closed
assignee: antigravity
blocks:
  - ./03-aperture-adjacency-synergy-rules.md
  - ./04-aperture-defensive-formations.md
blocked_by: []
---

# [Research] Kiểm toán lưới 20×20 Tiên Khiếu, sản lượng và di chuyển nội bộ

## Question

Hệ thống Tiên Khiếu (`backend/internal/db/schema_aperture.go`, `aperture_nodes.go`, `aperture_collect.go`, `aperture_projection.go`, `aperture_portal.go`, `exploration_move.go`) hiện lưu trữ tọa độ, kích thước (`Cells`), `NodeType`, Dị Nhân và tính sản lượng thu hoạch như thế nào? Khi người chơi **Xâm nhập Tiên Khiếu** và di chuyển trên lưới 20×20, hàm/handler nào kiểm soát bước đi, trừ HP/Chân Nguyên, và phát hiện quyền khách (`aperture_guest_roster` / `aperture_alliance_contracts`)?

## Resolution

Đã kiểm toán xong lưới 20×20, sản lượng và luồng di chuyển Tiên Khiếu:
- `aperture_resource_nodes` hiện chỉ giữ `node_category = 'DEFENSE'` (đa ô qua `aperture_resource_node_cells`), còn kinh tế sản xuất nằm ở `aperture_resource_points` (đơn ô) + `aperture_variant_settlements` / `aperture_point_workers`.
- Sản lượng tính lazy trong `accrueAperturePoint` (`aperture_points.go`) → `gamefx.ComputeApertureYield`.
- `resolveCellArrivalWithInstance` (`exploration_move.go`) ép biên `0..19` nhưng **chưa** kiểm tra `blocks_movement`, node `DEFENSE` hay `aperture_alliance_contracts` cho Tiên Khiếu có chủ.
- Điểm móc sạch: nạp ngữ cảnh lân cận trong `loadAperturePointRewardContext` (cho Cộng hưởng) và móc kiểm tra node/quyền khách vào `resolveCellArrivalWithInstance` (cho Cổ Trận).

Báo cáo chi tiết: [01-aperture-grid-and-movement.md](../research/01-aperture-grid-and-movement.md)
