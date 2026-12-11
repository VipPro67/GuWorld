# Báo cáo kiểm toán: Hạ tầng lên lịch, World Feed và Pipeline CSV/Admin cho Cơ Duyên Kỳ Ngộ

Nguồn kiểm toán: `backend/internal/worker/runner.go`, `backend/internal/worker/daily_missions.go`, `backend/internal/handlers/{arena_worker,tribulation_worker,beast_betting,martial_arena_worker,death_arena_worker,roaming_merchant,aperture_world_points,bounty_orders,tribulation_trigger,world_monsters,world_change_events,world_events,world_cell_events,player_events,realtime_observer}.go`, `backend/internal/worldfeed/event.go`, `backend/internal/uihub/{redis_sub,transport}.go`, `backend/internal/cache/{redis,world_monster}.go`, `backend/internal/db/{datasets,import_workflow,db,public_aperture_sites}.go`, registry `backend/internal/models/{gu,item,monster,loot,recipe}.go` + `backend/internal/gamefx/{constitutions,races,statuses}.go`, `backend/cmd/server/main.go`, `backend/internal/server/server.go`, `frontend/src/store/{useGameStore,useWorldStore}.ts`, `frontend/src/components/admin/DataImportWorkflow.tsx`, `docs/guides/{API,DEVELOPMENT,GAME_DATA}.md`.

## 1. Worker/scheduler hiện có

### 1.1 Hợp đồng của `internal/worker/runner.go`

- `RunEvery` / `RunEveryE` (`backend/internal/worker/runner.go:39-66`) tạo **một goroutine + `time.NewTicker`**; tick đầu tiên xảy ra **sau `interval`**, không chạy ngay lúc start.
- Mỗi tick gọi `SafeRunE` **đồng bộ** trong vòng `select` (`runner.go:55-63`), nên **trong cùng một instance các tick không chồng lấn**; nếu một tick chạy lâu, tick kế tiếp bị trễ/dồn (ticker chỉ giữ tối đa một tick chờ).
- `SafeRun` / `SafeRunE` (`runner.go:71-105`) bọc `recover()`, log `background_worker_failed` kèm `worker`, `worker_run_id`, `duration_ms`, `stacktrace`, rồi gọi recorder (`runner.go:15-34`). Recorder được nối vào `monitor.RecordWorkerEvent` tại `backend/internal/server/server.go:559`, nên lỗi/panic worker hiện lên Admin → **Giám sát**.
- Hành vi panic-recovery và context-cancel được khóa bằng test: `backend/internal/worker/runner_test.go:11-53`.
- `RunEvery` **không tự chạy bù** sau restart và **không có leader election**. Worker chỉ sống trong process đang chạy; mọi instance backend đều start cùng danh sách worker ở `backend/cmd/server/main.go:180-210`.
- Startup pre-run là trách nhiệm của từng worker, dùng `go SafeRun(...)` trước `RunEvery(...)` — ví dụ daily mission (`backend/internal/worker/daily_missions.go:19-26`), roaming merchant (`backend/internal/handlers/roaming_merchant.go:40-44`), world resource points (`backend/internal/handlers/aperture_world_points.go:433-436`), world index (`backend/internal/handlers/world_index_sync.go:38-41`).

### 1.2 Ba kiểu lịch đang dùng

