#!/usr/bin/env bash
# housekeeping.sh — SessionStart
# Dọn bản backup và log cũ để không phình ổ đĩa.
#   CLAUDE_HOOK_BACKUP_DAYS (mặc định 14) | CLAUDE_HOOK_LOG_DAYS (mặc định 30)
source "$(dirname "$0")/_lib.sh"
require_jq soft
read_input

DAYS_B="${CLAUDE_HOOK_BACKUP_DAYS:-14}"
DAYS_L="${CLAUDE_HOOK_LOG_DAYS:-30}"
REMOVED_B=0; REMOVED_L=0

# Chỉ xóa khi đường dẫn đúng dạng <dự án>/.claude/backups (phòng biến rỗng/sai).
case "$BACKUP_ROOT" in
  */.claude/backups)
    if [ -d "$BACKUP_ROOT" ]; then
      REMOVED_B="$(find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -mtime +"$DAYS_B" -print -exec rm -rf {} + 2>/dev/null | wc -l | tr -d ' ')"
    fi ;;
esac
case "$LOG_DIR" in
  */.claude/logs)
    if [ -d "$LOG_DIR" ]; then
      REMOVED_L="$(find "$LOG_DIR" -maxdepth 1 -type f \( -name 'activity-*.log' -o -name 'raw-input.jsonl' \) -mtime +"$DAYS_L" -print -delete 2>/dev/null | wc -l | tr -d ' ')"
    fi ;;
esac

if [ "${REMOVED_B:-0}" != 0 ] || [ "${REMOVED_L:-0}" != 0 ]; then
  log_line "CLEANUP" "đã xóa ${REMOVED_B} mốc backup (> ${DAYS_B} ngày), ${REMOVED_L} file log (> ${DAYS_L} ngày)"
fi
exit 0
