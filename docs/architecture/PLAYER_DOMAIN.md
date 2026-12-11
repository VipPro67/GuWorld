# Miền Player

Tài liệu này mô tả ranh giới sở hữu dữ liệu player để tránh các handler tự đọc/ghi cùng một trạng thái theo cách không nhất quán.

## Thành phần sở hữu

- Route đăng ký tại `backend/internal/server/server.go`.
- `backend/internal/playerstate/` định nghĩa projection chuẩn cho toàn bộ hàng `players`, projection theo nhu cầu, revision bộ sưu tập và một số lazy repair.
- `PlayerService` là service dùng chung cho thao tác player được nối trong `handlers/services.go`; không phải mọi handler đều đi qua service.
- Luật gameplay và nhiều mutation vẫn ở `backend/internal/handlers/`.
- Các bảng domain như inventory, Gu, quest, achievement, aperture và combat giữ dữ liệu chuyên biệt của chúng; không nhồi dữ liệu đó vào projection `players` nếu schema/domain đã có chủ sở hữu riêng.

## Quy tắc đọc

- Dùng projection chuẩn khi cần trạng thái player đầy đủ hoặc khi serialization phải nhất quán với snapshot.
- Projection chuẩn đưa `map_instance_id` vào player response để client phân biệt chủ Tiên Khiếu với khách đang ở cùng loại khu vực.
- Projection hẹp vẫn phù hợp nếu caller chỉ cần một nhóm field xác định; không mở rộng mọi query chỉ để dùng một kiểu chung.
- Cần phân biệt trạng thái lưu bền vững với giá trị tính toán từ thời gian như regen, tuổi thọ hoặc trạng thái hết hạn.
- Collection revision dùng để phát hiện/cập nhật thay đổi bộ sưu tập. Không tự tăng revision ở nơi không sở hữu mutation tương ứng.
- Vị trí hiện tại của player dùng `players.x/y`; `current_region`, `map_instance_id` và các trường scope xác định bản đồ/instance chứa tọa độ. Không duy trì cặp `world_x/world_y` song song.

## Quy tắc ghi

1. Xác định bảng/domain sở hữu field và đọc schema tương ứng trong `backend/internal/db/schema_*.go`.
2. Giữ các cập nhật liên quan trong cùng transaction khi có nhiều bản ghi cần đồng bộ.
3. Tôn trọng compare-and-swap/revision và khóa hiện có; player state được cập nhật thường xuyên.
4. Sau mutation, phát snapshot/event theo flow domain đang dùng để frontend không phải tự suy đoán trạng thái server.
5. Ghi trạng thái player qua Chuỗi Đột Biến Người Chơi: `MutatePlayer` khi handler tự sở hữu transaction, `MutatePlayerInTx` + `PublishPlayerMutation` sau commit khi transaction đã do luồng lớn hơn sở hữu. Không tự viết danh sách cột và tự tăng `version`/`state_revision` trong handler.
6. Thay đổi số dư Nguyên Thạch/Tiên Nguyên Thạch theo hướng cộng/trừ phải đi qua `DebitStones`/`CreditStones` trong `handlers/wallet.go`. Module này sở hữu chọn cột, khóa hàng, kiểm tra số dư và tăng `version`/`state_revision`; handler chỉ quyết định loại tiền, số lượng và có kiểm tra âm hay không. Ghi đè tuyệt đối cả hàng `players` (snapshot sau khi load) vẫn dùng mutation chain, không dùng wallet.
7. Thêm hoặc cập nhật test ở package sở hữu hành vi.

Player đổi vị trí phải đi qua `handlers/movement.go`, dùng chung kiểm tra quyền/đích, ghi vị trí và phát sự kiện. `world:pos` cập nhật marker lân cận; thay đổi tọa độ của ô map/drop/resource point và vòng đời actor quái/boss dùng World Change Feed, được lọc theo region/map/instance. Snapshot trả `epoch`/`revision`; client resync khi có gap hoặc reconnect. Không tự viết một nhánh cập nhật tọa độ riêng trong handler khác.

Hành trình tự động lưu đích/trạng thái riêng trong `player_travel_journeys`; tọa độ thực vẫn chỉ nằm trong hàng `players` và từng bước phải gọi `ExecuteMovePlayerPath`. Worker kiểm tra `journey_id` sau khi khóa hàng player để lệnh cũ không thể áp dụng bước sau khi journey đã bị thay thế hoặc hủy. Các mutation đi bộ và spatial transition hủy journey trong cùng transaction với thay đổi vị trí; party follow cũng hủy journey của member bị kéo. Player event domain `travel_journey` chỉ báo client tải lại snapshot journey, không thay thế nguồn chuẩn PostgreSQL.

## Frontend và đồng bộ

`useGameStore` nhận response và player events rồi cập nhật state thông qua `setPlayerFromServer` cùng các helper hiện có. Tái sử dụng luồng này khi API trả snapshot player. `authFetch` xử lý 401 tập trung; slice không thêm chính sách logout riêng.

Trạng thái encounter đang chuẩn bị nằm trong `players.active_combat` JSONB. PvP thật đồng bộ `preparation_locked_by` và `preparation_loadouts` lên hai bản ghi trong transaction, tăng `version`/`state_revision`, rồi phát combat delta cho cả hai người. Thay đổi cặp trạng thái phải dùng advisory lock theo cặp người chơi như luồng `Retreat`/`StartCombatSession`.

## Trước khi đổi

- Đọc các handler/route liên quan và schema domain.
- Kiểm tra caller cần full-row projection hay projection hẹp.
- Kiểm tra mutation có ảnh hưởng event, collection revision, inventory hoặc snapshot frontend không.
- Chạy test backend phù hợp; dùng `go test -race ./...` khi thay đổi concurrency.
