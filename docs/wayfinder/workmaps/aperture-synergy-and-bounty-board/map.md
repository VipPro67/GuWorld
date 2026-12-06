---
label: wayfinder:map
title: Tiên Khiếu (Cộng hưởng & Cổ Trận) & Bảng Ủy Thác Mở Rộng
created: 2026-12-04
---

# Tiên Khiếu (Cộng hưởng & Cổ Trận) & Bảng Ủy Thác Mở Rộng

## Destination

Hoàn thiện bộ **tài liệu thiết kế kiến trúc & đặc tả kỹ thuật đầy đủ** (schema DB, API, luật gameplay, anti-abuse, UI flow) cho hai mảng tính năng:
1. **Tiên Khiếu 20×20 nâng cao:** Cộng hưởng 4 ô kề giữa các node tài nguyên / Dị Nhân và Cổ Trận phòng thủ bất đồng bộ khi chủ nhân offline.
2. **Bảng Ủy Thác Mở Rộng (Bảo Hoàng Thiên ẩn danh):** Hệ thống ủy thác đa mục tiêu có escrow tiền cọc (`SCOUT_TARGET`, `HUNT_PLAYER`, `BUY_ORDER`, hợp nhất cùng `TRIBULATION_HELP`).

## Notes

- **Domain**: GuWorld (`GLOSSARY.md`: *Tiên Khiếu vô chủ*, *Tiên Khiếu công cộng*, *Môn Hộ*, *Xâm nhập Tiên Khiếu*, *Đạo Ngân Môi Trường*).
- **Skills to consult**: `grilling`, `domain-modeling`, `codebase-design`, `architecture-planning`, `research`, `prototype`.
- **Standing preferences (đã chốt khi lập bản đồ)**:
  - Dừng ở **đặc tả kỹ thuật sẵn sàng implement**, không viết code sản phẩm trong phạm vi bản đồ này.
  - **Cộng hưởng Tiên Khiếu:** Tính theo **4 ô kề trực tiếp (trên/dưới/trái/phải)** dựa trên lưu phái (cùng hệ / tương sinh / tương khắc) giữa điểm tài nguyên và khu định cư Dị Nhân; tính lại khi đặt/di dời/phá hủy node.
  - **Cổ Trận phòng thủ:** Là node đặt trên lưới 20×20 (có `charges`), tự động kích hoạt khi có người **Xâm nhập Tiên Khiếu** bước vào ô kể cả khi chủ offline; miễn nhiễm với khách thuộc `aperture_guest_roster` / `aperture_alliance_contracts`; **không áp dụng** cho Tiên Khiếu công cộng / vô chủ.
  - **Bảng Ủy Thác:** Hoạt động ẩn danh người đăng, khóa tiền cọc (escrow) ngay khi tạo đơn, hợp nhất đơn thuê hộ Tai Kiếp hiện có vào cùng luồng quản lý.
  - **Chống lạm dụng Truy sát (`HUNT_PLAYER`):** Bắt buộc có giới hạn chênh lệch Rank và cooldown giữa cùng cặp người thuê – người nhận – mục tiêu, xác thực qua log `combat_finalize`.

## Decisions so far

<!-- Index: mỗi ticket đã đóng một dòng, tóm tắt ngắn + link tới ticket giữ chi tiết -->

- [[Research] Kiểm toán lưới 20×20 Tiên Khiếu, sản lượng và di chuyển nội bộ](./tickets/01-audit-aperture-grid-and-movement.md): Kinh tế sản xuất dùng `aperture_resource_points` (đơn ô), phòng thủ dùng `aperture_resource_nodes` (`DEFENSE`, đa ô); `resolveCellArrivalWithInstance` chưa check node phòng thủ hay `aperture_alliance_contracts` cho khiếu có chủ.
- [[Research] Kiểm toán điểm móc Ủy thác Tai Kiếp, Thiên Cơ Các, PvP và Escrow](./tickets/02-audit-bounty-scouting-and-pvp-hooks.md): `agreed_bounty_immortal_stones` chưa dùng; escrow theo pattern `buyback_orders` + worker `FOR UPDATE SKIP LOCKED`; PvP hook tại `settleCombat` (`combat_auto_resolve.go`); ẩn danh qua `notifications`.
- [[Grilling] Quy tắc Cộng hưởng 4 ô kề trong Tiên Khiếu 20×20](./tickets/03-aperture-adjacency-synergy-rules.md): Dùng 1 matrix duy nhất (`gamefx.GetCompatibility` chuẩn hóa thang `<=0.80` / `>=0.94`), tách lớp Kinh Tế và Phòng Thủ, kẹp `synergyM` trong `[0.75, 1.40]` (miễn phạt cho `HasNonConflictingDao`), mở di dời Điểm tài nguyên + preview.
- [[Grilling] Thiết kế Cổ Trận Phòng Thủ bất đồng bộ trong Tiên Khiếu](./tickets/04-aperture-defensive-formations.md): Dùng `PlaceApertureNode` + `ApertureNodeTemplate.csv` (giới hạn 3/5/8/12 theo Rank 6–9), mặc định ẩn (dò bằng `ResonanceScan`), kích hoạt trong `resolveCellArrivalWithInstance` (trừ HP/debuff/combat + `notifications`), tách `charges` nạp lại khỏi `hp`.
- [[Grilling] Mô hình dữ liệu, ẩn danh và vòng đời Bảng Ủy Thác (Bounty Board)](./tickets/05-bounty-board-domain-and-escrow.md): Escrow `buyback_orders` (phí 4%, tối đa 7 ngày), `HUNT_PLAYER`/`SCOUT_TARGET` mở tự do + auto-settle server, `TRIBULATION_HELP` qua `tribulation_coop_participants`, `BUY_ORDER` tái sử dụng `buyback_orders`, ẩn danh qua Bí danh Thần Niệm + `notifications`.
- [[Grilling] Luật chống lạm dụng và Edge-case cho Bảng Ủy Thác](./tickets/06-bounty-anti-abuse-and-edge-cases.md): `HUNT_PLAYER` giới hạn `hunter.Rank <= target.Rank + 1` (miễn trừ nếu `sat_khi >= 3`), chặn tự đặt/cùng Môn phái/Tổ đội, cooldown 24h theo cặp `(hunter, target)`, tối đa 3 đơn/mục tiêu, hoàn `reward_amount` khi mục tiêu xóa/thọ tận.

## Not yet specified

- Chi tiết UX/UI hiển thị preview cộng hưởng trên lưới 20×20 và giao diện Bảng Ủy Thác trên Bảo Hoàng Thiên.

## Out of scope

- Triển khai code sản phẩm (backend/frontend) trong phạm vi bản đồ Wayfinder này.
- Cổ Trận phòng thủ cho **Tiên Khiếu công cộng / vô chủ** sau khi chủ nhân đã thọ tận.
- Hệ thống Trọng Sinh / Xuân Thu Thiền (Prestige) — tách thành bản đồ riêng nếu triển khai sau.
