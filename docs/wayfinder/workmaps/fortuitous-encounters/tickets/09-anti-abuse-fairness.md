---
label: wayfinder:grilling
status: open
assignee: ""
blocks: []
blocked_by:
  - ./05-cadence-and-spawn.md
  - ./06-inheritance-long-chase.md
---

# [Grilling] Chống lạm dụng và công bằng

## Question

Chốt các luật chống lạm dụng để sự kiện không bị farm/bot và không bất công với người chơi ít thời gian:

1. **Server-authoritative**: spawn, vị trí, thời gian, phần thưởng đều do server quyết; client chỉ hiển thị. Có cần xác thực di chuyển từng ô không?
2. **Chống bot/auto-farm**: rate limit, kiểm tra hành vi, cooldown, yêu cầu tương tác người (giải đố/đối thoại) ở đâu?
3. **Đa tài khoản**: chặn farm cơ duyên bằng nhiều acc thế nào (giới hạn theo IP/thiết bị/tài khoản, chia sẻ manh mối)?
4. **Server ít người**: bù thế nào khi chỉ vài chục player online (spawn ít hơn, pity cao hơn, điểm hẹn mở với NPC)?
5. **Pity & chống trượt**: đảm bảo sau bao nhiêu lần không gặp thì chắc chắn gặp? Có phân biệt người chơi mới không?
6. **Log & xử lý**: ghi audit gì, ai xem, có thể rollback phần thưởng không? Có cần giới hạn cứng mỗi ngày/tuần?
7. **Chia sẻ ngoài game**: không chặn được chat ngoài, nhưng giảm lợi thế thế nào (vị trí ngẫu nhiên theo người, manh mối cá nhân hóa)?

Trả lời kèm bảng luật và ngưỡng mẫu.

## Resolution

<!-- điền khi đóng ticket -->
