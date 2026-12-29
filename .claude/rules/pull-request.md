# Mô tả pull request

## Lấy dữ liệu thật trước khi viết

Không viết mô tả từ `git diff HEAD`: với nhánh đã có commit, lệnh đó rỗng và cho ra mô tả mơ hồ. Luôn chạy:

```
git log <nhánh đích>..HEAD --pretty=format:'%h %s%n%b'   # mọi commit kèm nội dung
git diff <nhánh đích>...HEAD --stat                       # phạm vi theo file
```

`<nhánh đích>` lấy từ nhánh đích thật (thường là `main` hoặc `dev`), không đoán. Sau `git fetch`, so với `origin/<nhánh đích>`.

## Bố cục

Mô tả PR có các mục sau, theo thứ tự (mẫu nằm ở `.github/pull_request_template.md`):

1. **Tóm tắt**: 2 đến 4 câu trả lời "giải quyết vấn đề gì, vì sao làm bây giờ". Không chép lại danh sách commit. PR đóng issue thì ghi `Closes #n`; chưa xong hẳn thì `Refs #n`.
2. **Các commit**: liệt kê từng commit, không gom theo chủ đề. Mỗi dòng gồm mã ngắn, tiêu đề, và một câu cho biết lý do mà diff không tự nói lên. Commit nào không rõ mục đích thì ghi rõ "chưa rõ mục đích", không bịa lý do. PR rất nhỏ (1 đến 2 commit) có thể viết gọn.
3. **Thay đổi theo khu vực**: nhóm theo mối quan tâm (API, xác thực, dữ liệu, giao diện, hạ tầng). Mỗi nhóm nêu file chính và mô tả thay đổi về hành vi, không mô tả cơ chế. Ví dụ: "tìm kiếm trả 422 khi phân trang sai", không phải "thêm ValidationPipe".
4. **Thay đổi phá vỡ và migration**: mục này luôn có. Không có thì ghi "Không có." Có thì liệt kê giao diện bị đổi tên hoặc xóa, biến môi trường bắt buộc mới, migration cần chạy, và thứ tự triển khai nếu quan trọng.
5. **Kế hoạch kiểm tra**: tách hai phần, không gộp.
   - **Tự động**: mỗi dòng gồm lệnh chính xác và điều nó chứng minh khi đạt. Nêu hành vi mới nào có test mà sẽ đỏ nếu bỏ thay đổi này. Phần nào chưa có test thì nói rõ là phần nào và vì sao.
   - **Thủ công**: các bước đánh số, làm lại được, kèm kết quả mong đợi. "Đã thử tay" mà không có bước thì không phải kế hoạch kiểm tra.
6. **Rủi ro và hoàn tác**: một hai dòng: chỗ dễ hỏng nhất, và cách quay lại (revert commit, tắt cờ tính năng, hoặc lệnh rollback migration).
7. **Gợi ý cho người review**: nên bắt đầu đọc từ đâu, file nào chỉ là thay đổi máy móc, ít rủi ro, đọc lướt được. Có gói phụ thuộc mới thì nêu tên và lý do (xem `.claude/rules/security.md`).

## Luật ưu tiên hơn việc viết ngắn

- Không gom danh sách commit thành chủ đề.
- Không viết kế hoạch kiểm tra thiếu lệnh hoặc thiếu kết quả mong đợi.
- Không nói một kiểm tra đã đạt nếu chưa chạy nó trong phiên này.
