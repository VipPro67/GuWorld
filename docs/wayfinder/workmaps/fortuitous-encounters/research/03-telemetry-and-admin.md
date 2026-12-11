# Báo cáo kiểm toán: Telemetry, Audit Log và công cụ Admin để đo D1/D7 cho Cơ Duyên Kỳ Ngộ

Nguồn kiểm toán: `backend/internal/handlers/admin_metrics.go`, `monitor.go`, `client_metrics.go`, `auditlog.go`, `admin_data.go`, `admin_query.go`, `backend/internal/monitor/monitor.go`, `client_metrics.go`, `admin_operations.go`, `backend/internal/middleware/admin_audit.go`, `backend/pkg/auditlog/auditlog.go`, `backend/internal/db/schema_social.go`, `schema_players.go`, `schema_daily_missions.go`, `schema_gu_history.go`, `schema_aperture.go`, `backend/internal/server/server.go`, `backend/internal/authz/roles.go`, `backend/internal/worker/daily_missions.go`, `daily_missions.go`, `last_activity_batcher.go`, `pet_hunger.go`, `frontend/src/components/admin/navigation.ts`, `AdminView.tsx`, `modules/MonitoringAdminTab.tsx`, `modules/AuditLogsAdminTab.tsx`, `frontend/src/app/admin/[module]/page.tsx`, `frontend/src/components/legal/LegalModal.tsx`, `docs/guides/API.md`.

## 1. Metrics/telemetry hiện có: thu thập gì, lưu ở đâu, có event schema không?

### 1.1. Tên file dễ gây nhầm

- `handlers/admin_metrics.go` **không phải** endpoint metrics. Nó chứa `formatChangedFields` (`admin_metrics.go:14`) — helper dịch tên cột sang tiếng Việt cho tin nhắn hệ thống khi Admin sửa dữ liệu (`admin_player_update.go:439`, `admin_sects.go:263`, `admin_apertures.go:507`) — và `GetBatchMetrics` (`admin_metrics.go:259`) đọc counter của batch persister worker (`worker.Metrics`).
- Metrics runtime thật nằm ở `backend/internal/monitor/`, expose qua `handlers/monitor.go` và `handlers/client_metrics.go`.

### 1.2. Request metrics/traces (in-memory, process-local)

- `monitor.GlobalTracker` ghi mọi HTTP request qua `monitor.Middleware()` (`monitor/monitor.go:745`), được gắn toàn cục ở `server.go:569`.
- Giới hạn cứng: `maxTraces = 500`, `maxTraceResponseBody = 8 KiB`, `maxLatencySamples = 2000`, `maxEndpoints = 300`, cửa sổ RPS 60 giây (`monitor/monitor.go:23-30`).
- `RequestTrace` (`monitor/monitor.go:137`) lưu: trace ID, method/path/route/query, status, duration, client IP, user agent, `player_id`/`username` nếu đã xác thực, request/response body (cắt ngắn), error chain/root cause/stacktrace, `worker_run_id`.
- Tổng hợp: `RequestSummary` (`monitor/monitor.go:258`) gồm tổng request, active, RPS, phân bố 2xx/3xx/4xx/5xx, latency min/avg/p50/p90/p99, top endpoint, endpoint chậm nhất; đọc qua `GetSummary` (`:447`) và `FilterTraces` (`:564`).
- Worker cũng ghi vào cùng ring đệm qua `RecordWorkerEvent` (`monitor/monitor.go:712`, nối ở `server.go:559`).
- Endpoint Admin (`server.go:54-61`):
  - `GET /api/admin/monitor/system` → `AdminGetSystemStats` (`handlers/monitor.go:208`) — CPU/RAM/DB pool/Redis/realtime clients, uptime (`collectSystemStats` `:139`).
  - `GET /api/admin/monitor/requests/summary` → `AdminGetRequestSummary` (`:216`).
  - `GET /api/admin/monitor/requests/traces` và `/:id` → `AdminGetRequestTraces` (`:234`), `AdminGetRequestTraceDetail` (`:270`).
  - `POST /api/admin/monitor/requests/reset` → `AdminResetRequestMetrics` (`:284`).
  - `GET /api/admin/monitor/admin-operations` → `AdminGetOperationMetrics` (`:226`).
  - `GET /api/admin/batch-metrics` → `GetBatchMetrics` (`server.go:233`).
