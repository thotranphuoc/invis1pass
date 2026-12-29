---
name: pickup
description: Bắt đầu session mới đúng cách. Đồng bộ git, đọc STATUS.md, HANDOFF.md, docs/decisions.md rồi tóm tắt dự án đang ở đâu và bước tiếp theo. Chạy khi người dùng gõ /pickup hoặc nói muốn tiếp tục công việc từ session trước.
disable-model-invocation: true
---

Bạn đang bắt đầu một session mới trên dự án đã có tiến độ. Mục tiêu: nắm đúng hiện trạng rồi báo lại, chưa sửa code. Ghi chú có thể đã cũ, nên luôn đối chiếu với git.

## Các bước

1. **Đồng bộ git (chỉ đọc trước).**
   - Chạy `git status` và `git branch --show-current`.
   - Chạy `git fetch`, rồi so sánh nhánh hiện tại với nhánh từ xa (`git log HEAD..@{u} --oneline`).
   - Nếu có thay đổi chưa commit: KHÔNG tự pull. Báo người dùng và hỏi cách xử lý.
   - Nếu cây làm việc sạch và nhánh từ xa có commit mới: chạy `git pull --ff-only`. Nếu không fast-forward được hoặc có xung đột, dừng lại và báo, không tự merge hay rebase.

2. **Đọc các file trạng thái** (file nào không tồn tại thì ghi nhận, không bịa):
   - `STATUS.md`: giai đoạn, đang làm, bị chặn, bước tiếp theo.
   - `HANDOFF.md`: điểm dừng của session trước (nếu có).
   - `docs/decisions.md`: các quyết định gần nhất, chú ý mục chưa bị "superseded".

3. **Đọc lịch sử gần đây.** Chạy `git log -10 --oneline` và `git log -10 --format='%h %an %ar %s'` để biết ai vừa đổi gì. Nếu dự án dùng tracker (issue/PR) và có công cụ truy cập, xem các PR đang mở.

4. **Đối chiếu ghi chú với git.** Tìm chỗ lệch, ví dụ:
   - `STATUS.md` ghi "đang làm X" nhưng git log cho thấy X đã xong hoặc đã bị đổi.
   - `HANDOFF.md` nói có thay đổi chưa commit nhưng `git status` sạch.
   - Có commit mới của người khác chưa được phản ánh trong `STATUS.md`.

5. **Báo cáo ngắn** (tối đa 10 dòng) theo thứ tự:
   - **Đang ở đâu**: giai đoạn và việc vừa xong.
   - **Đang dở**: việc chưa xong và vì sao.
   - **Bước tiếp theo đề xuất**.
   - **Cần chú ý**: chỗ ghi chú lệch git, nhánh bị tụt, thay đổi chưa commit, quyết định ảnh hưởng đến việc sắp làm.
   - **Câu hỏi**: tối đa 2 câu nếu thật sự cần làm rõ.

6. **Chờ xác nhận** của người dùng trước khi bắt đầu sửa code. Với việc lớn hoặc nhiều bước, đề xuất vào Plan Mode để lên kế hoạch trước.
