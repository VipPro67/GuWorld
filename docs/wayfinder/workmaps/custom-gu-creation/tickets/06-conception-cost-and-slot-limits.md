---
label: wayfinder:grilling
status: closed
assignee: antigravity
blocks: []
blocked_by:
  - ./03-effect-fragment-unlock-mechanics.md
---

# [Grilling] Chi phí thiết kế, tỉ lệ thành công và giới hạn slot Cổ Tự Sáng Tạo

## Question

Khi người chơi thí nghiệm thiết kế bản vẽ Cổ Tự Sáng Tạo, chi phí Niệm Lực (`thought`), Nguyên Thạch / Tiên Nguyên Thạch, điểm Chân Ý yêu cầu theo 9 bậc Cảnh giới Lưu Phái, rủi ro thất bại/phản phệ và số lượng slot Bí Phương Tự Sáng Tạo tối đa theo Tu vi/Cảnh giới nên được quy định như thế nào?

## Resolution

Đã chốt quy tắc chi phí, tỉ lệ và kho chung Cổ Tự Sáng Tạo:
1. **Ngưỡng Cảnh giới Lưu Phái tối thiểu (bảng nâng cao theo 9 bậc)**:
   - Rank 1–2: **Đại Sư** (cấp 2)
   - Rank 3: **Chuẩn Tông Sư** (cấp 3)
   - Rank 4–5: **Tông Sư** (cấp 4)
   - Rank 6: **Chuẩn Đại Tông Sư** (cấp 5)
   - Rank 7: **Đại Tông Sư** (cấp 6)
   - Rank 8: **Chuẩn Vô Thượng** (cấp 7)
   - Rank 9: **Vô Thượng Đại Tông Sư** (cấp 8)
2. **Chi phí thiết kế**: `×1.5` chi phí `ConceiveThoughtCosts` và `ConceivePrimevalStoneCosts` / `ConceiveImmortalStoneCosts`. Khóa ranh giới Phàm/Tiên (Rank ≤ 5 không được thiết kế Tiên Cổ Rank ≥ 6).
3. **Tỉ lệ thành công & rủi ro**: Tái sử dụng `CalculateConceiveAccuracy` (Lưu phái đích + Trí Đạo + Đạo Ngân Trí Đạo). Thất bại chỉ mất Niệm Lực & Đá của lượt thử (kèm phản phệ nhẹ nếu vượt cấp), không mất mảnh effect vĩnh viễn và giữ bản nháp.
4. **Kho chung Cổ Tự Sáng Tạo (không giới hạn slot cá nhân gắt)**: Tách riêng `custom_gu_definitions` khỏi `gu_dictionary` hệ thống, nhưng **gộp chung bên trong kho Tự Tạo** cho toàn server (gắn tên người khai sáng, người chơi khác có thể xem/thôi diễn nếu đủ điều kiện, chống trùng cấu trúc/spam, và vẫn giữ `uq_player_gu_immortal` cho Tiên Cổ Rank 6–9).