- **Không có Prometheus/OpenTelemetry**: không tìm thấy `prometheus` hay `opentelemetry` trong backend. Toàn bộ metrics mất khi restart, không có time-series, không truy vấn lịch sử.

### 1.3. Client telemetry (Phaser → server, in-memory)

- Client upload qua `POST /api/realtime/metrics` (`server.go:649`), xác thực bằng `AuthRequired`, rate limit 20/phút/player; handler `SubmitRealtimeClientMetrics` (`handlers/client_metrics.go:16`).
- `handlers/client_metrics.go:30-32` ghi đè danh tính từ auth/header: `player_id` từ middleware, `tab_id` từ `X-Player-Tab-ID`, `IP` từ `c.ClientIP()`. Body chỉ chứa số đo.
- `monitor.RealtimeClientReport`/`RealtimeClientWindow` (`monitor/client_metrics.go:19-74`) là telemetry **hiệu năng realtime**, không phải gameplay: tick rate, snapshot gap, latency, jitter, stall, reconnect, bytes in/out, event lý do reconnect.
- Giới hạn: 512 player, 8 window/player, 24 event, 16 bucket, text cắt 96 ký tự (`monitor/client_metrics.go:11-17`, `sanitizeClientReport` `:182`). `ClientMetricsTracker.Record` (`:104`) thay báo cáo cũ của cùng player; `Snapshot` (`:155`) trả bản mới nhất.
- Admin đọc qua `GET /api/admin/monitor/realtime/clients` → `AdminGetRealtimeClientMetrics` (`handlers/client_metrics.go:43`).
- **Kết luận 1:** không có event schema gameplay. Không có bảng `events`, không có `event_name`/`properties`, không có funnel/retention. Telemetry hiện tại phục vụ vận hành (request, hiệu năng mạng), không phục vụ phân tích sản phẩm.

### 1.4. Counter vận hành Admin (in-memory)

- `monitor.AdminOperationMetrics` (`monitor/admin_operations.go:9-17`): forbidden theo permission, mutation lỗi theo action, destructive action, import failure, audit write failure, legacy admin fallback, permission resolve error.
- Ghi tự động trong middleware audit (`middleware/admin_audit.go:58-68`) và `requireAdmin` (`handlers/premium.go:935-948`); snapshot qua `GlobalAdminOperations.Snapshot()` (`monitor/admin_operations.go:72`), reset chung với `AdminResetRequestMetrics`.
- Đây là counter bảo mật/vận hành, không phải hành vi người chơi.

## 2. Audit log: ghi sự kiện người chơi thế nào, truy vấn ra sao?

### 2.1. Bảng và chỉ mục

Bảng `audit_logs` trong `backend/internal/db/schema_social.go:110-160`:

| Cột | Kiểu / ghi chú |
|---|---|
| `id` | UUID PK |
| `player_id` | UUID FK `players(id) ON DELETE SET NULL` — actor |
| `affected_player_id` | UUID (không FK từ `:140`) — nạn nhân/đối tượng |
| `actor_username` | TEXT |
| `action` | TEXT — **free-form, không có enum/registry** |
| `effective_roles` | JSONB (chỉ có nghĩa với Admin) |
| `effective_permission` | TEXT |
| `entity_type`, `entity_id` | TEXT |
| `change_data` | JSONB before/after |
| `reason`, `request_id`, `request_summary` | TEXT |
| `metadata` | JSONB tự do |
| `ip_address` | TEXT |
| `success`, `error_message` | BOOLEAN, TEXT |
| `created_at` | TIMESTAMPTZ DEFAULT NOW() |

Chỉ mục: `(affected_player_id, created_at DESC)`, `(action)`, `(created_at)`, `(player_id, created_at DESC)` (`schema_social.go:143-159`).

### 2.2. Đường ghi

