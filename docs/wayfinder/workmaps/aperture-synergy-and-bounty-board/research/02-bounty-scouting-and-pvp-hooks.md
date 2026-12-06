# Báo cáo kiểm toán: Ủy thác Tai Kiếp, Thiên Cơ Các, PvP và Escrow

Nguồn kiểm toán: `backend/internal/db/schema_aperture.go`, `schema_scouting.go`, `schema_trade.go`, `schema_social.go`, `backend/internal/handlers/tribulation_trigger.go`, `buyback_handlers.go`, `marketplace.go`, `marketplace_auction.go`, `marketplace_helpers.go`, `scouting.go`, `combat_auto_resolve.go`, `combat_finalize.go`, `combat_outcome.go`, `combat_result_defeat.go`, `death_penalty.go`.

## 1. `agreed_bounty_immortal_stones` trong Tai Kiếp

- `tribulation_coop_participants` (`schema_aperture.go`) có cột `agreed_bounty_immortal_stones INT NOT NULL DEFAULT 0`.
- **Thực tế:** Chưa có logic khóa tiền, đọc hay giải ngân nào cho cột này. `tribulation_trigger.go` khi `INSERT` không truyền cột này (luôn mặc định `0`).

## 2. Pattern Escrow tiền tệ trong Marketplace / Auction

- Hệ thống không dùng bảng ví trung gian riêng; tiền tệ (`primeval_stones` / `immortal_stones`) được **trừ trực tiếp trên `players`** trong DB transaction khi tạo lệnh/đặt giá, lưu `total_locked` trên bảng lệnh và hoàn lại atomic khi hủy/hết hạn/bị đè giá:
  - **Buyback BUY orders (`buyback_orders`):** Tính `upfront_fee` (4%) + `total_locked`, trừ trực tiếp trên `players`. Worker `settleExpiredBuybackOrders` (`marketplace_helpers.go`, chạy mỗi 30s qua `worker.RunEvery`) lock row bằng `FOR UPDATE SKIP LOCKED` và hoàn phần chưa khớp (không hoàn `upfront_fee`).
  - **Auction (`auction`):** Lock phiên bằng `FOR UPDATE OF a NOWAIT` khi `PlaceBid`; khi settle (`settleAuction` trong `marketplace_auction.go`), lock `seller` và `buyer` theo thứ tự UUID để tránh deadlock và tính `commission` theo loại giao dịch.

## 3. Đầu ra của `scouting.go`

- `InspectLocalPlayer`, `ExecuteDivination`, `ResonanceScan`, `ExecuteDivineGu` chỉ trả JSON response trực tiếp, **không lưu lịch sử "đã trinh sát thành công"** vào DB (trừ `backfire_alert` ghi vào `world_residual_traces` hết hạn sau 10 phút).
- Bảng trạng thái truy tung duy nhất trong DB là `player_tracking_marks(id, tracker_id, target_id, mark_type, power, expires_at, created_at)` (`schema_scouting.go`), tạo bởi `ApplyTrackingMark` (chỉ gọi được sau `ExecuteDivination` đạt `full`).

## 4. Xác nhận trận thắng PvP (`combat_auto_resolve.go`)

- `finalizeAutoCombatOutcome` (`combat_finalize.go`) chỉ persist trạng thái chung; toàn bộ logic PvP kill & `death_penalty` nằm trong `settleCombat` (`combat_auto_resolve.go`).
- Điều kiện PvP thật: `isLivePvp := player.ActiveCombat.EnemyType == "PVP" && player.ActiveCombat.CombatMode == "real"`, với `TargetPlayerID` là UUID hợp lệ.
- Nhánh attacker thắng gọi `settlePvpDefender` (kiểm tra `defender.HP <= 0 || defender.IsDead`, áp `applyDeathDropRecord` với `isAggressor = true`, cấp `GrantPvpImmunity` 10 phút).
- Nhánh attacker thua (không bỏ chạy) gọi `applyAutoCombatDefeat` → `applyDeathDrop(..., isAggressor = false)`.
- `sat_khi` chỉ cộng cho người thắng khi `isAggressor == true`.

## 5. Điểm móc (Integration Points) đề xuất cho `bounty_orders`

1. **Escrow & Worker hết hạn:** Áp dụng pattern `buyback_orders` (trừ thẳng `players`, lưu `reward_amount`, `upfront_fee`, `total_locked`, `expires_at`) + worker `worker.RunEvery` với `FOR UPDATE SKIP LOCKED` để hoàn tiền khi hết hạn.
2. **Trigger `HUNT_PLAYER`:** Móc trong `tx` của `settleCombat` (`combat_auto_resolve.go`) với guard `isLivePvp && player.ActiveCombat.TargetSectID == ""` (tránh Arena/Tower/Practice/Sect War), lock row `bounty_orders` khớp `target_id = loserID` bằng `FOR UPDATE` để chống giải ngân trùng lặp.
3. **Bằng chứng trinh sát:** Tái sử dụng `player_tracking_marks` nếu yêu cầu đang có ấn ký truy tung, hoặc bổ sung bảng/cột ghi nhận khi `ExecuteDivination` đạt `full` / `InspectLocalPlayer`.
4. **Thông báo ẩn danh (`schema_social.go` + `pkg/notify`):** Dùng `notifications` (không có `sender_id`) với `notify.SendDeferred(tx, ...)` + `AfterCommit` thay vì `messages` (`messages.sender_id` là `NOT NULL`).
