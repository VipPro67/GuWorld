# Báo cáo kiểm toán: Các điểm móc cơ duyên hiện có

Nguồn kiểm toán: `backend/internal/handlers/exploration_move.go`, `exploration_arrival.go`, `exploration_cells.go`, `exploration_views.go`, `exploration_grid.go`, `ground_drops.go`, `death_penalty.go`, `instance.go`, `dream_realm.go`, `spatial_realms.go`, `roaming_merchant.go`, `variant_npc_gameplay.go`, `world_change_events.go`, `world_events.go`, `player_events.go`, `zone_registry.go`, `backend/internal/worldfeed/event.go`, `backend/internal/cache/map_state.go`, `backend/internal/uihub/transport.go`, `backend/internal/db/schema_world.go`, `schema_player_items.go`, `backend/data/DreamRealm.csv`, `backend/data/Region.csv`, `backend/cmd/server/main.go`.

## 1. Cơ duyên ngẫu nhiên hiện có: wild Gu, ground drop, ambush

### 1.1 Wild Gu ("Cơ duyên!")

- **Dữ liệu quyết định spawn:** hoàn toàn thủ tục, không có row DB và không có lịch. `generateCellForZone` (`exploration_cells.go:310`) băm seed từ `GetCellSeed(x, y, zoneID)` (`exploration_cells.go:35`), rồi chọn loại ô theo `regions.pool_weights.cell_type_weights` (JSONB, `models.ZonePools.CellWeights`; mặc định `{"Monster":6,"Resource":4,"WildGu":1,"Empty":75}` khi trống, `exploration_cells.go:323-339`). Nội dung wild Gu lấy từ `wildGuPool` (`exploration_cells.go:111`): danh sách `pool_weights.wild_gus` khai báo trong `Region.csv`, hoặc suy ra từ `GuRegistry` theo dải rank của vùng; `maxWildGuRank = 5` chặn Tiên Cổ. Cùng `(zone,x,y)` luôn ra cùng kết quả.
- **Ai thấy:** mọi người chơi trong vùng. `GetCellsRect`/grid đọc batch trạng thái đã dọn từ Redis rồi lọc bỏ (`exploration_grid.go:183-220`, `filterClearedCells` ở `exploration_views.go:165`).
- **Tồn tại bao lâu:** vĩnh viễn cho tới khi bị dọn. Trạng thái "đã dọn" nằm ở Redis `map:cell:<region>:<x>:<y>` với TTL `clearedCellCooldown = 15 * time.Minute` (`exploration_cells.go:19`) hoặc `map_cells.respawn_seconds` nếu là ô DB-backed (`cache/map_state.go:46`, `exploration_move.go:513-516`).
- **Ai nhặt được:** người đầu tiên bước vào ô và còn chỗ túi. Nhánh `case "WildGu"` trong `resolveCellArrivalWithInstance` (`exploration_move.go:484-537`) kiểm `checkRegionAction(region,"gu_capture")` và `HasExplorationInventorySpace`, thêm Gu vào `player.GuInventory`, set cleared Redis, gọi `MarkPersistentCellCleared`, rồi phát `map_cell/wild_gu_captured`.
- **Không có ownership, không có hạn dùng riêng, không có hàng đợi.**

### 1.2 Ground drop

- **Dữ liệu quyết định spawn:** không theo lịch; chỉ sinh khi người chơi chết. `persistDeathDrop` chèn `map_ground_drops` trong `death_penalty.go:564`, mang `loot_data` JSONB của người thua.
- **Ai thấy:** người chơi đang đứng trong viewport. `ExecuteGetTileGroundDrops` (`ground_drops.go:79`) truy vấn `x BETWEEN ... AND y BETWEEN ... AND expires_at > NOW()` (`:106-123`); mặc định bán kính `MaxMapVisionRadius = 25` (`exploration_grid.go:22`), bỏ qua safe zone (`:148`), và chỉ cùng `map_instance_id` (`:215`).
- **Tồn tại bao lâu:** tới `expires_at` (`schema_world.go:364`), cộng cửa sổ bảo hộ `protected_until` (`:363`) chặn người không phải killer.
- **Ai nhặt được:** phải đứng đúng `region/x/y` (`ground_drops.go:248`), qua `protect` (`:253-262`), claim bằng `SELECT ... FOR UPDATE NOWAIT` (`:211-231`), xung đột trả `409 RESOURCE_BUSY`, rồi xoá row và phát `ground_drop/changed`.
- **Bẫy:** hết hạn là lazy — row chỉ bị xoá khi có người query/nhặt, không có sweeper riêng. `protected_until` chỉ là chốt claim, không ẩn drop khỏi người khác. `killer_id` là `ON DELETE SET NULL` (`schema_world.go:360`).

### 1.3 Ambush khi tới ô

