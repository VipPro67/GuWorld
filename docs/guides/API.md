# Backend API

Base path: `/api`. Route được đăng ký trong `backend/internal/server/server.go`; handler/domain validation có thể bổ sung điều kiện ngoài các ghi chú dưới đây. Đây là bản đồ route theo nhóm, không thay thế contract payload của handler.

## Xác thực chung

- Route public không yêu cầu session trừ khi ghi chú riêng.
- Các nhóm gameplay thường yêu cầu `AuthRequired` và `RequireOnboarded`; nhóm `/player` cũng áp rate limit theo player.
- Admin yêu cầu session và permission cụ thể cho từng route. Một số mutation yêu cầu lý do, xác nhận, password re-auth hoặc idempotency key.
- Session dùng cookie/JWT theo cấu hình backend. Frontend gọi qua `authFetch` để áp dụng chính sách hết hạn tập trung.

## Health, dictionary và auth

| Method | Path | Truy cập |
| --- | --- | --- |
| GET | `/health` | Public; phiên bản build/protocol và uptime |
| GET | `/dictionary`, `/dictionary/{gus,items,monsters,constitutions,races,statuses,loot-tables,regions,monster-spawns,region-loot}` | Public; rate limited |
| GET | `/recipes` | Public |
| GET | `/gus/:instance_id/history` | Public; rate limited |
| GET | `/auth/config` | Public |
| POST | `/auth/send-otp`, `/auth/register`, `/auth/login` | Public; rate limited. `/auth/register` yêu cầu `agree_terms: true` để ghi nhận sự đồng thuận pháp lý (phiên bản Điều khoản & Bảo mật, thời gian, IP); `/auth/login` kiểm tra và chặn tài khoản đã xóa bằng `403 Forbidden` |
| POST | `/auth/logout` | Public |
| POST | `/auth/delete-account` | Authenticated; yêu cầu xóa tài khoản và dữ liệu cá nhân theo NĐ 13/2023/NĐ-CP (soft-delete, vô danh hóa email thành `deleted_<uuid>@guworld.local`, xóa IP, ghi audit log) |
| POST | `/auth/reconsent-terms` | Authenticated; cập nhật phiên bản điều khoản và chính sách bảo mật đã đồng thuận |
| GET | `/auth/google/login`, `/auth/google/callback` | Public; OAuth cấu hình tùy chọn |
| GET | `/auth/me` | Authenticated |
| POST | `/auth/claim-tab` | Authenticated; claim gameplay tab |

## Player, ví và thanh toán

`/player` yêu cầu đăng nhập và onboarding. Các route:

- GET `/player/respawn-choice`, `/player/status/:id`, `/player/inventory/gus`, `/player/stats`, `/player/passive-stats`, `/player/profile/:username`, `/player/referrals`, `/player/combat-settings`, `/player/audit-logs`, `/player/notifications`, `/player/notifications/unread-count`, `/player/beast-betting/current`, `/player/beast-betting/history`.

`GET /player/audit-logs` chỉ trả các bản ghi có `player_id` hoặc `affected_player_id` trùng với player đã xác thực; hỗ trợ lọc action/entity/success/search và phân trang theo thời gian giảm dần với ID làm khóa phụ ổn định.
- POST `/player/respawn-choice`, `/player/use-item`, `/player/use-items`, `/player/recharge`, `/player/clear-stress`, `/player/referrals/claim`, `/player/referrals/bind`, `/player/avatar`, `/player/redeem-gift-code`, `/player/complete-tutorial`, `/player/complete-onboarding`, `/player/notifications/read`, `/player/notifications/read-all`, `/player/beast-betting/bet`.
- `POST /player/redeem-gift-code` trả `409 Conflict` nếu phần thưởng là Tiên Cổ đã tồn tại trong thiên hạ; giao dịch đổi mã không được ghi nhận trong trường hợp này.
- PUT `/player/profile/settings`, `/player/combat-settings` (chuẩn hóa `gu_priorities` và `killer_move_priorities`: bỏ trùng, đánh lại `priority` `1..N`, kiểm tra `use_condition` thuộc `""`/`always`/`hp_below`/`mana_above`/`enemy_hp_below` và `condition_value` trong `0..100`).

Snapshot player trả `map_instance_id` cùng `current_region`, `x`, `y` để frontend phân biệt người đang ở Tiên Khiếu của mình với khách trong một instance khác. Status object có thể kèm `source`, `source_id`, `effect_id`, `context` và `stack_policy`; các trường provenance tùy chọn phân biệt instance cùng status ID và không bắt buộc với status legacy.
- GET `/wallet`; thanh toán dùng GET `/topup/packages`, POST `/topup/orders`, GET `/topup/orders/:orderCode`, POST `/webhooks/payos`.
- GET `/shop/packages` trả gói premium; POST mua gói nằm tại `/shop/buy-package`.

