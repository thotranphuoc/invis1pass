# Trạng thái dự án

> Cập nhật lần cuối: 2026-12-29
> Quy ước: file này được GHI ĐÈ ở mỗi mốc (không ghi nối). Xóa mục đã xong từ lâu. Giữ dưới khoảng 60 dòng. Chi tiết từng task nằm ở tracker, không chép lại ở đây.

## Giai đoạn hiện tại

App đã có đủ các màn hình chính. Đang đưa quy trình làm việc của template Nam Viet Media vào repo.

## Đã xong (gần đây)

- Chống mất dữ liệu khi lưu vault, xem D-002 (2026-12-29, chưa commit)
- Áp dụng template v1.5.0 (2026-12-29, chưa commit)
- Sao lưu vault qua email: migration và Edge Function (deploy 2026-10-05, xem [docs/EMAIL_BACKUP.md](docs/EMAIL_BACKUP.md))

## Đang làm

| Việc | Người phụ trách | Nhánh / PR | Trạng thái |
| --- | --- | --- | --- |
| Biometric, TOTP và quét QR, Health, lịch sử mật khẩu, backup email | (cần xác nhận) | `main`, chưa commit | code có ở máy, chưa có trên GitHub |

## Bị chặn

Không có.

## Bước tiếp theo

1. Commit phần code đang chỉ có ở máy, tách theo từng tính năng, trên nhánh riêng.
2. Xử lý phần còn lại của kết quả rà soát code ngày 2026-12-29.
3. Cập nhật Angular lên bản vá mới nhất (`npm audit`).
4. Thêm SQL và RLS của bảng `user_settings` vào repo.

## Liên kết

- Repo: https://github.com/thotranphuoc/invis1pass
- Quyết định kiến trúc: [docs/decisions.md](docs/decisions.md)
- Đặc tả: [docs/spec.md](docs/spec.md)
