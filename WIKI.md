# Wiki gameplay GuWorld

Tài liệu này hướng dẫn các hệ thống người chơi có thể mở từ lobby. Điều kiện chi tiết do server kiểm tra; rank, vị trí, dữ liệu đã import, trạng thái nhân vật và phiên đang hoạt động có thể làm một thao tác chưa khả dụng.

## Chơi lần đầu

1. Đăng ký và đăng nhập. Nếu email verification được bật, xác nhận OTP trước khi tạo tài khoản.
2. Đi qua phần hướng dẫn Phàm Nhân (Rank 0), rồi hoàn tất thiết lập ban đầu: chọn vùng xuất phát, Cổ tấn công, Cổ phòng thủ và lựa chọn Cổ Bản Mệnh.
3. Vào lobby để mở Nhân Vật, Túi Đồ, Luyện Cổ và Khám Phá Dã Ngoại. Các vùng xuất phát gồm Nam Cương, Trung Châu, Bắc Nguyên, Tây Mạc và Đông Hải.
4. Dùng nhiệm vụ/tài nguyên trong game để phát triển. Khi nhân vật đạt Rank 6, Tiên Khiếu được mở.

Các lối vào hoạt động nằm trong lưới Điểm Đến Cổ Giới ở lobby; thẻ được phân biệt bằng tranh nền theo chủ đề. Trong Túi Đồ, minh họa đầu kho thay đổi theo tab Cổ Trùng hoặc Vật Phẩm. Popup cập nhật sau đăng nhập tóm tắt các thay đổi mới nhất bằng thẻ màu để dễ lướt.

Các bảng chức năng mở dạng popup dùng tranh chủ đề nhỏ ở thanh tiêu đề; lớp phủ nền đã được làm nhẹ để vẫn nhận ra lobby phía sau. Popup Thiên Cơ Các có minh họa riêng và nền dịu hơn.

Việc chọn trong màn hình khởi đầu chỉ gửi lựa chọn cho server; server xác nhận quyền sở hữu, điều kiện và trạng thái nhân vật.

## Nhân vật và tu luyện

### Nhân Vật

Màn hình Nhân Vật cho biết rank/tiểu cảnh giới, chỉ số và trạng thái nhân vật. Máu, Chân Nguyên và các tài nguyên có thể hồi phục theo thời gian; tốc độ thực tế chịu ảnh hưởng của trạng thái và hệ số trong game. Một số lựa chọn hồ sơ như tên, giới thiệu, avatar và ngụy trang nằm trong cài đặt hồ sơ.

### Phá vách và đột phá

Phá vách tiêu hao Chân Nguyên để tăng tiến độ vách khiếu. Khi đủ tiến độ, server xử lý lần đột phá và áp dụng kết quả hoặc thất bại. Căng thẳng/stress là một phần của rủi ro; nếu đạt ngưỡng nguy hiểm, trạng thái khiếu và nhân vật có thể bị ảnh hưởng lâu dài. Cổ Xá Lợi là một lựa chọn tiến cấp riêng: dùng Cổ hợp lệ sẽ tiêu hao nó và cập nhật cảnh giới theo luật của server.

### Thăng Tiên và độ kiếp

Thăng Tiên là một nghi thức nhiều bước chứ không phải một nút thăng cấp. Màn hình phiên cho biết giai đoạn hiện tại. Người chơi cần đạt điều kiện rank, tiểu cảnh giới, tiến độ, tài nguyên và Cổ cần thiết; sau đó lần lượt vượt khảo nghiệm, đối đầu tai kiếp và hoàn tất bước Thả Cổ. Thất bại hoặc hết hạn có thể kết thúc phiên và áp dụng hậu quả tương ứng.

Ở bước Thả Cổ, client gửi `instance_id` của các Cổ được chọn trong `gu_instance_ids`; ID được xem là chuỗi opaque và có thể mang tiền tố `gu-`.