## Gameplay: cultivation, inventory và combat

| Prefix | Route chính |
| --- | --- |
| `/cultivate` | POST `/break-wall`, `/use-relic-gu`; GET `/ascension/session`; POST `/ascension/shatter`, `/ascension/temper`, `/ascension/calamity/engage`, `/ascension/calamity/engage/:instanceId`, `/ascension/release` |
| `/quest` | GET `/`; POST `/complete` |
| `/achievements` | GET `/`; POST `/claim`, `/select` |
| `/daily-missions` | GET `/`; POST `/claim` |
| `/inventory` | POST `/feed`, `/feed-group`, `/feed-all`, `/equip`, `/subjugate-gu`, `/nourish-gu`, `/repair-gu`, `/unequip-all`, `/status`, `/set-vital`, `/use-gu`, `/use-support`, `/drop`, `/drop-batch` |
| `/refine` | POST `/`, `/deduce`, `/conceive`; GET `/conceive/candidates`, `/preview`, `/sessions/active`, `/sessions/:id`; POST `/sessions`, `/sessions/:id/steps`, `/sessions/:id/abort`, `/sessions/:id/ack` |
| `/combat` | POST `/start`, `/session/start`, `/session/:id/command`, `/flee/:id`, `/capture`, `/practice`, `/practice/exit`; GET `/session`, `/session/:id`, `/history`, `/history/:id` |
| `/killer-moves` | GET `/options`, `/`; POST `/preview`, `/`, `/:id/equip`, `/:id/use`, `/:id/repair`; DELETE `/:id`. Preview trả về `power_budget`, `power_cost`, `op_count`, `op_cap`, `min_rank_required`, `violations[]` và áp dụng Hard Reject nếu vượt trần (bản ghi `balance_version < 3` được giữ nguyên). |
| `/gu-houses` | GET `/`; POST `/preview`, `/`, `/:id/equip`, `/:id/use`, `/:id/repair`. Preview/tạo trả về `power_budget`, `power_cost`, `op_count`, `op_cap`, `min_rank_required`, `violations[]` kèm `max_house_hp`/`house_defense` riêng. |
| `/pets` | GET `/`; POST `/feed`, `/formation`, `/sleep`, `/release`, `/merge` |
| `/actors` | GET `/`, `/:id`; chỉ đọc roster actor của player hiện tại |

Combat được xử lý theo lượt. `/combat/start` chạy tự động ngoại trừ PvP thật; `/combat/session/*` dành cho session command có revision. Với PvP thật, mỗi bên gửi loadout tới `POST /combat/session/prepare` để khóa đội hình; khi cả hai khóa, frontend tự gọi `POST /combat/session/start` từ phía người khởi chiến. Sau 45 giây chuẩn bị, server tự mô phỏng trận nếu session chưa được mở. `POST /combat/session/start` có thể trả session `complete` ngay nếu hiệu ứng lúc bắt đầu trận đã kết thúc encounter; client hiển thị báo cáo kết quả mà không chờ command. `GET /combat/session` và `GET /combat/session/:id` cũng settle và đóng phiên cũ nếu replay đã có `BATTLE_END` nhưng không còn actor chờ. `/combat/retreat/:id` cho phép hủy PvP ở bước chuẩn bị: PvP ảo thoát ngay, PvP thật lần gọi đầu ghi đề nghị và chỉ lần gọi từ đối phương mới hủy trạng thái của cả hai; phản hồi đề nghị có `retreat_pending: true` và `active_combat` mới. PvE do quái tấn công bị từ chối ở bước này; sau khi session hoạt động, bỏ chạy phải gửi như command trong lượt qua `/combat/flee/:id`. Combatant trong session có `grid_x` và `grid_y` (tọa độ 1–5); lệnh chọn mục tiêu vẫn gửi `target_id` và lấy vị trí mục tiêu làm tâm vùng ảnh hưởng. `ROW`/`COL`/`CROSS` ảnh hưởng 3 ô; `ALL` ảnh hưởng vùng 3×3 gồm 9 ô. Snapshot combatant có thể kèm `race` nếu nguồn actor có dữ liệu; các condition race chỉ khớp đúng race key, còn actor không có race thì condition đó fail-closed.
Damage breakdown có thể bổ sung `race_damage_bonus`/`race_damage_target` khi actor có modifier khớp race mục tiêu, và `race_resistance`/`race_resist_attacker` khi target có modifier khớp race của actor. Các trường chỉ xuất hiện khi factor khác 0; chúng thuộc response breakdown combat, không đổi request payload.

