#!/usr/bin/env bash
# apply-stack.sh <stack> [--force] [--dry-run]
# Áp dụng một stack trong stacks/<stack>/ vào gốc dự án:
#  1. chèn khối lệnh vào CLAUDE.md và .claude/agents/tester.md (giữa các dòng đánh dấu stack:begin/stack:end)
#  2. thay khối stack trong .gitignore
#  3. dời file của stack cũ (chưa bị sửa) vào .claude/backups/stack-switch-<mốc>/ (không xóa)
#  4. chép file của stack mới (bỏ qua file đã tồn tại, trừ khi --force)
#  5. ghi stacks/CURRENT
set -euo pipefail
cd "$(dirname "$0")/.."

NEW="${1:-}"; FORCE=0; DRY=0
shift || true
for a in "$@"; do case "$a" in --force) FORCE=1 ;; --dry-run) DRY=1 ;; *) echo "Tham số lạ: $a" >&2; exit 2 ;; esac; done

if [ -z "$NEW" ] || [ "$NEW" = _template ] || [ ! -d "stacks/$NEW" ]; then
  echo "Dùng: bash scripts/apply-stack.sh <stack> [--force] [--dry-run]" >&2
  avail=""
  for d in stacks/*/; do n="$(basename "$d")"; [ "${n#_}" = "$n" ] && avail="$avail $n"; done
  echo "Stack có sẵn:$avail" >&2
  exit 2
fi
for f in claude-block.md tester-commands.md gitignore.add OWNED.txt; do
  [ -f "stacks/$NEW/$f" ] || { echo "Thiếu stacks/$NEW/$f" >&2; exit 2; }
done
grep -q '`<lệnh>`\|^Stack: <tên>' "stacks/$NEW/claude-block.md" && { echo "stacks/$NEW/claude-block.md còn chỗ trống <...>: điền trước khi áp dụng." >&2; exit 2; }

OLD="$(cat stacks/CURRENT 2>/dev/null || echo node)"
TS="$(date +%Y%m%d-%H%M%S)"
BK=".claude/backups/stack-switch-$TS"
say() { echo "$*"; }

# thay nội dung giữa hai dòng đánh dấu (giữ nguyên hai dòng đó)
replace_block() { # file begin_regex end_regex content_file
  local file="$1" b="$2" e="$3" c="$4"
  [ -f "$file" ] || { say "  bỏ qua $file (không tồn tại)"; return 0; }
  grep -Eq "$b" "$file" && grep -Eq "$e" "$file" || { say "  CẢNH BÁO: $file thiếu dòng đánh dấu, không cập nhật"; return 0; }
  say "  cập nhật khối stack trong $file"
  [ "$DRY" = 1 ] && return 0
  awk -v b="$b" -v e="$e" -v c="$c" '
    $0 ~ b && !inb { print; while ((getline line < c) > 0) print line; close(c); inb=1; next }
    inb && $0 ~ e { inb=0; print; next }
    inb { next }
    { print }' "$file" > "$file.tmp" && mv "$file.tmp" "$file"
}

MOVED=" "   # file stack cũ đã (hoặc sẽ, khi --dry-run) được dời đi
say "Stack hiện tại: $OLD  ->  stack mới: $NEW"

# 1-2. khối văn bản
replace_block CLAUDE.md '<!-- stack:begin' '<!-- stack:end' "stacks/$NEW/claude-block.md"
replace_block .claude/agents/tester.md '<!-- stack:begin' '<!-- stack:end' "stacks/$NEW/tester-commands.md"
replace_block .gitignore '^# >>> stack' '^# <<< stack' "stacks/$NEW/gitignore.add"

# 3. dời file stack cũ nếu chưa bị sửa
if [ "$OLD" != "$NEW" ] && [ -f "stacks/$OLD/OWNED.txt" ]; then
  while IFS= read -r p; do
    [ -n "$p" ] || continue
    [ -f "$p" ] || continue
    if [ -f "stacks/$OLD/files/$p" ] && cmp -s "$p" "stacks/$OLD/files/$p"; then
      say "  dời file stack cũ: $p -> $BK/"
      MOVED="$MOVED$p "
      if [ "$DRY" = 0 ]; then mkdir -p "$BK/$(dirname "$p")"; mv "$p" "$BK/$p"; fi
    else
      say "  GIỮ NGUYÊN $p (đã bị sửa hoặc không có bản mẫu): xem lại thủ công"
    fi
  done < "stacks/$OLD/OWNED.txt"
fi

# 4. chép file stack mới
if [ -d "stacks/$NEW/files" ]; then
  while IFS= read -r p; do
    [ -n "$p" ] || continue
    src="stacks/$NEW/files/$p"
    [ -f "$src" ] || { say "  CẢNH BÁO: thiếu $src"; continue; }
    present=0; [ -e "$p" ] && present=1
    case "$MOVED" in *" $p "*) present=0 ;; esac   # đã dời đi ở bước 3 (dry-run chưa dời thật)
    if [ "$present" = 1 ] && [ "$FORCE" = 0 ]; then
      if cmp -s "$p" "$src"; then say "  đã có, giống mẫu: $p"; else say "  BỎ QUA $p (đã tồn tại, khác mẫu; dùng --force để ghi đè)"; fi
      continue
    fi
    say "  chép $p"
    if [ "$DRY" = 0 ]; then mkdir -p "$(dirname "$p")"; cp "$src" "$p"; fi
  done < "stacks/$NEW/OWNED.txt"
fi

# 5. ghi stack hiện tại
if [ "$DRY" = 0 ]; then echo "$NEW" > stacks/CURRENT; fi
say "Xong. Việc còn lại: chạy lệnh cài phụ thuộc của stack, rồi lint và test. Ghi quyết định vào docs/decisions.md."
