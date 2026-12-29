// InvisiPass — email the user's encrypted vault blob to their backup email.
//
//  POST { "mode": "cron" }   header x-cron-secret: <secret from Supabase Vault>  → every user whose backup is due
//  POST { "mode": "manual" } header Authorization: Bearer <user JWT> → this user only ("send now")
//
// The attachment is the same JSON as Settings → Export vault, so it can be imported back.
// Secrets: RESEND_API_KEY, BACKUP_FROM_EMAIL (+ built-in SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).
// The cron secret lives in Supabase Vault (see migration *_email_backup.sql).
// Deploy with --no-verify-jwt: the cron call has no JWT; auth is checked below.

import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM_EMAIL = Deno.env.get('BACKUP_FROM_EMAIL') ?? 'InvisiPass <backup@invisipass.app>';

const DAY_MS = 24 * 60 * 60 * 1000;
const INTERVAL_MS: Record<string, number> = { daily: DAY_MS, weekly: 7 * DAY_MS, monthly: 30 * DAY_MS };
// Cron runs once a day; allow some slack so a run a few minutes early still counts as due.
const DUE_SLACK_MS = 2 * 60 * 60 * 1000;
const MANUAL_COOLDOWN_MS = 10 * 60 * 1000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

interface BackupRow {
  user_id: string;
  email: string;
  frequency: string;
  last_sent_at: string | null;
  last_manual_at: string | null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

async function isValidCronSecret(secret: string): Promise<boolean> {
  if (!secret) return false;
  const { data, error } = await admin.rpc('verify_backup_cron_secret', { p_secret: secret });
  return !error && data === true;
}

function isDue(row: BackupRow, now: number): boolean {
  const interval = INTERVAL_MS[row.frequency];
  if (!interval) return false;
  if (!row.last_sent_at) return true;
  return now - new Date(row.last_sent_at).getTime() >= interval - DUE_SLACK_MS;
}

function emailHtml(updatedAt: string): string {
  const date = new Date(updatedAt).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  return `<div style="font-family:system-ui,sans-serif;max-width:560px;line-height:1.5">
  <h2 style="margin:0 0 12px">InvisiPass — Sao lưu vault định kỳ</h2>
  <p>Tệp đính kèm là bản sao lưu <b>đã mã hóa</b> của vault (cập nhật lần cuối: ${date}).</p>
  <p>Khôi phục: mở InvisiPass → <b>Cài đặt → Nhập vault</b>, chọn tệp này và nhập <b>passcode đang dùng tại thời điểm sao lưu</b>.</p>
  <p style="color:#b45309">Hãy giữ email này an toàn: ai có tệp này và đoán được passcode thì đọc được vault.</p>
  <hr style="border:none;border-top:1px solid #ddd;margin:20px 0">
  <h3 style="margin:0 0 8px">InvisiPass — Scheduled vault backup</h3>
  <p>The attached file is an <b>encrypted</b> backup of your vault (last updated ${date}).
  To restore: InvisiPass → <b>Settings → Import vault</b>, then enter the passcode you used at backup time.</p>
  <p style="color:#888;font-size:12px">You receive this because a backup email was set in InvisiPass settings. Turn it off there at any time.</p>
</div>`;
}

/** Send one user's backup. Returns 'ok' or an error message; records the result. */
async function sendBackup(row: BackupRow, manual: boolean): Promise<string> {
  let status: string;
  try {
    const { data: vault, error } = await admin
      .from('vault')
      .select('salt, encrypted, iv, updated_at')
      .eq('user_id', row.user_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!vault) throw new Error('vault not found');

    const backup = JSON.stringify({
      version: 1,
      salt: vault.salt,
      encrypted: vault.encrypted,
      iv: vault.iv,
      updatedAt: vault.updated_at,
    });
    const day = new Date().toISOString().slice(0, 10);
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [row.email],
        subject: `InvisiPass vault backup ${day}`,
        html: emailHtml(vault.updated_at),
        attachments: [{ filename: `invisipass-vault-${day}.json`, content: btoa(backup) }],
      }),
    });
    if (!res.ok) throw new Error(`email provider ${res.status}: ${(await res.text()).slice(0, 200)}`);
    status = 'ok';
  } catch (err) {
    status = err instanceof Error ? err.message : String(err);
  }

  const now = new Date().toISOString();
  await admin
    .from('backup_settings')
    .update({
      last_status: status,
      ...(status === 'ok' ? { last_sent_at: now } : {}),
      ...(manual ? { last_manual_at: now } : {}),
    })
    .eq('user_id', row.user_id);
  return status;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!RESEND_API_KEY) return json({ error: 'RESEND_API_KEY not configured' }, 500);

  let mode = 'manual';
  try {
    mode = (await req.json())?.mode ?? 'manual';
  } catch {
    // empty body → manual
  }

  if (mode === 'cron') {
    if (!(await isValidCronSecret(req.headers.get('x-cron-secret') ?? ''))) {
      return json({ error: 'unauthorized' }, 401);
    }
    const { data, error } = await admin
      .from('backup_settings')
      .select('user_id, email, frequency, last_sent_at, last_manual_at')
      .neq('frequency', 'off');
    if (error) return json({ error: error.message }, 500);
    const now = Date.now();
    let sent = 0;
    let failed = 0;
    for (const row of (data ?? []) as BackupRow[]) {
      if (!isDue(row, now)) continue;
      (await sendBackup(row, false)) === 'ok' ? sent++ : failed++;
    }
    return json({ sent, failed });
  }

  // manual: the signed-in user sends their own backup now
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: 'unauthorized' }, 401);

  const { data: row, error } = await admin
    .from('backup_settings')
    .select('user_id, email, frequency, last_sent_at, last_manual_at')
    .eq('user_id', userData.user.id)
    .maybeSingle();
  if (error) return json({ error: error.message }, 500);
  if (!row) return json({ error: 'no_backup_email' }, 400);
  if (row.last_manual_at && Date.now() - new Date(row.last_manual_at).getTime() < MANUAL_COOLDOWN_MS) {
    return json({ error: 'rate_limited' }, 429);
  }
  const status = await sendBackup(row as BackupRow, true);
  return status === 'ok' ? json({ ok: true }) : json({ error: status }, 502);
});