`resolveArrivalAdjacentAmbush` (`exploration_arrival.go`) chỉ mở combat khi có mục tiêu kề; không sinh phần thưởng, không phải mô hình spawn. Chỉ tái dùng được như "trigger khi bước vào ô".

## 2. DreamRealm (Mộng Cảnh)

- **Cách vào:** `EnterDreamRealm` (`dream_realm.go:150`) bind `instance_id` rồi gọi `enterInstanceWithRequest(c, req, "DREAM_REALM")`.
- **Dữ liệu:** `instance_templates` type `DREAM_REALM`, seed từ `backend/data/DreamRealm.csv` bằng `seedDreamRealmsFromCSV` (`backend/internal/db/db.go:3119`); cột `id,name,type,required_rank,entry_item,description,rewards,map_data,cooldown_hours` (`schema_world.go:261-274`). Mỗi file row là một `path` (hỏa/thủy/...), `cooldown_hours = 24`, `entry_item = NONE`, `required_rank = 5`.
- **Có phải instance riêng không:** có, riêng từng người chơi. `player_instance_sessions` có unique partial index một `ACTIVE` trên mỗi `player_id` (`schema_player_items.go:501-518`). `map_data` là mảng 50 stage (`stage_index`, `description`, `options` với `next_stage`/`requirements`); `ActionInstance` (`instance.go:531`) chạy state machine theo `current_stage`.
- **Gating:** đang có session active → chặn (`instance.go:377-387`); trần ngày `MaxDailyInstanceEntries = 5` cho `DREAM_REALM`+`SECRET_REALM` (`instance.go:24`, `:417-436`); cooldown theo session gần nhất (`:438-457`); rank (`:460`); `SoulHP > 0` cho mộng cảnh (`:465`); tiêu `entry_item` (`:470`).
- **Phần thưởng:** `template.rewards` JSONB dạng `{"gu":{...},"materials":{...},"attainment":{"path","amount"},"primeval_stones":N}` (ví dụ `DreamRealm.csv` hàng hỏa đạo: 2 Gu, 2 material, `Fire Path` 4000, 5000 nguyên thạch). Cấp ở `nextStage == -1` (`instance.go:857-950`): material, nguyên thạch, `PathMasteries`/Đạo Ngân, đồng bộ Gu; sau đó set `COMPLETED`.
- **Ai thấy/ai nhận:** chỉ chủ phiên. Không broadcast world feed, không có mặt trên bản đồ thế giới.
- **Bẫy:** unique `ACTIVE` là **toàn cục theo player**, không theo loại nội dung — hệ thống mới dùng chung bảng sẽ khoá chéo với mộng cảnh/bí cảnh. Không có expiry tự động: session nằm `ACTIVE` tới khi thao tác hoặc `ExitDreamRealm` set `FAILED`.

## 3. Instance / bí cảnh và Đài Truyền Thừa

- **Template:** cùng `instance_templates`, thêm type `SPATIAL_REALM`/`SPATIAL_INHERITANCE` với `scope` (`SHARED`/`PARTY`/`SOLO`), `rules` JSONB, `spatial_region_id`, `duration_minutes` (`schema_world.go:261-283`). `RealmRules` (`spatial_realms.go:38`) gồm `PvPMode`, `MaxAllowedRank`, `DeathPenalty`, `EntryItem`, `Min/MaxMembers`...
- **Vòng đời instance:** `shared_spatial_instances` (`schema_world.go:314-342`) có `status ACTIVE/CLOSED`, `opened_at`, `expires_at`, `close_reason`, và unique partial index: một `SHARED` active mỗi `template_id`, một `PARTY` active mỗi `party_id`, một `SOLO` active mỗi `owner_id`. Thành viên ở `shared_spatial_instance_members` (toạ độ trả về, `exited_at`, unique một active mỗi player — `schema_player_items.go:521-537`).
- **Ai vào được:** `EnterSpatialRealm` (`spatial_realms.go:181`) yêu cầu không ở instance/session khác (`:225-237`), phải đứng đúng ô `ENTRY_PORTAL` của template (`:262-276`), đủ rank (`:284`), qua `rules.MaxAllowedRank` (`:288`), `checkRegionEntry` theo Gu trang bị (`:298`), tiêu entry item (`:313`). `ListSpatialRealms` (`:101`) cho thấy mọi template + instance đang mở.
- **Tồn tại bao lâu:** tới `expires_at`; worker `StartSpatialRealmExpiryWorker` (`:683`) quét mỗi 15s các instance quá hạn và đóng bằng `expireSpatialRealm`/`closeSpatialRealmTx`.
- **Ai claim:** Đài Truyền Thừa đọc từ `map_cells` type `INHERITANCE_ALTAR` trong **vùng hiện tại**. `GetInheritanceAltarInfo` (`:754`) kiểm guardian đã bị hạ (Redis cleared + `map_cells.last_cleared_at`/`respawn_seconds`), khoảng cách `<= 2`, và lịch sử claim. `ClaimInheritanceAltar` (`:879`) cấp Gu/recipe/nguyên thạch/material rồi ghi `player_inheritance_claims` (`tier MORTAL|IMMORTAL`, `rewards_snapshot`, `claimed_at` — `schema_player_items.go:539-553`). `IMMORTAL` có unique index một lần/player/altar; `MORTAL` dựa vào cooldown ứng dụng (`meta.CooldownHours`).
- **Bẫy:** visibility phụ thuộc ô `map_cells` công khai + đúng region; claim race được chặn bằng unique index chỉ cho `IMMORTAL`, còn `MORTAL` là check-then-insert trong transaction (hai request đồng thời có thể cùng lọt nếu không khoá row). Một `SHARED` instance/template là singleton toàn server.