| Kiểu | Ví dụ | Tick / mốc | Chạy lại sau restart | Chống trùng nhiều instance |
|---|---|---|---|---|
| Polling ticker | Arena settlement `backend/internal/handlers/arena_worker.go:31-43` | mỗi 1 phút, kiểm tra `now.Hour()==22 && now.Minute()==30` | Chỉ dựa vào biến in-memory `lastSettlementDay` (`arena_worker.go:31,37-40`) → **có thể chạy lại** nếu restart đúng phút 22:30 | **Không** (mỗi instance tự kết toán, không lock) |
| Polling ticker | Tribulation `backend/internal/handlers/tribulation_worker.go:44-70` | mỗi 60 giây, gọi 7 hàm sweep | Không lưu mốc; các hàm bên trong tự quét trạng thái DB | **Không có lock cấp worker**; an toàn phụ thuộc từng câu ghi bên trong |
| One-shot timer DB-driven | Beast betting `beast_betting.go:233-252, 318-344, 348-432` | `time.AfterFunc` tới đầu giờ kế; `replayUnfinishedRounds()` khi boot | Có: replay round `status != 'FINISHED'` + `created_at < currentHour` (`beast_betting.go:257-298`) | Một phần: `FOR UPDATE SKIP LOCKED` + `ON CONFLICT (created_at)` (`beast_betting.go:196-201, 363-370`) |
| One-shot timer DB-driven | Death arena `death_arena_worker.go:21-60, 178-212` | timer tới Thứ 7 16:00/17:00 VN | Có: `recoverDeathArenaOnStartup()` (`death_arena_worker.go:56-95`) | Một phần: update trạng thái có điều kiện `WHERE id=$1 AND status='REGISTRATION'` (`death_arena_worker.go:287-299`); guard xử lý trận là in-memory |
| One-shot timer DB-driven | Martial arena `martial_arena_worker.go:23-48, 99-143` | timer tới Thứ 3 12:00 VN | Có: `recoverMartialArenaOnStartup()` (`martial_arena_worker.go:52-80`) | Một phần: guard `martialProcessing` in-memory (`martial_arena_process.go:12-33`) |

**Hệ quả cho Cơ Duyên:** có thể lên lịch bằng `worker.RunEvery` (quét mỗi phút) hoặc `time.AfterFunc` (mốc chính xác), nhưng cả hai đều **không đủ an toàn nhiều instance**. Muốn "không dựng cơ chế mới", nên dùng **bảng lịch sự kiện DB + sweep idempotent** (mẫu world resource points), thay vì timer thuần.

### 1.3 Điểm mạnh có thể tái dùng ngay

- Khung `RunEvery` đã có telemetry, panic recovery, context cancellation; chỉ cần thêm một `StartXxxWorker(ctx)` và gọi trong `main.go`.
- Mẫu **boot sweep + periodic top-up** đã có sẵn ở `aperture_world_points.go:433-436` và `world_index_sync.go:38-41`: chạy ngay khi boot để trạng thái sẵn sàng trước request đầu, rồi quét định kỳ để tự hàn.
- Mẫu **startup recovery** đã có ở death/martial/beast: khi boot, đọc DB tìm trạng thái dở dang và reconcile, thay vì tin vào timer in-memory.

## 2. Đồng bộ nhiều instance

### 2.1 Những gì đã có

- **Schema init** dùng advisory lock toàn cục `77202403` (`backend/internal/db/db.go:222-230`) và chờ có timeout (`db.go:443-468`). Đây là chỗ duy nhất có "single-flight" cấp hệ thống.
- **Advisory transaction lock** cho từng tác vụ ngắn:
  - Roaming merchant: `pg_try_advisory_xact_lock(hashtext('roaming_merchant_worker'))` (`backend/internal/handlers/roaming_merchant.go:53-57`).
  - World resource points: `pg_try_advisory_xact_lock(hashtext('world_resource_points:' || region_id))` theo từng vùng, idempotent + unique index `(region_id,x,y) WHERE scope='WORLD'` (`aperture_world_points.go:179-194`; mô tả đầu file `aperture_world_points.go:1-17`).
  - Refine immortal Gu, travel journey, combat pair, arena: `backend/internal/db/db.go:3417`, `backend/internal/handlers/travel_journey.go:598`, `combat_state.go:74`, `arena.go:35`.
- **`FOR UPDATE SKIP LOCKED`** cho batch worker/claim:
  - Growth worker khóa player row và bỏ qua nếu đang bận (`backend/internal/worker/growth.go:390-407`).
  - Bounty settlement (`bounty_orders.go:569, 648, 758`).
  - Beast betting replay/resolve (`beast_betting.go:263-266, 363-370`).
- **Update trạng thái có điều kiện** (compare-and-set) cho chuyển pha:
  - `UPDATE death_arena_tournaments SET status='LOCKED' WHERE id=$1 AND status='REGISTRATION'` rồi kiểm tra `RowsAffected` (`death_arena_worker.go:287-299`).
  - `INSERT ... ON CONFLICT DO NOTHING` cho daily mission snapshots (`backend/internal/worker/daily_missions.go:52-56`), beast round (`beast_betting.go:196-201`).
