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

### D-003: Mở khóa sinh trắc dùng WebAuthn PRF

- **Ngày:** 2026-12-29
- **Người quyết định:** chủ dự án
- **Trạng thái:** Đang áp dụng
- **Bối cảnh:** Mở khóa sinh trắc cần một khóa vault lưu trên thiết bị, mà việc mở nó phải thật sự phụ thuộc vào bước quét.
- **Quyết định:** Khóa bọc được sinh từ đầu ra PRF của passkey qua HKDF ở mỗi lần quét và không được lưu. Bản ghi `invisipass_biometric_v2:<uid>` gắn với user. Bản ghi định dạng cũ bị xóa khi mở app.
- **Lý do:** Dữ liệu trong localStorage không đủ để mở vault nếu thiếu thiết bị và bước quét.
- **Phương án đã loại:** Dùng cách lưu khác khi thiết bị không có PRF (yếu hơn mà người dùng không biết); `user.id` cố định cho passkey (ghi đè passkey đồng bộ của thiết bị khác).
- **Hệ quả:** Thiết bị không có PRF chỉ dùng passcode; app không mời lại cho tới khi trình duyệt cập nhật. Người từng bật sinh trắc phải bật lại và nên đổi passcode. PRF không bảo vệ vault đang mở trước mã độc chạy trong trang.

### D-002: Lưu vault có kiểm tra phiên bản và gộp ba chiều

- **Ngày:** 2026-12-29
- **Người quyết định:** chủ dự án
- **Trạng thái:** Đang áp dụng
- **Bối cảnh:** Cả vault nằm trong một dòng. Upsert làm thiết bị lưu sau ghi đè thay đổi của thiết bị lưu trước.
- **Quyết định:** Dùng `updated_at` làm phiên bản; lệch thì tải bản mới, gộp theo từng mục và từng trường, rồi ghi lại.
- **Lý do:** Không cần đổi schema hay định dạng mã hóa. Server không đọc được vault nên việc gộp phải làm ở client.
- **Phương án đã loại:** Cột `version` riêng (cần migration); báo lỗi và bắt người dùng tải lại (mất thao tác vừa làm).
- **Hệ quả:** Khi hai bên sửa cùng một trường, bản trên thiết bị đang lưu thắng; riêng mật khẩu bị thay được đưa vào lịch sử. Mục bị xóa một bên và sửa bên kia thì được giữ. Bản app cũ còn trong cache vẫn upsert cho tới khi tự cập nhật.

### D-001: Áp dụng template Nam Viet Media v1.5.0 với stack `angular-supabase`

- **Ngày:** 2026-12-29
- **Người quyết định:** chủ dự án
- **Trạng thái:** Đang áp dụng
- **Bối cảnh:** Repo chưa có quy tắc cho Claude Code, chưa có CI và chưa có nơi ghi trạng thái, quyết định.
- **Quyết định:** Chép `.claude/`, `scripts/`, `.github/` và tài liệu khung từ template; tạo stack riêng `angular-supabase`, chỉ sở hữu `ci.yml`.
- **Lý do:** Template chưa có stack Angular. Stack chỉ thêm CI và khối lệnh thì không đụng `package.json` hay cấu hình của dự án.
- **Phương án đã loại:** Stack `node` (ghi đè `package.json`, dùng `node --test`, không hợp Angular CLI).
- **Hệ quả:** Chưa có lint và format tự động; thêm ESLint và Prettier là việc riêng vì sẽ format lại cả repo. Template không tự cập nhật, xem `TEMPLATE_VERSION`.
