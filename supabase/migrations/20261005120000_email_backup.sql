-- InvisiPass: periodic encrypted-vault backup by email (table + daily cron).


create table if not exists public.backup_settings (
  user_id        uuid        primary key references auth.users(id) on delete cascade,
  email          text        not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  frequency      text        not null default 'weekly' check (frequency in ('off', 'daily', 'weekly', 'monthly')),
  last_sent_at   timestamptz,          -- written by the Edge Function only
  last_status    text,                 -- 'ok' | error message, written by the Edge Function only
  last_manual_at timestamptz,          -- rate limit for "send now", Edge Function only
  updated_at     timestamptz not null default now()
);

alter table public.backup_settings enable row level security;

create policy "Users can select own backup settings"
  on public.backup_settings for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert own backup settings"
  on public.backup_settings for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own backup settings"
  on public.backup_settings for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own backup settings"
  on public.backup_settings for delete
  to authenticated
  using (auth.uid() = user_id);

-- Users may only write email/frequency; the send-status columns belong to the Edge Function
-- (service_role), so a user cannot reset last_manual_at to bypass the "send now" rate limit.
revoke insert, update on public.backup_settings from anon, authenticated;
grant insert (user_id, email, frequency, updated_at) on public.backup_settings to authenticated;
grant update (email, frequency, updated_at) on public.backup_settings to authenticated;

-- ---------------------------------------------------------------------------
-- Daily trigger for the send-vault-backup Edge Function.
-- The shared cron secret is generated inside Postgres and kept in Supabase Vault,
-- so it never appears in files; the function checks it via verify_backup_cron_secret().
-- ---------------------------------------------------------------------------

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'invisipass_backup_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'invisipass_backup_cron_secret');
  end if;
end $$;

create or replace function public.verify_backup_cron_secret(p_secret text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'invisipass_backup_cron_secret' and decrypted_secret = p_secret
  );
$$;

revoke all on function public.verify_backup_cron_secret(text) from public, anon, authenticated;
grant execute on function public.verify_backup_cron_secret(text) to service_role;

-- Every day at 01:00 UTC (08:00 Vietnam). The function decides who is due (daily / weekly / monthly).
select cron.schedule(
  'invisipass-vault-backup',
  '0 1 * * *',
  $cron$
  select net.http_post(
    url := 'https://nlonashgfrkjljsxxubq.supabase.co/functions/v1/send-vault-backup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'invisipass_backup_cron_secret')
    ),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
