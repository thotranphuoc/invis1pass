// Reads SUPABASE_URL and SUPABASE_ANON_KEY from environment variables (or .env file)
// and writes the Angular environment files before build.
//
// Usage:
//   node scripts/set-env.js              → writes both environment.ts and environment.prod.ts
//   node scripts/set-env.js --prod-only  → writes environment.prod.ts, and environment.ts only if missing (used in Vercel CI)

const fs = require('fs');
const path = require('path');

// Load .env file for local development (ignored in CI/Vercel where env vars are injected)
const envFilePath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envFilePath)) {
  const lines = fs.readFileSync(envFilePath, 'utf8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const [key, ...rest] = trimmed.split('=');
    if (key && rest.length) {
      process.env[key.trim()] = rest.join('=').trim();
    }
  }
}

const supabaseUrl = process.env['SUPABASE_URL'];
const supabaseAnonKey = process.env['SUPABASE_ANON_KEY'];

if (!supabaseUrl || !supabaseAnonKey) {
  console.error(
    '\n[set-env] ERROR: SUPABASE_URL and SUPABASE_ANON_KEY must be set.\n' +
    '  - Local dev: create a .env file (see .env.example)\n' +
    '  - Vercel: add them in Project Settings → Environment Variables\n'
  );
  process.exit(1);
}

const envDir = path.resolve(__dirname, '../src/environments');
if (!fs.existsSync(envDir)) fs.mkdirSync(envDir, { recursive: true });

const prodOnly = process.argv.includes('--prod-only');

const devContent = `export const environment = {
  production: false,
  supabaseUrl: '${supabaseUrl}',
  supabaseAnonKey: '${supabaseAnonKey}',
};
`;

const prodContent = `export const environment = {
  production: true,
  supabaseUrl: '${supabaseUrl}',
  supabaseAnonKey: '${supabaseAnonKey}',
};
`;

// A production build imports environment.ts before replacing it, so a clean clone needs it too
const devFile = path.join(envDir, 'environment.ts');
if (!prodOnly || !fs.existsSync(devFile)) {
  fs.writeFileSync(devFile, devContent);
  console.log('[set-env] Written: src/environments/environment.ts');
}

fs.writeFileSync(path.join(envDir, 'environment.prod.ts'), prodContent);
console.log('[set-env] Written: src/environments/environment.prod.ts');