Địa Tai Bản Yếu được triệu hồi thành thực thể cạnh người độ kiếp theo tọa độ ô `x/y` của vùng hiện tại, ngoài lưới khám phá; gọi lại thao tác triệu hồi khi actor còn tồn tại sẽ đưa nó đến cạnh vị trí hiện tại thay vì tạo bản sao. Người chơi gần đó thấy marker của nó trên bản đồ; bấm marker mở popup thông tin và hành động. Người độ kiếp khởi chiến, thành viên tổ đội cùng khu vực có thể hỗ trợ trong combat theo lượt. Thắng hoàn tất bước này; thua hoặc rút lui đều để nghi thức và Địa Tai tiếp tục tồn tại để nghênh chiến lại. Nghi thức chỉ thất bại khi hết thời hạn hoặc vi phạm điều kiện khác.

### Nhiệm vụ, nhiệm vụ ngày và thành tựu

- **Lộ Trình Tu Hành (Nhiệm vụ chính tuyến):** chuỗi 34 bước tuần tự qua 7 Chặng từ Nhất Chuyển (Tân thủ) tới Cửu Chuyển Cổ Tôn. Mỗi bước có giải thích cơ chế, mục tiêu cụ thể (kiểm tra trạng thái hoặc hành động), nút điều hướng nhanh và mở khóa dần các tính năng Lobby (`Quest OR Rank`).
- **Nhiệm vụ ngày:** bộ nhiệm vụ được chọn theo rank được chốt trong ngày; tiến độ đến từ hoạt động server xác nhận. Claim mỗi nhiệm vụ sau khi hoàn thành.
- **Thành tựu:** theo dõi mốc dài hạn, nhận thưởng khi đủ điều kiện và chọn danh hiệu/khung nếu đã mở khóa.

## Cổ trùng và luyện Cổ

### Túi Đồ

Túi Đồ quản lý Cổ trùng, vật phẩm và nguyên liệu. Tùy loại Cổ và trạng thái, người chơi có thể:

- Cho ăn một Cổ, một nhóm hoặc phạm vi hỗ trợ; thức ăn phải phù hợp và đủ số lượng.
- Trang bị/tháo Cổ, chọn Cổ Bản Mệnh và bật/tắt trạng thái như hoạt động, ngủ hoặc phong ấn.
- Dùng Cổ tiêu hao, dùng Cổ hỗ trợ ngoài combat, hoặc thả Cổ.
- Luyện hóa ý chí, ôn dưỡng hoặc sửa chữa Cổ khi điều kiện của thao tác đó thỏa mãn.

Vật phẩm có artwork riêng sẽ hiển thị icon theo ID; các vật phẩm còn lại dùng icon chia sẻ theo loại. Ảnh riêng chỉ được chọn khi file đã có trong bundle, và `image_url` hợp lệ từ catalog vẫn được ưu tiên.

Cổ có thể đói, hư hại hoặc chết; một số thao tác không áp dụng cho Cổ đã chết, đang bị giữ chỗ cho sản phẩm, hoặc đang tham gia hoạt động khác. Hãy đọc trạng thái và kết quả server trả về trước khi lặp lại thao tác.

### Luyện Cổ và Cổ phương

Lò Luyện Cổ hỗ trợ dùng công thức đã biết, suy diễn công thức chưa hoàn tất và cảm ngộ công thức mới. Với một số mục tiêu, người chơi có thể xem preview rồi chạy phiên luyện nhiều bước:

1. Chọn mục tiêu/công thức và bắt đầu phiên nếu đủ nguyên liệu, tài nguyên và điều kiện rank.
2. Theo dõi trạng thái phiên; gửi quyết định ở từng bước theo lựa chọn đang hiển thị.
3. Chờ kết quả xử lý, sau đó xác nhận hoặc hủy nếu phiên cho phép.

Các công thức cấp cao hoặc bị giới hạn theo rank cần phiên luyện thay vì thao tác nhanh. Kết quả và nguyên liệu tiêu hao được server quyết định.

### Sát Chiêu và Tiên Cổ Ốc