## 4. Roaming merchant và NPC kỳ nhân

- **Đã có mô hình xuất hiện theo lịch/ngẫu nhiên chưa:** có, nhưng chỉ cho thương nhân. `StartRoamingMerchantWorker(ctx, db, 2*time.Minute)` (`cmd/server/main.go:210`) chạy `roamingMerchantTick` (`roaming_merchant.go:46`): advisory lock `pg_try_advisory_xact_lock`, xoá trader hết hạn, giữ mục tiêu `roamingMerchantTarget = 20`, spawn bù.
- **Dữ liệu quyết định spawn:** `loadRoamingRegionCandidates` (`:128`) lấy vùng hoang (`zone_type NOT IN ('HUB','SAFE_ZONE','SECRET_REALM')`) + số người đang chơi (`last_activity` trong `roamingPresenceWindow = 15m`) + số trader đang có. `pickRoamingRegion` (`:180`) dành 75% cho vùng đang có người, weight `1/(Traders+1)` nhân số người. Toạ độ random trong bbox (`randomCoord`, `:375`).
- **Tồn tại bao lâu:** 10–30 phút (`roamingMerchantMin/MaxLifetime`, `:22-23`), lưu `merchants.expires_at`, stock ở `merchant_stock`.
- **Ai thấy:** mọi người; thông báo vào chat vùng (`SendSystemMessage("region", ...)`, `:104`) và liệt kê qua `GET /merchant` (`server.go:1266`).
- **Ai nhận:** bất kỳ ai tới toạ độ và giao dịch (`QuoteMerchant/SellToMerchant/BuyFromMerchant`), không đặt chỗ, không giới hạn mỗi người.
- **NPC kỳ nhân:** `variant_npc_gameplay.go` chỉ quản NPC thuộc Tiên Khiếu (`non_player_actors`, `actor_kind='VARIANT_NPC'`: equip Gu, tu luyện, phi thăng, phòng thủ). Không có mô hình NPC xuất hiện ngẫu nhiên ngoài bản đồ thế giới.
- **Bẫy:** đây là shop chứ không phải phần thưởng độc quyền; không có claim/ownership; advisory lock chỉ bảo vệ worker đa instance, còn tranh mua tồn kho phải tự xử lý.

## 5. World feed và kênh client

- **Sự kiện broadcast:** `worldfeed.Event{EntityType, Action, Scope{RegionID, WorldMapID, InstanceID}, X, Y, Data, Epoch, Revision}` (`worldfeed/event.go:39`). `Publish`/`PublishBatch` (`:68`, `:74`) validate, resolve audience theo scope, cấp sequence Redis, rồi publish lên `RedisChannel = "world:change"` (`:20`).
- **Ai nhận:** `resolveTargets` (`:186`) chọn player có `current_region` là vùng đó **hoặc vùng con**, cùng `world_map_id`, cùng `map_instance_id`, và `last_activity`/`last_mana_update` trong 5 phút. Người vào scope sau khi publish sẽ **không** nhận event cũ — snapshot là nguồn sự thật.
- **Helper phát:** `newWorldChangeEvent`/`publishWorldChange`/`queueWorldChange`/`publishWorldDropsChanged` (`world_change_events.go`); event được queue trong transaction rồi publish sau commit. Snapshot HTTP gắn header `X-World-Revision`, `X-World-Epoch` (`:35-72`).
- **Client subscribe:** kênh UI `world:change` (`uihub/transport.go:476`); frontend `uiRealtimeManager.subscribe("world:change", ...)` (`frontend/src/store/useGameStore.ts:2431`) chuyển event sang `useWorldStore.applyWorldChangeEvent`, riêng `ground_drop` cập nhật drop, `region_dao_dominion` cập nhật môi trường. Vị trí người chơi đi kênh riêng `world:pos` (`world_events.go`, bán kính quan tâm 300 ở `world_index.go:23`).
- **Player-scoped:** `PublishPlayerSnapshot`/`PublishPlayerRealtimeEvent` (`player_events.go:167`, `:187`) phát trên `player:<id>` với domain (`spatial_realm`, `tribulation`, ...), dùng cho toast/inbox và refetch UI.
- **Bẫy:** pub/sub best-effort, không bền; audience chốt tại thời điểm publish; event không thay thế snapshot. Cơ duyên mới phải xuất hiện trong snapshot scoped, không chỉ trong event.

