# InvisiPass

Trình quản lý mật khẩu zero-knowledge (PWA) cho người dùng cá nhân: vault mã hóa trên thiết bị, Supabase chỉ lưu blob đã mã hóa.

## Guardrail (đọc trước)

- Không ghi secret, API key, token vào bất kỳ file nào được commit. Dùng biến môi trường; mẫu nằm ở `.env.example`.
- Không đọc hoặc sửa `.env*` (trừ `.env.example`), `secrets/`, `.git/`. Hook sẽ chặn, đừng tìm cách vòng.
- Không force push, không push thẳng lên `main`. Làm trên nhánh riêng rồi mở PR.
- Xóa hàng loạt, `git reset --hard`, `git clean`, đổi hạ tầng: hỏi người dùng trước.
- `supabase db push`, `supabase functions deploy`, `supabase secrets set` tác động thẳng lên production (chưa có môi trường staging): hỏi người dùng trước.
- Repo GitHub này công khai. Không ghi chi tiết lỗ hổng chưa vá vào file, commit hay issue.
- Hook trong `.claude/hooks/` là rào chắn của team. Không sửa hook hay `settings.json` trừ khi người dùng yêu cầu rõ.

## Lệnh thường dùng

<!-- stack:begin (do /init-stack quản lý) -->
Stack: Angular 21 + Supabase (npm, Vitest qua `ng test`)

- Cài phụ thuộc: `npm ci`
- Tạo file môi trường (cần `.env`): `node scripts/set-env.js`
- Chạy app: `npm start` (http://localhost:4200)
- Chạy test: `npm test -- --watch=false`
- Chạy một file test: `npm test -- --watch=false --include=src/app/<đường/dẫn>.spec.ts`
- Lint: chưa có
- Typecheck: không có lệnh riêng, `npm run build` kiểm cả TypeScript lẫn template
- Build: `npm run build`
<!-- stack:end -->

## Cấu trúc dự án

- `src/app/core/`: models, guards, services (mã hóa, vault, auth, settings, i18n)
- `src/app/features/`: mỗi màn hình một thư mục; `src/app/shared/`: dialog và pipe dùng chung
- `src/environments/`: do `scripts/set-env.js` sinh ra, không sửa tay, không commit
- `src/**/*.spec.ts`: test, đặt cạnh file được test
- `public/i18n/`: `en.json`, `vi.json`
- `supabase/`: migrations và Edge Function; `docs/sql/`: SQL của các bảng tạo tay trước khi có migrations
- `docs/`: kiến trúc, onboarding, `decisions.md`, `DESIGN_PRINCIPLES.md`, hướng dẫn Supabase
- `docs/spec.md`: đặc tả sản phẩm (bản sao PRD, có ghi các điểm đã khác code)
- `stacks/`: mẫu theo công nghệ, dùng bởi `/init-stack`
- `.claude/`: cấu hình Claude Code dùng chung (agents, skills, rules, hooks)

## Quy ước

- Commit theo dạng `loại: mô tả` bằng tiếng Việt (`feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `style`, `build`, `ci`, `chore`, `revert`). Một commit làm một việc. Chi tiết và khi nào được commit: `.claude/rules/git-workflow.md`; mô tả PR: `.claude/rules/pull-request.md`.
- Mỗi thay đổi chức năng kèm test. Không làm test xanh bằng cách xóa hoặc nới assertion.
- Component: standalone, `OnPush`, state bằng signal, template dùng `@if`/`@for`.
- Zero-knowledge: passcode, khóa và nội dung vault dạng rõ không được gửi lên server hay ghi vào log. Lỗi ghi qua `ErrorLogService`.
- Đổi định dạng mã hóa hoặc `VaultPayload` phải đọc được vault và file backup cũ, kèm test cho dữ liệu cũ.
- Mọi thay đổi vault đi qua `VaultStateService`. `save()` không ném lỗi: sau khi `await`, kiểm tra `hasUnsavedChanges()` trước khi báo đã lưu.
- Ghi bảng `vault` luôn kèm điều kiện `updated_at` (`updateVault`), không dùng upsert: upsert sẽ ghi đè thay đổi của thiết bị khác.
- Chuỗi hiển thị nằm trong `public/i18n/`, thêm key vào cả `en.json` và `vi.json`.
- Màu, bóng, bo góc dùng biến CSS theo `docs/DESIGN_PRINCIPLES.md`.
- Đổi schema bằng file mới trong `supabase/migrations/`, không sửa migration đã chạy. Bảng mới phải bật RLS.
- API trình duyệt mới hoặc domain mới: kiểm tra CSP và `Permissions-Policy` trong `vercel.json`, vì `ng serve` không áp dụng các header này.

## Cách làm việc với Claude

- Mở Claude Code tại thư mục này (nơi có `.git`). Mở ở thư mục cha thì hook và `settings.json` không được nạp.
- Bắt đầu session: `/pickup`. Kết thúc session: `/handoff`. Trước khi mở PR: `/pre-pr`.
- Trạng thái dự án ở `STATUS.md`; quyết định kiến trúc ở `docs/decisions.md` (chỉ thêm mới).
- Tìm hiểu rộng: giao cho `researcher`. Trước khi commit: gọi `reviewer`. Viết hoặc chạy test: `tester`.
- Quy tắc theo khu vực nằm ở `.claude/rules/`. Sở thích cá nhân đặt trong `CLAUDE.local.md` (không commit).