- **Khóa theo chu kỳ ngày** trong daily mission: `SELECT ... FROM daily_mission_cycle_state WHERE id=TRUE FOR UPDATE` trước khi đổi `day_key` (`backend/internal/worker/daily_missions.go:36-60`). Đây là mẫu tốt cho "một sự kiện chỉ sinh một lần mỗi khung".

### 2.2 Những gì chưa có

- **Không có Redis lock**, không có leader election, không có job queue. `internal/worker/runner.go` không tham chiếu cache/Redis.
- **Guard chống trùng của tournament là in-memory**, không phải DB: `IsProcessingMatches()` (`death_arena_generate.go:239`) và `martialProcessing map[string]bool` (`martial_arena_process.go:12-33`). Hai instance có thể cùng xử lý một bracket.
- **Arena settlement không có bất kỳ guard nào**: biến `lastSettlementDay` chỉ tồn tại trong process (`arena_worker.go:31`). Restart đúng phút 22:30 hoặc chạy 2 instance sẽ **cộng thưởng lặp**.
- **Tribulation worker không khóa ở tầng sweep** (`tribulation_worker.go:44-70`); mỗi instance đều quét cùng danh sách aperture. An toàn hiện tại đến từ các câu ghi riêng lẻ, không phải từ scheduler.
- **Beast betting không dùng `ctx`**: `StartBeastBettingWorker(ctx)` nhận `ctx` nhưng không select `ctx.Done()`; timer vẫn có thể fire trong lúc shutdown.

### 2.3 Mẫu nên tái dùng cho Cơ Duyên

Mẫu đầy đủ nhất là **world resource points**:
1. Bảng cấu hình/kết quả có khóa duy nhất theo `(scope, region_id, x, y)` hoặc `(window_key, region_id)`.
2. Mỗi lần sweep: `pg_try_advisory_xact_lock(hashtext('fortuitous:' || window_key))`; nếu không lấy được thì bỏ tick (không chặn request khác).
3. Top-up idempotent: chỉ tạo nếu chưa đủ số lượng trong khung, dùng `INSERT ... ON CONFLICT DO NOTHING`.
4. Boot sweep chạy trước tick đầu (`go worker.SafeRun(...)`), sau đó `RunEvery`.
5. Nếu cần "chỉ một instance xử lý", dùng **row trong bảng lịch** với `status` + update điều kiện, không dùng biến in-memory.

## 3. Timezone `Asia/Ho_Chi_Minh`

### 3.1 Cơ chế toàn cục

- `backend/cmd/server/main.go:30-39` đặt `time.Local = Asia/Ho_Chi_Minh` (fallback `ICT` = UTC+7) và `os.Setenv("TZ", ...)` trong `init()`. Vì vậy mọi `time.Now()` **trong process** mặc định là giờ VN.
- `arena_worker.go:34-35` dựa hoàn toàn vào `time.Now()` + `time.Local`; không tự `LoadLocation`.
- Beast betting dùng `time.Now().Truncate(time.Hour)` (`beast_betting.go:182, 258, 332, 352`) — cũng phụ thuộc `time.Local`.
- SQL có chỗ dùng `DATE(scheduled_at AT TIME ZONE 'Asia/Ho_Chi_Minh')` (`death_arena_worker.go:234`) nhưng cũng có chỗ so `registration_closed_at <= NOW()` (`death_arena_worker.go:277`), tức là so bằng timestamp tuyệt đối, ổn.

### 3.2 Helper dùng chung: **chưa có**

- Handler daily mission có `dailyMissionTZ`, `dailyMissionLocation()`, `dailyMissionDay()` (`backend/internal/handlers/daily_missions.go:20, 61-74`), có fallback `time.FixedZone("UTC+07", 7*3600)`.
- Worker daily mission **tự** `time.LoadLocation` và tự tạo `dayKey` (`backend/internal/worker/daily_missions.go:12-18`), không dùng lại helper của handlers.
- Death arena tự `time.LoadLocation` 3 lần (`death_arena_worker.go:87, 179, 245`), martial arena tự load 1 lần (`martial_arena_worker.go:134`). Các chỗ này **bỏ qua error** (`vnLoc, _ := ...`), nếu container thiếu tzdata thì `vnLoc == nil` và `time.Date(..., nil)` sẽ panic.
- Không có package `internal/timeutil` hay helper chung. Đây là nợ kỹ thuật cần xử lý nếu Cơ Duyên có khung giờ phức tạp (nhiều khung/ngày, cuối tuần).

