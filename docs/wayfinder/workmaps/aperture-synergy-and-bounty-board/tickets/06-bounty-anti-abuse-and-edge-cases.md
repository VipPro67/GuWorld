---
label: wayfinder:grilling
status: closed
assignee: antigravity
blocks: []
blocked_by:
  - ./05-bounty-board-domain-and-escrow.md
---

# [Grilling] Luật chống lạm dụng và Edge-case cho Bảng Ủy Thác

## Question

Cần chốt các quy tắc bảo vệ hệ thống trước khi hoàn thiện spec Bảng Ủy Thác:
1. Giới hạn chênh lệch Rank tối đa cho `HUNT_PLAYER` (ví dụ không cho Rank 7–8 nhận đơn săn Rank 1–4) và cơ chế miễn trừ nếu mục tiêu đang mang Sát Khí cao.
2. Cooldown chống farm/tuồn tiền giữa cùng cặp `(creator, claimer)` hoặc `(claimer, target)`, và chặn người cùng IP/môn phái/party nhận đơn của nhau.
3. Xử lý khi đơn hết hạn, hủy đơn giữa chừng, hoặc mục tiêu không hợp lệ (xóa tài khoản, thọ tận, trốn trong Tiên Khiếu riêng suốt thời hạn đơn).

## Resolution

Đã chốt toàn bộ luật chống lạm dụng và edge-case cho Bảng Ủy Thác (`bounty_orders`):

1. **Giới hạn chênh lệch Rank (`HUNT_PLAYER`):**
   - Tại thời điểm giải ngân trong `settleCombat`, chỉ trả thưởng nếu `hunter.Rank <= target.Rank + 1`.
   - **Ngoại lệ:** Bỏ qua giới hạn chênh lệch Rank nếu mục tiêu đang có **Sát Khí (`sat_khi >= 3` tầng)**.
2. **Chống dàn xếp & Cooldown:**
   - Chặn giải ngân nếu `hunter_id == creator_id`, `hunter_id == target_id`, hoặc `hunter` và `target` đang cùng **Môn phái** hoặc **Tổ đội**.
   - Áp **Cooldown 24 giờ** trên cùng cặp `(hunter_id, target_id)` cho mỗi loại đơn (`HUNT_PLAYER` / `SCOUT_TARGET`).
   - Giới hạn tối đa **3 đơn `ACTIVE` cùng loại** trên cùng một `target_id` tại một thời điểm.
3. **Xử lý Edge-case:**
   - Nếu mục tiêu **xóa nhân vật hoặc thọ tận** khi đơn đang `ACTIVE`: worker tự động chuyển đơn sang `CANCELLED` và hoàn lại `reward_amount` cho người thuê (giống hết hạn, không hoàn phí niêm yết 4%).
   - Nếu mục tiêu **trốn trong Tiên Khiếu riêng** suốt 7 ngày: đơn tự hết hạn và hoàn `reward_amount` cho người thuê.
