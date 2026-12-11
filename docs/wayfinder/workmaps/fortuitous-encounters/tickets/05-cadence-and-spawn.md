---
label: wayfinder:grilling
status: open
assignee: ""
blocks:
  - ./09-anti-abuse-fairness.md
  - ./10-telemetry-success-criteria.md
blocked_by:
  - ./01-audit-encounter-hooks.md
  - ./02-audit-scheduler-and-data-pipeline.md
---

# [Grilling] Nhịp sinh và luật spawn

## Question

Chốt lịch và luật sinh cơ duyên, đủ chi tiết để implement:

1. **Khung giờ**: mấy khung/ngày, giờ nào (giờ VN)? Khung nào cho người chơi văn phòng / ban đêm? Có khung cuối tuần riêng không?
2. **Số lượng & phân bổ**: mỗi khung spawn bao nhiêu? Tỉ lệ 4 loại? Phân bổ theo rank và vùng (`Region.csv`) thế nào? Có giới hạn theo khu vực để tránh dồn?
3. **Ngẫu nhiên trong khung**: seed theo ngày hay theo khung? Làm sao test deterministic? Có pity chống trượt liên tiếp (sau N lần không gặp thì chắc chắn gặp)?
4. **Thời gian tồn tại**: cơ duyên sống bao lâu? Người offline có bị mất không? Có catch-up khi đăng nhập muộn không?
5. **Chống chồng lấn**: nếu player đang ở trong instance/bí cảnh/combat thì sao? Có hàng đợi hay bỏ qua?
6. **Tương tác với Tai Kiếp/nhiệm vụ ngày**: có ưu tiên/loại trừ để không dồn quá nhiều thứ cùng lúc không?
7. **Tái dùng pattern**: dùng lại mô hình `roaming_merchant.go` (ticker + advisory lock + bias vùng đang chơi + chat vùng) hay cần scheduler riêng? Nếu riêng thì vì sao?

Trả lời kèm bảng tham số mẫu (có thể chỉnh sau), không cần số cân bằng cuối cùng.

## Resolution

<!-- điền khi đóng ticket -->
