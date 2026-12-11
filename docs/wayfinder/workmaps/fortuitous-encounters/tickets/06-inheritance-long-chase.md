---
label: wayfinder:grilling
status: open
assignee: ""
blocks:
  - ./09-anti-abuse-fairness.md
  - ./10-telemetry-success-criteria.md
blocked_by:
  - ./04-domain-model.md
---

# [Grilling] Truyền Thừa hiếm — long chase nhiều tuần

## Question

Chốt **tầng manh mối dài hạn** mở rộng Đài Truyền Thừa hiện có (`INHERITANCE_ALTAR`, `player_inheritance_claims`, `instance_templates`), **không xây hệ mới**:

1. **Manh mối / mảnh**: thêm bao nhiêu mảnh cho một truyền thừa? Kiếm ở đâu (kỳ ngộ thường, quái, mộng cảnh, mua bán)? Mỗi mảnh cá nhân hóa hay dùng chung?
2. **Điểm hẹn chung**: khi đủ mảnh, mở điểm hẹn thế nào — tái dùng `instance_templates` scope `SHARED/PARTY` hay tạo instance riêng? Cửa sổ thời gian, số người, tranh PvE (boss/giải đố) trước, PvP tùy chọn?
3. **Phần thưởng**: tái dùng `rewards`/`rewards_snapshot` của altar; thêm gì (Gu hiếm, Cổ phương, danh hiệu, Đạo Ngân)? Làm sao không phá kinh tế?
4. **Tiến trình nhiều tuần**: track hiển thị mảnh đã có/còn thiếu/gợi ý nguồn; pity/đảm bảo.
5. **Thất bại & mất mát**: trượt có mất mảnh? Người khác lấy được? Có cơ chế chống độc chiếm?
6. **Tái lập**: truyền thừa lặp theo mùa hay một lần? Người đến sau vẫn có mục tiêu?

Trả lời kèm vòng đời cụ thể, chỉ rõ phần nào tái dùng `player_inheritance_claims` và phần nào cần mở rộng schema.

## Resolution

<!-- điền khi đóng ticket -->
