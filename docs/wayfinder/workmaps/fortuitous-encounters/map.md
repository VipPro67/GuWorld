---
label: wayfinder:map
title: Cơ Duyên Kỳ Ngộ — Sự Kiện Có Lịch & Truyền Thừa Dài Hạn
created: 2026-12-08
---

# Cơ Duyên Kỳ Ngộ — Sự Kiện Có Lịch & Truyền Thừa Dài Hạn

## Destination

Bộ **đặc tả kỹ thuật & gameplay ready-to-implement** cho **lớp Cơ Duyên Kỳ Ngộ** phủ lên các hệ đã có: một **cadence layer** có lịch (khung giờ cố định theo `Asia/Ho_Chi_Minh`, spawn ngẫu nhiên trong khung, server-authoritative, seed theo ngày, pity) điều phối **4 nguồn cơ duyên hiện hữu** — dã cổ/linh vật (`WildGu` cell), bí cảnh/mộng cảnh (`SPATIAL_REALM` + `DreamRealm`), truyền thừa (`INHERITANCE_ALTAR`), kỳ nhân (roaming merchant/variant NPC) — cộng **tầng manh mối dài hạn** mở rộng Đài Truyền Thừa thành chuỗi nhiều tuần; khoác lớp **Thiên Ý** làm lý do trong truyện; UI tổng hợp trong panel nhỏ, PvE-first, data-driven qua CSV mới. Đích thành công: lấp khoảng trống mục tiêu mid-game và cải thiện **D1/D7 retention**. **Không xây lại** hệ bí cảnh/đài truyền thừa/roaming merchant/dream realm đang có.

## Notes

- **Domain**: exploration & arrival (`handlers/exploration_*`), DreamRealm (`backend/data/DreamRealm.csv`, `handlers/dream_realm.go`), instance/bí cảnh (`handlers/instance.go`), roaming merchant, world feed (`world_change_events.go`), quests (`backend/data/Quest.csv`, `handlers/quests.go`), daily missions, tribulation (để tránh trùng), notifications, worker/scheduler (`internal/worker/runner.go`).
- **Đã có sẵn (không xây lại)**:
  - Dã cổ hoang dã: ô `WildGu` + "Cơ duyên!" khi bước vào (`exploration_move.go:484-529`), sinh ô deterministic theo `(zone,x,y)`.
  - Bí cảnh/mộng cảnh: `instance_templates` scope `SHARED/PARTY/SOLO` + `shared_spatial_instances` + expiry worker (`spatial_realms.go`, `schema_world.go:261,314`); `DreamRealm.csv` (47 dòng, khảo nghiệm 50 bước).
  - Truyền thừa: ô `INHERITANCE_ALTAR` + metadata `altar_name/path/tier/guardian/req/rewards/legacy_text`, `player_inheritance_claims` (MORTAL/IMMORTAL, unique cho IMMORTAL), route `GET /spatial-realms/altar-info` + `POST /spatial-realms/claim-altar`; UI `InheritanceAltarModal.tsx`, `SpatialRealmsModal.tsx`, `DreamRealmView.tsx`.
  - Kỳ nhân: `roaming_merchant.go` — worker ticker 2 phút, advisory lock, bias vùng đang chơi, thông báo chat vùng.
  - Feed: `worldfeed` → `world:change` + `player:<id>` events.
  - Đã seed sẵn 5 bí cảnh + 7 đài truyền thừa (`db.go:seedStarterSpatialRealm`).
