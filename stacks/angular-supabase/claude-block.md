Stack: Angular 21 + Supabase (npm, Vitest qua `ng test`)

- Cài phụ thuộc: `npm ci`
- Tạo file môi trường (cần `.env`): `node scripts/set-env.js`
- Chạy app: `npm start` (http://localhost:4200)
- Chạy test: `npm test -- --watch=false`
- Chạy một file test: `npm test -- --watch=false --include=src/app/<đường/dẫn>.spec.ts`
- Lint: chưa có
- Typecheck: không có lệnh riêng, `npm run build` kiểm cả TypeScript lẫn template
- Build: `npm run build`
