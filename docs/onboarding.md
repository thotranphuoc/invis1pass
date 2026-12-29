# Onboarding cho thành viên mới

## 1. Chuẩn bị máy

- Git, `jq`, Claude Code, Node 22.12 trở lên hoặc 24. Đổi schema hoặc Edge Function cần thêm Supabase CLI.
- macOS: `brew install jq`. Ubuntu/Debian: `apt install jq`. Windows: dùng WSL hoặc Git Bash.
- Thiếu `jq` thì hook bảo vệ chặn mọi thao tác của Claude.

## 2. Lấy mã và cài đặt

```bash
git clone <repo> && cd <repo>
chmod +x .claude/hooks/*.sh scripts/*.sh
npm ci
cp .env.example .env         # điền SUPABASE_URL và SUPABASE_ANON_KEY; không commit
npm start                    # sinh src/environments/ từ .env rồi chạy app
```

## 3. Kiểm tra hook đã nạp

Mở Claude Code trong thư mục dự án, gõ `/hooks`: phải thấy các hook `guard-bash`, `guard-files`, `backup-before-change`, `format-on-edit`, `log-event`. Chạy 3 lệnh thử nhanh trong `.claude/hooks/README.md`.

## 4. Kết nối MCP (tùy chọn)

- `.mcp.json.example` là mẫu. Copy thành `.mcp.json` rồi chọn server cần dùng.
- Không ghi token vào file cấu hình. Token đặt trong biến môi trường của máy bạn; mỗi người một token, quyền tối thiểu.

## 5. Bắt đầu làm việc

1. Chạy `/pickup` để biết dự án đang ở đâu.
2. Làm trên nhánh riêng (`loại/mô-tả`), xem `CONTRIBUTING.md`.
3. Trước khi mở pull request: `/pre-pr`.
4. Kết thúc session: `/handoff`.

## 6. Cần biết

- Mọi thay đổi trong `.claude/hooks/` và `settings.json` đều bị hỏi xác nhận.
- Bản backup tự động nằm ở `.claude/backups/`, log ở `.claude/logs/` (không commit).

## 7. Chi phí Actions

- Repo này đang public nên Actions miễn phí. Các ghi chú dưới đây áp dụng nếu chuyển sang private.
- Repo private gói Free: khoảng 2.000 phút/tháng và 0,5 GB storage. Runner macOS tính gấp 10 lần Linux. Repo public thì Actions miễn phí.
- CI mẫu chỉ chạy khi có PR hoặc khi chạy tay, hủy lượt cũ khi push thêm, và bỏ qua job nặng với PR chỉ sửa tài liệu. Mỗi lần push vào PR vẫn là một lượt CI, nên chạy `/pre-pr` xanh ở máy rồi mới push.
- Đặt cảnh báo ở Settings > Billing and plans > Budgets. Xem phút theo workflow ở Billing > Usage (lọc theo repository và workflow).
- Dấu hiệu bị chặn billing: mọi job fail sau khoảng 3 giây với thông báo về thanh toán hoặc spending limit.
- Artifact: đặt `retention-days` thấp (ví dụ 1), không upload file lớn ở mỗi PR; chỉ upload khi chạy tay.
- Vì không chạy CI khi merge, `main` không được kiểm sau merge: chỉ merge PR đã xanh. Repo private gói Free không bật được branch protection. Nếu đã bật required check, giữ lọc theo `if:` ở cấp job (job bị bỏ qua tính là đạt), đừng dùng `paths-ignore` ở cấp workflow vì check không xuất hiện và PR bị treo.
- Job `changes` trong `ci.yml` chỉ bỏ qua khi mọi file đổi là tài liệu. Khi dự án lớn thêm nhiều job, thu hẹp bộ lọc theo khu vực (app, api, db...). Job nào đọc mã của thư mục khác thì bộ lọc của nó phải gồm cả thư mục đó.