- **Admin mutation**: middleware `AdminMutationAudit(action, targetType, permission, destructive)` (`middleware/admin_audit.go:24`) tự gắn cho mọi route có `auditAction` trong `adminRouteSpecs()` (`server.go:695-696`). Middleware đọc body, redact key bí mật, chụp response, ghi `change_data.before/after` + metadata route/method/idempotency (`:77-97`).
- **Gameplay handler**: gọi trực tiếp `auditlog.LogContext` / `auditlog.Log` với `Entry` (`pkg/auditlog/auditlog.go:70`, `:119`). Ví dụ `gu.feed` (`player_feed.go:422`), `quest.complete` (`quests.go:952`), `achievement.claim` (`achievements.go:290`), `player.onboarding` (`player_auth_register.go:624`), `player.account_deleted_gdpr` (`player_auth_deletion.go:103`).
- **SQL trực tiếp**: worker `pet_hunger.go:62` tự `INSERT INTO audit_logs` (không qua helper).
- Helper dùng `SAVEPOINT auditlog_insert` khi chạy trong `*sql.Tx` để lỗi audit không abort toàn transaction (`auditlog.go:122-137`); lỗi ghi được đếm vào `AuditWriteFailures` (`auditlog.go:66-68`).
- Redaction chỉ dựa trên tên key: `password`, `token`, `cookie`, `otp`, `authorization`, `csrf`, `secret`, `cardnumber`, `cvv`... (`middleware/admin_audit.go:155-166`). **Không redact `email`**, dù `AdminUpdatePlayer` nhận `email` (`admin_player_update.go:23,124-140`) → email có thể nằm trong `change_data`.

### 2.3. Đường đọc

- Admin: `GET /api/admin/audit-logs` → `AdminGetAuditLogs` (`handlers/admin_data.go:659`), permission `audit.read` (`server.go:145`).
- Người chơi: `GET /api/player/audit-logs` → `GetMyAuditLogs` (`handlers/auditlog.go:89`), chỉ trả bản ghi có `player_id` hoặc `affected_player_id` trùng mình (`buildAuditFilters` `:38-51`).
- Filter dùng chung `buildAuditFilters` (`auditlog.go:38`): action, entity_type, player, success, search (ILIKE trên action/summary/entity_id/error); sắp xếp `created_at DESC, id DESC`; phân trang qua `parseAdminPageQuery` (`admin_query.go:23`) và đếm nhanh `fastCountTable` (`admin_query.go:57`).
- API docs: `docs/guides/API.md:35` (player), `:98` (admin inventory).

### 2.4. Vấn đề

- `action` là TEXT tự do, không registry. Catalog nhãn hiển thị là danh sách hard-code ở `AuditLogsAdminTab.tsx:20+`; danh sách này **đã lệch code**: có `player.login`/`player.logout` nhưng backend **không ghi** sự kiện đăng nhập thành công/thất bại thường (`player_auth_login.go` chỉ audit `security.multi_login_blocked:180`), và `LogoutPlayer` (`:253-258`) không audit.
- **Không có retention/archive**: không tìm thấy `DELETE FROM audit_logs` hay job cleanup. `audit_logs` tăng vô hạn, trong khi chính sách dự thảo ghi "tối thiểu 12 tháng" (`docs/wayfinder/workmaps/vietnam-legal-compliance/prototypes/02_privacy_policy_draft.md:91`).
- Audit log là **log hành động**, không phải log phiên/hoạt động: không có `session_id`, không có thời lượng phiên, không có `login`/`logout` mặc định.

## 3. Phân tích retention: có D1/D7, DAU, session không?

**Không có.** Không tìm thấy bảng/truy vấn nào cho retention, DAU, session, cohort (`grep "retention|DAU|daily_active|COUNT(DISTINCT"` chỉ ra vài chỗ không liên quan).

### 3.1. Dữ liệu thời gian hiện có (chỉ trạng thái mới nhất)

- `players.created_at` (`schema_players.go:59`) — mốc đăng ký, có index `(created_at DESC, id DESC)` (`:287-288`). Dùng được làm cohort.
- `players.last_activity` (`schema_players.go:86`) — được batch update bởi `last_activity_batcher.go:125` từ heartbeat/SSE; index `(last_activity)` (`:256-257`).
- `players.last_login_time`, `last_login_ip`, `last_login_fingerprint` (`schema_players.go:92-94`), cập nhật khi login (`player_auth_login.go:219`). Chỉ giữ **lần cuối**, không có lịch sử.
- `players.last_mana_update`, `active_session_id`.

### 3.2. Các bảng "gần giống" nhưng bị xoá theo ngày

