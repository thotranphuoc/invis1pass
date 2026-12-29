# Bộ hook cho Claude Code

Sáu hook tự chạy ở các thời điểm cố định của Claude Code, để việc chặn lệnh nguy hiểm, backup, format và ghi log xảy ra mà không phụ thuộc Claude có nhớ làm hay không.

| Script | Sự kiện | Việc làm | Khi lỗi |
| --- | --- | --- | --- |
| `format-on-edit.sh` | PostToolUse: Edit, Write, MultiEdit, NotebookEdit | Format file vừa sửa (prettier, ruff/black, gofmt, rustfmt, pint/php-cs-fixer) nếu dự án đã có cấu hình | Chỉ ghi log |
| `backup-before-change.sh` | PreToolUse: Bash, Edit, Write, MultiEdit, NotebookEdit | Sao lưu vào `.claude/backups/<mốc>/` trước khi sửa, ghi đè, xóa, di chuyển; lệnh git nguy hiểm lưu `uncommitted.patch` và `untracked.tar` | Không backup được file có sẵn thì chặn |
| `log-event.sh` | PostToolUse (mọi công cụ), PostToolUseFailure, SessionStart, Stop, SessionEnd | Ghi `.claude/logs/activity-YYYY-MM-DD.log` | Chỉ ghi log |
| `guard-bash.sh` | PreToolUse: Bash | Chặn lệnh nguy hiểm, hỏi lại lệnh rủi ro, chặn đọc/ghi file bí mật qua shell | Chặn |
| `guard-files.sh` | PreToolUse: Read, Edit, Write, MultiEdit, NotebookEdit | Chặn file bí mật, `.git/`, khóa/token trong nội dung; hỏi lại khi sửa hook/settings | Chặn |
| `housekeeping.sh` | SessionStart | Dọn backup quá 14 ngày, log quá 30 ngày | Chỉ ghi log |

`_lib.sh` là thư viện dùng chung, không đăng ký trong `settings.json`.

## Cài đặt

1. Cài `jq` (`brew install jq` hoặc `apt install jq`). Thiếu jq thì các hook bảo vệ chặn luôn, để không có chuyện tưởng được bảo vệ mà thật ra không.
2. Chép thư mục `.claude/hooks/` vào gốc dự án, rồi `chmod +x .claude/hooks/*.sh`.
3. Gộp phần `"hooks"` của `.claude/settings.json` vào file settings của dự án (đừng ghi đè nếu đã có `permissions`).
4. Thêm nội dung `gitignore.snippet.txt` vào `.gitignore`.
5. Mở lại Claude Code trong dự án; gõ `/hooks` để xem danh sách (chỉ để xem, không sửa được ở đó).

Cần bash (đã thử trên bash 5.2, Linux) và các công cụ chuẩn (`date`, `find`, `du`, `cp`, `tar`, `sed`, `awk`, `grep`). Windows: dùng WSL hoặc Git Bash. Chưa thử trên bash 3.2 của macOS.

## Thử nhanh sau khi cài

```bash
# 1) Chặn lệnh nguy hiểm. Mong đợi: thông báo "[hook chặn]" và exit=2
echo '{"session_id":"test","cwd":"'"$PWD"'","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"git push --force origin main"}}' \
  | CLAUDE_PROJECT_DIR="$PWD" .claude/hooks/guard-bash.sh; echo "exit=$?"

# 2) Backup trước khi sửa (đổi README.md thành một file có thật). Mong đợi: có thư mục mới trong .claude/backups
echo '{"session_id":"test","cwd":"'"$PWD"'","hook_event_name":"PreToolUse","tool_name":"Edit","tool_input":{"file_path":"'"$PWD"'/README.md"}}' \
  | CLAUDE_PROJECT_DIR="$PWD" .claude/hooks/backup-before-change.sh; ls .claude/backups

# 3) Xem log. Mỗi dòng: thời gian | phiên | sự kiện | công cụ | trạng thái | nội dung
tail -n 5 .claude/logs/activity-$(date +%F).log
```

## Khôi phục

```bash
ls .claude/backups                                  # các mốc theo thời gian
cat .claude/backups/<mốc>/MANIFEST.txt              # giờ, phiên, công cụ, file đã lưu
cp -a .claude/backups/<mốc>/src/app.ts src/app.ts   # khôi phục một file
git apply .claude/backups/<mốc>/uncommitted.patch   # khôi phục thay đổi chưa commit (sau git reset --hard)
tar -xf .claude/backups/<mốc>/untracked.tar         # khôi phục file chưa theo dõi (sau git clean)
```

## Tùy chỉnh

| Biến môi trường | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `CLAUDE_HOOK_BACKUP_MAX_KB` | 51200 | File lớn hơn mức này không được backup (có ghi log `BACKUP-SKIP`) |
| `CLAUDE_HOOK_BACKUP_DAYS` | 14 | Số ngày giữ backup |
| `CLAUDE_HOOK_LOG_DAYS` | 30 | Số ngày giữ log |
| `CLAUDE_HOOK_DEBUG` | 0 | Đặt 1 để lưu JSON thô vào `.claude/logs/raw-input.jsonl` khi gỡ lỗi (có thể chứa dữ liệu nhạy cảm) |

- File test chứa khóa mẫu bị `guard-files.sh` chặn: thêm đường dẫn vào `.claude/hooks/secret-scan-allow.txt` (mỗi dòng một mẫu, ví dụ `tests/fixtures/*`).
- Muốn thêm mẫu lệnh cấm hoặc mẫu khóa: sửa danh sách trong `guard-bash.sh` và `guard-files.sh`.
- Mọi lần Claude muốn sửa `.claude/hooks/*` hoặc `settings.json` đều bị hỏi lại, để Claude không tự tắt rào chắn.

## Giới hạn cần biết

- Các hook chặn chỉ đọc chuỗi lệnh nên là lớp bảo vệ best effort; lệnh viết vòng (ví dụ qua `python -c`, biến, mã hóa) có thể lọt. Luôn dùng kèm `permissions.deny`, token quyền tối thiểu và git commit thường xuyên.
- Backup trong Bash chỉ bắt được `rm`, `rmdir`, `unlink`, `shred`, `mv`, `cp`, `install`, `truncate`, `tee`, `sed -i` và chuyển hướng `>`. `find -delete` và `xargs rm` bị hỏi lại thay vì backup.
- Các hook cùng khớp một sự kiện chạy song song; đừng viết hook phụ thuộc thứ tự chạy.
- Chuỗi giống khóa bị chặn theo mẫu nên có thể chặn nhầm; xử lý bằng `secret-scan-allow.txt`.
