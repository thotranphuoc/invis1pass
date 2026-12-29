#!/usr/bin/env bash
# guard-bash.sh — PreToolUse, matcher: Bash
# Chặn lệnh nguy hiểm (deny), hỏi lại với lệnh rủi ro (ask).
# Đây là lớp bảo vệ "best effort" (đọc chuỗi lệnh, không hiểu hết mọi cách viết).
# Luôn dùng kèm: permissions.deny, git commit thường xuyên, token/tài khoản quyền tối thiểu.
source "$(dirname "$0")/_lib.sh"
require_jq strict
read_input
[ "$TOOL" = Bash ] || exit 0

CMD="$(tool_field command)"
[ -n "$CMD" ] || exit 0
# shellcheck disable=SC2034  # DETAIL được _lib.sh đọc khi ghi log
DETAIL="$CMD"
CODE="$(strip_heredocs "$CMD")"
ASK_REASON=""

want_ask() { [ -n "$ASK_REASON" ] || ASK_REASON="$1"; }
has() { grep -Eiq -e "$1" <<<"$CODE"; }
B='(^|[^A-Za-z0-9_-])'   # ranh giới đầu từ
E='([^A-Za-z0-9_-]|$)'   # ranh giới cuối từ

# ---------- 1. CẤM TUYỆT ĐỐI (regex trên cả chuỗi lệnh) ----------
has "(curl|wget)[^|;&]*[|][[:space:]]*(sudo[[:space:]]+)?(ba|z|da)?sh${E}" \
  && deny "tải script từ mạng rồi chạy thẳng (curl | sh)"
has "${B}chmod[[:space:]]+(-[A-Za-z]*R[A-Za-z]*|--recursive)[[:space:]]+0?777" \
  && deny "chmod -R 777"
has "${B}(mkfs(\.[a-z0-9]+)?|wipefs|fdisk|parted)[[:space:]]|${B}dd[[:space:]][^;&|]*of=/dev/|>[[:space:]]*/dev/(sd|nvme|hd|disk|mmcblk)" \
  && deny "ghi trực tiếp lên ổ đĩa / định dạng ổ đĩa"
has ":[(][)][[:space:]]*[{]" \
  && deny "fork bomb"
has "drop[[:space:]]+(database|schema)${E}" \
  && deny "DROP DATABASE / SCHEMA"
has "${B}git[[:space:]]+push[^;&|]*[[:space:]](--force|--force-with-lease|-[A-Za-z]*f[A-Za-z]*)(=|[[:space:]]|$)|${B}git[[:space:]]+push[^;&|]*[[:space:]][+][A-Za-z]" \
  && deny "git push --force (ghi đè lịch sử trên remote)"

# ---------- 2. HỎI LẠI (ghi nhận, quyết định ở cuối) ----------
has "${B}git[[:space:]]+reset[[:space:]]+[^;&|]*--hard"                       && want_ask "git reset --hard sẽ xóa thay đổi chưa commit"
has "${B}git[[:space:]]+clean[[:space:]]+[^;&|]*(-[A-Za-z]*f|--force)"        && want_ask "git clean xóa file chưa được theo dõi"
has "${B}git[[:space:]]+checkout[[:space:]]+(-f|--force|--[[:space:]]|[.]([[:space:]]|$))" && want_ask "git checkout ghi đè thay đổi chưa commit"
has "${B}git[[:space:]]+restore" && ! has "--staged"                          && want_ask "git restore ghi đè thay đổi chưa commit"
has "${B}git[[:space:]]+branch[[:space:]]+[^;&|]*-D"                          && want_ask "git branch -D xóa nhánh chưa merge"
has "${B}git[[:space:]]+stash[[:space:]]+(drop|clear)"                        && want_ask "xóa stash"
has "${B}git[[:space:]]+push[^;&|]*([[:space:]]--delete|[[:space:]]:[A-Za-z])" && want_ask "xóa nhánh/tag trên remote"
has "${B}git[[:space:]]+push[^;&|]*[[:space:]:](main|master)${E}"             && want_ask "push thẳng lên nhánh chính"
has "${B}sudo[[:space:]]"                                                      && want_ask "lệnh sudo"
has "(drop|truncate)[[:space:]]+table${E}"                                    && want_ask "DROP / TRUNCATE TABLE"
has "${B}find[[:space:]][^;&|]*([[:space:]]-delete|-exec[[:space:]]+(sudo[[:space:]]+)?rm)" && want_ask "find ... xóa hàng loạt"
has "${B}xargs[[:space:]]+([^;&|]*[[:space:]])?rm${E}"                        && want_ask "xargs rm xóa hàng loạt"
has "${B}npm[[:space:]]+publish"                                              && want_ask "npm publish (phát hành gói)"
has "${B}terraform[[:space:]]+(apply|destroy)"                                && want_ask "terraform apply/destroy (đổi hạ tầng)"
has "${B}kubectl[[:space:]]+delete"                                           && want_ask "kubectl delete"
has "${B}docker[[:space:]]+(system|volume)[[:space:]]+prune"                  && want_ask "docker prune xóa dữ liệu"

