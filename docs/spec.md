# Đặc tả sản phẩm

- Nguồn gốc: `Invisipass.PRD` (nằm ngoài repo)
- Ngày sao chép: 2026-12-29, phiên bản: file sửa lần cuối 2026-03-05
- Người duyệt: (cần xác nhận)

Đây là bản sao để Claude và cả nhóm đọc trong repo. Khi đặc tả đổi, cập nhật file này qua pull request và ghi lại ngày, phiên bản.

## Điểm code đang khác đặc tả (cần xác nhận)

- Mục 2: đặc tả chỉ cho đăng nhập Google; code dùng email và mật khẩu.
- Mục 6 và 17: khi bật sinh trắc, localStorage có thêm khóa vault đã mã hóa. Chìa mở nó do thiết bị sinh ra sau khi quét, không được lưu (xem D-003 trong `docs/decisions.md`).
- Mục 10: file mẫu CSV xuất ra không có hai dòng chú thích đầu như đặc tả.
- Đặc tả chưa có: TOTP và quét QR, Health, lịch sử mật khẩu, ghi chú, sinh trắc, backup qua email.

---

# InvisiPass – Đặc tả tính năng (Feature Specification)

Tài liệu mô tả đầy đủ tính năng ứng dụng quản lý mật khẩu zero-knowledge hiện tại, dùng làm đầu vào để build lại ứng dụng tương đương với stack Supabase.

---

## 1. Tổng quan

- **Tên app:** InvisiPass (Invisipass)
- **Tagline:** Zero-knowledge password manager
- **Mô hình:** Mã hóa phía client; server chỉ lưu blob đã mã hóa. Passcode và key không rời thiết bị, không lưu trên server.

---

## 2. Xác thực (Authentication)

- **Provider:** Chỉ Google Sign-in (OAuth).
- **Luồng:** 
  - Màn Login: nút "Sign in with Google" → popup hoặc redirect.
  - Sau khi đăng nhập thành công → chuyển đến màn Passcode (tạo hoặc nhập passcode).
- **Không** hỗ trợ email/mật khẩu hay provider khác.

---

## 3. Passcode & Vault

- **Passcode:** 8 chữ số (numeric), do user tự chọn. Dùng để mở khóa vault và tham gia vào việc derive key mã hóa.
- **Lần đầu (chưa có vault):** User nhập passcode + xác nhận passcode → tạo vault mới (rỗng), lưu blob đã mã hóa lên server.
- **Lần sau (đã có vault):** User nhập passcode → giải mã vault từ server, load entries + folders vào memory.
- **Màn Passcode cần có:**
  - Hiển thị email đang đăng nhập (vd: "Signed in as user@gmail.com").
  - Link/nút "Sign out and use another account" → xóa key trong memory + đăng xuất → về màn Login để đăng nhập tài khoản Google khác.

---

## 4. Bảo vệ route (Guards)

- **authGuard:** Chưa đăng nhập → redirect về `/login`.
- **vaultUnlockedGuard:** Đã đăng nhập nhưng chưa mở khóa vault (chưa có key trong memory) → redirect về `/passcode`.
- **Route cần bảo vệ:**
  - `/passcode`: chỉ cần authGuard.
  - `/dashboard`, `/vault/new`, `/vault/edit/:id`, `/settings`: authGuard + vaultUnlockedGuard.
  - `/login`, `/security`, `/privacy`, `/terms`: public.

---

## 5. Mô hình dữ liệu Vault

- **Vault (trên server):** Một bản ghi/blob per user (vd: 1 document Firestore hoặc 1 row Supabase). Nội dung được mã hóa toàn bộ; server không đọc được.
- **Payload plaintext (trước khi encrypt):** JSON với cấu trúc:
  - `entries`: mảng VaultEntry.
  - `folders`: mảng `{ id: string, name: string }`.

**VaultEntry:**
- `id`: string (UUID)
- `title`: string
- `url`: string
- `username`: string
- `password`: string
- `createdAt`: number (timestamp)
- `folderId`: string | undefined (optional)
- `tags`: string[] | undefined (optional)

**Folders mặc định khi tạo vault mới:**  
Work, Social, Finance, Personal, Other (mỗi folder có id cố định dạng default-xxx và name tương ứng).

---

## 6. Mã hóa (Encryption)

