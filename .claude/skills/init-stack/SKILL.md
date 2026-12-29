---
name: init-stack
description: Chọn công nghệ cho dự án từ đặc tả (docs/spec.md), tạo stack mới nếu template chưa có, rồi chỉnh khung sườn theo đó. Chạy khi người dùng gõ /init-stack hoặc nói muốn đổi/chọn công nghệ cho dự án.
disable-model-invocation: true
---

Bạn đang chỉnh khung sườn dự án theo công nghệ được chọn. Việc cơ học do `scripts/apply-stack.sh` làm; bạn lo phần nhận diện, xác nhận và những chỗ cần phán đoán. Tham số người dùng đưa vào: `$ARGUMENTS` (có thể trống).

## Các bước

1. **Xác định stack.**
   - Nếu `$ARGUMENTS` có tên stack, dùng nó.
   - Nếu trống và có `docs/spec.md` (hoặc file đặc tả người dùng chỉ ra): đọc đặc tả, rồi đề xuất 2 đến 3 stack. Mỗi phương án nêu: lý do theo yêu cầu trong đặc tả, ưu và nhược, rủi ro, công cụ cần cài trên máy. Nêu khuyến nghị của bạn nhưng **người dùng (Tech Lead) quyết định**: dừng lại chờ họ chọn, không tự áp dụng. Ghi nhớ các phương án bị loại để đưa vào `docs/decisions.md` ở bước 7.
   - Nếu không có đặc tả: đọc `stacks/CURRENT` và tìm file đặc trưng trong dự án (`package.json`, `pyproject.toml`, `requirements.txt`, `composer.json`, `go.mod`, `Cargo.toml`). Dự án trống hoặc không rõ thì hỏi người dùng, không đoán.
   - Liệt kê stack có sẵn: `ls stacks`. Đọc `stacks/<stack>/STACK.md`.

2. **Stack chưa có trong `stacks/`: tạo mới.** Làm lần lượt, mỗi chỗ phỏng đoán phải nói rõ là phỏng đoán.
   1. Copy `stacks/_template/` thành `stacks/<tên>/` (tên chữ thường, không dấu).
   2. **Đề xuất cấu hình** từ hiểu biết của bạn và từ đặc tả: lệnh cài đặt, test, test một file, lint, format, build; phiên bản tối thiểu của ngôn ngữ và công cụ; file cấu hình cần có (formatter, linter); workflow CI (`files/.github/workflows/ci.yml`). Nếu có công cụ tra cứu web, kiểm tra phiên bản ổn định hiện tại và tên action trên GitHub thay vì dùng số nhớ từ trước. Trình bày thành một bảng, gắn nhãn **"đề xuất, chưa kiểm chứng"**, rồi chờ người dùng xác nhận hoặc sửa. Thiếu thông tin quan trọng thì hỏi, đừng bịa.
   3. Điền các file: `STACK.md`, `claude-block.md`, `tester-commands.md`, `gitignore.add`, `OWNED.txt` và thư mục `files/`. Trong `STACK.md` ghi hai dòng: `Trạng thái: chưa kiểm chứng (<ngày>)` và `Phiên bản tối thiểu: ...`.
   4. **Hook định dạng.** Đọc `.claude/hooks/format-on-edit.sh`: hook chọn công cụ theo đuôi file và hiện có nhánh cho js, ts, json, css, html, yml, py, go, rs, php. Nếu stack mới dùng đuôi khác (ví dụ java, kt, rb, cs, dart), đề xuất thêm một nhánh `case` theo mẫu của `go` và `rs`: chỉ chạy khi công cụ đã cài, không tải gì từ mạng, lỗi chỉ ghi log. Đây là file hook nên **chỉ sửa sau khi người dùng đồng ý rõ**. Sau khi sửa chạy `bash -n` trên file hook, và `shellcheck -S warning` nếu máy có.
   5. Không sửa `stacks/<tên>/` đã có sẵn của stack khác. Không bỏ sót `OWNED.txt`: mọi file trong `files/` phải được liệt kê, và ngược lại.

3. **Xem trước.** Chạy `bash scripts/apply-stack.sh <stack> --dry-run` và tóm tắt cho người dùng: file nào sẽ được chép, file nào của stack cũ sẽ được dời vào `.claude/backups/stack-switch-<mốc>/`, file nào bị giữ nguyên vì đã bị sửa. Xin xác nhận trước khi chạy thật.

4. **Áp dụng.** Chạy `bash scripts/apply-stack.sh <stack>`. Chỉ thêm `--force` khi người dùng đồng ý ghi đè file đã tồn tại. Script không xóa file, chỉ dời vào thư mục backup.

5. **Dọn phần cần phán đoán.**
   - File ở gốc dự án mà script giữ nguyên do đã bị sửa: hỏi người dùng giữ, hợp nhất hay bỏ.
   - Tên dự án trong file cấu hình (`package.json`, `pyproject.toml`, `composer.json`): hỏi tên thật và sửa.
   - Dự án đã có mã thật: không động vào `src/` và `tests/` của người dùng; chỉ báo nếu file mẫu bị trùng.

6. **Kiểm tra.** Trước hết xác nhận phiên bản công cụ đủ yêu cầu (đọc `stacks/<stack>/STACK.md`, ví dụ Python cần 3.11 trở lên: chạy `python3 --version`); nếu thấp hơn thì dừng và báo người dùng cách nâng cấp, đừng chạy cài đặt. Sau đó chạy lệnh cài phụ thuộc rồi lint và test của stack mới (lấy từ `CLAUDE.md`). Báo kết quả thật; nếu công cụ chưa cài trên máy, nói rõ chưa chạy được. Với stack vừa tạo mới, kết quả này là bằng chứng duy nhất: chỉ khi cài, lint và test đều chạy thật thành công mới đổi dòng `Trạng thái` trong `STACK.md` thành `đã chạy được trên máy (<ngày>)`; chưa chạy được thì giữ `chưa kiểm chứng` và nói rõ. Chỉ khi người dùng push và CI xanh mới ghi thêm `CI xanh`.

7. **Ghi quyết định.** Thêm một mục mới ở đầu danh sách trong `docs/decisions.md` theo mẫu: chọn stack nào, lý do (dẫn tới mục trong `docs/spec.md`), phương án đã loại, hệ quả. Stack tạo mới thì ghi rõ là mới và chưa kiểm chứng tới mức nào. Không sửa mục cũ.

8. **Báo cáo ngắn** (tối đa 6 dòng): stack đã chọn, file đã chép hoặc dời, việc người dùng còn phải làm (cài phụ thuộc, đổi tên dự án, commit). Với stack tạo mới, nhắc người dùng gửi `stacks/<tên>/` về repo template bằng pull request để các dự án sau dùng lại.

## Lưu ý

- Sửa `.claude/agents/`, hook hoặc `settings.json` có thể bị hook hỏi xác nhận; đó là bình thường, đừng tìm cách vòng.
- Không tự commit; để người dùng xem diff trước.