# ---------- 3. KIỂM TRA TỪNG LỆNH ĐƠN (token) ----------

# Token có trỏ tới file bí mật (.env, *.pem, ~/.ssh ...) không?
check_token() {
  local t="$1" p abs
  case "$t" in
    -*=*) t="${t#*=}" ;;
    -*) return 0 ;;
  esac
  t="${t#@}"; t="${t#<}"
  [ -n "$t" ] || return 0
  case "$t" in *[*?[]*) p="${t%%[*?[]*}" ;; *) p="$t" ;; esac
  [ -n "$p" ] || return 0
  abs="$(abs_path "$p")"
  if is_sensitive_path "$abs"; then deny "không đọc/ghi file bí mật ($(basename "$abs"))"; fi
}

# Chuyển hướng > >> vào file bí mật.
check_redirects() {
  local i t next
  for ((i = 0; i < ${#TOKENS[@]}; i++)); do
    t="${TOKENS[$i]}"
    case "$t" in
      [0-9]'>'*|'>'*|'&>'*)
        next="${t#*>}"; next="${next#>}"
        [ -n "$next" ] || next="${TOKENS[$((i + 1))]:-}"
        [ -n "$next" ] && check_token "$next"
        ;;
    esac
  done
}

# rm đệ quy: cấm nếu đích là gốc dự án / thư mục cha / home / "/"; hỏi nếu đích không xác định được hoặc không phải thư mục sinh lại được.
rm_check() {
  local recursive=0 a t p abs rel protected=0 unknown=0 notregen=0
  for a in "${args[@]}"; do
    case "$a" in
      --recursive) recursive=1 ;;
      --*) ;;
      -*) case "$a" in *r*|*R*) recursive=1 ;; esac ;;
    esac
  done
  [ "$recursive" = 1 ] || return 0
  for a in "${args[@]}"; do
    case "$a" in -*) continue ;; esac
    t="$(expand_home "$a")"
    case "$t" in *'$'*|*'`'*) unknown=1; continue ;; esac
    case "$t" in *[*?[]*) p="${t%%[*?[]*}" ;; *) p="$t" ;; esac
    [ -n "$p" ] || p="."
    abs="$(abs_path "$p")"
    if [ "$abs" = "/" ] || [ "$abs" = "$HOME_DIR" ] || [ "$abs" = "$PROJECT_DIR" ]; then protected=1; continue; fi
    case "$PROJECT_DIR/" in "$abs"/*) protected=1; continue ;; esac
    rel="$(rel_path "$abs")"
    if [ -z "$rel" ] || ! is_regenerable "$rel"; then notregen=1; fi
  done
  [ "$protected" = 1 ] && deny "rm đệ quy nhắm vào gốc dự án, thư mục cha, home hoặc /"
  [ "$unknown" = 1 ] && want_ask "rm đệ quy với đường dẫn chứa biến (nếu biến rỗng có thể xóa nhầm)"
  [ "$notregen" = 1 ] && want_ask "rm đệ quy xóa thư mục (bản backup sẽ được tạo nếu trong giới hạn dung lượng)"
  return 0
}

READERS=" cat less more head tail bat nl tac grep egrep fgrep rg ag sed awk cp mv scp rsync base64 xxd od hexdump strings source . tar zip "
SKIPFIRST=" grep egrep fgrep rg ag sed awk "

while IFS= read -r seg; do
  [ -n "${seg//[[:space:]]/}" ] || continue
  tokenize "$seg"
  check_redirects
  find_verb
  if [ "$VERB_INDEX" -lt 0 ]; then
    [ "${TOKENS[0]:-}" = env ] && [ "${#TOKENS[@]}" -eq 1 ] && want_ask "env in ra toàn bộ biến môi trường (có thể chứa bí mật)"
    continue
  fi
  verb="${TOKENS[$VERB_INDEX]##*/}"
  args=("${TOKENS[@]:$((VERB_INDEX + 1))}")
  case "$verb" in
    rm) rm_check ;;
    printenv) want_ask "printenv in ra biến môi trường (có thể chứa bí mật)" ;;
  esac
  # Mọi lệnh: cờ kiểu --env-file=.env hoặc --env-file .env (giá trị là đường dẫn file bí mật)
  for ((i = 0; i < ${#args[@]}; i++)); do
    case "${args[$i]}" in
      --env-file|--secret-file|--key-file|--identity-file) check_token "${args[$((i + 1))]:-}" ;;
      -*=*) check_token "${args[$i]}" ;;
    esac
  done
  case "$READERS" in
    *" $verb "*)
      skip=0
      case "$SKIPFIRST" in *" $verb "*) skip=1 ;; esac
      for a in "${args[@]}"; do
        case "$a" in -*) ;; *) if [ "$skip" = 1 ]; then skip=0; continue; fi ;; esac
        check_token "$a"
      done
      ;;
  esac
done < <(split_segments "$CODE")

[ -n "$ASK_REASON" ] && ask "$ASK_REASON"
exit 0
