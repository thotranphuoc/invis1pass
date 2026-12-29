# Đóng góp

## Quy trình

1. Tạo nhánh từ `main`: `loại/mô-tả-ngắn` (`feat/`, `fix/`, `docs/`, `chore/`).
2. Commit nhỏ, theo dạng `loại: mô tả` bằng tiếng Việt (xem `.claude/rules/git-workflow.md`).
3. Chạy lint và test trước khi push.
4. Mở PR theo mẫu; cần ít nhất một người review. Không push thẳng lên `main`.
5. Cập nhật `STATUS.md` khi đổi tiến độ; thêm `docs/decisions.md` khi có quyết định kiến trúc.

## Dùng Claude Code trong dự án

- Cấu hình dùng chung nằm trong `.claude/` và `CLAUDE.md` (commit). Cấu hình cá nhân nằm trong `CLAUDE.local.md` và `.claude/settings.local.json` (không commit).
- Thêm rule vào `CLAUDE.md` khi Claude lặp lại cùng một lỗi. Giữ file dưới khoảng 200 dòng; phần chi tiết chuyển sang `.claude/rules/`.
- Sửa hook hoặc `settings.json` phải qua PR và có người review như code thật; hook chạy với quyền của người dùng trên máy họ.
- Không đưa secret vào repo. Lỡ commit: thu hồi và tạo lại secret, rồi báo tech lead.
