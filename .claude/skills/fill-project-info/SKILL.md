---
name: fill-project-info
description: Điền thông tin dự án ban đầu (README, đầu CLAUDE.md, nháp kiến trúc, việc đầu tiên trong STATUS.md, tên biến trong .env.example) dựa trên docs/spec.md. Chạy khi người dùng gõ /fill-project-info, sau khi đã chọn stack bằng /init-stack.
disable-model-invocation: true
---

Bạn đang điền thông tin ban đầu cho một dự án mới tạo từ template, dựa trên đặc tả. Nguyên tắc: chỉ dùng thông tin có trong `docs/spec.md`; chỗ đặc tả không nói thì ghi `(cần xác nhận)` thay vì đoán; không thêm yêu cầu mới. Tham số người dùng đưa vào: `$ARGUMENTS` (có thể trống).

## Các bước

1. **Kiểm tra điều kiện.**
   - Đọc `docs/spec.md`. Nếu vẫn còn dạng mẫu (còn các chỗ `<...>` chưa điền), dừng lại và báo: cần điền đặc tả trước.
   - Đọc `stacks/CURRENT`, `stacks/<stack>/STACK.md` và khối stack trong `CLAUDE.md` để biết lệnh cài đặt, test, lint của dự án.
   - Skill này dành cho lần điền đầu tiên. Nếu `README.md`, `docs/architecture.md` hoặc `STATUS.md` đã có nội dung thật (không còn chỗ mẫu), hỏi người dùng có muốn ghi đè không; mặc định là không ghi đè, và chỉ điền các file còn mẫu.
   - Nếu `docs/decisions.md` chưa có mục nào chọn stack, nhắc người dùng chạy `/init-stack` trước; không chặn việc điền.

2. **Tóm tắt và xin xác nhận một lần.** Nêu ngắn gọn thứ bạn rút ra từ đặc tả: tên dự án, mô tả một câu, người dùng, các tính năng ưu tiên cao, ràng buộc, dịch vụ ngoài được nhắc tới. Hỏi người dùng xác nhận **tên dự án** (chữ thường, không dấu, nối bằng gạch ngang, dùng cho tên gói). Chờ trả lời rồi mới sửa file.

3. **Điền các file sau** (chỉ những file này):
   - `README.md`: thay tiêu đề và mô tả bằng của dự án; thay câu giới thiệu về khung sườn bằng một dòng trỏ tới `docs/onboarding.md`. Các mục "Dùng làm template" và "Việc cần làm sau khi tạo dự án" là của template: không tự xóa, chỉ đề xuất xóa trong báo cáo.
   - File khai báo của stack (`package.json`, `pyproject.toml`, `composer.json`): chỉ đổi `name` và `description`. Không đổi phiên bản, phụ thuộc hay lệnh.
   - `CLAUDE.md`: chỉ dòng tiêu đề `# <Tên dự án>` và câu mô tả ngay dưới. Không đụng khối Guardrail, khối stack, mục Quy ước. Giữ file dưới 200 dòng.
   - `docs/architecture.md`: viết bản nháp từ tính năng, ràng buộc và stack: các thành phần chính, luồng dữ liệu, ranh giới giữa các phần. Mọi chỗ bạn suy ra mà đặc tả không nói đều gắn `(cần xác nhận)`. Cột "Vị trí trong repo": chỉ ghi đường dẫn thật sự đang có trong repo (kiểm tra bằng `ls`). Chưa có code thì ghi "chưa có code", KHÔNG tự đặt đường dẫn dự kiến như `src/app/api/...`; vị trí sẽ được điền sau khi code được viết.
   - `STATUS.md`: giai đoạn "Khởi tạo"; mục "Bước tiếp theo" liệt kê 3 đến 7 việc đầu tiên theo thứ tự ưu tiên trong đặc tả. Ghi ngày hôm nay. Không bịa tiến độ; mục "Đã xong" để trống nếu chưa có gì.
   - `.env.example`: thêm **tên** biến cho các dịch vụ ngoài mà đặc tả nhắc tới, ở dạng dòng chú thích (`# TEN_BIEN=`), không có giá trị, không ví dụ trông giống khóa thật. Không sửa các dòng hướng dẫn có sẵn.

4. **Không làm.**
   - Không đọc hay ghi `.env*` (trừ `.env.example`) và `secrets/`.
   - Không điền `.github/CODEOWNERS` khi chưa có tên tài khoản GitHub. Nếu người dùng đưa danh sách, bỏ dấu `#` đúng các dòng và điền đúng tên đó, không thêm tên khác.
   - Không viết quy ước hay gotcha riêng vào `CLAUDE.md`; chỉ đề xuất trong báo cáo để Tech Lead quyết định.
   - Không sửa `docs/spec.md`, hook, `settings.json`, `.mcp.json.example`. Chỉ gợi ý MCP nào đáng bật trong báo cáo.
   - Không commit.

5. **Báo cáo** (tối đa 12 dòng):
   - File đã sửa.
   - Danh sách các chỗ `(cần xác nhận)`, kèm câu hỏi cần trả lời.
   - Việc Tech Lead còn phải làm: `CODEOWNERS`, quy ước trong `CLAUDE.md`, `.env.local` của từng người, MCP và token.
   - Nhắc xem `git diff` trước khi commit.

## Lưu ý

- Đặc tả mơ hồ ở đâu, hỏi hoặc ghi `(cần xác nhận)` ở đó. Không điền cho "có vẻ hợp lý".
- Sửa file hook hoặc `settings.json` có thể bị hook hỏi xác nhận; skill này không cần sửa chúng.
