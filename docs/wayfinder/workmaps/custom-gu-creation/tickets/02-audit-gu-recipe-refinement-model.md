---
label: wayfinder:research
status: closed
assignee: antigravity
blocks:
  - ./04-storage-and-identity-model.md
  - ./05-power-budget-and-derived-stats.md
blocked_by: []
---

# [Research] Đối chiếu mô hình dữ liệu Cổ Trùng, Bí Phương và Lò Luyện hiện hành

## Question

Các bảng và struct hiện tại (`gu_dictionary`, `player_gu`, `refining_recipes`, `player_recipes`, `player_killer_moves`, `models.GuRegistry`, `handlers/refine_conceive.go`, `handlers/refine_core.go`, `handlers/killer_moves.go`) đang lưu trữ, cache và resolve Cổ Trùng + Bí Phương như thế nào? Điểm nào giả định `GuID` phải nằm trong `GuRegistry` tĩnh từ CSV, và có những phương án kiến trúc nào để hỗ trợ Cổ Trùng & Bí Phương động theo người chơi?

## Resolution

Đã đối chiếu đầy đủ schema, registry, handlers và simulator:
- `simulator/` **không** import `models` hay `GuRegistry` mà nhận dữ liệu đã build sẵn từ handler (`combat_sim_build.go`, `combat_auto.go`), rất thuận lợi để cắm Cổ Tự Sáng Tạo.
- Tuy nhiên `player_gu` và `refining_recipes` đang có FK cứng tới `gu_dictionary(id, rank)`, và nhiều handler (`refine_*`, `killer_moves.go`, `gamefx`, `useGameStore.ts`) giả định `recipe_<GU_ID>_<RANK>_<VARIANT>` và gọi thẳng `models.GetGu`.
- Phương án khuyến nghị (**Option A**): tách bảng `custom_gu_definitions` (`CGU_*`) + `custom_refining_recipes` (`crecipe_*`), nới FK trên `player_gu`, và dùng `GuSpecResolver` (fast-path `models.GetGu` → fallback LRU/Redis/DB) để không làm phình `GuRegistry` hay lộ vào gacha/drop/CSV import.

Báo cáo chi tiết: [02-gu-recipe-refinement-model.md](../research/02-gu-recipe-refinement-model.md)