### 3.3 Khuyến nghị

- Dùng **một** helper chung (ví dụ `timeutil.VN() *time.Location` + `DayKey(now)`) cho cả worker lẫn handler; không lặp `LoadLocation` và không bỏ qua error.
- Không chỉ dựa vào `time.Local`: khi test hoặc chạy binary ngoài `main.init`, `time.Local` có thể là UTC. Mọi logic khung giờ nên gọi `now.In(loc)` tường minh, như death/martial đang làm.
- Với khung giờ lưu DB, dùng `window_key` dạng `2026-12-08T20:00+07:00` hoặc `(day_key, slot)` thay vì timestamp trần, để sweep idempotent và dễ test.

## 4. World feed / realtime

> Lưu ý thuật ngữ: backend hiện **không dùng SSE**. Realtime là WebTransport (`/api/wt`) hoặc WebSocket (`/api/ws`) qua `internal/uihub` (`backend/internal/server/server.go:613-649`); frontend dùng `uiRealtimeManager`/`RealtimeClient`. "World feed" là **Redis Pub/Sub + WebTransport**, không phải EventSource.

### 4.1 Hợp đồng `worldfeed`

- Kênh Redis duy nhất: `world:change` (`backend/internal/worldfeed/event.go:20`).
- `Scope` gồm `region_id`, `world_map_id`, `map_instance_id` (`event.go:24-28`); `Event` gồm `event_id`, `entity_type`, `action`, `scope`, `x`, `y`, `data`, `epoch`, `revision` (`event.go:40-50`).
- `PublishBatch` (`event.go:74-127`):
  1. Validate từng event (`event.go:229-243`): bắt buộc `event_id`, `entity_type`, `action`, `region_id`, `world_map_id`; riêng `aperture_interior` bắt buộc `instance_id`.
  2. Resolve audience **một lần cho mỗi scope** bằng truy vấn đệ quy region + player active trong 5 phút, timeout 250ms (`event.go:186-227`).
  3. Cấp dải revision nguyên tử qua Redis Lua (`backend/internal/cache/redis.go:292-340`).
  4. Publish một envelope chứa `Delivery{Event, Targets}` (`event.go:52-63, 116-127`).
- `CurrentSequence` / `CurrentSequences` đọc `epoch` + `revision` để gắn header snapshot (`event.go:131-166`, `backend/internal/cache/redis.go:344-419`).
- **Best-effort, không replay**: `PublishEvent` trả `nil` ngay khi `cache.Client == nil` (`cache/redis.go:247-250`), và circuit breaker có thể drop (`cache/redis.go:252-256`). Vì vậy feed **không phải nguồn sự thật**; snapshot + revision mới là.

### 4.2 Đường đi tới client

