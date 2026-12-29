#!/usr/bin/env bash
# backup-before-change.sh — PreToolUse, matcher: Bash và Edit|Write|MultiEdit|NotebookEdit
# Sao lưu file TRƯỚC khi bị sửa / ghi đè / xóa / di chuyển:
#   .claude/backups/<YYYYMMDD-HHMMSS-pid>/<đường/dẫn/tương/đối>  (+ MANIFEST.txt ghi giờ, phiên, công cụ)
# Với lệnh git nguy hiểm (reset --hard, clean, checkout --, restore): lưu uncommitted.patch và untracked.tar.
# Khôi phục: cp -a .claude/backups/<mốc>/<file> <file>   |   git apply .claude/backups/<mốc>/uncommitted.patch
# Giới hạn: file > CLAUDE_HOOK_BACKUP_MAX_KB (mặc định 51200 KB = 50 MB) bị bỏ qua và có ghi log.
# Không thể backup được file đã tồn tại => CHẶN thao tác (exit 2): thà dừng còn hơn mất dữ liệu.
source "$(dirname "$0")/_lib.sh"
require_jq strict
read_input

BACKUP_TS="$(date +%Y%m%d-%H%M%S)-$$"
DEST_DIR="$BACKUP_ROOT/$BACKUP_TS"
MAX_KB="${CLAUDE_HOOK_BACKUP_MAX_KB:-51200}"
FAILED=()
TARGETS=()

backup_one() {
  local src="$1" rel kb dest
  [ -f "$src" ] || [ -d "$src" ] || return 0            # chỉ file thường và thư mục (bỏ /dev/null...)
  case "$BACKUP_ROOT/" in "$src"/*) return 0 ;; esac     # đích backup nằm trong nguồn: bỏ qua
  rel="$(rel_path "$src")"
  [ "$rel" = "." ] && return 0
  [ -n "$rel" ] || rel="_outside$src"
  case "$rel" in .claude/backups|.claude/backups/*|.claude/logs|.claude/logs/*|.git|.git/*) return 0 ;; esac
  is_regenerable "$rel" && return 0
  kb="$(du -sk "$src" 2>/dev/null | cut -f1)"; kb="${kb:-0}"
  if [ "$kb" -gt "$MAX_KB" ]; then
    log_line "BACKUP-SKIP" "$rel (${kb}KB > ${MAX_KB}KB)"
    return 0
  fi
  dest="$DEST_DIR/$rel"
  if mkdir -p "$(dirname "$dest")" && cp -a "$src" "$dest" 2>/dev/null; then
    printf '%s | s=%s | %s | %s\n' "$(now)" "${SESSION:--}" "$TOOL" "$rel" >>"$DEST_DIR/MANIFEST.txt"
    log_line "BACKUP" "$rel -> .claude/backups/$BACKUP_TS/"
  else
    FAILED+=("$rel")
  fi
}

# Thêm một token vào danh sách đích (mở rộng ~, glob; bỏ qua cờ và biến chưa biết giá trị).
emit_target() {
  local t="$1" m
  case "$t" in -*|'') return 0 ;; esac
  t="$(expand_home "$t")"
  case "$t" in *'$'*|*'`'*) return 0 ;; esac
  case "$t" in
    *[*?[]*)
      while IFS= read -r m; do
        [ -n "$m" ] && TARGETS+=("$(abs_path "$m")")
      done < <(cd "$CWD" 2>/dev/null && compgen -G "$t")
      ;;
    *) TARGETS+=("$(abs_path "$t")") ;;
  esac
}

collect_bash_targets() {
  local seg verb a i t last inplace has_e skip
  while IFS= read -r seg; do
    [ -n "${seg//[[:space:]]/}" ] || continue
    tokenize "$seg"
    # Chuyển hướng ghi đè ">" (không phải ">>") vào file đã có
    for ((i = 0; i < ${#TOKENS[@]}; i++)); do
      a="${TOKENS[$i]}"
      case "$a" in
        '>>'*|[0-9]'>>'*|'&>>'*) ;;
        [0-9]'>'*|'>'*|'&>'*)
          t="${a#*>}"
          [ -n "$t" ] || t="${TOKENS[$((i + 1))]:-}"
          [ -n "$t" ] && emit_target "$t"
          ;;
      esac
    done
    find_verb
    [ "$VERB_INDEX" -ge 0 ] || continue
    verb="${TOKENS[$VERB_INDEX]##*/}"
    args=("${TOKENS[@]:$((VERB_INDEX + 1))}")
    case "$verb" in
      rm|rmdir|unlink|shred|mv|truncate)
        for a in "${args[@]}"; do emit_target "$a"; done ;;
      tee)
        inplace=0
        for a in "${args[@]}"; do case "$a" in -a|--append) inplace=1 ;; esac; done
        if [ "$inplace" = 0 ]; then for a in "${args[@]}"; do emit_target "$a"; done; fi ;;
      cp|install)
        last=""
        for a in "${args[@]}"; do case "$a" in -*) ;; *) last="$a" ;; esac; done
        [ -n "$last" ] && emit_target "$last" ;;
      sed)
        inplace=0; has_e=0
        for a in "${args[@]}"; do
          case "$a" in
            --in-place*|-i*|-[nEsrz]*i*) inplace=1 ;;
            -e|-f|--expression*|--file*) has_e=1 ;;
          esac
        done
        if [ "$inplace" = 1 ]; then
          skip=1; [ "$has_e" = 1 ] && skip=0
          for a in "${args[@]}"; do
            case "$a" in -*) continue ;; esac
            if [ "$skip" = 1 ]; then skip=0; continue; fi
            emit_target "$a"
          done
        fi ;;
    esac
  done < <(split_segments "$(strip_heredocs "$1")")
}

