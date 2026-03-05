# InvisiPass

Zero-knowledge password manager – Angular 21, Angular Material, Supabase, PWA.

## Stack

- **Angular 21** (Signals, OnPush, standalone components)
- **Angular Material** (responsive UI)
- **Supabase** (Auth with Google OAuth, Postgres + RLS for vault blob)
- **PWA** (service worker in production)

## Setup

1. **Supabase**  
   Follow [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md): create project, enable Google OAuth, run `docs/sql/vault.sql`.

2. **Environment**  
   Set your Supabase URL and anon key in:
   - `src/environments/environment.ts` (development)
   - `src/environments/environment.prod.ts` (production)

3. **Run**

   ```bash
   npm install
   ng serve
   ```

   Open `http://localhost:4200/`. Add `http://localhost:4200` to Supabase Auth → URL Configuration → Redirect URLs.

## Build & PWA

```bash
ng build
```

Production build outputs to `dist/invisipass/` and includes the service worker (PWA). Serve that folder with any static host (e.g. Firebase Hosting, Vercel, Netlify).

## Features (from PRD)

- Google Sign-in only → then 8-digit passcode (create or enter)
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
- `docs/` – Supabase setup and SQL
