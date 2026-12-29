#!/usr/bin/env bash
# _lib.sh — hàm dùng chung cho các hook của Claude Code.
# Không chạy trực tiếp: các hook khác `source` file này.
# Yêu cầu: bash 3.2+ và jq. Cố ý KHÔNG dùng `set -e` / `set -u`: lỗi nhỏ không được làm hỏng luồng làm việc.
# shellcheck disable=SC2034,SC2088  # biến dùng ở các file `source` file này; '~' ở đây là ký tự cần so khớp, không phải home

# --- Đường dẫn -------------------------------------------------------------

# Chuẩn hóa đường dẫn tuyệt đối: bỏ `.`, `..`, `//` (không cần file tồn tại).
normalize_path() {
  local -a parts out
  local part n
  IFS=/ read -ra parts <<<"$1"
  out=()
  for part in "${parts[@]}"; do
    case "$part" in
      ''|.) ;;
      ..) n=${#out[@]}; [ "$n" -gt 0 ] && unset "out[$((n - 1))]" ;;
      *) out+=("$part") ;;
    esac
  done
  printf '/%s' "${out[@]}"
}

PROJECT_DIR="$(normalize_path "${CLAUDE_PROJECT_DIR:-$PWD}")"
HOME_DIR="$(normalize_path "${HOME:-/nonexistent}")"
LOG_DIR="$PROJECT_DIR/.claude/logs"
BACKUP_ROOT="$PROJECT_DIR/.claude/backups"

# Đổi ~, $HOME, ${HOME} ở đầu đường dẫn thành thư mục home thật.
expand_home() {
  local p="$1"
  case "$p" in
    '~') p="$HOME_DIR" ;;
    '~/'*) p="$HOME_DIR/${p#\~/}" ;;
    '$HOME') p="$HOME_DIR" ;;
    '$HOME/'*) p="$HOME_DIR/${p#\$HOME/}" ;;
    '${HOME}') p="$HOME_DIR" ;;
    '${HOME}/'*) p="$HOME_DIR/${p#\$\{HOME\}/}" ;;
  esac
  printf '%s' "$p"
}

# Đường dẫn bất kỳ -> tuyệt đối đã chuẩn hóa (đường dẫn tương đối tính từ $CWD).
abs_path() {
  local p
  p="$(expand_home "$1")"
  case "$p" in /*) ;; *) p="${CWD:-$PWD}/$p" ;; esac
  normalize_path "$p"
}

# Đường dẫn tuyệt đối -> tương đối so với dự án; rỗng nếu nằm ngoài dự án.
rel_path() {
  case "$1" in
    "$PROJECT_DIR") printf '.' ;;
    "$PROJECT_DIR"/*) printf '%s' "${1#"$PROJECT_DIR"/}" ;;
  esac
}

# --- Đọc dữ liệu hook ------------------------------------------------------

# Thiếu jq: hook bảo vệ (strict) chặn luôn với exit 2; hook phụ trợ (soft) báo lỗi không chặn (exit 1).
require_jq() {
  command -v jq >/dev/null 2>&1 && return 0
  echo "[hooks] Thiếu 'jq' nên hook không chạy được. Cài jq (brew install jq / apt install jq)." >&2
  if [ "${1:-soft}" = strict ]; then exit 2; fi
  exit 1
}

# Đọc JSON từ stdin, đặt: INPUT EVENT TOOL SESSION CWD
read_input() {
  INPUT="$(cat)"
  EVENT="$(jq -r '.hook_event_name // ""' <<<"$INPUT" 2>/dev/null)"
  TOOL="$(jq -r '.tool_name // ""' <<<"$INPUT" 2>/dev/null)"
  SESSION="$(jq -r '.session_id // ""' <<<"$INPUT" 2>/dev/null | cut -c1-8)"
  CWD="$(jq -r '.cwd // ""' <<<"$INPUT" 2>/dev/null)"
  [ -n "$CWD" ] || CWD="$PWD"
}

# Lấy một trường trong tool_input.
tool_field() { jq -r --arg k "$1" '.tool_input[$k] // ""' <<<"$INPUT" 2>/dev/null; }

# --- Ghi log có timestamp --------------------------------------------------

# Thời gian rõ ràng kèm múi giờ, ví dụ 2026-11-04T11:30:45+0700
now() { date +%Y-%m-%dT%H:%M:%S%z; }

# Gọn một chuỗi để ghi log: bỏ xuống dòng/tab, cắt 300 ký tự.
squash() {
  local s="$1"
  s="$(printf '%s' "$s" | tr '\n\r\t' '   ')"
  printf '%s' "${s:0:300}"
}

# Che các giá trị giống bí mật trong LỆNH hoặc nội dung do người dùng/Claude gõ.
# Chỉ dùng cho lệnh Bash; không áp dụng cho đường dẫn file hay thông điệp của hook (để khỏi che nhầm).
redact() {
  squash "$1" | sed -E \
    -e 's/(Bearer |Basic )[A-Za-z0-9._~+\/=-]+/\1***/g' \
    -e 's/((--?)?(token|TOKEN|password|PASSWORD|passwd|secret|SECRET|api[-_]?key|API[-_]?KEY)[A-Za-z_]*[= ])[^ ]+/\1***/g' \
    -e 's/(gh[pousr]_|sk-|xox[baprs]-|AKIA)[A-Za-z0-9_-]+/\1***/g'
}