## Thế giới, aperture và instance

| Prefix | Route chính |
| --- | --- |
| `/explore` | GET `/grid`, `/regions`, `/cells/rect`, `/travel`; POST `/move`, `/travel/preview`, `/travel`, `/travel/stop`, `/travel/resume`. Preview nhận `{region_id,x,y}` và trả đường vùng, khoảng cách, ETA, tốc độ cùng bước đầu; server tính lại từng bước khi chạy. Journey snapshot nằm ở `player_travel_journeys`; hành trình chạy từng bước server-side, dừng ở combat thủ công, có thể tiếp tục khi offline. `/travel` nhận cùng payload để bắt đầu/thay đích; điểm đích phải cùng Đại Vực/tầng và có tuyến vùng đi bộ. `/travel/stop` hủy bước chưa tới hạn; `/travel/resume` tiếp tục từ vị trí đã ghi. `/move` cũng dùng trong instance Bí Cảnh/Tiên Khiếu hiện tại. `/grid` trả toàn cảnh 20×20 cho chủ hoặc khiếu công cộng; khách của khiếu riêng nhận viewport theo tầm nhìn thường. Map công cộng trả ô sinh thái và `public_aperture_npcs`; dữ liệu được scope theo `map_instance_id`. |
| `/world` | GET `/maps`, `/map-objects`, `/monsters`, `/drops`; POST `/portal/transfer`, `/skyfall`, `/drops/:id/loot` |
| `/teleport` | GET `/templates`, `/effect-options`, `/mine`, `/directory`; POST `/preview`, `/build`, `/travel`, `/manage`, `/repair`, `/withdraw`, `/dismantle` |
| `/immortal-aperture` | GET aperture, nodes, points, world-points, workers, portal, guests, swarms, refinement queue, settlements, NPCs, events (`GET /events`); response aperture có `public_state` và `public_ruin_expires_at`. POST `/variant-humans/recruit` chiêu mộ dị nhân vào Thành Trì đã xây; POST `/variant-humans/feed` nạp lương thực từ túi đồ; POST `/variant-humans/relief` bật/tắt cứu trợ Tiên Nguyên; POST `/events/:event_id/resolve` xử lý nổi loạn (`PACIFY` / `SUPPRESS`); POST `/npcs/:npc_id/ascend` hộ pháp Thăng Tiên Rank 5.4 → Rank 6; POST `/npcs/:npc_id/defense` điều động thủ khiếu. Người trong roster được đọc `/points` của instance đang vào trong phạm vi nhìn thấy, POST `/points/:id/collect` thu hoạch trong phạm vi 6 ô. Khách ở khiếu vô chủ vào qua POST `/portals/:portalId/enter` không cần chủ cấp quyền/nhận notification và tự rời bằng POST `/leave`. Khi chủ thọ tận được xử lý, state khiếu được giữ, portal chuyển sang công cộng và player bị xóa trong transaction. GET `/absorption/:apertureId` xem reservation; POST `/absorption/:apertureId/start` bắt đầu hấp thụ, cần cấu hình phí/thời lượng server. POST `/guests/:guestId/evict` trục xuất khách, từ chối khi khách đang realtime combat và hủy ngay nghi thức di dời mỏ của khách. POST `/world-points/:id/transplant` khởi động/hoàn tất nghi thức di dời mỏ ngoài map vào Tiên Khiếu của người thao tác, có phí và thời gian theo cấp mỏ. Các route quản trị còn lại vẫn theo quyền chủ. |
| `/dao-marks` | GET `/`, `/dao-ngan` |
| `/tribulations` | GET `/active`; POST `/:eventId/engage`, `/:eventId/resolve`, `/:eventId/start`, `/:eventId/mitigate-hazard`, `/:eventId/capture-beast`, `/:eventId/claim-spoil`, `/:eventId/claim-all-spoils`, `/:eventId/finalize-aftermath` |
| `/instance` | GET `/active`, `/list`, `/spatial`, `/spatial/active`; POST `/enter`, `/action`, `/spatial/enter`, `/spatial/exit` |
| `/spatial-realms` | GET `/`, `/active`, `/altar-info`; POST `/enter`, `/exit`, `/claim-altar` |
| `/dream-realms` | GET `/`, `/active`; POST `/enter`, `/action`, `/exit` |
| `/veins` | POST `/:id/harvest` |
| `/scouting` | POST `/inspect`, `/divine`, `/divine-gu`, `/apply-mark`, `/sever-clues`, `/resonance-scan`; GET `/tracked-targets` |

