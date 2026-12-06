# Báo cáo kiểm toán: Lưới 20×20 Tiên Khiếu, Sản lượng và Di chuyển nội bộ

Nguồn kiểm toán: `backend/internal/db/schema_aperture.go`, `backend/internal/db/schema_actors.go`, `backend/internal/handlers/aperture_nodes.go`, `aperture_templates.go`, `aperture_collect.go`, `aperture_points.go`, `aperture_projection.go`, `aperture_portal.go`, `aperture_access.go`, `aperture_public_npcs.go`, `exploration_move.go`, `exploration_grid.go`, `movement.go`, `backend/internal/gamefx/aperture_yield.go`.

## 1. Cấu trúc lưu trữ lưới 20×20 & NodeType hiện có

- **Lưới 20×20:**
  - Bảng `aperture_resource_node_cells` ràng buộc `x SMALLINT CHECK (x >= 0 AND x < 20)` và `y SMALLINT CHECK (y >= 0 AND y < 20)`, khóa chính `(node_id, x, y)` và `UNIQUE (aperture_id, x, y)`.
  - `resolveCellArrivalWithInstance` (`exploration_move.go`) và `exploration_grid.go` đều ép cứng biên `0 <= x < 20 && 0 <= y < 20`.
- **Bảng `aperture_resource_nodes`:**
  - Chứa `id`, `aperture_id`, `node_type`, `name`, `path`, `level`, `hp`, `max_hp`, `x`, `y` (tọa độ neo), `is_destroyed`, `node_category` (`'RESOURCE'`/`'DEFENSE'`), `defense_power`, `attack_range`, `hp_bonus`, `damage_reduction`, `blocks_movement`, `required_gu_id`, `required_gu_rank`, `zone_type`, `food_path`, `item_tier`, `production_key`.
  - Hỗ trợ đa ô (`Cells`): `PlaceApertureNode` (`aperture_nodes.go`) kiểm tra liên thông 4 hướng (`apertureCellsAreConnected`), kiểm tra va chạm ô và ghi vào `aperture_resource_node_cells`.
  - **Lưu ý quan trọng:** `aperture_resource_nodes_legacy_strip` (`schema_aperture.go`) xóa toàn bộ row `node_category <> 'DEFENSE'` mỗi lần boot; `PlaceApertureNode` chỉ cho phép `DEFENSE` (`WALL`, `WATCHTOWER`, `GUARDIAN_STATUE`, `BARRACKS`, `FORCE_FIELD`).
- **Kinh tế sản xuất (`aperture_resource_points`):**
  - Đã chuyển sang bảng `aperture_resource_points` (đơn ô `x, y`, `point_type`, `path`, `grade`, `point_class`, `level`, `vitality`, `stock` JSONB, `stock_cap`, `state`).
  - Luyện cổ tự động dùng bảng `aperture_refinement_queue` + worker `variant_refinement.go` (chưa có node công trình Lò Luyện đặt trên lưới 20×20).
- **Dị Nhân:**
  - Dân số & khu định cư: `aperture_variant_humans`, `aperture_variant_settlements` (`pos_x, pos_y`), `aperture_point_workers` (`point_id, variant_human_id, assigned_population`).
  - Cá thể Dị Nhân (`VARIANT_NPC`): `non_player_actors` (`actor_kind = 'VARIANT_NPC'`, `aperture_id`, `role`, `execution_state`, `world_x`, `world_y`).

## 2. Công thức sản lượng & Projection

- `aperture_collect.go` chỉ còn helper dùng chung (`getPathDaoMultiplier`, `nodeDaoPurity`, `loadApertureDaoCombatProfile`, `apertureDaoConflictMultiplierForProfile`) và `RepairAllApertureNodes`.
- Luồng sản lượng hiện tại nằm trong `accrueAperturePoint` (`aperture_points.go`) → `aperturePointYield` → `gamefx.ComputeApertureYield` (`gamefx/aperture_yield.go`):
  - `count = 10.0 * min(50.0, levelM * daoM * areaM * conflictM * ecologyM * laborM * popM)`
  - Nhân thêm `aperturePointVitalityMultiplier` khi tích lũy và `applyTitleYieldBonus` khi thu hoạch (`harvestPointRow`).
- Projection: `projectImmortalApertureView` (`aperture_projection.go`), `GetApertureNodes` (`aperture_core.go`), `GetApertureResourcePoints` (`aperture_points.go`), `exploration_grid.go`.

## 3. Luồng di chuyển khi Xâm nhập Tiên Khiếu

- `EnterAperturePortal` (`aperture_portal.go`) kiểm tra khoảng cách ≤ 3 ô, scouting/policy, ghi `aperture_guest_roster` (`role = 'VISITOR'`) và đưa vào `aperture_interior` (`x=10, y=10`).
- Di chuyển: `MovePlayer` → `ExecuteMovePlayerPath` (`exploration_move.go`) → `checkMovement` (`movement.go`) → `resolveCellArrivalWithInstance` (tối đa 5 ô mỗi bước).
- Hiện trạng đáng chú ý:
  - `resolveCellArrivalWithInstance` chỉ xử lý encounter NPC khi `isPublicAperture` (`player_id IS NULL`). Với Tiên Khiếu có chủ, **chưa** kiểm tra `blocks_movement` hay node `DEFENSE`.
  - `aperture_alliance_contracts` mới chỉ được `INSERT` ở `SignAllianceContract`, **chưa** được đọc/kiểm tra khi di chuyển hoặc giao tranh.

## 4. Điểm móc (Integration Points) đề xuất

1. **Cộng hưởng 4 ô kề:**
   - Cho `aperture_resource_points`: nạp danh sách tọa độ + `point_type`, `path`, `level`, `state` (và `aperture_variant_settlements` nếu tính Dị Nhân) trong `loadAperturePointRewardContext` (`aperture_points.go`), tính hệ số 4 ô kề (`|x1-x2| + |y1-y2| == 1`), truyền vào `aperturePointYield` / `gamefx.ComputeApertureYield` và trả breakdown ở `decorateAperturePointView`.
   - Cho `aperture_resource_nodes`: dùng `loadApertureNodeCells` (`aperture_nodes.go`) để xét tiếp giáp đa ô.
2. **Cổ Trận phòng thủ:**
   - Tái sử dụng `PlaceApertureNode` (`NodeCategory == "DEFENSE"`) + thêm template vào `ApertureNodeTemplate.csv`.
   - Móc vào `resolveCellArrivalWithInstance` (`exploration_move.go`) ngay sau bước kiểm tra biên `0..19`: kiểm tra `aperture_guest_roster` (`ASSISTANT` miễn nhiễm) & `aperture_alliance_contracts` (`is_active = true`), sau đó kiểm tra node phòng thủ/Cổ Trận tại `(x, y)` hoặc trong `attack_range` để chặn bước (`blocks_movement`), trừ HP/Chân Nguyên, áp debuff hoặc mở encounter.