# Lệnh git có thể làm mất thay đổi chưa commit: lưu bản vá + file chưa theo dõi.
git_snapshot() {
  git -C "$PROJECT_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1 || return 0
  mkdir -p "$DEST_DIR" || return 0
  if ! git -C "$PROJECT_DIR" diff HEAD --quiet 2>/dev/null; then
    git -C "$PROJECT_DIR" diff HEAD --binary >"$DEST_DIR/uncommitted.patch" 2>/dev/null
    if [ -s "$DEST_DIR/uncommitted.patch" ]; then
      log_line "BACKUP" "git diff HEAD -> .claude/backups/$BACKUP_TS/uncommitted.patch"
    else
      rm -f "$DEST_DIR/uncommitted.patch"
    fi
  fi
  if [ -n "$(git -C "$PROJECT_DIR" ls-files --others --exclude-standard -- . ':(exclude).claude/backups' ':(exclude).claude/logs' | head -n 1)" ]; then
    git -C "$PROJECT_DIR" ls-files --others --exclude-standard -z -- . ':(exclude).claude/backups' ':(exclude).claude/logs' \
      | (cd "$PROJECT_DIR" && tar --null -T - -cf "$DEST_DIR/untracked.tar" 2>/dev/null)
    if [ -f "$DEST_DIR/untracked.tar" ]; then
      if [ "$(wc -c <"$DEST_DIR/untracked.tar")" -gt $((MAX_KB * 1024)) ]; then
        rm -f "$DEST_DIR/untracked.tar"
        log_line "BACKUP-SKIP" "file chưa theo dõi quá ${MAX_KB}KB"
      else
        log_line "BACKUP" "file chưa theo dõi -> .claude/backups/$BACKUP_TS/untracked.tar"
      fi
    fi
  fi
}

case "$TOOL" in
  Edit|Write|MultiEdit|NotebookEdit)
    FILE="$(jq -r '.tool_input.file_path // .tool_input.notebook_path // ""' <<<"$INPUT" 2>/dev/null)"
    [ -n "$FILE" ] && backup_one "$(abs_path "$FILE")"
    ;;
  Bash)
    CMD="$(tool_field command)"
    [ -n "$CMD" ] || exit 0
    collect_bash_targets "$CMD"
    for t in "${TARGETS[@]}"; do backup_one "$t"; done
    if grep -Eiq '(^|[^A-Za-z0-9_-])git[[:space:]]+(reset[[:space:]]+[^;&|]*--hard|clean[[:space:]]|checkout[[:space:]]+(-f|--force|--[[:space:]]|[.]([[:space:]]|$))|restore[[:space:]])' <<<"$CMD"; then
      git_snapshot
    fi
    ;;
  *) exit 0 ;;
esac

if [ "${#FAILED[@]}" -gt 0 ]; then
  # shellcheck disable=SC2034  # DETAIL được _lib.sh đọc khi ghi log
  DETAIL="${FAILED[*]}"
  deny "không backup được: ${FAILED[*]}. Kiểm tra quyền ghi và dung lượng ổ đĩa trong .claude/backups"
fi
exit 0
