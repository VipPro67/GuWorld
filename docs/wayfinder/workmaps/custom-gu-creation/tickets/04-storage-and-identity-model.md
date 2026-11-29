---
label: wayfinder:grilling
status: closed
assignee: antigravity
blocks: []
blocked_by:
  - ./02-audit-gu-recipe-refinement-model.md
---

# [Grilling] Mô hình lưu trữ và định danh Cổ Tự Sáng Tạo & Bí Phương riêng

## Question

Cấu trúc dữ liệu của Cổ Tự Sáng Tạo (spec effect, tên, mô tả, path, rank, chỉ số suy diễn) và Bí Phương Tự Sáng Tạo nên được lưu trong bảng riêng (`custom_gu_definitions` / `custom_refining_recipes`) hay mở rộng từ schema hiện có, và làm thế nào để `simulator`, `combat`, `inventory`, `tooltip` resolve được mà không phình cache toàn cục `GuRegistry`?

## Resolution

Đã chốt mô hình lưu trữ & định danh theo **Option A**:
1. **Tách bảng riêng**: Dùng `custom_gu_definitions` (`id` dạng `CGU_<short_uuid>`) và `custom_refining_recipes` (`id` dạng `crecipe_<short_uuid>`), giữ `gu_dictionary` và `models.GuRegistry` thuần cho CSV tĩnh (không lộ vào `/api/dictionary`, gacha hay wild drop).
2. **Nới FK & `GuSpecResolver`**: Nới FK cứng trên `player_gu` tới `gu_dictionary` (bổ sung phân biệt nguồn/kiểm tra tầng service) và thay `models.GetGu` ở `handlers`/`gamefx` bằng `GuSpecResolver` (`GuRegistry` fast-path → cache LRU/Redis → `custom_gu_definitions`). `backend/internal/simulator/` không cần sửa.
3. **Tính duy nhất Tiên Cổ**: Giữ nguyên `uq_player_gu_immortal` cho `CGU_*` Rank 6–9 (chỉ tồn tại 1 Tiên Cổ sống cho mỗi bản vẽ; Phàm Cổ Rank 1–5 luyện nhiều con).
4. **Đồng bộ Frontend & Kho chung Tự Tạo**: Không đẩy `custom_gu_definitions` vào `/api/dictionary` tĩnh của hệ thống; thay vào đó `custom_gu_definitions` là kho Tự Tạo dùng chung toàn server (tách biệt với `gu_dictionary` hệ thống), trả kèm `custom_gu_specs` theo phiên người chơi, đồ giám tự tạo, Lò Luyện và combat snapshot để frontend tự merge vào `guDictionary` cục bộ. *(Cập nhật theo quyết định từ Ticket 06).*
