# Bảo mật

- Không in token, mật khẩu, cookie ra log hay thông báo lỗi.
- Dữ liệu từ người dùng hoặc từ ngoài luôn được kiểm tra và làm sạch trước khi dùng trong truy vấn, lệnh shell hay HTML.
- Thêm phụ thuộc mới: kiểm tra tên gói đúng, còn được bảo trì, và ghi lý do vào PR.
- Phát hiện secret lỡ commit: dừng, báo người dùng, thu hồi và tạo lại secret. Xóa file ở commit mới không xóa được nó khỏi lịch sử.
