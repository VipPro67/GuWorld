---
label: wayfinder:research
status: closed
assignee: antigravity
blocks:
  - ./05-bounty-board-domain-and-escrow.md
blocked_by: []
---

# [Research] Kiểm toán điểm móc Ủy thác Tai Kiếp, Thiên Cơ Các, PvP và Escrow

## Question

Các hệ thống liên quan đến Bảng Ủy Thác hiện đang vận hành ra sao trong codebase:
1. `agreed_bounty_immortal_stones` và luồng thưởng hỗ trợ Tai Kiếp trong `schema_aperture.go` / `aperture_public_tribulation.go` / `tribulation_*.go`.
2. Cơ chế escrow / khóa tiền tệ hiện có trong `marketplace.go`, `marketplace_auction.go`, `trade_*.go`.
3. Đầu ra của `scouting.go` (có thể làm bằng chứng hoàn thành đơn `SCOUT_TARGET` không) và `combat_finalize.go` (ghi nhận PvP kill như thế nào cho `HUNT_PLAYER`).
4. Quy tắc `GLOSSARY.md` và `schema_social.go` cho ẩn danh / thông báo.

## Resolution

Đã kiểm toán xong các điểm móc Ủy thác, Escrow, Thiên Cơ Các và PvP:
- `agreed_bounty_immortal_stones` trên `tribulation_coop_participants` hiện chưa có logic khóa/giải ngân tiền.
- Escrow tiền tệ chuẩn của repo (`buyback_orders`, `auction`) trừ thẳng trên `players` trong `tx` và hoàn tiền bằng worker `FOR UPDATE SKIP LOCKED`.
- `scouting.go` không lưu log trinh sát vào DB (trừ `player_tracking_marks` tạo bởi `ApplyTrackingMark`).
- PvP kill settlement chuẩn nằm tập trung tại `settleCombat` (`combat_auto_resolve.go`) với guard `isLivePvp && TargetSectID == ""`.
- Thông báo ẩn danh dùng được ngay bảng `notifications` (`notify.SendDeferred`) vì không chứa `sender_id`.

Báo cáo chi tiết: [02-bounty-scouting-and-pvp-hooks.md](../research/02-bounty-scouting-and-pvp-hooks.md)