- `player_daily_mission_rank_snapshots` (`schema_daily_missions.go:42-51`): worker ghi **một dòng/player/ngày** cho toàn bộ `players` (`worker/daily_missions.go:51-55`) — nếu giữ lại sẽ là DAU hoàn hảo.
- Nhưng `cleanExpiredDailyMissionData` xoá mọi `day_key < hôm nay` (`worker/daily_missions.go:71-76`), và `player_daily_mission_events` (`schema_daily_missions.go:29-38`) cũng bị xoá batch (`:78-108`). Hiện chỉ còn dữ liệu hôm nay.
- `player_daily_missions` cũng chỉ giữ hôm nay (`daily_missions.go:83-101`).

### 3.3. Các tín hiệu "online" thay thế

- `GET /api/admin/players/online?minutes=5` → `AdminListOnlinePlayers` (`handlers/admin_monsters.go:29-67`): lọc `last_activity` trong N phút, tối đa 100 dòng.
- Leaderboard coi online nếu `last_activity` hoặc `last_mana_update` trong 5 phút (`handlers/leaderboard.go:196`).
- Đây là **snapshot hiện tại**, không phải DAU lịch sử.

### 3.4. Hệ quả cho D1/D7

- **Không thể** tính D1/D7 chuẩn từ dữ liệu hiện tại: thiếu bảng "player X hoạt động ngày Y".
- Xấp xỉ duy nhất từ `players`: cohort `created_at`, và "còn hoạt động tại/ sau ngày N" nếu `last_login_time` (hoặc `last_activity`) ≥ `created_at + N ngày`. Đây là **survival/activation proxy**, không phân biệt được D1 với D7 (người quay lại ngày 30 vẫn thoả điều kiện D7), và không đo được người chơi đã churn rồi quay lại.
- Xấp xỉ từ `audit_logs`: `SELECT DISTINCT player_id, created_at::date` lọc theo action để dựng lịch sử hoạt động; nhưng chỉ phủ các action có audit (cho ăn, nhiệm vụ, chiến đấu, giao dịch, tông môn...) → **thiên lệch**, không tính được tỷ lệ trên toàn cohort.
- `gu_history_logs` (`schema_gu_history.go:5-20`) là log sự kiện Cổ trùng theo instance, cũng không phải log hoạt động người chơi.

## 4. Admin panel: thêm màn hình/báo cáo mới theo pattern nào?

### 4.1. Backend

1. **Khai báo permission** trong `authz.BuiltinRoles()` (`backend/internal/authz/roles.go:29-57`). Thêm vào `readOnly` (`:16-26`) nếu muốn role `observer` đọc được; các role khác (`game_admin`, `support_admin`...) phải thêm permission tường minh vào danh sách của chúng. `super_admin` dùng `admin.*` nên không cần sửa.
2. **Viết handler** trong `handlers/`:
   - `if _, ok := requireAdmin(c); !ok { return }` (`handlers/premium.go:935`).
   - Phân trang bằng `parseAdminPageQuery(c, defaultSize, allowedSort, defaultSort)` (`admin_query.go:23`), đếm bằng `fastCountTable` (`:57`).
   - Trả `gin.H{"data": ..., "total": ..., "page": ..., "page_size": ...}`.
   - Mẫu báo cáo dạng event list: `AdminListApertureTribulations` (`admin_aperture_tribulations.go:13-62`), trả JSONB + `COUNT(*)` + `LIMIT/OFFSET`.
3. **Đăng ký route** trong `adminRouteSpecs()` (`server.go:49-...`) với struct `adminRouteSpec` (`:33-45`):
   - GET báo cáo: `{http.MethodGet, "/reports/x", "reports.read", handlers.AdminX, "", "", false, "", false, false, false}`.
   - Nếu là mutation: điền `auditAction`, `auditTargetType`, `reasonRequired`, `destructive`, `idempotencyKeyRequired` — middleware audit/permission/re-auth tự gắn trong vòng lặp `:693-715`.
   - Route dưới `/api/admin` tự có `AuthRequired` + rate limit (`:691-692`).
4. **Nếu là dữ liệu CSV mới**: thêm `dataset(...)` vào `Datasets()` (`backend/internal/db/datasets.go:101-...`). `AvailableTables()` (`db.go:3647`) và `AdminListTables` (`admin_data.go:493`) tự trả về; UI "Dữ liệu" tự hiện. Dataset cần `label`, `csv_file`, import/export/preflight, cache invalidation, registry reload.
5. **Nếu là báo cáo runtime**: thêm bảng riêng + handler như trên; không cần CSV.