# Mỗi dòng: thời-gian | s=phiên | sự-kiện | công-cụ | trạng-thái | [lý-do ::] nội-dung
# log_line <trạng-thái> <nội-dung> [<lý-do>]   (nội dung chứa lệnh thì truyền qua redact trước)
log_line() {
  local text
  mkdir -p "$LOG_DIR" 2>/dev/null || return 0
  text="$(squash "$2")"
  [ -n "${3:-}" ] && text="$3 :: $text"
  printf '%s | s=%s | %s | %s | %s | %s\n' \
    "$(now)" "${SESSION:--}" "${EVENT:--}" "${TOOL:--}" "$1" "$text" \
    >>"$LOG_DIR/activity-$(date +%Y-%m-%d).log" 2>/dev/null
  return 0
}

# --- Quyết định cho PreToolUse --------------------------------------------

# Chặn: exit 2, stderr được gửi lại cho Claude làm lý do.
deny() {
  log_line "BLOCKED" "$(redact "${DETAIL:-}")" "$1"
  echo "[hook chặn] $1. Nếu thật sự cần, hãy nhờ người dùng tự thực hiện ngoài Claude." >&2
  exit 2
}

# Hỏi người dùng xác nhận trước khi chạy.
ask() {
  log_line "ASK" "$(redact "${DETAIL:-}")" "$1"
  jq -n --arg r "[hook] $1" \
    '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"ask",permissionDecisionReason:$r}}'
  exit 0
}

# --- Phân loại đường dẫn ---------------------------------------------------

# Trả về 0 nếu đường dẫn tuyệt đối trỏ tới file bí mật.
is_sensitive_path() {
  local p="$1" b="${1##*/}"
  case "$b" in
    *.pub|.env.example|.env.sample|.env.template|.env.dist|.env.defaults) return 1 ;;
  esac
  case "$b" in
    .env|.env.*|*.pem|*.key|*.p12|*.pfx|id_rsa|id_rsa.*|id_ed25519|id_ed25519.*|.netrc|.pypirc|credentials.json|service-account*.json) return 0 ;;
  esac
  case "$p/" in
    */.ssh/*|*/.aws/*|*/.gnupg/*|*/secrets/*) return 0 ;;
  esac
  return 1
}

# Thư mục sinh lại được (không cần backup/format).
is_regenerable() {
  case "$1" in
    node_modules|node_modules/*|*/node_modules|*/node_modules/*) return 0 ;;
    vendor|vendor/*|dist|dist/*|.next|.next/*|__pycache__|*/__pycache__|*/__pycache__/*) return 0 ;;
    .venv|.venv/*|venv|venv/*|coverage|coverage/*) return 0 ;;
  esac
  return 1
}

# --- Đọc chuỗi lệnh Bash (best effort) ------------------------------------

# Bỏ phần thân heredoc (nội dung văn bản, không phải lệnh), giữ lại dòng lệnh.
strip_heredocs() {
  printf '%s\n' "$1" | awk -v q="'" '
    skip { t=$0; sub(/^\t+/, "", t); if (t == word) skip = 0; next }
    { print }
    {
      re = "<<-?[ \t]*[\"" q "]?[A-Za-z_][A-Za-z0-9_]*[\"" q "]?"
      if (match($0, re)) {
        w = substr($0, RSTART, RLENGTH)
        sub(/^<<-?[ \t]*/, "", w); gsub(/["\047]/, "", w)
        word = w; skip = 1
      }
    }'
}

# Tách lệnh ghép (; && || | & và xuống dòng) thành từng lệnh đơn, mỗi lệnh một dòng.
split_segments() { printf '%s\n' "$1" | sed -E 's/(&&|\|\||;|\||&)/\n/g'; }

# Tách một lệnh đơn thành các token (hiểu dấu nháy đơn/kép và \). Kết quả: mảng TOKENS.
tokenize() {
  local s="$1" c q="" cur="" has=0 i
  TOKENS=()
  for ((i = 0; i < ${#s}; i++)); do
    c="${s:i:1}"
    if [ -n "$q" ]; then
      if [ "$c" = "$q" ]; then q=""; else cur+="$c"; fi
    else
      case "$c" in
        "'"|'"') q="$c"; has=1 ;;
        '\') i=$((i + 1)); cur+="${s:i:1}"; has=1 ;;
        ' '|$'\t') if [ "$has" = 1 ]; then TOKENS+=("$cur"); cur=""; has=0; fi ;;
        *) cur+="$c"; has=1 ;;
      esac
    fi
  done
  if [ "$has" = 1 ]; then TOKENS+=("$cur"); fi
}

# Bỏ tiền tố VAR=giá-trị, sudo, env... Đặt VERB_INDEX = vị trí token là tên lệnh thật (-1 nếu không có).
find_verb() {
  local i=0
  VERB_INDEX=-1
  while [ "$i" -lt "${#TOKENS[@]}" ]; do
    case "${TOKENS[$i]}" in
      *=*|sudo|command|env|nohup|time|exec|nice) i=$((i + 1)) ;;
      *) VERB_INDEX=$i; return 0 ;;
    esac
  done
}
