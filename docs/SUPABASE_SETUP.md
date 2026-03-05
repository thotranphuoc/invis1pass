# Supabase setup cho InvisiPass

## 1. Tạo project Supabase

1. Vào [supabase.com](https://supabase.com) → New project.
2. Chọn organization, đặt tên project (vd: `invisipass`), đặt database password, region.
3. Sau khi tạo xong, vào **Project Settings** → **API** để lấy:
   - **Project URL** (vd: `https://xxxx.supabase.co`)
   - **anon public** key (dùng ở client)

## 2. Bật Email/Password Auth

1. **Authentication** → **Providers** → **Email** → bật **Enable**.
2. (Tùy chọn) **Confirm email**: nếu bật, user phải click link trong email để kích hoạt tài khoản trước khi đăng nhập.
3. **Authentication** → **URL Configuration** → **Redirect URLs**: thêm:
   - `http://localhost:4200/**` (dev)
   - `https://your-domain.com/**` (prod)  
   Cần cho luồng khôi phục mật khẩu (link trong email redirect về app).

## 3. Chạy SQL tạo bảng và RLS

Trong Supabase **SQL Editor**, chạy lần lượt file:

- `sql/vault.sql` (tạo bảng `vault` và RLS)

Sau đó kiểm tra **Table Editor**: có bảng `vault` với cột `user_id`, `salt`, `encrypted`, `iv`, `updated_at`.

## 4. Cấu hình environment trong app

- Tạo file `src/environments/environment.ts` (dev) và `environment.prod.ts` (prod) với:
  - `supabaseUrl`: Project URL
  - `supabaseAnonKey`: anon public key

Hoặc dùng biến môi trường / `.env` nếu bạn dùng script thay thế lúc build.

## 5. RLS (Row Level Security)

- User chỉ được `SELECT`, `INSERT`, `UPDATE`, `DELETE` trên đúng 1 row có `user_id = auth.uid()`.
- Không cần policy cho bảng khác vì chỉ dùng bảng `vault`.
