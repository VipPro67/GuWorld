---
label: wayfinder:research
status: closed
assignee: opencode
blocks:
  - ./04-domain-model.md
  - ./05-cadence-and-spawn.md
blocked_by: []
---

# [Research] Kiểm toán điểm móc cơ duyên hiện có

## Question

Cần biết chính xác hệ thống hiện tại đã có gì để **tái dùng thay vì xây mới** cho Cơ Duyên Kỳ Ngộ:

1. **Cơ duyên ngẫu nhiên hiện có**: `handlers/exploration_move.go` (wild Gu capture "Cơ duyên!"), `exploration_arrival.go`, `ground_drops.go` — dữ liệu nào quyết định spawn, ai thấy, tồn tại bao lâu, ai nhặt được?
2. **DreamRealm**: `backend/data/DreamRealm.csv` + `handlers/dream_realm.go` — mộng cảnh vào bằng cách nào, có phải instance riêng không, phần thưởng cấu trúc ra sao?
3. **Instance/bí cảnh**: `handlers/instance.go`, `spatial_realms.go` — vòng đời instance, ownership, visibility, claim.
4. **Roaming merchant / NPC kỳ nhân**: `handlers/roaming_merchant.go`, `variant_npc_gameplay.go` — có mô hình NPC xuất hiện theo lịch/ngẫu nhiên chưa?
5. **World feed**: `world_change_events.go`, `world_events.go` — sự kiện nào được broadcast, payload, client subscribe thế nào?

Trả lời kèm đường dẫn file + hàm + bảng. Nêu rõ chỗ nào **tái dùng được nguyên vẹn**, chỗ nào cần mở rộng, chỗ nào phải viết mới.

## Resolution

Báo cáo đầy đủ: [`../research/01-encounter-hooks.md`](../research/01-encounter-hooks.md).

**Kết luận:** chưa có hệ thống kỳ ngộ riêng, nhưng phần lớn hạ tầng tái dùng được; chỉ thiếu cadence, sở hữu theo người chơi, claim ledger thường và mô hình di sản dài hạn.

**Tái dùng nguyên vẹn**

- Sinh ô thủ tục deterministic: `GetCellSeed`/`generateCellForZone` (`exploration_cells.go:35,310`) + pool `regions.pool_weights`; trạng thái đã dọn Redis `SetCellCleared` với TTL (`cache/map_state.go:46`, `clearedCellCooldown = 15m`).
- Mẫu ground drop: viewport `MaxMapVisionRadius = 25`, `expires_at`, `protected_until`, claim `FOR UPDATE NOWAIT` → `409 RESOURCE_BUSY` (`ground_drops.go:79,211,253`; `schema_world.go:352`).
- Engine instance: `instance_templates` + `player_instance_sessions` + `ActionInstance` stage machine + reward grant (`instance.go:352,531,857`; `schema_world.go:261`; `schema_player_items.go:501`).
- Spatial realm: scope `SHARED/PARTY/SOLO`, unique active index, `shared_spatial_instance_members`, expiry worker 15s (`spatial_realms.go:181,683`; `schema_world.go:314`; `schema_player_items.go:521`).
- Sổ claim truyền thừa: `player_inheritance_claims` MORTAL/IMMORTAL + `rewards_snapshot` (`spatial_realms.go:754,879`; `schema_player_items.go:539`).
- Worker lịch: roaming merchant ticker 2 phút + advisory lock + bias theo người đang chơi + chat vùng (`roaming_merchant.go:46,128`; `main.go:210`).
- Feed: `worldfeed.Event` → `world:change`, audience theo region/instance/active 5m, snapshot header `X-World-Revision/Epoch`; client `uiRealtimeManager.subscribe("world:change")` (`worldfeed/event.go:39,74,186`; `uihub/transport.go:476`; `useGameStore.ts:2431`). Player-scoped: `player:<id>` qua `PublishPlayerSnapshot` (`player_events.go:167`).

**Cần mở rộng**

- Thêm loại ô "encounter" vào pool thủ tục, TTL riêng.
- `protected_until` → "reserved_for_player"; thêm sweeper hết hạn.
- Tách trần ngày và unique `ACTIVE` của `player_instance_sessions` theo `type` (hiện khoá toàn cục mỗi player).
- Thêm tier/bậc truyền thừa dài hạn và unique cho MORTAL.
- Thêm `entity_type` encounter + quy tắc ẩn toạ độ trong world feed; thêm domain `encounter/fortune` cho player events.

**Phải viết mới**

- Scheduler cadence toàn cục cho kỳ ngộ (chỉ merchant có ticker).
- Mô hình sở hữu/hiển thị encounter theo từng người chơi (hiện chỉ session/claim là per-player; mọi thứ trên map là dùng chung).
- Claim ledger chung/độc quyền cho phần thưởng không phải IMMORTAL.
- Mô hình di sản dài hạn nhiều bước (lineage/legacy) nếu vượt quá `rewards_snapshot`.

**Bẫy**

- Ownership: ba bảng per-player duy nhất; thêm claim table nếu kỳ ngộ thuộc về một người.
- Visibility: event chỉ tới người trong scope và active 5 phút → phải có snapshot.
- Expiry: Redis TTL / `expires_at` lazy (ground drop) / worker (realm, merchant) / session không tự hết hạn (dream realm) — chọn một mô hình.
- Race: row lock di chuyển / `FOR UPDATE NOWAIT` / unique partial index; claim MORTAL hiện check-then-insert.
- Offline: cần `notify.SendBestEffort` hoặc inbox nếu người chơi không online lúc spawn.
