#!/usr/bin/env bash
# verify-skeleton.sh — kiểm tra khung sườn còn đủ và đúng. Chạy trong CI (verify.yml) và trước khi release template.
cd "$(dirname "$0")/.." || exit 1
FAIL=0
bad() { echo "LỖI: $*"; FAIL=$((FAIL + 1)); }
ok() { echo "ok  : $*"; }

# 1. file bắt buộc
for f in CLAUDE.md README.md CONTRIBUTING.md STATUS.md .gitignore .env.example .mcp.json.example \
  .claude/settings.json docs/decisions.md docs/architecture.md docs/onboarding.md \
  .github/pull_request_template.md .github/workflows/verify.yml stacks/CURRENT TEMPLATE_VERSION; do
  [ -f "$f" ] || bad "thiếu $f"
done
[ "$FAIL" = 0 ] && ok "file bắt buộc đủ"

# 1b. TEMPLATE_VERSION đúng dạng vX.Y.Z; ở repo template (có MAINTAINING.md) phải khớp mục đầu CHANGELOG.md
if [ -f TEMPLATE_VERSION ]; then
  tv="$(tr -d '[:space:]' < TEMPLATE_VERSION)"
  if [[ "$tv" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    if [ -f MAINTAINING.md ] && [ -f CHANGELOG.md ]; then
      cv="$(grep -m1 -o '^## v[0-9][0-9.]*' CHANGELOG.md | sed 's/^## //')"
      [ "$tv" = "$cv" ] && ok "TEMPLATE_VERSION $tv khớp CHANGELOG.md" || bad "TEMPLATE_VERSION ($tv) không khớp mục đầu CHANGELOG.md ($cv)"
    else
      ok "TEMPLATE_VERSION $tv"
    fi
  else
    bad "TEMPLATE_VERSION phải có dạng vX.Y.Z (đang là: $tv)"
  fi
fi

# 2. settings.json hợp lệ, có hooks và permissions.deny
if command -v jq >/dev/null 2>&1; then
  jq -e '.hooks.PreToolUse and .permissions.deny' .claude/settings.json >/dev/null 2>&1 && ok "settings.json hợp lệ" || bad "settings.json sai hoặc thiếu hooks/permissions.deny"
  jq -e . .mcp.json.example >/dev/null 2>&1 || bad ".mcp.json.example không phải JSON hợp lệ"
  # mọi script hook khai báo trong settings đều tồn tại và chạy được
  while IFS= read -r c; do
    p="${c//\$\{CLAUDE_PROJECT_DIR\}/.}"
    [ -x "$p" ] || bad "hook khai báo nhưng không chạy được: $p"
  done < <(jq -r '.. | .command? // empty' .claude/settings.json | sort -u)
else
  bad "thiếu jq (cần để kiểm tra settings.json)"
fi

# 3. hook: executable + shellcheck (nếu có)
for f in .claude/hooks/*.sh scripts/*.sh; do [ -x "$f" ] || bad "chưa chmod +x: $f"; done
if command -v shellcheck >/dev/null 2>&1; then
  shellcheck -S warning -x .claude/hooks/*.sh scripts/*.sh >/dev/null 2>&1 && ok "shellcheck sạch" || { bad "shellcheck báo lỗi"; shellcheck -S warning -x .claude/hooks/*.sh scripts/*.sh | head -20; }
else
  echo "bỏ qua: chưa cài shellcheck"
fi

# 4. agents và skills có frontmatter name + description, tên khớp tên file/thư mục
for f in .claude/agents/*.md; do
  n="$(basename "$f" .md)"
  grep -q "^name: $n\$" "$f" && grep -q '^description: ' "$f" || bad "agent $f thiếu name/description hoặc sai tên"
done
for d in .claude/skills/*/; do
  n="$(basename "$d")"; f="$d/SKILL.md"
  [ -f "$f" ] && grep -q "^name: $n\$" "$f" && grep -q '^description: ' "$f" || bad "skill $d thiếu SKILL.md/name/description"
done

# 5. CLAUDE.md gọn và có đủ khối stack
lines="$(wc -l < CLAUDE.md)"
[ "$lines" -le 200 ] && ok "CLAUDE.md $lines dòng" || bad "CLAUDE.md dài $lines dòng (> 200): tách sang .claude/rules/"
for m in CLAUDE.md .claude/agents/tester.md; do
  grep -q 'stack:begin' "$m" && grep -q 'stack:end' "$m" || bad "$m thiếu dòng đánh dấu stack:begin/stack:end"
done
grep -q '^# >>> stack' .gitignore && grep -q '^# <<< stack' .gitignore || bad ".gitignore thiếu khối stack"

# 6. stacks: đủ file; stack hiện tại khớp với file ở gốc
for s in stacks/*/; do
  s="$(basename "$s")"
  for f in STACK.md claude-block.md tester-commands.md gitignore.add OWNED.txt; do
    [ -f "stacks/$s/$f" ] || bad "stacks/$s thiếu $f"
  done
  [ "$s" = _template ] && continue
  while IFS= read -r p; do
    [ -n "$p" ] && { [ -f "stacks/$s/files/$p" ] || bad "stacks/$s/OWNED.txt nêu $p nhưng files/ không có"; }
  done < "stacks/$s/OWNED.txt"
done
cur="$(cat stacks/CURRENT 2>/dev/null)"
if [ -n "$cur" ] && [ -f "stacks/$cur/OWNED.txt" ]; then
  while IFS= read -r p; do
    [ -n "$p" ] && { [ -f "$p" ] || bad "stack hiện tại ($cur) thiếu file ở gốc: $p"; }
  done < "stacks/$cur/OWNED.txt"
  cmp -s <(sed -n '/stack:begin/,/stack:end/p' CLAUDE.md | sed '1d;$d') "stacks/$cur/claude-block.md" || bad "khối stack trong CLAUDE.md lệch với stacks/$cur/claude-block.md"
else
  bad "stacks/CURRENT không hợp lệ: '$cur'"
fi

# 7. không có khóa/token thật trong file được theo dõi (mẫu phổ biến)
pat='AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|sk-ant-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|sbp_[a-f0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----'
if hits="$(grep -rEl "$pat" --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=.turbo --exclude-dir=.vercel --exclude-dir=generated --exclude-dir=backups --exclude-dir=logs --exclude-dir=.venv --exclude-dir=venv --exclude-dir=vendor --exclude-dir=__pycache__ --exclude=verify-skeleton.sh . 2>/dev/null)" && [ -n "$hits" ]; then
  bad "có chuỗi giống khóa/token trong: $hits"
else
  ok "không thấy khóa/token"
fi

echo "----"
[ "$FAIL" = 0 ] && { echo "Khung sườn đạt."; exit 0; } || { echo "$FAIL lỗi."; exit 1; }
