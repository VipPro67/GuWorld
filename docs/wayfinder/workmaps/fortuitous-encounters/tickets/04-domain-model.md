---
label: wayfinder:grilling
status: open
assignee: ""
blocks:
  - ./06-inheritance-long-chase.md
  - ./07-thien-y-narrative.md
  - ./08-integration-and-ui.md
  - ./11-ui-panel-prototype.md
blocked_by:
  - ./01-audit-encounter-hooks.md
---

# [Grilling] Mô hình domain Cơ Duyên

## Question

Chốt **phần mới** mà "Cơ Duyên" thêm vào, dựa trên các hệ đã có (`WildGu` cell, `SPATIAL_REALM`/`DreamRealm`, `INHERITANCE_ALTAR` + `player_inheritance_claims`, roaming merchant):

1. **Ranh giới**: cái gì là "Cơ Duyên" (lớp điều phối có lịch + trạng thái tổng hợp) và cái gì vẫn là hệ cũ? Tránh định nghĩa lại những gì đã có.
2. **Đơn vị dữ liệu**: một "Cơ Duyên" là bản ghi điều phối trỏ tới nguồn cụ thể (wild Gu cell / realm template / altar / merchant) hay là bản sao? Có cần bảng `fortuitous_encounters` riêng hay tái dùng `instance_templates` + metadata?
3. **Sở hữu & hiển thị per-player**: hiện map cell/merchant là dùng chung; cơ duyên nào thuộc riêng người phát hiện, cơ duyên nào công khai? Có cần "reserved_for_player" + sweeper không?
4. **Trạng thái & vòng đời**: `SCHEDULED → ANNOUNCED → ACTIVE → CLAIMED / EXPIRED / CONTESTED` map vào expiry hiện có (Redis TTL, `expires_at`, worker) thế nào?
5. **Claim ledger**: tái dùng `player_inheritance_claims` cho mọi loại hay cần bảng claim riêng? Tier MORTAL hiện chưa có unique — xử lý sao?
6. **Thuật ngữ**: thêm gì vào `GLOSSARY.md` để phân biệt *Cơ Duyên* (lớp điều phối), *Kỳ Ngộ* (lần xuất hiện), *Truyền Thừa* (đài/di sản), *Manh Mối*, *Điểm Hẹn*?

Trả lời kèm quyết định cụ thể và lý do, đủ để ticket sau dựa vào.

## Resolution

<!-- điền khi đóng ticket -->