`GET /api/world/map-objects` trả Môn Hộ theo quyền hiển thị: chủ, policy mở, cùng tổ đội/tông môn, hoặc điểm dò đạt điểm che giấu của chủ cộng `concealment_power`. Scorer dùng STAT và realm/Đạo, không có clue hay random roll; passive `INVESTIGATION` tăng điểm dò, `DISGUISE` tăng điểm che giấu. Khi dò thấy cổng ẩn, response chỉ lộ tọa độ và nhãn chung, không trả owner ID, aperture ID hay policy. `POST /api/immortal-aperture/portals/:portalId/enter` kiểm tra cùng vùng, cách tối đa 3 ô và trạng thái combat; dò thành công cho phép vào bất kể policy PARTY/SECT. Event `portal_spawn/update/despawn` chỉ yêu cầu client tải lại marker theo vùng, không gửi tọa độ hoặc ID Môn Hộ.

## Social, economy và thi đấu

- `/party`: POST `/create`, `/invite`, `/leave`, `/invitations/:id/respond`, `/formation`; GET `/status`, `/invitations`.
- `/chat`: mail private và chat Bảo Hoàng ở `/mail/*`, `/bao-hoang/*`.
- `/shop`: GET `/list`; POST `/buy`, `/sell`, `/sell-bulk`, `/exchange`, `/buy-package`; marketplace `/bao-hoang/listings`, `/buy`, `/bid`, `/cancel`, `/settle`, `/buyback/*`, `/trade-offers/*`.
- `/merchant`: GET `/`; POST `/quote`, `/sell`, `/buy`.
- `/trade`: POST `/initiate` (`receiver_username`, `source: "map"|"chat"`), `/accept/:id`, `/decline/:id`, `/cancel/:id`, `/offer/:id`, `/lock/:id`, `/unlock/:id`, `/confirm/:id`; GET `/active`. `map` yêu cầu cùng khu vực và cách tối đa 10 ô, không yêu cầu Gu giao liên lạc; `chat` yêu cầu cả hai người có Thông Thiên Cổ (`REMOTE_TRADE`) và Thần Niệm Cổ (`CHAT_PERCEIVE`). Client cũ không gửi `source` được xem là `chat`.
- `/sects`: đọc/join/leave/create, rank, donation, vault, missions, membership requests, territory, defense/attack, building và relocation. Danh sách đầy đủ ở router `server.go`.
- `/arena`: GET `/leaderboard`, `/shop`; POST `/challenge`, `/shop/buy`.
- `/infinite-tower`: GET `/state`, `/leaderboard`; POST `/challenge`, `/abandon`.
- `/death-arena`, `/martial-arena`: tournament, bracket, matches/log, history, rewards và claim reward.
- `/leaderboard/:category`, settings/visibility; `/gacha/pools`, `/gacha/open`, `/gacha/open10`; `/soul/refine`; feedback đọc public, submit/vote/comment cần auth.

## Admin

Effect catalog: GET `/admin/effect-catalog/metadata` trả vocabulary và `condition_value_types`; POST `/admin/effect-catalog/validate` kiểm tra Block v2 và context compatibility. Race conditions dùng chuỗi ở `ACTOR_RACE`/`TARGET_RACE`; trong runtime hỗ trợ, thiếu race ở context làm block không khớp. Preflight vẫn từ chối context không có evaluator cho trigger/operation đó.

Admin UI dùng `/admin/*`. Mọi route yêu cầu `AuthRequired`, `admin` rate limit và permission tương ứng. Route inventory là `adminRouteSpecs()` trong `server.go`; các nhóm bao gồm access/resources, monitor/traces, billing, combat history/rankings, player/inventory, aperture, Gu, sect, data import/export, cache, audit, regions/world maps/map cells/drops (`GET /admin/world-maps`, `/admin/regions*`, ...), mỏ tài nguyên thế giới và Nguyên Tuyền (`/admin/primeval-veins*`, `/admin/world-resource-points*`), shop, arena shop, monsters, pets, moderation và role management. `GET /admin/apertures` gồm cả khiếu vô chủ (trả kèm `is_placed`, `placed_region`, `region_name`, `placed_x`, `placed_y` để hiển thị vị trí/tọa độ môn hộ trên admin dashboard); `GET /admin/apertures/:id` trả chi tiết cùng tọa độ vị trí môn hộ, danh sách mỏ, tọa độ, sinh khí, trạng thái và stock để Admin xem. Các thao tác ghi được audit; mutation nguy hiểm có thể yêu cầu reason/confirmation/re-auth/idempotency.

