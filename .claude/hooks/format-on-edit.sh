#!/usr/bin/env bash
# format-on-edit.sh — PostToolUse, matcher: Edit|Write|MultiEdit|NotebookEdit
# Format file vừa sửa bằng công cụ của dự án. Nguyên tắc:
#  - Chỉ format khi dự án ĐÃ khai báo cấu hình formatter (tránh format lại cả file theo mặc định lạ).
#  - Không tải gì từ mạng: chỉ dùng công cụ đã cài sẵn (node_modules/.bin, vendor/bin, PATH).
#  - Không bao giờ làm hỏng luồng: lỗi formatter chỉ ghi log, luôn exit 0.
source "$(dirname "$0")/_lib.sh"
require_jq soft
read_input

FILE="$(jq -r '.tool_input.file_path // .tool_input.notebook_path // ""' <<<"$INPUT" 2>/dev/null)"
[ -n "$FILE" ] || exit 0
ABS="$(abs_path "$FILE")"
REL="$(rel_path "$ABS")"
[ -n "$REL" ] && [ "$REL" != "." ] || exit 0          # ngoài dự án: bỏ qua
[ -f "$ABS" ] || exit 0
is_regenerable "$REL" && exit 0
case "$REL" in .claude/*|.git/*) exit 0 ;; esac
case "${ABS##*/}" in package-lock.json|yarn.lock|pnpm-lock.yaml|composer.lock|*.min.js|*.min.css) exit 0 ;; esac

cd "$PROJECT_DIR" || exit 0
EXT="${ABS##*.}"
BEFORE="$(cksum <"$ABS")"
STATUS="SKIP"; NOTE=""

have() { command -v "$1" >/dev/null 2>&1; }
run() { "$@" >/dev/null 2>&1; }
prettier_config() {
  local f
  for f in .prettierrc .prettierrc.* prettier.config.*; do   # glob không khớp thì giữ nguyên chuỗi => [ -e ] sai
    [ -e "$f" ] && return 0
  done
  [ -f package.json ] && jq -e '.prettier' package.json >/dev/null 2>&1
}
pyproject_has() { [ -f pyproject.toml ] && grep -q "^\[tool\.$1" pyproject.toml; }

case "$EXT" in
  js|jsx|ts|tsx|mjs|cjs|json|jsonc|css|scss|html|vue|yml|yaml)
    if ! prettier_config; then NOTE="dự án chưa có cấu hình prettier"
    elif [ -x node_modules/.bin/prettier ]; then run node_modules/.bin/prettier --write "$ABS" && STATUS="OK" || STATUS="FAIL"
    elif have prettier; then run prettier --write "$ABS" && STATUS="OK" || STATUS="FAIL"
    else NOTE="chưa cài prettier"; fi ;;
  py)
    if { [ -f ruff.toml ] || [ -f .ruff.toml ] || pyproject_has ruff; } && have ruff; then run ruff format "$ABS" && STATUS="OK" || STATUS="FAIL"
    elif pyproject_has black && have black; then run black -q "$ABS" && STATUS="OK" || STATUS="FAIL"
    else NOTE="chưa có cấu hình ruff/black hoặc chưa cài"; fi ;;
  go)
    if have gofmt; then run gofmt -w "$ABS" && STATUS="OK" || STATUS="FAIL"; else NOTE="chưa cài gofmt"; fi ;;
  rs)
    if have rustfmt; then run rustfmt "$ABS" && STATUS="OK" || STATUS="FAIL"; else NOTE="chưa cài rustfmt"; fi ;;
  php)
    if [ -x vendor/bin/pint ]; then run vendor/bin/pint "$ABS" && STATUS="OK" || STATUS="FAIL"
    elif [ -x vendor/bin/php-cs-fixer ]; then run vendor/bin/php-cs-fixer fix "$ABS" --quiet && STATUS="OK" || STATUS="FAIL"
    else NOTE="chưa cài pint/php-cs-fixer"; fi ;;
  *) exit 0 ;;
esac

AFTER="$(cksum <"$ABS")"
if [ "$STATUS" = "OK" ] && [ "$BEFORE" != "$AFTER" ]; then STATUS="FORMATTED"; fi
log_line "$STATUS" "$REL${NOTE:+ ($NOTE)}"
exit 0
