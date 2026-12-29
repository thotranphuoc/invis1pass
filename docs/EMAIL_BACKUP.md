# Sao lưu vault định kỳ qua email

Edge Function `send-vault-backup` gửi **blob vault đã mã hóa** (cùng định dạng với Settings → Export vault)
tới email dự phòng mà user cấu hình trong Settings. Server vẫn không đọc được vault.

## Thành phần (đã deploy 2026-10-05)

| Thành phần | Vị trí |
|---|---|
| Bảng `backup_settings`, cron job `invisipass-vault-backup` (01:00 UTC hằng ngày), hàm `verify_backup_cron_secret` | `supabase/migrations/20261005120000_email_backup.sql` |
| Edge Function (deploy `--no-verify-jwt`) | `supabase/functions/send-vault-backup/index.ts` |
| Giới hạn "Gửi ngay" (giữ lượt trước khi gửi; gửi lỗi vẫn tính lượt) | `supabase/functions/send-vault-backup/manual-slot.ts` |
| Secrets function | `RESEND_API_KEY`, `BACKUP_FROM_EMAIL` |
| Secret cho cron | Sinh ngẫu nhiên trong Postgres, lưu ở Supabase Vault (`invisipass_backup_cron_secret`) — không nằm trong file nào |

## Thay đổi / deploy lại

```bash
cd invisipass
supabase db push                                            # migration mới
supabase functions deploy send-vault-backup --no-verify-jwt --use-api
supabase secrets set BACKUP_FROM_EMAIL="InvisiPass <backup@your-domain>"   # domain phải verified trong Resend
```

## Kiểm tra

- Settings → "Sao lưu vault qua email" → nhập email, Lưu → **Gửi ngay** (giới hạn 1 lần / 10 phút).
- Log: Dashboard → Edge Functions → send-vault-backup → Logs; `select * from cron.job_run_details order by start_time desc;`
- Cột `backup_settings.last_status` = `ok` hoặc nội dung lỗi lần gửi cuối.

## Lưu ý bảo mật

Hộp thư dự phòng phải bật 2FA. Giữ kín tệp backup và không chuyển tiếp cho người khác.