Sát Chiêu được tạo từ các Cổ/thành phần mà catalog cho phép kết hợp. Preview cho biết cấu hình có hợp lệ trước khi lưu. Khi trang bị/kích hoạt, các Cổ thành phần có thể bị giữ chỗ; không thể tùy ý dùng hoặc chuyển chúng trong lúc sản phẩm còn chiếm dụng. Tiên Cổ Ốc cũng có preview, tạo, trang bị, sử dụng và sửa chữa theo profile riêng. Một số effect `ON_USE` áp status world có lưu nguồn và thời hạn; các policy xếp chồng được áp dụng theo effect đã chọn. Không phải mọi Cổ đều tương thích với mọi sản phẩm.

Ví dụ effect mới từ Tiên Cổ lục chuyển: Xuân Tiễn có thể gây Làm Chậm trong 2 lượt, còn Liệu Quang Giáp có thể thanh tẩy hiệu ứng bất lợi của bản thân. Chúng chỉ xuất hiện trong Sát Chiêu nếu người chơi sở hữu Cổ tương ứng và bản preview chấp nhận effect đó.

Các đợt effect theo lưu phái đã mở thêm lựa chọn cho toàn bộ 45 phái trong dữ liệu. Mỗi phái có 5 effect; riêng Điều Tra đạo tăng chỉ số điều tra từ passive Gu và được dùng bởi scouting/profile. Các phái combat có effect như Phá Giáp, Mê Loạn, Đoạt Vận, Trói Buộc, Huyết Tế Cuồng Bạo hoặc Hồi Phục. Xem danh sách Cổ và effect cụ thể trong tài liệu Sát Chiêu.

## Khám phá thế giới

### Bản đồ và di chuyển

Khám Phá Dã Ngoại hiển thị bản đồ ô theo vùng, người chơi, quái, portal, điểm tài nguyên và vật phẩm rơi trên đất; chú giải phân biệt điểm dịch chuyển, Nguyên Tuyền, chiến lợi phẩm, cổng Bí Cảnh và cổng Tiên Khiếu. Điểm tài nguyên dùng marker artwork theo loại điểm; trạng thái thu hoạch vẫn được thể hiện riêng bởi giao diện. Thay đổi ô map, portal, drop, điểm tài nguyên và vòng đời quái/boss được chuyển tới người chơi trong đúng region/map/instance qua World Change Feed để màn hình đang mở cập nhật ngay; revision snapshot giúp client đồng bộ lại sau khi mất kết nối hoặc hụt event. Môn Hộ được hiện theo policy, quan hệ tổ đội/tông môn hoặc khi điểm trinh sát đạt ngưỡng che giấu; dò thành công sẽ lộ tọa độ chính xác và cho phép vào trong phạm vi 3 ô. Chủ Tiên Khiếu được báo khi có khách vào. Tiên Khiếu rộng 20×20, nhưng khách chỉ thấy khu vực quanh vị trí của mình theo tầm nhìn thường; dữ liệu người chơi, tác nhân quái, chiến lợi phẩm và mỏ cũng chỉ trả về trong phạm vi nhìn thấy. Khách có thể thu hoạch mỏ khi ở gần và tự rời Tiên Khiếu qua nút Rời Tiên Khiếu, không cần chủ phê duyệt. Chủ Hạ Khiếu được chuyển sang tab Bản đồ & Phòng thủ với toàn cảnh 20×20. Di chuyển trong Tiên Khiếu giới hạn ở tọa độ 0–19 trên mỗi trục (bị chặn lại bởi Khiếu Bích, cần dùng Môn Hộ để ra ngoài). Khi đi vượt rìa khu vực trên bản đồ dã ngoại mở, server tự động chuyển nhân vật sang vùng lân cận trên lưới Atlas nếu có vùng kề và đủ rank (đặt cách mép đối diện 4 ô); nếu chạm rìa tận cùng thế giới, bước di chuyển sẽ bị chặn lại. Chọn người chơi mở popup xem hồ sơ, tiến gần/khai chiến hoặc giao dịch tại chỗ; chọn chiến lợi phẩm để xem nội dung và nhặt khi đứng đúng tọa độ. Giao dịch tại chỗ cần cùng khu vực và cách tối đa 10 ô, không cần Cổ liên lạc. Giao dịch khởi tạo từ chat là giao dịch từ xa, cả hai bên cần có Thông Thiên Cổ và Thần Niệm Cổ. Di chuyển hoặc chuyển vùng sẽ được server kiểm tra theo vị trí, trạng thái và quyền movement hiện tại. Khi một realtime session đang nắm quyền điều khiển vị trí, một số lệnh di chuyển HTTP có thể bị từ chối.

