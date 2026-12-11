---
label: wayfinder:research
status: closed
assignee: opencode
blocks:
  - ./10-telemetry-success-criteria.md
blocked_by: []
---

# [Research] Kiểm toán telemetry, audit log và công cụ Admin

## Question

Cần biết cách đo **D1/D7 retention** và vận hành sự kiện cơ duyên bằng hạ tầng hiện có:

1. **Metrics/telemetry**: `handlers/admin_metrics.go`, `monitor.go`, `client_metrics.go` — đang thu thập gì, lưu ở đâu, có event schema không?
2. **Audit log**: `handlers/auditlog.go`, `schema_social.go` / bảng audit — ghi sự kiện người chơi thế nào, truy vấn ra sao?
3. **Phân tích retention**: có bảng/truy vấn nào tính D1/D7, DAU, session không? Hay chỉ có leaderboard/online count?
4. **Admin panel**: `admin_data.go`, `admin_metrics.go`, `admin_query.go` — thêm màn hình/ báo cáo mới cho một hệ thống mới theo pattern nào?
5. **Quyền riêng tư**: dữ liệu telemetry hiện có tuân thủ Nghị định 13/2023 thế nào (ẩn danh, thời gian lưu)?

Trả lời kèm file + bảng + route. Nêu rõ **tái dùng được gì** để đo D1/D7 và **thiếu gì**.

## Resolution

Đã kiểm toán `admin_metrics.go`, `monitor.go`, `client_metrics.go`, `auditlog.go`, `admin_data.go`, `admin_query.go`, `internal/monitor/*`, `pkg/auditlog`, `middleware/admin_audit.go`, schema liên quan và Admin UI. Chi tiết: [research/03-telemetry-and-admin.md](../research/03-telemetry-and-admin.md).

**Kết luận chính**

1. **Telemetry hiện tại là vận hành, không phải phân tích sản phẩm.** `handlers/admin_metrics.go` chỉ có helper dịch field + `GetBatchMetrics`; metrics thật nằm ở `monitor` (ring 500 trace, 2000 latency sample, process-local, reset khi restart — `monitor/monitor.go:23-30`, `:745`). `client_metrics.go` là telemetry hiệu năng Phaser (512 player, 8 window), không có gameplay event. Không có Prometheus/OTel.
2. **Audit log là event log gần nhất nhưng không đủ.** `audit_logs` (`schema_social.go:110-160`) có `player_id`, `action`, `metadata`, `created_at` và 4 index; ghi qua `AdminMutationAudit` (`middleware/admin_audit.go:24`) và `auditlog.LogContext` (`pkg/auditlog/auditlog.go:70`). Tuy nhiên `action` free-form, catalog FE đã lệch code (`player.login`/`player.logout` không được ghi), không có retention, và redaction bỏ sót `email`.
3. **Không có D1/D7/DAU/session.** Không có bảng hoạt động theo ngày. `player_daily_mission_rank_snapshots` có dữ liệu 1 dòng/player/ngày nhưng bị xoá `< hôm nay` (`worker/daily_missions.go:71-76`); `players` chỉ giữ mốc cuối (`schema_players.go:59,86,92-94`). Online count chỉ là `last_activity` trong 5 phút (`admin_monsters.go:29-67`, `leaderboard.go:196`).
4. **Admin pattern để thêm báo cáo:** permission trong `authz/roles.go:29-57` → handler dùng `requireAdmin` (`premium.go:935`) + `parseAdminPageQuery` (`admin_query.go:23`) + `fastCountTable` (`:57`) → route spec trong `adminRouteSpecs()` (`server.go:49`) → FE thêm key/nav trong `navigation.ts:20,33` + render ở `AdminView.tsx:4262` (route `/admin/[module]` tự gate quyền). Dataset CSV mới chỉ cần thêm vào `db.Datasets()` (`datasets.go:101`).
5. **NĐ 13/2023:** consent + reconsent + quyền xoá đã có (`schema_players.go:111-128`, `player_auth_deletion.go:22-148`), nhưng audit log giữ IP vô thời hạn, không bị vô danh hoá khi xoá tài khoản, không có job retention, và chính sách công khai chưa nêu thời hạn lưu.

**Tái dùng được:** cohort `players.created_at`; `audit_logs` + helper `LogContext`; pattern `day_key` + timezone `Asia/Ho_Chi_Minh` (`worker/daily_missions.go:12-17`); `worker.RunEvery`; `parseAdminPageQuery`/`adminRouteSpecs`; polling 10s của `MonitoringAdminTab`.

**Còn thiếu (đầu vào cho ticket 10):** (1) bảng `player_activity_daily(player_id, day_key, first_seen_at, last_seen_at, source)` ghi từ login/heartbeat, giữ 90–180 ngày; (2) bảng hoặc quy ước `audit_logs` cho event cơ duyên (`encounter.spawn/seen/claim/miss/inheritance_*`) kèm catalog action có kiểu; (3) endpoint + tab Admin DAU/D1/D7/funnel; (4) job retention + vô danh hoá IP trong audit; (5) công bố mục đích/thời hạn telemetry trong `LegalModal` và privacy policy.