### 4.2. Frontend

1. Thêm key vào `ADMIN_MODULE_KEYS` và một item vào `ADMIN_NAVIGATION` (`frontend/src/components/admin/navigation.ts:20`, `:33-52`) với `label`, `icon`, `route`, `permission`, `group`, `order`.
2. Tạo component tab trong `frontend/src/components/admin/modules/`; dùng `authFetch` + `useAdminUrlState` + `AdminPageHeader`/`AdminServerPagination` như `MonitoringAdminTab.tsx` (auto-refresh 10 giây ở `:56-63`) hoặc `AuditLogsAdminTab.tsx`.
3. Import và render trong `AdminView.tsx` theo `section === "<key>"` (`:4262-4266`).
4. Route `/admin/<module>` tự hoạt động qua `frontend/src/app/admin/[module]/page.tsx`, có sẵn kiểm tra `findAdminModule` + `canAccessAdmin` (403 nếu thiếu quyền).
5. Nếu cần thao tác ghi: khai báo action trong `frontend/src/components/admin/actions.ts` (`canPerformAdminAction`) và dùng `AdminConfirmDialog` / `AdminDangerDialog`; backend middleware lo audit/reason/re-auth.

## 5. Quyền riêng tư theo Nghị định 13/2023

### 5.1. Đã có

- **Consent lưu vết**: `accepted_terms_version`, `accepted_privacy_version`, `terms_accepted_at`, `terms_accepted_ip` (`schema_players.go:111-114`, compatibility DDL `:121-128`). Đăng ký ghi `CurrentTermsVersion`/`CurrentPrivacyVersion` = `"2024.1"` (`player_auth_register.go:79-80`, insert `:346-352`).
- **Re-consent**: `ReconsentTerms` cập nhật version + IP (`player_auth_deletion.go:127-148`).
- **Quyền xoá**: `RequestAccountDeletion` (`player_auth_deletion.go:22-121`) soft-delete + vô danh hoá email `deleted_<uuid>@guworld.local`, IP `0.0.0.0`, xoá password/fingerprint/session, ghi audit `player.account_deleted_gdpr`.
- **Minh bạch với người chơi**: player xem được audit log của chính mình (`GET /player/audit-logs`).
- **Tối thiểu hoá dữ liệu telemetry**: client metrics chỉ giữ bản mới nhất/player, bounded 512, không persist; request traces bounded 500.

### 5.2. Khoảng trống

- **Audit log lưu IP vô thời hạn**. `audit_logs.ip_address` (`schema_social.go:126`) không bị vô danh hoá khi xoá tài khoản (update chỉ chạm `players`, `player_auth_deletion.go:82-95`). Vì xoá là soft-delete, FK `player_id` không set NULL, nên log vẫn gắn với người chơi đã yêu cầu xoá.
- **Không có retention**: không job nào xoá `audit_logs`; trái với cam kết "tối thiểu 12 tháng" (draft `02_privacy_policy_draft.md:91`) — cam kết này cần cả **thời hạn tối đa** và job thực thi.
- **PII trong `change_data`**: redaction bỏ sót `email` (mục 2.2), dù admin update player nhận email.
- **Không có consent riêng cho telemetry/phân tích**: consent hiện là một checkbox ToS + Privacy chung (`CurrentPrivacyVersion`); nếu thêm event gameplay cần nêu trong chính sách, không cần consent riêng nhưng phải công bố mục đích + thời hạn.
- **Chính sách công khai chưa nêu thời hạn lưu**: `LegalModal.tsx:172-205` chỉ nói dữ liệu cơ bản/mục đích/quyền xoá, không có mục retention hay telemetry.

## 6. Tái dùng được gì để đo D1/D7 và thiếu gì

### 6.1. Tái dùng được