Người chơi cũng có thể chọn ô để đặt đích hành trình, xem ETA ước tính rồi bấm Bắt đầu. Hành trình do server lưu và tiến từng bước theo chỉ số `movement`, vẫn chạy khi người chơi offline; có thể dừng hoặc đổi đích. Nếu gặp PvE trong khi không bật tự xử lý chiến đấu, hành trình chờ người chơi đánh xong và bấm Tiếp tục. Các thao tác đi tay, portal hoặc teleport sẽ kết thúc hành trình hiện tại. Trạng thái và sự kiện gần nhất được đồng bộ giữa các phiên đăng nhập.

### Nhặt vật phẩm rơi

Chọn drop trên bản đồ để xem nội dung, người hạ, trạng thái bảo hộ và hạn tồn tại. Nhặt chỉ khả dụng khi nhân vật đứng đúng vùng và tọa độ của drop, drop còn hạn và không bị khóa cho người chơi khác.

### Truyền tống trận

Truyền tống trận có danh sách, preview, xây dựng, đi lại, quản lý, sửa chữa và tháo dỡ. Đích đến, tài nguyên, quyền sử dụng và hiệu ứng hành trình đều được server xác nhận.

### Nguyên Tuyền và điểm tài nguyên

Một số điểm ngoài thế giới hoặc trong Tiên Khiếu cho phép thu hoạch theo trạng thái/công suất còn lại. Nguyên Tuyền có vòng đời spawn/hết hạn; quyền thu hoạch tuân theo vùng và trạng thái điểm, không chỉ trạng thái nhìn thấy trên UI.

### Thiên Cơ Các

Trinh sát gồm xem người chơi ở gần, suy diễn mục tiêu/Cổ, đánh dấu truy tung, cắt manh mối và quét cộng hưởng. Mỗi hành động có thể tiêu tốn tài nguyên, phụ thuộc chênh lệch cảnh giới và hiệu ứng che giấu. Passive `INVESTIGATION`/`DISGUISE` effect đóng góp vào input điểm trinh sát và che giấu theo scorer hiện có. Kết quả là thông tin theo luật trinh sát, không đảm bảo tiết lộ toàn bộ trạng thái mục tiêu.

## Chiến đấu, tổ đội và sủng vật

### Combat theo lượt

Khi gặp encounter, có thể chạy tự động hoặc mở session điều khiển. Nếu hiệu ứng lúc bắt đầu trận kết thúc encounter ngay, kết quả được settle và báo cáo hiện tức thì; session đã có log kết thúc nhưng còn trạng thái active cũng được tự hoàn tất khi tải lại. Ở bước chuẩn bị, PvP ảo có thể hủy ngay; PvP thật cần cả hai người đồng ý và khi hủy sẽ gỡ trạng thái chờ của cả hai; hai bên khóa đội hình thì session tự vào, còn sau 45 giây server tự mô phỏng nếu chưa mở session. Encounter PvE do quái chủ động tấn công không thể rút lui trước khi bắt đầu; sau đó có thể chọn đánh hoặc bỏ chạy trong lượt. PvP giữ kế hoạch của mỗi bên đến lúc cả hai khóa hoặc timeout; revision cũ cần tải lại snapshot trước khi gửi lại.

