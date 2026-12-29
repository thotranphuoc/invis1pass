---
name: handoff
description: Kết thúc session đúng cách. Cập nhật STATUS.md, HANDOFF.md, docs/decisions.md, kiểm tra git và commit. Chạy khi người dùng gõ /handoff hoặc nói muốn kết thúc session, chuyển giao công việc.
disable-model-invocation: true
---

Bạn đang kết thúc một session làm việc. Mục tiêu: người (hoặc session) kế tiếp tiếp tục được ngay mà không phải đoán. Chỉ ghi những gì đã xảy ra và đã kiểm chứng; không bịa tiến độ.

## Các bước

1. **Xem hiện trạng git.** Chạy `git status`, `git diff --stat` và `git log -5 --oneline`. Ghi nhận nhánh hiện tại và các thay đổi chưa commit.

2. **Cập nhật `STATUS.md` (GHI ĐÈ, không ghi nối).**
   - Giữ đúng các mục: Giai đoạn hiện tại, Đã xong (gần đây), Đang làm, Bị chặn, Bước tiếp theo, Liên kết.
   - Xóa các mục đã xong từ lâu; giữ file ngắn (dưới khoảng 60 dòng).
   - Cập nhật ngày và tên người cập nhật.
   - Không chép lại chi tiết task: chỉ trỏ tới tracker (issue/PR).

3. **Ghi đè `HANDOFF.md`** (file cá nhân, rất ngắn):
   - Việc đang làm dở, dừng ở đâu (file, hàm, dòng nếu có).
   - Thay đổi chưa commit và lý do chưa commit.
   - Lệnh cần chạy để tiếp tục (ví dụ lệnh test đang fail).
   - Điều cần lưu ý (bẫy, giả định chưa kiểm chứng).

4. **Cập nhật `docs/decisions.md` (CHỈ THÊM MỚI).** Nếu session có quyết định quan trọng, thêm một mục theo mẫu trong file: ngày, quyết định, lý do, phương án đã loại. Không xóa hay sửa mục cũ; nếu quyết định mới thay thế quyết định cũ, đánh dấu mục cũ là "superseded bởi <mục mới>". Nếu không chắc một việc có phải quyết định quan trọng không, hỏi người dùng.

5. **Kiểm tra file cá nhân không bị commit.** Chạy `git check-ignore HANDOFF.md CLAUDE.local.md`. Nếu chưa được ignore, báo người dùng và đề xuất thêm vào `.gitignore`; không tự ý commit các file này.

6. **Commit.**
   - Liệt kê các file sẽ commit và xin xác nhận nếu có file ngoài dự kiến.
   - Stage các file theo từng việc hoặc nhóm việc cụ thể, không dùng `git add -A` hay `git add .`.
   - Viết commit message theo `.claude/rules/git-workflow.md`: `loại: mô tả` bằng tiếng Việt, nêu thay đổi và lý do.
   - Không commit nếu có dấu hiệu secret, API key, file `.env`.

7. **Push: luôn hỏi trước.** Hỏi người dùng có muốn push lên nhánh hiện tại không. Không bao giờ force push. Không push thẳng lên nhánh chính (main/master) nếu chưa được xác nhận rõ.

8. **Báo cáo ngắn** (tối đa 6 dòng): đã cập nhật file nào, đã commit gì, đã push hay chưa, và bước đầu tiên của session sau.