- `uihub.StartRedisSubscribers` subscribe các pattern `player:*`, `refine:*`, `chat:*`, `trade:*`, `combat:*`, `notif:*`, `death_arena:*`, `martial_arena:*`, `catalog:*`, `world:*` (`backend/internal/uihub/redis_sub.go:15-27`).
- Với `world:change`, hub decode envelope rồi `BroadcastToTargets` đúng danh sách player (`redis_sub.go:80-99`).
- Khi client mở stream, `uihub` **tự subscribe** `world:change` cùng các kênh player/chat/arena/catalog (`backend/internal/uihub/transport.go:465-479`). Client cũng subscribe lại qua message `subscribe` (`transport.go:508-524`), nhưng `world:change` đã có sẵn.
- **Player event stream** (khác world feed): mỗi player có kênh riêng `player:<uuid>`. Handler publish `PlayerRealtimeEvent` (snapshot đầy đủ) hoặc `PlayerDeltaEvent` (chỉ field đổi) với `state_revision` + `revision` tăng dần, kèm `changed_domains` để UI chỉ refetch phần thay đổi, qua `cache.PublishEventQuick` **sau khi transaction commit** (`backend/internal/handlers/player_events.go:116-127, 167-205`). Đây là kênh phù hợp để báo "cơ duyên đã mở cho bạn" mà không cần world scope.
- `realtime_observer.go` **không phải broadcaster**: nó chỉ là seam read-only (`IsConnected`, `GetEventStats`, `GetZoneStats`) do server bootstrap cài vào, dùng để handler hỏi trạng thái kết nối mà không import cycle (`backend/internal/handlers/realtime_observer.go:10-37`).
- Frontend nhận ở `useGameStore.ts:2431-2442`, chuyển tiếp sang `useWorldStore.applyWorldChangeEvent`.
- `applyWorldChangeEvent` (`frontend/src/store/useWorldStore.ts:427-495`) kiểm tra scope instance, so `epoch/revision`; nếu **thiếu revision (gap)** hoặc epoch đổi thì gọi `resyncWorldScope` (`useWorldStore.ts:436-446`). `resyncWorldScope` refetch monster/resource-point/marker/cell (`useWorldStore.ts:497-510`); `checkWorldRevisions` poll `/api/world/revisions` để phát hiện lệch (`useWorldStore.ts:512-536`).
- Snapshot endpoints trả header `X-World-Revision`, `X-World-Epoch`, `X-World-Revision-Region/Map/Instance`, `X-World-Start-*` (`backend/internal/handlers/world_change_events.go:36-74`). `GET /api/world/monsters` trả thêm vector `world_revisions_start`/`world_revisions` và **503 nếu không chụp đủ vector** (`backend/internal/handlers/world_monsters.go:389-452`). Hợp đồng này được ghi ở `docs/guides/API.md:116-117`.

### 4.3 Kênh khác có thể tái dùng cho thông báo sự kiện

- **Chat/system message**: `SendSystemMessage(channel, sectID, content)` ghi bảng `messages` rồi `notifyBaoHoangMessages` (`backend/internal/handlers/chat.go:514-530`). Trong thực tế, beast betting và death arena **tự `INSERT INTO messages`** trong transaction của chúng thay vì gọi helper: beast betting ghi thông báo `world` sau khi resolve (`beast_betting.go:606-628`), death arena ghi thông báo mở đăng ký / khai chiến (`death_arena_worker.go:262-267, 321-325`).
- **Tournament event channel**: `BroadcastDeathArenaEvent` / `BroadcastMartialArenaEvent` publish `death_arena:events` / `martial_arena:events` qua `cache.PublishEventQuick` (`death_arena_events.go:14-24`, `martial_arena_events.go:4-6`), được `NormalizeClientChannel` map sang kênh client ổn định (`uihub/redis_sub.go:133-136`).
- **Notification cá nhân**: `notify.SendBestEffort`, hoặc `notify.SendDeferred` + `notify.Publish` sau commit (`backend/pkg/notify/notify.go:115-166`), đi qua `player:*`/`notif:*`.
- **Vị trí player**: `world:pos` chỉ fan-out cho player trong bán kính quan tâm (`world_events.go:12-13, 67-117`), không phù hợp cho sự kiện toàn server.

### 4.4 Hệ quả cho Cơ Duyên

- Có thể publish cơ duyên như một **entity type mới trên `world:change`** (ví dụ `entity_type: "fortuitous_encounter"`, `action: "spawned"|"expired"|"claimed"`) với `x,y,scope,data` chứa snapshot marker. Client hiện tại sẽ **resync** vì `switch` chưa có case mới (`useWorldStore.ts:449-494`) — an toàn nhưng tốn request; muốn patch trực tiếp thì phải thêm case + kiểu dữ liệu.
- Nếu muốn thông báo toàn server không phụ thuộc vị trí: dùng `world:encounter` (đã nằm trong pattern `world:*`) hoặc chat/system message; **không** dùng `world:change` nếu scope không xác định, vì `validate` bắt buộc `region_id` + `world_map_id`. Lưu ý: client chỉ **tự động** subscribe `world:change` (`transport.go:465-479`), nên kênh `world:*` mới cần được frontend subscribe tường minh; `allowUISubscribe` cho phép kênh tùy ý (`transport.go:606-630`).
- Nếu cơ duyên là instance riêng: phải set `instance_id`, nếu không `validate` từ chối với `region_id == "aperture_interior"` (`event.go:239-241`).
- Nếu hệ thống mới cần "ai đang online" để nhắc: audience của `worldfeed` lọc theo `last_activity`/`last_mana_update >= NOW() - 5 minutes` (`event.go:204-205`); người vừa offline sẽ không nhận.