Combat được mô phỏng ở server theo lượt. Trận có điều khiển hiển thị hai phe trên lưới 5×5; chọn mục tiêu trên lưới rồi chọn chiêu. `ROW`, `COL` và `CROSS` lần lượt đánh 3 ô theo hàng, cột và đường chéo; `ALL` đánh vùng 3×3 gồm 9 ô. Effect condition trong combat có thể kiểm tra race key chính xác của tác nhân hoặc từng mục tiêu; nếu actor không cung cấp race, condition không khớp. Race damage so khớp race mục tiêu; race resistance so khớp race người tấn công, thiếu race thì không áp dụng. Status từ Block v2 giữ provenance và snapshot theo Gu instance/effect/target trong encounter; cùng nguồn áp lại sẽ refresh, nguồn khác giữ riêng trừ khi policy chỉ định `STACK`, `MAX`, `MIN`, `REPLACE` hoặc `IGNORE`. Các bonus/kháng lưu phái dùng path chính của action; path phụ không được xét nếu action chưa khai báo logic đa path. Kết quả có thể gồm HP/tài nguyên thay đổi, trạng thái, loot, capture, flee hoặc lịch sử/replay. Chỉnh sửa client hay gửi lại command không thay đổi kết quả đã settlement.

Một số kỹ năng dùng hiệu ứng ghép từ dữ liệu: Nhân Ngôn Khả Úy tăng damage theo số debuff đang có trên mục tiêu rồi gây Câm Lặng; Tam Thập Tam Thiên Quang giải debuff cho phe mình và làm mù đối thủ; Vô Tướng Nhãn Cổ gây Mê Loạn và Mù 40% trong 2 lượt; Thú Thú Cổ cấp 1 gây sát thương, hóa thân Cự Hùng tăng 30% phòng thủ và tạo Khiên bằng 25% MaxHP; đồng thời tăng 25% kháng sát thương trong 3 lượt. Vô Lượng Khí Hải Tiên Cổ tăng 70% sát thương, giảm sát thương đầu ra của toàn bộ địch tối thiểu còn 20% và làm chậm 30% trong 3 lượt. Công thức và điều kiện của từng Gu được liệt kê trong [hướng dẫn effects](docs/guides/EFFECTS.md).

### Phòng Tập và chiến thuật tự động

Phòng Tập tạo encounter luyện tập để thử chiến thuật. Cài đặt combat (trong màn chuẩn bị trận đấu và bảng Cài đặt sảnh) cho phép sắp xếp thứ tự ưu tiên và điều kiện sử dụng (`Luôn dùng`, `HP bản thân ≤ %`, `Chân nguyên ≥ %`, `HP địch ≤ %`) cho Cổ trùng và Sát chiêu; mỗi lượt tự động chọn tối đa 3 chiêu từ trên xuống đạt điều kiện/tài nguyên, và các chiêu hỗ trợ bản thân (`SELF`) luôn chạy trước chiêu đánh địch trong cùng lượt.

### Party

Tạo party, mời người chơi, phản hồi lời mời, rời nhóm và lưu đội hình. Encounter/hoạt động chỉ phối hợp nếu flow tương ứng hỗ trợ party. Đội hình có giới hạn và được server xác nhận.

### Thu phục và nuôi sủng vật

Một số quái có thể thu phục sau khi thỏa điều kiện encounter và capture. Sủng vật có thao tác cho ăn, đội hình, ngủ/thức, hợp nhất hoặc thả; trạng thái đói được xử lý định kỳ. Số slot và khả năng tham gia combat phụ thuộc rank/trạng thái. Roster actor hiển thị các actor thuộc player; hành động cụ thể vẫn nằm trong màn hình/domain tương ứng.

## Tiên Khiếu

Tiên Khiếu mở ở Rank 6. Từ màn hình này, người chơi quản lý:

- **Node và điểm tài nguyên:** đặt, nâng cấp, sửa chữa, tháo/gỡ và thu hoạch.
- **Dị nhân và lao động:** phân công worker, quản lý vai trò/NPC và theo dõi hoạt động của khu định cư.
- **Tốc độ thời gian:** chọn mức cho phép; tốc độ ảnh hưởng một số quá trình và mức tiêu hao/regen.
- **Hàng đợi luyện chế:** tạo, theo dõi và hủy job khi còn được phép.
- **Đàn Cổ:** đưa Cổ phù hợp vào swarm hoặc materialize lại khi thao tác được phép.
- **Cổng và khách:** neo/mở portal, vào/ra, quản lý quyền khách hoặc liên minh theo trạng thái aperture. Chủ nhận thông báo khi có khách vào; trục xuất trong realtime combat bị từ chối và không tự chạy lại sau trận. Trục xuất hủy nghi thức di dời mỏ đang do khách thực hiện, mỏ ở lại Tiên Khiếu.
- **Đạo ngân và tai kiếp:** theo dõi thuộc tính aperture, xử lý dấu ấn/cleanse và các phiên tribulation có combat.

