# Nguyên lý thiết kế (tham khảo MoneyLuvr)

Tài liệu này tóm tắt nguyên lý thiết kế của [MoneyLuvr](https://github.com/thotranphuoc/moneyluvr) để InvisiPass áp dụng thống nhất: **tối giản, sang trọng**, dựa trên design tokens và Angular Material.

---

## 1. Design tokens (biến CSS)

- **Một bộ biến duy nhất** cho toàn app: nền, card, chữ, màu nhấn, viền, bóng, bo góc.
- **Light / Dark:** Cùng tên biến, đổi giá trị trong `html[data-theme='dark']` (hoặc `html.dark`).
- **Màu chủ đạo:** Một màu primary (+ biến hover) dùng cho nút, link, logo; có thể cho user chọn (preset + custom) và lưu localStorage, áp qua `--ip-accent` / `--ip-accent-hover`.

**Ví dụ (MoneyLuvr):**  
`--ml-bg`, `--ml-bg-card`, `--ml-primary`, `--ml-primary-dark`, `--ml-text`, `--ml-text-muted`, `--ml-border`, `--ml-shadow`, `--ml-shadow-lg`, `--ml-radius`, `--ml-radius-lg`.

---

## 2. Typography

- **Một font chính** cho toàn bộ chữ (ví dụ Plus Jakarta Sans / Be Vietnam Pro), khai báo trong `:root` và trong Material theme (typography).
- **Không dùng nhiều font:** Chỉ đổi weight (400, 500, 600, 700) và size; icon dùng Material Icons riêng.
- **Line-height, letter-spacing:** Đồng nhất (ví dụ 1.5, 0.01em); tiêu đề có thể letter-spacing âm (-0.02em, -0.03em).

---

## 3. Bóng (shadow) và bo góc

- **Shadow nhẹ:** Nền dùng shadow rất mờ (ví dụ `0 1px 2px rgba(0,0,0,0.04)`); card dùng bóng rõ hơn một chút.
- **Shadow khi hover (card):** Tăng độ đậm + có thể nâng nhẹ `transform: translateY(-2px)` để tạo cảm giác “nổi”.
- **Bo góc thống nhất:** Một giá trị cho form/nút (ví dụ 12px), một cho card lớn (ví dụ 16px).

---

## 4. Card và layout

- **Card chung:** Cùng `border-radius`, `box-shadow`, `border`, `padding`; có `transition` cho box-shadow và transform.
- **Hover card:** `translateY(-2px)` + shadow đậm hơn (ví dụ `--ml-shadow-card-hover`).
- **Nội dung trong card:** Header/title nhỏ, màu muted; content dùng màu chữ chính.

---

## 5. Auth / trang đơn

- **Full viewport, căn giữa:** Flex center, padding 1rem.
- **Lớp nền:** Một lớp absolute (auth-bg) dùng gradient nhẹ (nền → primary pha ít opacity → nền) để không lấn át nội dung.
- **Một card giữa:** Max-width ~420px, shadow lớn (`shadow-lg`), padding 1.25rem 1.5rem.
- **Brand:** Logo/tên app dùng màu primary; tagline nhỏ, màu muted.
- **Form:** Gap nhỏ (0.5rem), full-width field; nút primary, link phụ (quên mật khẩu, đăng ký).

---

## 6. Nút và form

- **Nút:** `border-radius` theo token; `text-transform: none`; font-weight 500; primary dùng biến màu (Material override bằng `--ip-accent`).
- **Form field:** Outline, border-radius theo token; không tạo thêm nhiều biến thể.

---

## 7. Theme và màu user chọn

- **Lưu preference:** Dark/light và màu accent (tên preset hoặc hex custom) trong localStorage.
- **Áp lên DOM:** Set `data-theme` (hoặc class `dark`) và gán `--ip-accent` / `--ip-accent-hover` (và meta theme-color) từ service khi khởi tạo và mỗi khi user đổi.
- **Effect reactive:** Dùng Angular effect đọc theme + accent (và custom hex) rồi gọi hàm áp CSS.

---

## 8. Nguyên tắc chung

| Nguyên tắc        | Mô tả ngắn |
|-------------------|------------|
| **Tối giản**      | Ít màu, ít shadow, ít kiểu chữ; không trang trí thừa. |
| **Sang trọng**    | Bóng nhẹ, bo góc đồng bộ, hover tinh tế, khoảng cách thoáng. |
| **Token hóa**     | Màu, bóng, radius đều qua biến CSS; không hardcode hex trong component. |
| **Nhất quán**     | Card, nút, form dùng chung token; tiêu đề trang cùng style (ví dụ uppercase, size nhỏ). |
| **Accessibility** | Nút có aria-label; form có mat-label; tương phản đủ (dark/light). |
| **Responsive**    | Layout dùng cho mobile; bottom nav / toolbar tùy breakpoint. |

---

InvisiPass đã áp dụng các nguyên tắc trên (tokens `--ip-*`, auth layout tham khảo MoneyLuvr, accent + custom màu, dark theme). Khi thêm màn hình hoặc component mới, nên dùng lại các biến và pattern trong file này.
