---
label: wayfinder:research
status: closed
assignee: opencode
blocks:
  - ./05-cadence-and-spawn.md
blocked_by: []
---

# [Research] Kiểm toán scheduler, world feed và pipeline CSV/Admin

## Question

Cần biết hạ tầng nào đã có để **lên lịch sự kiện cơ duyên** mà không dựng cơ chế mới:

1. **Worker/scheduler**: `internal/worker/runner.go` (`RunEvery`/`SafeRun`), các worker hiện có (`arena_worker.go`, `tribulation_worker.go`, `beast_betting.go`) — tick, context cancellation, panic recovery, chống chạy trùng khi nhiều instance backend.
2. **Đồng bộ nhiều instance**: có dùng Redis lock / `FOR UPDATE SKIP LOCKED` / leader election không? Xem các worker và `bounty_orders.go`, `tribulation_worker.go`.
3. **Timezone**: xử lý `Asia/Ho_Chi_Minh` ở đâu (daily_missions, arena, martial/death arena)? Có helper dùng chung không?
4. **World feed/SSE**: `world_change_events.go`, `world_events.go`, `player_events.go`, `realtime_observer.go` — broadcast thế nào, payload, revision/resync, client subscribe.
5. **CSV + Admin import**: registry load khi startup (`db/db.go`, `models/*Registry`, `gamefx`), luồng import Admin (tab "Dữ liệu"), reload sau import, validation.
6. **Feature flag / cấu hình runtime**: có bảng/cờ nào để bật/tắt một hệ thống mới theo môi trường không?

Trả lời kèm file + hàm. Chỉ rõ **tái dùng được gì**, **phải mở rộng gì**, và **cạm bẫy** (idempotency, race, restart, fallback Redis).

## Resolution

Đã kiểm toán trong [`../research/02-scheduler-and-data-pipeline.md`](../research/02-scheduler-and-data-pipeline.md). Kết luận: **có thể lên lịch Cơ Duyên bằng hạ tầng hiện có**, không cần Redis lock/leader election/job queue mới.

### Có thể tái dùng
- **Scheduler**: `worker.RunEvery`/`RunEveryE` + `SafeRun`/`SafeRunE` (`backend/internal/worker/runner.go:39-105`) — panic recovery, context cancellation, log `background_worker_failed` + trace Admin → Giám sát (nối tại `server.go:559`). Mẫu boot pre-run + tick định kỳ ở `aperture_world_points.go:433-436`, `world_index_sync.go:38-41`.
- **Chống trùng nhiều instance**: `pg_try_advisory_xact_lock(hashtext('...'))` (`roaming_merchant.go:53-57`, `aperture_world_points.go:179-194`) + unique index + `INSERT ... ON CONFLICT` + update điều kiện `WHERE id=$1 AND status='...'` (`death_arena_worker.go:287-299`).
- **Feed**: `worldfeed.PublishBatch` + `world:change` + `epoch/revision` + client gap/resync (`worldfeed/event.go`, `useWorldStore.ts:427-536`); thông báo cá nhân qua `player:<uuid>` (`player_events.go:116-205`); chat/system message qua bảng `messages` (`chat.go:514-530`).
- **Data pipeline**: `db.Datasets()` + `import_workflow.go` + mẫu upsert `public_aperture_sites.go:11-94`; Admin UI tự sinh từ `GET /api/admin/data/tables`.

### Phải mở rộng
- **Bảng lịch sự kiện** (`window_key`, `status`, `spawned_at`, `expires_at`) + sweep idempotent — hiện chưa có bảng generic; mỗi domain tự có bảng riêng.
- **Entity type + case client** nếu muốn patch marker trực tiếp trên `world:change` thay vì resync (`useWorldStore.ts:449-494`).
- **Helper timezone dùng chung** — hiện lặp `LoadLocation` và bỏ qua error (`death_arena_worker.go:87,179,245`, `martial_arena_worker.go:134`, `worker/daily_missions.go:12`).
- **Feature flag**: thêm env `FORTUITOUS_ENCOUNTERS_ENABLED` (đọc lúc start) và/hoặc bảng config nhỏ; hiện chỉ có env var rời rạc, không có `feature_flags`/`system_settings`.
- **Dataset mới**: đăng ký đồng thời `datasets.go` + `import_workflow.go` + reload map; `datasets_test.go:5-43` sẽ bắt lỗi nếu thiếu.

### Cạm bẫy chính
- **Idempotency**: `arena_worker` chỉ dựa vào `lastSettlementDay` trong RAM (`arena_worker.go:31`) → restart đúng phút hoặc chạy 2 instance sẽ trả thưởng lặp. Cơ Duyên phải khóa bằng DB (`window_key` unique / update điều kiện).
- **Race nhiều instance**: guard tournament là in-memory (`death_arena_generate.go:239`, `martial_arena_process.go:12-33`); tribulation sweep không lock (`tribulation_worker.go:44-70`).
- **Restart**: `time.AfterFunc` không bền; chỉ death/martial/beast có recovery. `beast_betting` còn không dừng timer khi `ctx` cancel (`beast_betting.go:233-252`).
- **Reload đa instance**: registry là map global, chỉ reload process nhận request (`admin_data.go:355-369`); instance khác dùng dữ liệu cũ → cần restart hoặc tín hiệu reload. `stagedImports` là map RAM TTL 15 phút → preflight/commit phải cùng instance.
- **Redis fallback**: `PublishEvent` im lặng thành công khi `Client == nil` (`cache/redis.go:247-250`), nhưng snapshot revision trả 503 (`world_monsters.go:411-413`) và materialize spawn báo lỗi (`cache/world_monster.go:198-208`). Trạng thái Cơ Duyên phải nằm trong DB; Redis chỉ để fan-out.
- **Timezone**: `time.Local` chỉ đúng nếu `main.init` chạy (`main.go:30-39`); container thiếu tzdata → `LoadLocation` fail và code bỏ qua error có thể panic.

### Khuyến nghị
Dùng **bảng lịch sự kiện trong DB + `RunEvery` quét mỗi phút + advisory xact lock theo `window_key` + `ON CONFLICT`**, boot sweep trước tick đầu. Fan-out: `world:change` khi sự kiện có scope, `player:<uuid>` cho thông báo cá nhân. Dữ liệu: thêm dataset CSV theo `datasets.go` + `import_workflow.go`; chấp nhận reload theo từng instance (hoặc restart) ở giai đoạn đầu.
