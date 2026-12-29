# stacks/

Mẫu theo công nghệ, dùng bởi skill `/init-stack` (script `scripts/apply-stack.sh`). Gốc dự án đang áp dụng stack ghi trong `stacks/CURRENT`.

Mỗi thư mục stack gồm:

| File | Vai trò |
| --- | --- |
| `STACK.md` | Mô tả, cách nhận diện, ghi chú |
| `claude-block.md` | Khối "Lệnh thường dùng" chèn vào `CLAUDE.md` (giữa `stack:begin` và `stack:end`) |
| `tester-commands.md` | Khối lệnh chèn vào `.claude/agents/tester.md` |
| `gitignore.add` | Dòng thêm vào `.gitignore` (giữa `# >>> stack` và `# <<< stack <<<`) |
| `OWNED.txt` | Các file ở gốc dự án thuộc stack này (mỗi dòng một đường dẫn) |
| `files/` | Bản sao các file đó, sao chép vào gốc dự án khi áp dụng |

Các stack có sẵn:

| Stack | Dùng khi |
| --- | --- |
| `angular-supabase` | dự án này: Angular + Supabase đã có code; chỉ thêm CI và khối lệnh |

Các stack khác (`node`, `python`, `php`, `nextjs-monorepo`) nằm ở repo template.

Thêm công nghệ mới: cách nhanh nhất là gõ `/init-stack <tên>` trong Claude Code. Skill sẽ copy `_template/`, đề xuất lệnh và cấu hình (đánh dấu chưa kiểm chứng), chờ bạn xác nhận, rồi áp dụng và chạy thử. Làm tay: copy `_template/` thành `stacks/<tên>/`, điền các file trên, rồi chạy `bash scripts/apply-stack.sh <tên>`.

Một stack tạo mới chỉ đáng tin sau khi cài, lint, test chạy thật trên máy và CI xanh. Ghi trạng thái đó trong `STACK.md`. Nếu dùng tốt, gửi stack về repo template bằng pull request.

Hook `format-on-edit` chọn công cụ theo đuôi file (hiện có js, ts, json, css, html, yml, py, go, rs, php). Stack dùng đuôi khác cần thêm một nhánh `case` vào hook.
