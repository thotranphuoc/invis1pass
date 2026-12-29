#!/usr/bin/env bash
# log-event.sh — PostToolUse (mọi công cụ), PostToolUseFailure, SessionStart, Stop, SessionEnd
# Ghi nhật ký hoạt động, mỗi ngày một file: .claude/logs/activity-YYYY-MM-DD.log
# Mỗi dòng:  thời-gian(+múi giờ) | s=mã-phiên | sự-kiện | công-cụ | trạng-thái | nội-dung đã che bí mật
# Ví dụ:     2026-11-04T11:30:45+0700 | s=1a2b3c4d | PostToolUse | Edit | OK | src/app.ts
# Đặt CLAUDE_HOOK_DEBUG=1 để lưu thêm JSON thô vào .claude/logs/raw-input.jsonl (chỉ dùng khi gỡ lỗi: có thể chứa dữ liệu nhạy cảm).
source "$(dirname "$0")/_lib.sh"
require_jq soft
read_input

STATUS="OK"; DETAIL=""
case "$EVENT" in
  PostToolUseFailure) STATUS="FAIL" ;;
  SessionStart|SessionEnd|Stop) STATUS="-" ;;
esac
if [ -n "$TOOL" ]; then
  DETAIL="$(jq -r '.tool_input.command // .tool_input.file_path // .tool_input.notebook_path // .tool_input.pattern // .tool_input.url // .tool_input.query // ""' <<<"$INPUT" 2>/dev/null)"
  # Đường dẫn trong dự án: ghi dạng tương đối cho gọn
  case "$DETAIL" in
    /*) rel="$(rel_path "$(abs_path "$DETAIL")")"; [ -n "$rel" ] && DETAIL="$rel" ;;
  esac
fi
log_line "$STATUS" "$(redact "$DETAIL")"

if [ "${CLAUDE_HOOK_DEBUG:-0}" = 1 ]; then
  mkdir -p "$LOG_DIR" 2>/dev/null
  printf '%s\n' "$INPUT" | jq -c . >>"$LOG_DIR/raw-input.jsonl" 2>/dev/null
fi
exit 0