Monitoring traces (`GET /admin/monitor/requests/traces`, `/traces/:id`) trả thêm `error_kind`, `error_chain`, `root_cause`, `stacktrace` và `worker_run_id` khi có. `error` chỉ mô tả lỗi thật; response body của request thành công không được gán vào trường này. Tìm kiếm trace cũng so khớp error/root cause. Worker trace dùng `worker_run_id` làm ID để ghép với log `background_worker_failed`.

Dataset API: GET `/admin/data/tables`; POST `/admin/data/import`, `/admin/data/import/commit`, `/admin/data/import/:table`, `/admin/data/import/:table/commit`, `/admin/data/export`, `/admin/data/export/:table`.
Mines & Resource Points API: GET/POST `/admin/primeval-veins`, POST `/admin/primeval-veins/spawn-random`, PUT/DELETE `/admin/primeval-veins/:id`; GET/POST `/admin/world-resource-points`, GET `/admin/world-resource-points/templates`, POST `/admin/world-resource-points/sweep`, PUT/DELETE `/admin/world-resource-points/:id`.
Sects & Gift Codes API: GET/POST `/admin/gift-codes`, PUT/DELETE `/admin/gift-codes/:id`; GET `/admin/sects` (hỗ trợ search và pagination `page`, `page_size`), GET/PUT/DELETE `/admin/sects/:id`.
Player Extensions API: GET/DELETE `/admin/players/:id/gu-houses[/:house_id]`, GET/DELETE `/admin/players/:id/killer-moves[/:move_id]`.
Region Loot API: GET/POST `/admin/region-loot-tables`, PUT/DELETE `/admin/region-loot-tables/:region_id/:loot_table_id/:monster_type`.
Feedback API: GET `/admin/feedback`, PUT `/admin/feedback/:id/status`, DELETE `/admin/feedback/:id`.
Marketplace API: GET `/admin/marketplace/auctions`, DELETE `/admin/marketplace/auctions/:id`, GET `/admin/marketplace/trades`.
Teleport API: GET/PUT `/admin/teleport-arrays[/:id]`.

## Realtime

- WebTransport: `CONNECT /api/wt`, xử lý ngoài Gin khi bật.
- WebSocket fallback: `/api/ws`, tùy `WS_FALLBACK_ENABLED`.
- `POST /api/realtime/metrics` nhận telemetry client có xác thực.
- UI stream phát `world:change` sau mutation. Event có `scope` gồm `region_id`, `world_map_id`, `map_instance_id` (nếu là instance), cùng `entity_type`, `action`, `x`, `y`, `epoch` và `revision`. `world_monster` lifecycle event kèm `data.actor` khi có actor snapshot để client patch marker; thay đổi khác có thể yêu cầu tải lại snapshot. Backend chỉ chuyển tiếp đến người chơi thuộc phạm vi đó.
- Snapshot `GET /api/explore/grid`, `GET /api/explore/cells/rect`, `GET /api/immortal-aperture/world-points` và `GET /api/world/monsters` trả `X-World-Revision`, `X-World-Epoch`, `X-World-Revision-Region`, `X-World-Revision-Map`, `X-World-Revision-Instance`, cùng `X-World-Start-Revision`/`X-World-Start-Epoch`. `GET /api/world/monsters` bổ sung `world_revisions_start` và `world_revisions`, là vector revision cho mọi region scope có thể xuất hiện trong snapshot; trả `503` nếu không thể chụp đủ vector. Client bỏ snapshot có sequence thay đổi trong lúc đọc, bỏ delta trùng/cũ và resync sau gap hoặc reconnect. Redis Pub/Sub không replay event đã lỡ.
- `GET /api/world/revisions` trả vector sequence nhẹ cho AOI hiện tại; client bản đồ gọi định kỳ để phát hiện cả event cuối bị mất, sau đó tải lại snapshot nếu cursor phía server tiến lên.
- Vị trí người chơi tiếp tục phát riêng qua `world:pos` với fan-out tới người chơi lân cận ở cả vị trí cũ và mới khi cần; payload mang `world_map_id`/`map_instance_id`, client map subscribe và cập nhật marker ngay. Snapshot `GET /api/explore/grid` trả hai scope này để client chỉ áp delta đúng map/instance. Combat simulation vẫn dùng HTTP combat session API.

Rate limits, role requirements và payload validation có thể thay đổi theo middleware/handler; kiểm tra source trước khi xây client contract mới.