Tiên Khiếu vô chủ có thể được tạo từ site cấu hình trong `PublicApertureSite.csv` hoặc được giữ lại khi chủ nhân thọ tận và tài khoản bị xóa. Các seed mẫu đặt tại Tam Vương Sơn, Thần Tiêu Phúc Địa, Tuyết Nguyên Nhân Tuyết và Thiên Khanh Địa Hác; cần import bảng `public_aperture_site` qua Admin → Dữ liệu để tạo Môn Hộ. Môn Hộ của khiếu vô chủ mở cho người chơi qua luồng portal hiện có; khách dùng map instance riêng, có thể giao tranh và thu hoạch stock chung. Mỏ công cộng tích lũy stock theo template khi còn Thiên/Địa Khí; thiếu khí làm vitality giảm và có thể khiến mỏ sụp, còn tàn tích giữ stock nhưng dừng sản xuất. Tai kiếp môi trường tự settlement theo lịch cấu hình và có thể phá vách. Popup cập nhật đầu phiên giới thiệu tính năng và cách tìm Môn Hộ bằng scouting.

Các thao tác có thể tiêu tốn tài nguyên, yêu cầu vị trí/quyền hoặc bị khóa bởi trạng thái aperture. Worker xử lý một số chu kỳ sản xuất và mô phỏng; dữ liệu UI có thể cập nhật theo tick.

## Mộng Cảnh, Bí Cảnh và truyền thừa

- **Mộng Cảnh:** vào một kịch bản có session, đọc tình huống và gửi action theo stage. Mỗi cấu hình có điều kiện vào, giới hạn lượt/cooldown và kết quả riêng; thất bại có thể gây tổn thất theo kịch bản.
- **Bí Cảnh Không Gian:** di chuyển trong một instance riêng và tương tác với cell/object. Với portal trên bản đồ, thường phải đến đúng vùng và đứng đủ gần cổng mới vào được.
- **Truyền thừa:** một số bí cảnh có inheritance altar. Có thể cần đáp ứng điều kiện realm/trạng thái trước khi claim.

Mỗi loại có API/session và giới hạn riêng; không suy ra daily cap từ giá trị hiển thị mặc định của một màn hình. Điều kiện cuối cùng lấy từ cấu hình và response server.

## Môn phái

Tông Môn hỗ trợ xem danh sách, xin gia nhập, tạo môn phái khi đủ điều kiện, quản lý thành viên/cấp bậc, nhiệm vụ, đóng góp và kho. Người có quyền phù hợp còn có thể duyệt đơn, thăng chức, quản lý lương/nâng cấp, bố trí phòng thủ, tranh chấp lãnh địa và di dời. Một số hành động yêu cầu vai trò cụ thể hoặc approval; server kiểm tra cả cấp bậc lẫn trạng thái môn phái.

## Cửa hàng, giao dịch và tiền tệ

### Cửa Hàng và merchant

Cửa hàng bán/mua lại vật phẩm theo danh mục dữ liệu. Merchant có thể có stock, quote, giới hạn cung/cầu và phạm vi tương tác riêng. UI có thể yêu cầu đứng trong làng hoặc ở gần merchant lưu động. Tại các vùng an toàn Tân Thủ Cốc (`tan_thu_coc_*`), có thương nhân cố định ("Thương Nhân Tân Thủ") đóng tại tọa độ `(500, 500)` để cung cấp đan dược hồi phục, thức ăn Cổ trùng, nguyên liệu cấp 1 và Cổ Chuyển 1, đồng thời thu mua tài nguyên cho tân thủ Cổ Sư với bán kính tương tác rộng và đánh dấu trên bản đồ.

### Bảo Hoàng Thiên

