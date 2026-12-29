# Kiến trúc

> Giữ ngắn. Chỉ ghi những gì không đọc được trực tiếp từ code. Quyết định và lý do nằm ở [decisions.md](decisions.md).

## Mục tiêu hệ thống

Quản lý mật khẩu cá nhân theo mô hình zero-knowledge: mã hóa và giải mã trên thiết bị, server chỉ giữ blob đã mã hóa.

## Thành phần chính

| Thành phần | Trách nhiệm | Vị trí trong repo |
| --- | --- | --- |
| Mã hóa | PBKDF2-SHA256 sinh khóa từ passcode, AES-256-CBC cho vault | `src/app/core/services/encryption.service.ts` |
| Trạng thái vault | Giữ khóa và dữ liệu rõ trong bộ nhớ, lưu, khóa, khôi phục bản nháp | `src/app/core/services/vault-state.service.ts` |
| Mở khóa sinh trắc | WebAuthn PRF: khóa bọc sinh ra ở mỗi lần quét, không lưu (D-003) | `src/app/core/services/biometric.service.ts` |
| Đăng nhập | Supabase Auth, email và mật khẩu | `src/app/core/services/auth.service.ts` |
| Màn hình | login, signup, passcode, dashboard, entry-form, health, settings | `src/app/features/` |
| Backup email | Gửi blob đã mã hóa tới email dự phòng, theo cron hoặc bấm tay | `supabase/functions/send-vault-backup/` |

## Luồng dữ liệu

1. Đăng nhập Supabase, rồi nhập passcode 8 số.
2. Tải dòng `vault` của user (`salt`, `encrypted`, `iv`), sinh khóa và giải mã trong trình duyệt.
3. Mỗi lần sửa: mã hóa lại **toàn bộ** vault rồi cập nhật dòng đó, chỉ khi `updated_at` chưa đổi. Nếu thiết bị khác đã lưu trước: tải về, gộp (`vault-merge.ts`) rồi ghi lại.
4. Khóa (tự động, bấm tay, đăng xuất): xóa khóa và dữ liệu rõ khỏi bộ nhớ. Khi khóa tự động, thay đổi chưa lưu được giữ lại ở dạng mã hóa trong bộ nhớ và gộp vào lần mở khóa sau.

## Phụ thuộc bên ngoài

- Supabase: Auth, Postgres (`vault`, `user_settings`, `error_logs`, `backup_settings`), Edge Functions, Vault, pg_cron.
- Resend: gửi email backup. Secret đặt bằng `supabase secrets`.
- Have I Been Pwned: chỉ gửi 5 ký tự đầu của SHA-1.
- Google: Fonts và dịch vụ favicon.
- Vercel: hosting, biến môi trường, header bảo mật (`vercel.json`).

## Gotcha

- `ng serve` không áp dụng CSP và `Permissions-Policy` của `vercel.json`; tính năng chạy ở máy vẫn có thể bị chặn trên production.
- `src/environments/` không có trong git. Bản clone mới phải chạy `node scripts/set-env.js` trước khi test hoặc build.
- `vault`, `error_logs`, `user_settings` được tạo tay trong SQL Editor, không có trong migrations. SQL của `user_settings` chưa có trong repo.
- Migration backup ghi cứng URL của project Supabase; tạo project mới phải sửa URL trong cron job.
- Edge Function deploy với `--no-verify-jwt`, tự kiểm quyền trong code.
