---
label: wayfinder:grilling
status: open
assignee: ""
blocks: []
blocked_by:
  - ./03-audit-telemetry-and-admin.md
  - ./05-cadence-and-spawn.md
  - ./06-inheritance-long-chase.md
---

# [Grilling] Telemetry và tiêu chí thành công D1/D7

## Question

Chốt cách đo để biết tính năng có thật sự "thu hút" không:

1. **Event schema**: cần ghi những event nào (spawn, thấy điềm báo, di chuyển tới, claim thành công, trượt, mở truyền thừa, hoàn thành)? Props gì (player_id, rank, region, loại, thời gian)?
2. **Nơi lưu**: dùng `client_metrics`, audit log, hay bảng riêng? Có cần realtime dashboard không?
3. **Định nghĩa D1/D7 cho tính năng**: D1/D7 đo theo toàn game hay theo người đã tương tác cơ duyên? Ngưỡng nào coi là thành công (ví dụ +X% D7 so với baseline)?
4. **Dashboard Admin**: cần báo cáo gì (số cơ duyên/ngày, tỉ lệ claim, phân bổ loại, tỉ lệ bỏ lỡ, funnel truyền thừa)?
5. **Thử nghiệm**: có A/B hay bật/tắt theo nhóm không? Nếu không, đo trước/sau thế nào?
6. **Quyền riêng tư**: dữ liệu nào được ghi, ẩn danh ra sao, thời gian lưu, tuân thủ Nghị định 13/2023?

Trả lời kèm bảng event + tiêu chí thành công cụ thể.

Đầu vào từ [research 03](../research/03-telemetry-and-admin.md): hiện **không có** D1/D7/DAU/session; cần thêm bảng `player_activity_daily` + event log cơ duyên, tái dùng cohort `players.created_at`, `audit_logs` và pattern worker/Admin, kèm retention + cập nhật NĐ 13/2023.

## Resolution

<!-- điền khi đóng ticket -->
