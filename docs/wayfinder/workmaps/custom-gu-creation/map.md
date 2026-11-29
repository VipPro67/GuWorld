---
label: wayfinder:map
title: Cổ Tự Sáng Tạo (Custom Gu) — Thiết kế hệ thống sáng tạo cổ trùng từ effect sẵn có
created: 2026-11-29
---

# Cổ Tự Sáng Tạo (Custom Gu)

## Destination

Hoàn thiện bộ **tài liệu thiết kế kiến trúc & spec đầy đủ** cho tính năng **Cổ Tự Sáng Tạo (Custom Gu)** — cho phép người chơi tự thiết kế cấu trúc effect (`block_v2`) trong giới hạn `Ngân sách Sức mạnh (Power Budget)` để sinh **Bí Phương Tự Sáng Tạo** và luyện thành Cổ trùng thật qua Lò Luyện hiện có, đủ rõ để bước thẳng vào lập kế hoạch triển khai.

## Notes

- **Domain**: GuWorld (`GLOSSARY.md`: *Ngân sách Sức mạnh*, *Chi phí Effect*, *Ngưỡng Chuyển Tối thiểu*, *Cổ Tự Sáng Tạo*).
- **Skills to consult**: `grilling`, `domain-modeling`, `codebase-design`, `architecture-planning`, `research`, `prototype`.
- **Standing preferences (đã chốt khi lập bản đồ)**:
  - Chỉ dùng **`block_v2` data-driven primitives** trong `effectcatalog` (không cho tự chọn Native Hook legacy).
  - Mở khóa mảnh effect qua **Cảnh giới Lưu Phái (9 bậc)** kết hợp **phân tích / hy sinh Cổ trùng mẫu**.
  - Thông số vận hành (`ManaCost`, `Cooldown`, `PrimaryRole`) và **công thức nguyên liệu luyện chế** do server tự động suy diễn từ Rank, Path và `Effect Cost`.
  - Thiết kế hoàn tất sẽ tạo ra **Bí Phương Tự Sáng Tạo** gắn với người chơi, luyện thành Cổ qua **Lò Luyện** hiện có; Cổ luyện ra được trang bị và dùng trong chiến đấu / Sát Chiêu như Cổ thật.
  - Có giới hạn số slot Bí Phương Tự Sáng Tạo theo Tu vi / Cảnh giới, tiêu hao Niệm Lực (`thought`) và Nguyên Thạch / Tiên Nguyên Thạch khi thiết kế.

## Decisions so far

<!-- Index: mỗi ticket đã đóng một dòng, tóm tắt ngắn + link tới ticket giữ chi tiết -->

- [[Research] Kiểm toán thư viện Effect Primitive và Power Budget hiện có](./tickets/01-audit-effect-primitives-and-power-budget.md): Chỉ mở allowlist `block_v2` `DomainCombat` + combat `STAT_MOD`; chặn `UNIQUE` (Native Hooks), các op mutator/rule-breaking, giới hạn `turns`, và hard-fail `PowerBudget`.
- [[Research] Đối chiếu mô hình dữ liệu Cổ Trùng, Bí Phương và Lò Luyện hiện hành](./tickets/02-audit-gu-recipe-refinement-model.md): `simulator/` độc lập hoàn toàn với `GuRegistry`; khuyến nghị tách `custom_gu_definitions` + `custom_refining_recipes` và dùng `GuSpecResolver` thay vì sửa `GuRegistry` toàn cục.
- [[Grilling] Cơ chế mở khóa Effect Fragment từ Cổ Trùng mẫu và Cảnh giới Lưu Phái](./tickets/03-effect-fragment-unlock-mechanics.md): Hy sinh Cổ mẫu (trừ Bản Mệnh Cổ) để mở vĩnh viễn các mảnh `block_v2` chiến đấu vào thư viện tài khoản (loại trừ effect tính năng/tiêu hao); bắt buộc đạt Cảnh giới Lưu Phái tối thiểu theo bậc để thiết kế.
- [[Grilling] Mô hình lưu trữ và định danh Cổ Tự Sáng Tạo & Bí Phương riêng](./tickets/04-storage-and-identity-model.md): Tách `custom_gu_definitions` (`CGU_*`) + `custom_refining_recipes` (`crecipe_*`), nới FK `player_gu`, dùng `GuSpecResolver` (giữ `uq_player_gu_immortal` cho Rank 6–9) và sync spec theo ngữ cảnh về client.
- [[Grilling] Công thức cân bằng Power Budget, ManaCost, Cooldown và Nguyên liệu luyện chế](./tickets/05-power-budget-and-derived-stats.md): Hard-fail `PowerBudget(rank)` & `MaxOpsForRank`, suy diễn tự động `BaseManaCost`/`Cooldown`/`PrimaryRole`/nguyên liệu theo `(Path, Rank, load/budget)`, kèm trần chống cực đoan theo Rank.
- [[Grilling] Chi phí thiết kế, tỉ lệ thành công và giới hạn slot Cổ Tự Sáng Tạo](./tickets/06-conception-cost-and-slot-limits.md): Ngưỡng từ Đại Sư (R1–2) tới Vô Thượng (R9), chi phí ×1.5 Suy Diễn, khóa Phàm/Tiên, và gộp chung kho Cổ Tự Sáng Tạo toàn server (tách khỏi `gu_dictionary` hệ thống).
- [[Prototype] Phác thảo luồng UI/UX Trình Thiết Kế Cổ Tự Sáng Tạo (Custom Gu Builder)](./tickets/07-custom-gu-builder-ui-prototype.md): Chốt luồng 3 tab (Thiết Kế + Power Budget realtime / Nghiền Cổ Mẫu & Thư Viện Mảnh / Kho Cổ Tự Sáng Tạo Chung) qua prototype tương tác.

## Not yet specified

- Quy trình nâng cấp, tinh luyện hoặc cải tiến một **Cổ Tự Sáng Tạo** đã có lên Rank cao hơn (hoặc chỉnh sửa bản vẽ cũ).
- Tương tác giữa Cổ Tự Sáng Tạo với **Sát Chiêu (Killer Move)** và **Cổ Ốc (Gu House)**: có giới hạn số lượng Cổ Tự Sáng Tạo trong một Sát Chiêu hay không.
- Chi tiết trải nghiệm **UX/UI Trình Thiết Kế Cổ** trên Frontend (tích hợp trong tab Lò Luyện hay mở modal/tab riêng từ Suy Diễn Bí Phương).

## Out of scope

- **Giao dịch, đấu giá hoặc truyền thừa** Bí Phương Tự Sáng Tạo / Cổ Tự Sáng Tạo sang người chơi khác (để ở giai đoạn mở rộng sau).
- Cho phép người chơi viết hoặc chọn **Native Hook** tùy chỉnh ngoài hệ `block_v2`.
- Triển khai code sản phẩm (backend/frontend) trong phạm vi bản đồ Wayfinder này.
