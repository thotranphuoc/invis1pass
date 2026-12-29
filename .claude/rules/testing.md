---
paths:
  - "tests/**"
  - "**/*.test.*"
  - "**/*.spec.ts"
  - "**/test_*.py"
  - "**/*Test.php"
---

# Viết test

- Đặt tên test mô tả hành vi, không mô tả cài đặt.
- Mỗi test độc lập, không phụ thuộc thứ tự chạy hay dữ liệu của test khác.
- Bao gồm trường hợp bình thường, trường hợp biên và trường hợp lỗi.
- Dữ liệu mẫu chứa khóa/token giả đặt trong `tests/fixtures/` và thêm đường dẫn đó vào `.claude/hooks/secret-scan-allow.txt`.
