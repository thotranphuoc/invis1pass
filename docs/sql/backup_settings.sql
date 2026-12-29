-- InvisiPass: periodic encrypted-vault backup by email.
-- The email is a separate "backup email" chosen by the user (not the login email).
-- Only the already-encrypted vault blob is sent — the server still cannot read it.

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

-- No delete policy: the app turns backups off with frequency = 'off' and never deletes the row.
revoke delete, truncate on public.backup_settings from anon, authenticated;

-- Users may only write email/frequency; the send-status columns belong to the Edge Function
-- (service_role), so a user cannot reset last_manual_at to bypass the "send now" rate limit.
revoke insert, update on public.backup_settings from anon, authenticated;
grant insert (user_id, email, frequency, updated_at) on public.backup_settings to authenticated;
-- user_id is included because supabase-js upsert sets every column it sends (RLS still pins it to auth.uid()).
grant update (user_id, email, frequency, updated_at) on public.backup_settings to authenticated;