## 6. Phân loại tái dùng / mở rộng / viết mới

| Cơ chế | Tái dùng nguyên vẹn | Cần mở rộng | Phải viết mới |
|--------|---------------------|-------------|---------------|
| Ô thủ tục + seed theo toạ độ (`GetCellSeed`, `GenerateCell`) | Công thức deterministic, pool theo `pool_weights`, cache | Thêm loại ô "encounter" và điều kiện xuất hiện theo thời gian/threshold | — |
| Trạng thái đã dọn Redis (`SetCellCleared`, TTL) | Khoá chống nhặt trùng theo ô/instance | TTL riêng theo encounter, khoá theo player nếu cần "mỗi người một lần" | — |
| Ground drop (viewport, `expires_at`, `protected_until`, `FOR UPDATE NOWAIT`) | Toàn bộ pattern hiển thị/claim/expiry/409 | `protected_until` thành "reserved_for_player"; sweeper hết hạn | — |
| `instance_templates` + `player_instance_sessions` + stage engine | Template JSONB, stage state machine, reward grant, cooldown, daily cap | Tách daily cap/session uniqueness theo `type` thay vì toàn cục | — |
| `shared_spatial_instances` scope/members/expiry | Scope SHARED/PARTY/SOLO, unique active, worker hết hạn, return coords | — | — |
| `player_inheritance_claims` | Sổ claim MORTAL/IMMORTAL + `rewards_snapshot` | Thêm tier/bậc truyền thừa dài hạn, unique cho MORTAL | Mô hình "di sản dài hạn" nhiều bước/lineage nếu cần hơn snapshot |
| Roaming merchant worker | Ticker + advisory lock + bias theo hiện diện vùng + chat vùng | Đổi "shop" thành "điểm kỳ ngộ" claimable; thêm claim ledger | Lịch cadence/weight riêng cho kỳ ngộ |
| `worldfeed` event + `world:change` channel | Envelope, revision, audience theo region/instance, snapshot headers | Thêm `entity_type`/`action` encounter, quy tắc ẩn toạ độ | — |
| `PublishPlayerSnapshot`/`player:` channel | Domain event + toast/inbox | Thêm domain `encounter`/`fortune` | — |
| `player_inheritance_claims` / `map_ground_drops` | — | — | Không có mô hình **sở hữu riêng theo người chơi** cho một encounter trên map; **không có** scheduler cadence toàn cục ngoài merchant; **không có** cơ chế ẩn/hiện encounter có chủ đích; **không có** claim ledger chung |

## 7. Bẫy xuyên suốt (ownership / visibility / expiry / race)

1. **Ownership:** chỉ `player_instance_sessions`, `shared_spatial_instance_members` và `player_inheritance_claims` là theo người chơi. Mọi thứ trên bản đồ (`map_cells`, `map_ground_drops`, wild Gu) là **dùng chung** — nếu kỳ ngộ phải "của riêng ai đó", phải thêm bảng claim/assignment, không thể chỉ dựa vào ô.
2. **Visibility:** `worldfeed.resolveTargets` chỉ gửi cho người trong region/instance và active 5 phút; snapshot mới là nguồn đầy đủ. Đừng thiết kế kỳ ngộ chỉ bằng event.
3. **Expiry:** ba cơ chế khác nhau — TTL Redis (`15m`), `expires_at` DB có/không sweeper (ground drop lazy, spatial realm có worker 15s, merchant worker 2 phút), và session `ACTIVE` không tự hết hạn (dream realm). Chọn đúng một mô hình cho kỳ ngộ.
4. **Race:** ba kiểu khoá khác nhau — row lock người chơi trong transaction di chuyển (wild Gu), `FOR UPDATE NOWAIT` + 409 (ground drop), unique partial index (session/instance/IMMORTAL claim). Claim MORTAL hiện là check-then-insert, cần khoá hoặc unique index nếu tái dùng cho phần thưởng độc quyền.
5. **Cadence:** chỉ merchant có ticker (2 phút) + advisory lock; mộng cảnh/bí cảnh do người chơi chủ động vào. Kỳ ngộ theo lịch sẽ cần một worker mới đăng ký qua `worker.RunEvery`/`SafeRun`.
6. **Kênh thông báo:** thiếu người chơi online thì event không tới; muốn "để dành" phải dùng `notify.SendBestEffort` (đã có ở ground drop) hoặc bảng inbox.
