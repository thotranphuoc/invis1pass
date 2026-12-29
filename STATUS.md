# Trạng thái dự án

> Cập nhật lần cuối: 2026-12-29
> Quy ước: file này được GHI ĐÈ ở mỗi mốc (không ghi nối). Xóa mục đã xong từ lâu. Giữ dưới khoảng 60 dòng. Chi tiết từng task nằm ở tracker, không chép lại ở đây.

## Giai đoạn hiện tại

App đã có đủ các màn hình chính. Đang đưa quy trình làm việc của template Nam Viet Media vào repo.

## Đã xong (gần đây)

- Mở khóa sinh trắc bằng WebAuthn PRF, xem D-003 (2026-12-29)
- Sửa các lỗi do rà soát code tìm ra, cập nhật Angular 21.2.28 (2026-12-29)
- Chống mất dữ liệu khi lưu vault, xem D-002 (2026-12-29)
- Áp dụng template v1.5.0 (2026-12-29)
- Sao lưu vault qua email (deploy 2026-10-05, cập nhật 2026-12-29, xem [docs/EMAIL_BACKUP.md](docs/EMAIL_BACKUP.md))

## Đang làm

| Việc | Người phụ trách | Nhánh / PR | Trạng thái |
| --- | --- | --- | --- |
| Đưa các tính năng đang chỉ có ở máy lên GitHub | chủ dự án | `feat/vault-upgrade` | chờ PR và gộp |

## Bị chặn

Không có.

## Bước tiếp theo

1. Gộp `feat/vault-upgrade`; Vercel tự deploy production từ `main`.
2. Thêm SQL và RLS của bảng `user_settings` vào repo.

## Liên kết

- Repo: https://github.com/thotranphuoc/invis1pass
- Quyết định kiến trúc: [docs/decisions.md](docs/decisions.md)
- Đặc tả: [docs/spec.md](docs/spec.md)
