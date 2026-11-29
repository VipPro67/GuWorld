---
label: wayfinder:grilling
status: closed
assignee: antigravity
blocks:
  - ./07-custom-gu-builder-ui-prototype.md
blocked_by:
  - ./01-audit-effect-primitives-and-power-budget.md
  - ./02-audit-gu-recipe-refinement-model.md
---

# [Grilling] Công thức cân bằng Power Budget, ManaCost, Cooldown và Nguyên liệu luyện chế

## Question

Từ Rank mục tiêu, Lưu phái chính và tổng `Effect Cost` của bản thiết kế, server sẽ tính `ManaCost`, `Cooldown`, `PrimaryRole`, tỉ lệ thành công cơ sở và danh sách nguyên liệu luyện chế theo công thức nào để cân xứng với Cổ chuẩn trong `Gu.csv` và chống các tổ hợp exploit (ví dụ dồn 100% ngân sách vào 1 op cực đoan hoặc lách chi phí)?

## Resolution

Đã chốt quy tắc cân bằng & suy diễn thông số:
1. **Ngân sách & độ khó luyện**: `PowerBudget(rank) = 100 * RankScale(rank)` và `MaxOpsForRank(rank)` là **trần cứng** (hard-fail mọi vi phạm). Dùng `≤ 70%` ngân sách giữ nguyên tỉ lệ thành công gốc của Bí Phương; dùng `70%–100%` giảm nhẹ tỉ lệ gốc tương ứng với độ phức tạp.
2. **Suy diễn `BaseManaCost`, `Cooldown`, `PrimaryRole`, `TargetType`**:
   - Cổ chủ động: `BaseManaCost = baseRankMana(rank) * (0.6 + 0.4 * load/budget)`; Cổ thuần bị động (`COMBAT_PASSIVE` / `ALWAYS_ON`): `BaseManaCost = 0`.
   - `Cooldown`: Tự gán `1–3` lượt nếu có AoE hoặc op chiến thuật mạnh (`CHAIN_DAMAGE`, `DETONATE_STATUS`, `DEFENSE_PENETRATION`, `MITIGATE_DAMAGE`, `HIT_RULE`, `DISPLACE`, `BONUS_STRIKE`).
   - `PrimaryRole` & `TargetType`: Suy diễn tự động từ Operation có `PowerCost` cao nhất.
3. **Sinh công thức nguyên liệu (`custom_refining_recipes`)**: Chọn nguyên liệu từ pool chuẩn theo `(Path, Rank)` tỉ lệ theo `load/budget`, kèm `1` Cổ làm mồi/chất dẫn cho Tiên Cổ hoặc bản thiết kế nặng (`> 85% budget`), cộng chi phí Nguyên Thạch / Tiên Nguyên Thạch ngang chuẩn `refining_recipes`.
4. **Anti-Exploit Caps**: Allowlist `block_v2` chiến đấu, `turns` `1..10`, trần thông số theo Rank cho các op phần trăm/nhân (`MULTIPLIER`, `MAX_HP_PERCENT`, `LIFESTEAL`, `PENETRATION`, `MITIGATE_DAMAGE`), tuân thủ `MinRankGate` và trần giảm giá `HP_COST` tối đa 30%.
