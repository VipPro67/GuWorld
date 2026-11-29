---
label: wayfinder:grilling
status: closed
assignee: antigravity
blocks:
  - ./06-conception-cost-and-slot-limits.md
  - ./07-custom-gu-builder-ui-prototype.md
blocked_by: []
---

# [Grilling] Cơ chế mở khóa Effect Fragment từ Cổ Trùng mẫu và Cảnh giới Lưu Phái

## Question

Người chơi mở khóa các mảnh effect (`block_v2` Trigger / Operation / Condition) bằng cách nào: phân tích (không mất Cổ) hay hy sinh/nghiền Cổ trùng mẫu? Mảnh đã mở khóa lưu theo tài khoản (dùng lại nhiều lần) hay tiêu hao theo lượt thiết kế, và 9 bậc Cảnh giới Lưu Phái kiểm soát quyền dùng mảnh effect bậc cao ra sao?

## Resolution

Đã chốt 4 quyết định cho cơ chế mở khóa & điều kiện dùng Mảnh Effect:
1. **Hy sinh Cổ Trùng mẫu (trích xuất chọn lọc)**: Người chơi nghiền/hy sinh Cổ trùng đang sở hữu (không áp dụng cho Bản Mệnh Cổ) để trích xuất các mảnh `block_v2` hợp lệ trên Cổ đó. **Loại trừ hoàn toàn** các effect dạng tính năng (`GRANT_CAPABILITY`, `GROWTH_DURATION`, `PERIODIC_RESOURCE`, `DEDUCTION_FINISH_CHANCE`, `UNIQUE`...) và tiêu hao (`ON_CONSUME`, `ON_USE`, `GRANT_RESOURCE`, `RESTORE_RESOURCE`...) — chỉ giữ lại các mảnh thuộc allowlist chiến đấu (`DomainCombat` + combat `STAT_MOD`).
2. **Thư viện vĩnh viễn theo tài khoản**: Mảnh effect sau khi mở khóa được lưu vĩnh viễn vào Thư viện Mảnh Effect của người chơi, có thể tái sử dụng để thiết kế nhiều Cổ Tự Sáng Tạo khác nhau.
3. **Ngưỡng Cảnh giới Lưu Phái bắt buộc**: Cần đạt **Cảnh giới Lưu Phái tối thiểu** mới được sáng tạo Cổ Tự Sáng Tạo (và cho từng bậc Rank / nhóm mảnh nâng cao).
4. **Hai đường mở khóa bổ trợ**: Bộ mảnh nền tảng mở sẵn dần theo Cảnh giới Lưu Phái (trong 9 bậc) + Rank; các mảnh nâng cao/đặc thù (`Status` hiếm, `Trigger`/`Condition`/`Op` chiến thuật) mở bằng cách trích xuất từ Cổ trùng mẫu, và khi lắp vào bản thiết kế vẫn kiểm tra đồng thời Cảnh giới Lưu Phái của lưu phái Cổ + `Min Rank Gate`.