| Thành phần | Dùng cho |
|---|---|
| `players.created_at` + index `(created_at DESC, id DESC)` | Chốt cohort đăng ký theo ngày/tuần |
| `players.last_login_time`, `last_activity` | Xấp xỉ "còn sống" hiện tại, lọc online 5 phút |
| `audit_logs` (bảng + 4 index + `buildAuditFilters` + endpoint Admin/player) | Nơi ghi event gameplay nếu chấp nhận log chung; truy vấn funnel theo `action`, `player_id`, `created_at` |
| `pkg/auditlog.LogContext` (savepoint, trace ID, redaction) | Ghi event an toàn trong transaction |
| Pattern `day_key DATE` + timezone `Asia/Ho_Chi_Minh` (`worker/daily_missions.go:12-17`) | Chuẩn hoá "ngày" cho báo cáo retention |
| `internal/worker/runner.go` (`RunEvery`/`SafeRun`) | Job tổng hợp/cleanup định kỳ |
| `parseAdminPageQuery`, `fastCountTable`, `adminRouteSpecs`, `authz` roles | Dựng endpoint báo cáo mới nhanh, đúng chuẩn |
| `MonitoringAdminTab` pattern (poll 10s, card/table) | Dashboard realtime cho sự kiện cơ duyên |
| `last_activity_batcher.go` | Ghi nhận hoạt động theo lô, tránh UPDATE mỗi request |

### 6.2. Thiếu (phải bổ sung để đo D1/D7 thật)

1. **Bảng hoạt động theo ngày** (khuyến nghị): `player_activity_daily(player_id UUID, day_key DATE, first_seen_at, last_seen_at, source TEXT, PRIMARY KEY(player_id, day_key))`. Ghi 1 lần/ngày từ login/heartbeat bằng upsert; index `(day_key)` để đếm DAU; giữ 90–180 ngày rồi cleanup bằng worker. Đây là điều kiện **bắt buộc** cho D1/D7.
2. **Event log gameplay** (cho funnel cơ duyên): bảng `game_events(id, player_id, event_name, day_key, rank, region, encounter_type, metadata JSONB, created_at)` hoặc tái dùng `audit_logs` với quy ước `action = "encounter.*"` + `metadata` có schema. Nếu tái dùng audit, phải chấp nhận: quyền `audit.read`, nhiễu với log bảo mật, không có `event_name` chuẩn.
3. **Đăng ký action/event có kiểu**: hiện `action` free-form; cần danh sách hằng số (Go) + catalog FE để tránh lệch như `player.login`.
4. **Endpoint báo cáo**: chưa có API D1/D7/DAU/funnel; phải thêm handler + route spec + tab Admin theo mục 4.
5. **Job tổng hợp**: chưa có bảng snapshot cohort/retention; nếu muốn dashboard nhanh nên có job đêm ghi `retention_daily(cohort_day, day_n, retained, cohort_size)`.
6. **Chính sách retention + xoá PII trong audit**: cần job và cập nhật chính sách trước khi bật thêm event.

## 7. Điểm móc tối thiểu đề xuất cho Cơ Duyên (để ticket 10 chốt)

- Ghi `player_activity_daily` từ `player_auth_login.go` (login thành công) và `last_activity_batcher.go` (heartbeat) — không phụ thuộc audit.
- Ghi event cơ duyên tại các điểm đã có sẵn: spawn (worker), "thấy điềm báo" (feed/SSE), "tới nơi" (`exploration_move.go`/`resolveCellArrivalWithInstance`), claim/miss (handler cơ duyên), mở truyền thừa, hoàn thành. Dùng `auditlog.Entry` nếu chọn audit, hoặc bảng `game_events` nếu muốn tách.
- Báo cáo Admin: thêm module `encounters` (permission `encounters.read`) theo mục 4; tab hiển thị DAU, D1/D7 theo cohort, số spawn/ngày, tỉ lệ claim/miss, funnel truyền thừa.
- Tuân thủ: `player_id` là pseudonymous, không ghi IP/email/free-text vào event; retention event 90–180 ngày; bổ sung mục retention vào `LegalModal` + privacy policy trước khi phát hành.

## 8. Kết luận ngắn

Hạ tầng hiện tại đủ tốt để **vận hành** (request traces, client network metrics, audit log bảo mật) nhưng **không đủ để đo D1/D7**. Có thể tái dùng cohort `players.created_at`, audit log và các pattern Admin/worker, nhưng bắt buộc phải thêm bảng hoạt động theo ngày và (tuỳ chọn) event log gameplay, kèm retention và cập nhật chính sách dữ liệu.