## 5. CSV + Admin import

### 5.1 Danh mục dataset là một registry duy nhất

- `db.Dataset` (`backend/internal/db/datasets.go:13-24`) gói `Key`, `Label`, `CSVFile`, hàm `Import`/`Export`/`Preflight`, `CacheInvalidation`, `RegistryReload`, quyền.
- `db.Datasets()` (`datasets.go:101-126`) là nguồn duy nhất cho DB dispatch, handler, UI; `DatasetByKey` (`datasets.go:128-135`) tra cứu. `datasets_test.go:5-43` bắt buộc mọi dataset khai báo cache behavior + registry reload hợp lệ (map kiểm tra ở `datasets.go:51-64`).
- Luồng import có **hai registry song song**: `datasets.go` (metadata + hàm seed) và `import_workflow.go:68-89` (`importDatasets` map CSV → bảng + key columns). Thiếu một trong hai thì dataset không import được hoặc test fail.

### 5.2 Luồng Admin → "Dữ liệu"

- Route: `POST /api/admin/data/import[/:table]` (preflight, không ghi) và `.../commit` (commit) (`backend/internal/server/server.go:134-140`).
- Preflight (`backend/internal/handlers/admin_data.go:76-119`):
  - Đọc CSV từ disk hoặc upload (`db.ReadImportSources`, `import_workflow.go:101-126`; `csvPath` tìm `data/` trước rồi các path cũ, `db.go:809-836`).
  - `db.RunImportPlanSources(..., dryRun=true)` trả plan insert/update/unchanged + validation.
  - Kiểm tra thêm effect adapter (`admin_data.go:135-264`).
  - Lưu stage **trong RAM**: `stagedImports` map + TTL 15 phút (`admin_data.go:38-52, 107-118`).
- Commit (`admin_data.go:297-373`):
  - Bắt buộc `preflight_id`, kiểm tra owner/table/TTL/digest.
  - `RunImportPlanSources(..., false)` trả transaction; ghi audit **trong cùng transaction**; commit.
  - Sau commit mới reload runtime (`reloadImportedData` cho "all", `applyDatasetRuntimeBehavior` cho một bảng) (`admin_data.go:355-369, 382-443`).
- Seed/upsert mẫu: `seedPublicApertureSitesFromCSV` (`backend/internal/db/public_aperture_sites.go:11-94`) đọc header, validate từng cột, `INSERT ... ON CONFLICT (site_key) DO UPDATE`. Đây là mẫu tốt để thêm `FortuitousEncounter.csv`.

### 5.3 Registry và reload

- Startup load tuần tự: Gu, Item, Constitution, Race, Status, Monster, Zone, Quest, Loot, Recipe, Instance (`backend/cmd/server/main.go:91-160`), mỗi lỗi chỉ `Warnf` (không chặn server).
- Registry là **biến global map**, ví dụ `models.GuRegistry` (`backend/internal/models/gu.go:1093`) được gán lại trong `LoadGuRegistry` (`gu.go:1290-1350`); `gamefx.ConstitutionRegistry` tương tự (`backend/internal/gamefx/constitutions.go:111-142`).
- Reload sau import chỉ chạy **trong process xử lý request** (`admin_data.go:272-295, 382-443`). Các instance khác vẫn giữ registry cũ cho đến khi restart.
- Tài liệu xác nhận: `docs/guides/GAME_DATA.md:5,7,42-44` — sửa CSV trên disk không đổi DB; import có preflight/commit; dataset có thể yêu cầu restart.

### 5.4 Thêm một CSV mới cho Cơ Duyên cần chạm gì