- **Key derivation:** PBKDF2, 100_000 iterations, SHA-256, key size 256-bit. Input: passcode (8 số) + salt (base64). Salt lưu trên server (không bí mật).
- **Encryption:** AES-256-CBC, IV ngẫu nhiên mỗi lần encrypt. Padding PKCS7.
- **Lưu trên server:** Chỉ `salt`, `encrypted` (ciphertext base64), `iv` (base64), `updatedAt`. Không lưu passcode hay key.
- **Key và salt:** Chỉ giữ trong memory; clear khi sign out hoặc auto-lock.

---

## 7. Dashboard (Vault chính)

- Danh sách entry: hiển thị title, username, folder (nếu có), password (ẩn dạng ••••••••).
- **Hành động trên mỗi entry:** Copy password, Show/Hide password, Edit, Delete.
- **Filter:** Theo folder (dropdown "All categories" / từng folder).
- **Search:** Ô tìm kiếm theo title, URL, username.
- **Nút:** "Add entry" → `/vault/new`.
- **Empty state:** Khi không có entry → thông báo "No passwords yet" + nút Add entry.
- **Header:** Logo/tên app, link Settings, hiển thị email user, nút Sign out.

---

## 8. Form Entry (Thêm / Sửa)

- **Route:** `/vault/new` (thêm), `/vault/edit/:id` (sửa).
- **Trường:** Title, URL, Folder (dropdown), Tags (comma-separated), Username/Email, Password.
- **Chức năng:**  
  - Nút "Generate" → tạo mật khẩu ngẫu nhiên (mặc định length 16, có chữ hoa, số, ký tự đặc biệt).  
  - Nút "Check" (breach check) → gọi HIBP k-anonymity API (chỉ 5 ký tự đầu SHA-1 của password gửi đi), hiển thị có/không bị lộ.
- **Lưu:** Ghi vào vault (encrypt toàn bộ vault rồi gửi lên server). Sau lưu → về Dashboard.
- **Sửa:** Có nút Delete (có confirm).

---

## 9. Settings

- **Auto-lock:** Dropdown chọn 1, 5, 15, 60 phút không hoạt động → tự khóa (clear key, redirect về `/passcode`). Lưu lựa chọn vào localStorage (vd key `invisipass_auto_lock_minutes`).
- **Language:** Dropdown en / vi. Lưu vào localStorage (vd `invisipass_lang`), dùng cho i18n.
- **Theme:** Nút toggle Dark/Light. Lưu vào localStorage (vd `invisipass_theme`).
- **Accent color:** 7 màu (Cyan, Blue, Amber, Gray, Green, Purple, Orange). Lưu vào localStorage (vd `invisipass_accent`).
- **Categories (Folders):** Danh sách folder + ô nhập tên + nút Add. Mỗi folder có nút Delete (confirm; entry thuộc folder đó chuyển về không có folder).
- **Change passcode:** Form: Current passcode, New passcode, Confirm new passcode (mỗi cái 8 số). Logic: unlock bằng passcode cũ → lấy entries + folders trong memory → tạo salt mới, derive key từ passcode mới → encrypt lại toàn bộ vault → ghi đè blob trên server. Đảm bảo không ghi nhầm vault rỗng (validate dữ liệu trước khi ghi).
- **Backup & Restore:**
  - **Export vault:** Tải file JSON chứa `version`, `salt`, `encrypted`, `iv`, `updatedAt` (encrypted là blob vault đã mã hóa).
  - **Import vault:** Chọn file JSON backup → decrypt bằng passcode hiện tại → merge entries và folders vào vault hiện tại (theo id, không trùng).
  - **Export CSV template:** Tải file CSV mẫu (UTF-8 BOM) với cấu trúc chuẩn để user điền và import.
  - **Import from CSV:** Chọn file CSV → parse theo cấu trúc bên dưới → thêm entries vào vault (merge), báo số dòng import/skip/lỗi.
- **Account:** Nút Sign out (clear key + đăng xuất Google → về Login).
- **Footer links:** How it works → `/security`, Privacy Policy → `/privacy`, Terms of Service → `/terms`.

---

## 10. Định dạng CSV (Import / Template)

- **Encoding:** UTF-8, có BOM khi export template (để Excel mở đúng).
- **Dòng comment (bỏ qua khi import):** Bất kỳ dòng nào bắt đầu bằng `#` (kể cả trong ngoặc kép) đều bỏ qua.
- **Header (bắt buộc):** `title,username,password,url,category`
  - Required: title, username, password.
  - Optional: url, category (tên folder phải trùng với folder đã tạo trong app; không có thì để trống).
