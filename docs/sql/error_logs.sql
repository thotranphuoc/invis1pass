-- InvisiPass: client-side error logs (sanitized, no sensitive data)
-- Users can only INSERT their own errors; only service_role can SELECT/DELETE.

create table if not exists public.error_logs (
  id            uuid        primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  user_id       uuid        references auth.users(id) on delete set null,
  error_message text        not null,
  stack_trace   text,
  route         text,
  error_context text,           -- 'unhandled' | 'promise' | 'vault_save' | ...
  app_version   text,
  user_agent    text
);

alter table public.error_logs enable row level security;

-- Authenticated users may insert their own error rows
create policy "Users can insert own error logs"
  on public.error_logs for insert
  to authenticated
  with check (auth.uid() = user_id OR user_id is null);

-- No SELECT/UPDATE/DELETE for regular users — only service_role (Supabase dashboard)
-- This prevents users from reading other users' error info
