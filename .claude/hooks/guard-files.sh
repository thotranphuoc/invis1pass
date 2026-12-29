#!/usr/bin/env bash
# guard-files.sh — PreToolUse, matcher: Read|Edit|Write|MultiEdit|NotebookEdit
# 1) Không cho đọc/ghi file bí mật (.env, *.pem, ~/.ssh ...).
# 2) Không cho ghi vào .git/.
# 3) Hỏi lại khi Claude muốn sửa chính hook/settings (tránh tự tắt rào chắn).
# 4) Chặn nếu nội dung sắp ghi chứa khóa/token thật (AWS, GitHub, Slack, Google, private key...).
source "$(dirname "$0")/_lib.sh"
require_jq strict
read_input

FILE="$(jq -r '.tool_input.file_path // .tool_input.notebook_path // ""' <<<"$INPUT" 2>/dev/null)"
[ -n "$FILE" ] || exit 0
ABS="$(abs_path "$FILE")"
REL="$(rel_path "$ABS")"
# shellcheck disable=SC2034  # DETAIL được _lib.sh đọc khi ghi log
DETAIL="$ABS"

# 1. File bí mật
if is_sensitive_path "$ABS"; then
  deny "$TOOL bị chặn: file bí mật ($(basename "$ABS")). Dùng biến môi trường hoặc file .env.example thay thế"
fi

[ "$TOOL" = Read ] && exit 0

# 2. Thư mục .git
case "$ABS" in
  */.git|*/.git/*) deny "không sửa trực tiếp thư mục .git" ;;
esac

# Ngoại lệ cho việc quét khóa: file test/fixture chứa khóa mẫu có chủ đích.
# Liệt kê mỗi dòng một mẫu đường dẫn (so với gốc dự án) trong .claude/hooks/secret-scan-allow.txt, ví dụ: tests/fixtures/*
# File này nằm trong .claude/hooks nên Claude muốn sửa cũng phải được bạn xác nhận (xem mục 3).
SKIP_SCAN=0
ALLOW_FILE="$PROJECT_DIR/.claude/hooks/secret-scan-allow.txt"
if [ -f "$ALLOW_FILE" ] && [ -n "$REL" ]; then
  while IFS= read -r glob || [ -n "$glob" ]; do
    case "$glob" in ''|'#'*) continue ;; esac
    # shellcheck disable=SC2254  # cố ý: $glob là mẫu so khớp
    case "$REL" in $glob) SKIP_SCAN=1; break ;; esac
  done <"$ALLOW_FILE"
fi

# 4. Quét nội dung sắp ghi (Write: content; Edit: new_string; MultiEdit: edits[].new_string)
TEXT="$(jq -r '[.tool_input.content, .tool_input.new_string, (.tool_input.edits[]?.new_string)] | map(select(. != null)) | join("\n")' <<<"$INPUT" 2>/dev/null)"
if [ -n "$TEXT" ] && [ "$SKIP_SCAN" = 0 ]; then
  while IFS='|' read -r name pat; do
    if grep -Eq -e "$pat" <<<"$TEXT"; then
      deny "nội dung sắp ghi vào '${REL:-$ABS}' có vẻ chứa $name. Dùng placeholder như <TOKEN> và đọc giá trị từ biến môi trường"
    fi
  done <<'PATTERNS'
khóa truy cập AWS|AKIA[0-9A-Z]{16}
private key|-----BEGIN ([A-Z]+ )*PRIVATE KEY-----
token GitHub|gh[pousr]_[A-Za-z0-9]{36,}
token GitHub (fine-grained)|github_pat_[A-Za-z0-9_]{22,}
khóa API dạng sk-|sk-[A-Za-z0-9_-]{24,}
token Slack|xox[baprs]-[A-Za-z0-9-]{10,}
khóa API Google|AIza[0-9A-Za-z_-]{35}
token Supabase|sbp_[a-f0-9]{40}
JWT|eyJ[A-Za-z0-9_-]{10,}[.]eyJ[A-Za-z0-9_-]{10,}[.][A-Za-z0-9_-]{10,}
PATTERNS
fi

# 3. Hook / settings: hỏi người dùng trước khi cho sửa
case "$REL" in
  .claude/hooks/*|.claude/settings.json|.claude/settings.local.json)
    ask "Claude đang muốn sửa cấu hình hook/settings ($REL). Chỉ đồng ý nếu chính bạn yêu cầu" ;;
esac
exit 0