- **Cột category:** Tên folder (case-insensitive). Nếu không khớp folder nào thì entry không gán folder.
- **Alias cột (case-insensitive):**  
  title: title, name, website, service, site  
  url: url, website, link, site, web  
  username: username, login, email, user, account  
  password: password, pass, pwd, secret  
  category: folder, category, group  
- **Parse CSV:** Hỗ trợ ô có dấu phẩy bên trong (quoted). Hàng có ít cột hơn header → ô thiếu coi là rỗng (không gây crash).
- **Template mẫu (nội dung export):**
  - Dòng 1 (comment): `"# Required Fields: title, username, password",,,,`
  - Dòng 2 (comment): `"# Optional Fields: url, category",,,,`
  - Dòng 3: `title,username,password,url,category`
  - Dòng 4: `Example Mail,user@example.com,YourPassword,https://example.com,`
- **Tags:** Trong spec hiện tại không đưa tags vào template chính thức; import vẫn có thể hỗ trợ cột `tags` (alias) nếu có trong file.

---

## 11. Auto-lock

- Sau N phút không có tương tác (mouse/keyboard), app tự clear key và redirect về `/passcode`.
- N phút lấy từ Settings (localStorage). Cần gọi "recordActivity" trên các sự kiện tương tác chính (vd dashboard, form).

---

## 12. Breach check (HIBP)

- API: `https://api.pwnedpasswords.com/range/{prefix}` với prefix = 5 ký tự đầu của SHA-1(password). Full password không gửi lên server.
- Response: danh sách suffix:count; nếu suffix trùng với 5 ký tự còn lại của hash và count > 0 → coi là breached.

---

## 13. Password generator

- Mặc định: length 16, có chữ thường, chữ hoa, số, ký tự đặc biệt (!@#$%^&*()_+-=[]{}|;:,.<>?).
- Dùng `crypto.getRandomValues` (hoặc tương đương) để random.

---

## 14. Các trang tĩnh

- **Security (/security):** "How it works" – mô tả lớp Google + passcode + AES-256, zero-knowledge, auto-lock.
- **Privacy (/privacy):** Chính sách bảo mật – vault mã hóa, không truy cập passcode/passwords, dùng Google chỉ để xác thực.
- **Terms (/terms):** Điều khoản sử dụng – dùng có trách nhiệm, không lưu passcode, service as-is.

---

## 15. i18n

- Hai ngôn ngữ: **en**, **vi**.
- Các key chính: app (name, tagline), login, passcode, vault, entry, settings, common. (Chi tiết tham khảo file `public/i18n/en.json` và `vi.json` trong repo hiện tại.)
- Lưu ý: Trong app thực tế passcode là **8-digit**; cập nhật đặc tả/i18n cho đúng.

---

## 16. Backend / Lưu trữ (để thay bằng Supabase)

- **Hiện tại (Firebase):**  
  - Auth: Firebase Auth (Google).  
  - Vault: Firestore collection `vault`, document id = `userId`; fields: `salt`, `encrypted`, `iv`, `updatedAt`.  
  - Rules: chỉ user đọc/ghi đúng document `vault/{userId}`.
- **Khi chuyển sang Supabase:**
  - Auth: Supabase Auth (Google OAuth).
  - Vault: Bảng (vd `vault`) với `user_id` (uuid từ auth), `salt`, `encrypted`, `iv`, `updated_at`. RLS: user chỉ select/insert/update/delete row có `user_id = auth.uid()`.
  - Không thay đổi logic mã hóa phía client: vẫn AES-256-CBC, PBKDF2, salt/iv lưu trên server, key chỉ trong memory.

---

## 17. Không lưu trên browser

- **Không** lưu vault, passcode hay encryption key trong localStorage/sessionStorage/IndexedDB.
- Chỉ lưu: cài đặt auto-lock, ngôn ngữ, theme, accent (và có thể các preference UI tương tự).

---

## 18. Yêu cầu bảo mật khi implement lại

- Đổi passcode: trước khi ghi blob mới lên server, kiểm tra `entries`/`folders` lấy từ memory không rỗng bất thường (trừ trường hợp vault mới tạo) để tránh ghi đè vault bằng bản rỗng.
- CSV import: validate từng dòng, bỏ qua dòng comment; xử lý an toàn ô thiếu (undefined) trước khi .trim() hoặc dùng string.

---

*Tài liệu đặc tả tính năng InvisiPass – dùng để build lại ứng dụng tương đương với Supabase.*
