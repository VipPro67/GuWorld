---
label: wayfinder:prototype
status: closed
assignee: antigravity
blocks: []
blocked_by:
  - ./01-audit-effect-primitives-and-power-budget.md
  - ./03-effect-fragment-unlock-mechanics.md
  - ./05-power-budget-and-derived-stats.md
---

# [Prototype] Phác thảo luồng UI/UX Trình Thiết Kế Cổ Tự Sáng Tạo (Custom Gu Builder)

## Question

Giao diện lắp ghép Effect (`Trigger` → `Condition` → `Target` → `Operation` + thanh `Power Budget` realtime + bảng xem trước `ManaCost`, `Cooldown` và nguyên liệu luyện chế) nên được bố trí và tương tác như thế nào để người chơi Cổ Giới dễ hiểu, không bị ngợp bởi thông số kỹ thuật?

## Resolution

Đã xác nhận luồng UI/UX 3 tab qua prototype tương tác [custom-gu-builder-demo.html](../prototypes/custom-gu-builder-demo.html):
1. **Thiết Kế Cổ Tự Sáng Tạo**: Form chọn Tên/Lưu phái/Rank (kiểm tra ngưỡng 9 bậc Cảnh giới) + lắp `Trigger → Target → Condition → Operations` kết hợp thanh `Power Budget` & `MaxOpsForRank` realtime và panel xem trước thông số tự suy diễn (`BaseManaCost`, `Cooldown`, `PrimaryRole`, nguyên liệu luyện chế, chi phí `×1.5`).
2. **Nghiền Cổ Mẫu & Thư Viện Mảnh**: Hiển thị rõ mảnh chiến đấu mở khóa được và mảnh tính năng/tiêu hao bị lọc bỏ khi nghiền Cổ mẫu.
3. **Kho Cổ Tự Sáng Tạo Chung**: Danh sách `custom_gu_definitions` dùng chung toàn server kèm tên người khai sáng và thao tác Thôi Diễn Bí Phương.