Chợ hỗ trợ đăng listing, mua, đấu giá/bid, hủy và settlement; ngoài ra có order book buyback và trade offer không đồng thời. Trong mục đăng đơn, chọn Thu mua để đặt giá muốn mua hoặc Đăng bán để chọn tài sản trong túi; thẻ đơn hiển thị ảnh vật phẩm/Cổ trùng và tiến độ giao dịch. Giá, thời hạn, quyền hủy và thanh toán theo trạng thái listing hiện tại.

### Giao dịch trực tiếp

P2P trade có thể bắt đầu từ người chơi trên bản đồ khi cùng khu vực và cách tối đa 10 ô, hoặc từ chat ở bất kỳ khoảng cách nào khi cả hai có Thông Thiên Cổ và Thần Niệm Cổ. Trong phòng giao dịch, mở bộ chọn tài sản để xem Cổ trùng theo cá thể, vật phẩm theo số lượng khả dụng hoặc bí phương theo độ hoàn thiện. Giao dịch tạo phiên, chấp nhận/từ chối, cập nhật offer, lock/unlock và xác nhận. Hai bên cần kiểm tra offer trước khi confirm; thay đổi offer có thể yêu cầu lock lại. Realtime chỉ thông báo/đồng bộ trạng thái, còn server xử lý giao dịch và ownership.

### Ví, nạp và Cát Bảo Các

Ví hiển thị số dư và giao dịch. Top-up tạo order và chờ kết quả provider/webhook. Cát Bảo Các mua gói bằng phương thức/currency được cung cấp. Payment provider có thể chưa bật nếu server chưa cấu hình.

## Hoạt động phụ và tương tác xã hội

- **Khám phá và chiến đấu:** bản đồ mở trong popup từ Lobby, có nền địa hình theo Đại Vực; đổi khu vực sẽ tải lại grid tương ứng. Khi Hạ Khiếu, chủ được chuyển sang tab Bản đồ & Phòng thủ với toàn cảnh lưới 20×20; khách vào Môn Hộ dùng map khám phá theo tầm nhìn thường và có thể tự rời Tiên Khiếu không cần chủ phê duyệt. Người chơi, tác nhân quái, mỏ và chiến lợi phẩm được giới hạn theo instance và phạm vi nhìn thấy; khách có thể thu hoạch mỏ khi ở gần. Mỗi Tiên Khiếu công cộng tạo hệ sinh thái quái ổn định riêng; hạ quái làm trống ô theo cooldown riêng của instance. Dị nhân còn sống khi chủ thọ tận sẽ ở lại làm hộ vệ vô chủ; bước vào ô đó sẽ mở combat theo lượt và chỉ một người có thể giao chiến với hộ vệ cùng lúc. Di chuyển bị giới hạn trong ranh giới instance 20×20. Di chuyển có thể gặp quái và mở combat theo lượt. Auto farm ưu tiên tìm quái trong 2 ô, nếu chưa có thì tuần tra quanh vị trí hiện tại; cần bật tự xử lý encounter tại Lobby → Cài Đặt → Chiến thuật turn-based. Đóng popup sẽ dừng gửi request mới.

- **Võ Đài:** challenge, leaderboard và shop phần thưởng.
- **Tháp Chiến Thuật:** leo tower theo encounter theo lượt; xem trạng thái và leaderboard. Hạn mức/ghi nhận thất bại theo chu kỳ do server quản lý.
- **Đấu Trường Sinh Tử / Đại Hội Võ Thuật:** giải đấu có đăng ký hoặc ghép trận, bracket, log, lịch sử và phần thưởng riêng. Khi giải kết thúc, mở tab **Phần thưởng** và bấm **Nhận thưởng** để nhận tiền cùng danh hiệu; số thưởng chờ nhận hiển thị ngay trên tab.
- **Giải Trí/Gacha:** xem pool và mở tối đa 100 lượt; kết quả, giới hạn và tiêu hao do server xác nhận. Màn hình mở nhanh tối đa 20 phần thưởng đầu, các lượt còn lại được tính trong kết quả nhưng không kéo dài animation.
- **Cược Linh Thú:** xem vòng cược hiện tại/lịch sử, đặt cược vào một bên khi vòng còn nhận cược. Kết quả chỉ được thông báo ở chat thế giới khi vòng đó có người cược.
- **Chat và mail:** thư riêng có inbox/thread; chat Bảo Hoàng là kênh công khai riêng. Rate limit và bộ lọc nội dung áp dụng ở server.
- **Leaderboard:** xem bảng theo hạng mục và cài đặt hiển thị của tài khoản.
- **Feedback:** gửi phản hồi, bình chọn, bình luận và cập nhật trạng thái khi có quyền.
- **Lịch sử chiến đấu/Ký sự tu hành:** xem replay/trận đấu và audit log cá nhân, gồm các sự kiện do player thực hiện hoặc tác động tới player.
- **Referral, gift code, notification:** liên kết/nhận thưởng referral, đổi mã quà và quản lý thông báo.

