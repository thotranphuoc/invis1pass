# InvisiPass

Zero-knowledge password manager – Angular 21, Angular Material, Supabase, PWA.

## Stack

- **Angular 21** (Signals, OnPush, standalone components)
- **Angular Material** (responsive UI)
- **Supabase** (email/password Auth, Postgres + RLS for the vault blob, Edge Function for email backup)
- **PWA** (service worker in production)

## Setup

1. **Supabase**: follow [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md). Email backup is covered in [docs/EMAIL_BACKUP.md](docs/EMAIL_BACKUP.md).
2. **Environment**: copy `.env.example` to `.env` and fill in `SUPABASE_URL` and `SUPABASE_ANON_KEY`. `scripts/set-env.js` generates `src/environments/` from it; do not edit those files by hand.
3. **Run**

   ```bash
   npm ci
   npm start
   ```

   Open `http://localhost:4200/`.

Working on the project (Claude Code setup, hooks, branch and PR rules): [docs/onboarding.md](docs/onboarding.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## Test

```bash
npm test -- --watch=false
```

## Build & PWA

```bash
npm run build
```

Production build outputs to `dist/invisipass/` and includes the service worker (PWA). Serve that folder with any static host (e.g. Firebase Hosting, Vercel, Netlify).

## Features (from PRD)

- Email/password sign-in → then 8-digit passcode (create or enter)
- Vault encrypted client-side (PBKDF2 + AES-256-CBC); server stores only encrypted blob
- Dashboard: entries, filter by folder, search, copy/show password, edit, delete
- Entry form: title, URL, folder, tags, username, password; generate password; HIBP breach check
- Settings: auto-lock, language (en/vi), theme (light/dark), accent color, folders, change passcode, backup/restore (JSON + CSV)
- Static pages: Security, Privacy, Terms
- i18n: English and Vietnamese
- PWA support (installable, offline cache)

## Project structure

- `src/app/core/` – models, services (auth, encryption, vault, settings, i18n, HIBP, activity), guards
- `src/app/features/` – login, passcode, dashboard, entry-form, settings, static pages
- `src/app/shared/` – translate pipe
- `public/i18n/` – en.json, vi.json
- `supabase/` – migrations and Edge Function
- `docs/` – architecture, decisions, spec, Supabase setup and SQL
- `.claude/`, `stacks/`, `.github/` – shared Claude Code config and CI (from the Nam Viet Media template)