1. Bảng DDL mới trong `backend/internal/db/schema_*.go` (idempotent, `CREATE TABLE IF NOT EXISTS` + compatibility `ALTER` nếu cần).
2. Hàm `seedXxxFromCSV` theo mẫu `public_aperture_sites.go` (validate cột, upsert theo khóa tự nhiên).
3. Đăng ký `dataset(...)` trong `db.Datasets()` (`datasets.go:101-126`) + `importDataset` trong `import_workflow.go:68-89`.
4. Thêm export def nếu cần (`individualExportDefs`).
5. Thêm registry reload vào `reloadImportedData`/`applyDatasetRuntimeBehavior` (`admin_data.go:272-295, 382-443`) và tên hợp lệ vào `knownDatasetRegistryReloads` (`datasets.go:57-64`).
6. Cập nhật `docs/guides/GAME_DATA.md` bảng dataset + mô tả cột.
7. UI Admin đọc `/api/admin/data/tables` tự hiện dataset mới; không cần sửa `AdminView.tsx` (`frontend/src/components/admin/DataImportWorkflow.tsx:14, 203-223`; `navigation.ts:49`).

## 6. Feature flag / cấu hình runtime

- **Không có hệ feature-flag tổng quát**, không có bảng `feature_flags`/`system_settings`.
- Cách hiện hành là **env var đọc tại chỗ dùng**, thường có helper cục bộ:
  - `RegionalWallSuppressionEnabled()` đọc `REGIONAL_WALL_SUPPRESSION_ENABLED` mỗi lần gọi (`backend/internal/handlers/exploration_move.go:104-110`).
  - `autoBanEnvBool/Int` cho anti-abuse (`backend/internal/handlers/admin_moderation.go:365-388`).
  - `APERTURE_ABSORPTION_DURATION`, `PUBLIC_APERTURE_TRIBULATION_HP_DAMAGE_FRACTION`, `COMBAT_MAX_GU_ACTIONS_PER_TURN`, `MONSTER_RANK_SCALING_ENABLED`… (`aperture_absorption.go:35-36`, `aperture_public_tribulation.go:63`, `combat_session.go:29`, `models/monster.go:130-142`).
- Có các bảng cấu hình **theo domain**, không phải cờ hệ thống:
  - `public_aperture_site_configs` có `is_active`, `lifecycle_state` (`backend/internal/db/schema_aperture.go:110-131`).
  - `leaderboard_settings` (`backend/internal/db/schema_players.go:466`).
- Không có endpoint admin bật/tắt toàn hệ thống; quyền admin (`game_data.*`) chỉ là quyền thao tác, không phải cờ runtime.

**Đề xuất cho Cơ Duyên:** thêm một env flag đọc một lần lúc start (ví dụ `FORTUITOUS_ENCOUNTERS_ENABLED`) để worker không spawn khi tắt, và nếu cần bật/tắt không restart thì thêm bảng config nhỏ kiểu `public_aperture_site_configs` (ví dụ `fortuitous_encounter_config` với `enabled`, `cadence_json`). Không nên tái dùng `leaderboard_settings` hay env rải rác.

## 7. Kết luận: tái dùng được gì, phải mở rộng gì, cạm bẫy

### 7.1 Tái dùng được

- **Scheduler**: `worker.RunEvery`/`SafeRun` + boot pre-run + startup recovery; telemetry đã nối sẵn.
- **Chống trùng**: mẫu advisory xact lock theo khóa (`roaming_merchant.go:53-57`, `aperture_world_points.go:179-194`) + unique index + `ON CONFLICT` + update trạng thái có điều kiện (`death_arena_worker.go:287-299`).
- **Feed**: `worldfeed.PublishBatch` + header revision + client gap/resync (`worldfeed/event.go`, `useWorldStore.ts:427-536`); chat/system message (`chat.go:514-530`) và notifier cá nhân (`pkg/notify`).
- **Data pipeline**: `datasets.go` + `import_workflow.go` + seed/upsert mẫu `public_aperture_sites.go`; Admin UI tự sinh từ `/api/admin/data/tables`.
- **Time**: `time.Local` đã là VN toàn process (`main.go:30-39`); helper ngày của daily mission (`handlers/daily_missions.go:61-74`) có thể tách ra dùng chung.

