## Tóm tắt

<2 đến 4 câu: giải quyết vấn đề gì, vì sao làm bây giờ. Closes #n hoặc Refs #n nếu có.>

## Các commit

<Mỗi commit một dòng: `mã` loại: tiêu đề, rồi một câu vì sao.>

## Thay đổi theo khu vực

<Nhóm theo API, giao diện, dữ liệu, hạ tầng...: file chính và thay đổi về hành vi.>

## Thay đổi phá vỡ và migration

Không có.

## Kế hoạch kiểm tra

**Tự động**

- `<lệnh>`: <chứng minh điều gì>

**Thủ công**

1. <bước> → mong đợi: <kết quả>

## Rủi ro và hoàn tác

<Chỗ dễ hỏng nhất; cách quay lại.>

## Gợi ý cho người review

<Bắt đầu đọc từ đâu; file nào đọc lướt được. Gói phụ thuộc mới: tên và lý do.>

## Kiểm tra an toàn

- [ ] Đã chạy `/pre-pr` (hoặc test, lint, build) và các lệnh ở trên thật sự đạt
- [ ] Không có secret/token trong diff
- [ ] Không commit `HANDOFF.md`, `CLAUDE.local.md`, `.claude/backups/`, `.claude/logs/`
- [ ] Nếu có quyết định kiến trúc: đã thêm mục vào `docs/decisions.md`
- [ ] Nếu đổi tiến độ: đã cập nhật `STATUS.md`