## Quy định pháp lý & Tuân thủ luật Việt Nam

GuWorld tuân thủ đầy đủ các quy định pháp luật hiện hành của Nước Cộng hòa Xã hội Chủ nghĩa Việt Nam:

1. **Phân loại độ tuổi & Cảnh báo sức khỏe (Nghị định 147/2024/NĐ-CP):**
   - Trò chơi dành riêng cho người chơi từ đủ **18 tuổi trở lên (18+)**.
   - Cảnh báo luật định hiển thị xuyên suốt: *"Chơi quá 180 phút một ngày sẽ ảnh hưởng xấu đến sức khỏe"*. Hệ thống phát thông báo định kỳ mỗi 60, 120 phút và mở popup cảnh báo trực quan khi người chơi đạt 180 phút trong ngày.
   - **Nghiêm cấm hành vi RMT:** Vật phẩm ảo, Cổ trùng, Nguyên Thạch và Tiên Ngọc chỉ có giá trị trải nghiệm trong trò chơi, không có giá trị quy đổi ngược lại thành tiền mặt, thẻ cào hoặc hiện vật thực tế dưới bất kỳ hình thức nào. Mọi hành vi mua bán tài khoản hoặc vật phẩm bằng tiền thật đều bị xử lý khóa tài khoản vĩnh viễn.

2. **Bảo vệ dữ liệu cá nhân (Nghị định 13/2023/NĐ-CP):**
   - Mọi hoạt động thu thập dữ liệu (Email, địa chỉ IP, lịch sử hoạt động) chỉ phục vụ xác thực bảo mật tài khoản và vận hành kỹ thuật.
   - Người chơi có toàn quyền đối với dữ liệu của mình (bao gồm quyền rút lại sự đồng thuận và quyền yêu cầu xóa tài khoản / dữ liệu cá nhân vĩnh viễn qua chức năng Xóa tài khoản).

3. **Tuyên bố bản quyền tác phẩm phái sinh & Đóng góp máy chủ:**
   - Trò chơi là sản phẩm độc lập của người hâm mộ (Fan-game phi thương mại) lấy cảm hứng từ thế giới quan tác phẩm *"Cổ Chân Nhân"*. Dự án tôn trọng quyền tác giả và sở hữu trí tuệ của tiểu thuyết gốc.
   - Các gói nạp qua PayOS là sự ủng hộ tài chính tự nguyện (Donation) nhằm bù đắp chi phí vận hành máy chủ và băng thông. Khoản đóng góp là không hoàn lại tiền mặt; trong trường hợp reset dữ liệu ở giai đoạn thử nghiệm Alpha, BQT cam kết bảo lưu và hoàn trả 100% số lượng Ngọc đã nạp vào tài khoản mới.

## Dữ liệu và thuật ngữ

Tên, mô tả, chỉ số, hiệu ứng, recipe, quái, map, realm và shop có thể lấy từ CSV/database; các môi trường khác nhau nếu dataset khác nhau. Xem [hướng dẫn dữ liệu](docs/guides/GAME_DATA.md) cho quy trình import.

Để tìm route chính xác, xem [API](docs/guides/API.md). Bản đồ code-to-feature và các trang giải thích sâu từng domain nằm trong [FEATURES.md](docs/guides/FEATURES.md) và [docs/features](docs/features/README.md). Khi nội dung wiki và hành vi đang chạy không khớp, kiểm tra server response và cập nhật code/doc trong cùng thay đổi.