### 7.2 Phải mở rộng

- **Bảng lịch sự kiện** (window/key/status/spawned_at/expires_at) + sweep idempotent; hiện chưa có bảng generic, mỗi domain tự có bảng riêng (`death_arena_tournaments`, `beast_betting_rounds`, `public_aperture_site_configs`).
- **Entity type + client switch** cho `world:change` nếu muốn patch marker trực tiếp thay vì resync mỗi event (`useWorldStore.ts:449-494`).
- **Helper timezone dùng chung** thay vì lặp `LoadLocation` và bỏ qua error (`death_arena_worker.go:87,179,245`; `martial_arena_worker.go:134`; `worker/daily_missions.go:12`).
- **Feature flag** (env + optional config table) — hiện chỉ có env rời rạc.
- **Dataset mới** phải đăng ký đồng thời `datasets.go` + `import_workflow.go` + reload map; `datasets_test.go` sẽ bắt lỗi nếu thiếu.

### 7.3 Cạm bẫy cụ thể

- **Idempotency**: `arena_worker` chỉ dựa vào `lastSettlementDay` trong RAM (`arena_worker.go:31`) → restart đúng phút hoặc chạy nhiều instance sẽ trả thưởng lặp. Cơ Duyên phải có khóa DB (`window_key` unique / update điều kiện), không dùng biến in-memory.
- **Race nhiều instance**: death/martial/beast dùng guard in-memory (`death_arena_generate.go:239`, `martial_arena_process.go:12-33`); tribulation sweep không lock (`tribulation_worker.go:44-70`). Hai instance có thể cùng xử lý một sự kiện.
- **Restart**: timer `time.AfterFunc` không bền; chỉ death/martial/beast có recovery function. Nếu thêm timer mới mà quên recovery, sự kiện đang dở sẽ kẹt. `beast_betting` còn không dừng timer khi `ctx` cancel (`beast_betting.go:233-252`).
- **Reload đa instance**: registry là map global trong process (`models/gu.go:1093`, `gamefx/constitutions.go:111-139`); import chỉ reload instance nhận request (`admin_data.go:355-369`). Instance khác dùng dữ liệu cũ → phải restart hoặc phát tín hiệu reload.
- **Preflight/commit đa instance**: `stagedImports` là map RAM TTL 15 phút (`admin_data.go:38-52`); preflight ở instance A, commit ở B sẽ 409. Cần sticky session hoặc chuyển stage sang DB/Redis nếu chạy nhiều instance.
- **Data race registry**: gán map mới trong khi worker/handler đọc map cũ không có mutex (`gu.go:1350`, `constitutions.go:140`) → có thể thấy dữ liệu cũ/mới không nhất quán; chạy `go test -race` khi sửa.
- **Fallback Redis**: `cache.Client == nil` làm `PublishEvent` **im lặng thành công** (`cache/redis.go:247-250`) nhưng `AllocateWorldSequenceRanges` báo lỗi (`redis.go:292-295`) và snapshot endpoint trả 503 (`world_monsters.go:411-413, 763-767`). Spawn dựa trên Redis (`MaterializeWorldMonsters`) cũng trả lỗi (`cache/world_monster.go:198-208`). Cơ Duyên nên lưu trạng thái bền trong DB, chỉ dùng Redis cho fan-out.
- **Timezone**: `time.Local` chỉ đúng nếu `main.init` chạy; container thiếu tzdata → `LoadLocation` fail, code bỏ qua error có thể panic (`death_arena_worker.go:87`, `martial_arena_worker.go:134`). Dùng helper có fallback `FixedZone` như `handlers/daily_missions.go:61-67`.
- **Audience feed**: chỉ player active 5 phút nhận event (`worldfeed/event.go:204-205`), timeout resolve 250ms (`event.go:190`). Đừng dùng feed làm nguồn "đã phát" cho thống kê.
- **`RunEvery` không chạy ngay**: nếu cần sự kiện có mặt trước request đầu tiên, phải thêm boot sweep như `aperture_world_points.go:434` hoặc `world_index_sync.go:40`; nếu không, khoảng trống `interval` đầu tiên sẽ không có dữ liệu.
