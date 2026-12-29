# Nhật ký quyết định

> Quy ước: CHỈ THÊM MỚI, mục mới nằm trên cùng. Không xóa hay sửa nội dung mục cũ. Khi một quyết định bị thay thế, đổi trạng thái mục cũ thành "Superseded bởi D-xxx" và tạo mục mới.
> Chỉ ghi quyết định có ảnh hưởng lâu dài (kiến trúc, công cụ, quy ước, đánh đổi). Việc vặt không ghi ở đây.

## Mẫu một mục

### D-001: <Tên quyết định, ngắn gọn>

- **Ngày:** YYYY-MM-DD
- **Người quyết định:** <tên hoặc nhóm>
- **Trạng thái:** Đang áp dụng / Superseded bởi D-xxx
- **Bối cảnh:** <Vấn đề cần giải quyết, 1-3 câu>
- **Quyết định:** <Chọn gì, 1-2 câu>
- **Lý do:** <Vì sao chọn phương án này>
- **Phương án đã loại:** <Phương án khác và vì sao không chọn>
- **Hệ quả:** <Đánh đổi, việc phải làm theo, rủi ro>

---

(Các quyết định thật bắt đầu từ đây, mục mới nhất ở trên cùng.)

### D-001: Áp dụng template Nam Viet Media v1.5.0 với stack `angular-supabase`

- **Ngày:** 2026-12-29
- **Người quyết định:** chủ dự án
- **Trạng thái:** Đang áp dụng
- **Bối cảnh:** Repo chưa có quy tắc cho Claude Code, chưa có CI và chưa có nơi ghi trạng thái, quyết định.
- **Quyết định:** Chép `.claude/`, `scripts/`, `.github/` và tài liệu khung từ template; tạo stack riêng `angular-supabase`, chỉ sở hữu `ci.yml`.
- **Lý do:** Template chưa có stack Angular. Stack chỉ thêm CI và khối lệnh thì không đụng `package.json` hay cấu hình của dự án.
- **Phương án đã loại:** Stack `node` (ghi đè `package.json`, dùng `node --test`, không hợp Angular CLI).
- **Hệ quả:** Chưa có lint và format tự động; thêm ESLint và Prettier là việc riêng vì sẽ format lại cả repo. Template không tự cập nhật, xem `TEMPLATE_VERSION`.