- **Cảnh báo trùng tên**: Lobby đã có mục **"Bí Cảnh & Cơ Duyên"** (`frontend/src/lib/lobby-menu.ts:33`) gồm mộng cảnh/bí cảnh/truyền thừa. Lớp mới cần tên riêng để không trùng nhãn UI — đề xuất **"Thiên Ý Kỳ Ngộ"** (nhấn vào lớp điều phối/điềm báo), chốt ở ticket domain model.
- **Skills to consult**: `grilling`, `domain-modeling`, `research`, `prototype`, `codebase-design`, `architecture-planning`.
- **Standing preferences (đã chốt khi lập bản đồ)**:
  - **2 tầng, phủ lên hệ đã có**: Kỳ Ngộ ngắn hạn (hook ngày/tuần) + Truyền Thừa hiếm (mục tiêu nhiều tuần) — không xây lại bí cảnh/đài truyền thừa/merchant/dream realm.
  - **4 loại lõi**: dã cổ/linh vật, bí cảnh/mộng cảnh, truyền thừa, kỳ nhân. Không gồm "tai họa cũng là cơ hội" (trùng Tai Kiếp) và thương đoàn lưu động (đã có roaming merchant).
  - **Nhịp**: khung giờ cố định theo `Asia/Ho_Chi_Minh`, spawn ngẫu nhiên trong khung, server-authoritative, seed theo ngày để test deterministic, có pity chống trượt liên tiếp.
  - **Tranh đoạt**: PvE-first; cơ duyên thường là instance riêng cho người phát hiện; chỉ Truyền Thừa hiếm là điểm hẹn chung, tranh bằng PvE (boss/giải đố) trước, PvP không bắt buộc.
  - **UI**: chèn vào hệ thống hiện có + 1 panel nhỏ; không thêm màn hình lobby lớn.
  - **Dữ liệu**: cho phép 1 CSV mới + text ngắn viết tay, theo chuẩn data-driven của repo.
  - **Lore**: mở rộng nhất quán — tên/khái niệm mới phải map được vào motif nguyên tác và ghi rõ là hư cấu mở rộng.
  - **Deliverable**: dừng ở spec ready-to-implement; không viết code sản phẩm trong phạm vi bản đồ này.
  - **Telemetry**: spec phải có event schema + tiêu chí D1/D7.

## Decisions so far

<!-- Index: mỗi ticket đã đóng một dòng, tóm tắt ngắn + link tới ticket giữ chi tiết -->

- [[Research] Kiểm toán điểm móc cơ duyên hiện có](./tickets/01-audit-encounter-hooks.md): Chưa có hệ kỳ ngộ riêng; tái dùng ô thủ tục + ground-drop claim + instance/session engine + spatial-realm scope + world feed + roaming merchant ticker; phải viết mới cadence, sở hữu/hiển thị per-player, claim ledger thường và di sản dài hạn.
- [[Research] Kiểm toán telemetry, audit log và Admin](./tickets/03-audit-telemetry-and-admin.md): Hạ tầng hiện chỉ có request/client metrics in-memory + audit log hành động; không có D1/D7/DAU/session — cần bảng hoạt động theo ngày + event log cơ duyên, tái dùng cohort `players.created_at`, auditlog helper, worker/Admin pattern, kèm retention và cập nhật NĐ13.
- [[Research] Kiểm toán scheduler, world feed và pipeline CSV/Admin](./tickets/02-audit-scheduler-and-data-pipeline.md): Dùng `worker.RunEvery` + bảng lịch DB idempotent (advisory xact lock theo `window_key` + unique key + update điều kiện); fan-out bằng `world:change` khi có scope và `player:<uuid>` cho thông báo cá nhân; CSV mới phải đăng ký ở `datasets.go` + `import_workflow.go` và chấp nhận reload theo instance.

## Not yet specified

- Các pillar đã khảo sát nhưng **không** nằm trong đích lần này: Danh Tiếng Chính–Ma, Thiên Ý Ứng Kiếp (chủ động), Thọ Nguyên Kinh Tế, Ngũ Vực Đại Chiến theo mùa, Nhân Tổ Truyện codex, Phân Thân, Vĩnh Sinh/Đạo Vực endgame.
- Cân bằng thưởng chi tiết theo rank/kinh tế (để sau khi chốt domain model + cadence).
- Nội dung text cụ thể của từng cơ duyên (sẽ nằm trong CSV + spec, chưa viết ở bản đồ).
- Có nên mở rộng sang "tai họa cũng là cơ hội" ở giai đoạn sau.
- Tương tác sâu với Bảng Ủy Thác / nhiệm vụ Môn phái (chỉ làm nếu spec cho thấy cần).

## Out of scope

- Triển khai code sản phẩm (backend/frontend) trong phạm vi bản đồ Wayfinder này.
- Xây lại hoặc thay thế hệ Bí Cảnh, Đài Truyền Thừa, DreamRealm, roaming merchant hay engine instance hiện có — chỉ mở rộng/phủ lớp lên trên.
- Cơ duyên PvP bắt buộc hoặc tranh đoạt toàn bộ.
- "Tai họa cũng là cơ hội" (trùng hệ Tai Kiếp) và thương đoàn lưu động (đã có roaming merchant).
- Màn hình lobby riêng / hệ thống UI lớn cho Cơ Duyên.
- Các pillar không chọn ở trên — nếu làm sau thì mở bản đồ mới, không nối vào bản đồ này.
