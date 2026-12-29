# Quy trình git

## Khi nào được commit, push, mở PR

- Không tự commit, push hay mở pull request khi người dùng chưa yêu cầu. Làm xong việc không có nghĩa là được phép commit: dừng lại và chờ.
- Ngoại lệ, vì người dùng đã chủ động gõ lệnh: `/handoff` được commit các file ghi chú; `/pre-pr` được commit các sửa lỗi bắt buộc. Cả hai vẫn luôn hỏi trước khi push, và không bao giờ mở PR.
- Không force push. Không push thẳng lên `main`.

## Nhánh và commit

- Nhánh: `loại/mô-tả-ngắn` (ví dụ `feat/login-form`). Không làm trực tiếp trên `main`.
- Commit theo dạng `loại: mô tả ngắn`, mô tả viết bằng tiếng Việt, nêu thay đổi và lý do khi cần. Ví dụ: `fix: chặn tham số limit sai định dạng ở API tìm kiếm`.
- Một commit làm một việc logic. Stage theo từng việc hoặc nhóm file thuộc cùng một việc, không dùng `git add -A` hay `git add .`.
- Không commit file cá nhân (`HANDOFF.md`, `CLAUDE.local.md`), file trong `.claude/backups/`, `.claude/logs/`, hay `.env*` (trừ `.env.example`).

| Loại | Dùng khi |
| --- | --- |
| `feat` | thêm tính năng mới |
| `fix` | sửa lỗi cho người dùng |
| `refactor` | sửa code để dễ đọc, gọn hơn hoặc đổi tên, không đổi hành vi |
| `perf` | sửa code để chạy nhanh hơn |
| `test` | thêm hoặc sửa test |
| `docs` | chỉ đổi tài liệu |
| `style` | chỉ đổi định dạng code (khoảng trắng, dấu chấm phẩy), không đổi ý nghĩa. Đổi giao diện là `feat` hoặc `fix` |
| `build` | đổi hệ thống build hoặc phụ thuộc bên ngoài |
| `ci` | đổi cấu hình CI |
| `chore` | việc lặt vặt, cấu hình công cụ, không đụng `src` hay test |
| `revert` | hoàn tác một commit trước |

Loại riêng của dự án (ví dụ `db`) ghi ở mục "Quy ước" trong `CLAUDE.md`.

## Trước khi mở PR

Chạy `/pre-pr` (test, lint, typecheck, build, `reviewer` xem diff của cả nhánh). Mô tả PR viết theo `.claude/rules/pull-request.md`.

## Chi phí CI

Repo private gói Free chỉ có khoảng 2.000 phút Actions mỗi tháng. CI mẫu chỉ chạy theo PR (không chạy lại khi merge vào `main`), nhưng mỗi lần push vào PR vẫn là một lượt CI tốn phút.

- Thay đổi chỉ là tài liệu (`STATUS.md`, `docs/decisions.md`) commit ở máy và gộp vào PR tính năng kế tiếp, không mở PR riêng.
- Chạy test và lint ở máy (`/pre-pr`) tới khi xanh rồi mới push.
- Gom các sửa nhỏ thành một lần push thay vì push từng commit.
