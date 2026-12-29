# Stack: angular-supabase

Nhận diện: `angular.json` và `supabase/` ở gốc. Công cụ: npm, Angular CLI (`@angular/build`), Vitest qua `ng test`, Supabase CLI.

Phiên bản tối thiểu: Node 22.12 hoặc 24, Angular 21.
Trạng thái: xem `docs/decisions.md` (D-001) và kết quả CI.

Dùng cho: dự án Angular + Supabase **đã có code**. `OWNED.txt` chỉ có workflow CI; `package.json`, `angular.json`, `tsconfig*` là của dự án.

Ghi chú:
- `src/environments/*.ts` do `scripts/set-env.js` sinh ra và không commit. CI chạy script này với giá trị giả trước khi test và build.
- `ng test` tự bật chế độ watch trong terminal, nên luôn thêm `--watch=false` khi chạy một lần.
- Chưa có ESLint và Prettier trong `devDependencies`. Hook `format-on-edit.sh` tự bỏ qua. Thêm hai công cụ này sẽ format lại cả repo, nên làm PR riêng.
- Edge Function (Deno) không nằm trong test hay build của Angular; CI không kiểm phần này.
