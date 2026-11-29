---
label: wayfinder:research
status: closed
assignee: antigravity
blocks:
  - ./05-power-budget-and-derived-stats.md
  - ./07-custom-gu-builder-ui-prototype.md
blocked_by: []
---

# [Research] Kiểm toán thư viện Effect Primitive và Power Budget hiện có

## Question

Hệ thống `effectcatalog` (`block_manifest.go`, `block_v2.go`, `power_budget.go`, `validate.go`) và `gameplay/effects` (`runtime.go`, `context_matrix.go`) hiện hỗ trợ chính xác những `Trigger`, `Operation`, `Condition`, `Target Selector` và `Min Rank Gate` nào? Công thức `PowerBudget(rank)` và `EffectCost` hiện tính toán ra sao cho Cổ Trùng so với Sát Chiêu, và những primitive nào an toàn / cần chặn khi đưa vào tay người chơi?

## Resolution

Đã hoàn tất kiểm toán toàn bộ `effectcatalog` và `gameplay/effects`:
- `block_v2` hỗ trợ 15 Trigger (9 combat + 6 general), 7 Target Selector, 10 Condition field (8 numeric + 2 race string, fail-closed), 40+ Operation chia theo `FLAT_COMBAT`, `PERCENT_SCALE`, `STATUS_CC`, `RULE_BREAKING`, `NON_COMBAT`, `META`.
- `PowerBudget(rank) = 100 * RankScale(rank)` (từ `100` ở Rank 1 đến `10^12` ở Rank 9); `MaxOpsForRank` từ `2` (Rank 1–2) đến `8` (Rank 8–9).
- Để an toàn cho Cổ Tự Sáng Tạo: chỉ mở allowlist `DomainCombat` + combat `STAT_MOD`; **chặn hoàn toàn** `UNIQUE` (Native Hooks), các op mutator thế giới/tài nguyên/tiến trình (`DomainItemUse`, `DomainWorld`, `DomainGrowth`, `DomainRefinement`, `DomainCapability`), các op rule-breaking (`END_BATTLE`, `SLOT_INTERACTION`, `SET_RULE` `IMMORTAL`, `EFFECT_IMMUNITY`, `REVIVE`, `OUTCOME_ROULETTE`, `SUMMON`), giới hạn `turns` (`1..10`), chặn `NOTIFY`/custom text và hard-fail mọi `PowerBudgetReport.Violations`.

Báo cáo chi tiết: [01-effect-primitives-and-power-budget.md](../research/01-effect-primitives-and-power-budget.md)
