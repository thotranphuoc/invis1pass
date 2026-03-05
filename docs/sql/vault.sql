-- InvisiPass: one row per user, encrypted blob. RLS ensures user only accesses own row.

create table if not exists public.vault (
  user_id uuid primary key references auth.users(id) on delete cascade,
  salt text not null,
  encrypted text not null,
  iv text not null,
  updated_at timestamptz not null default now()
);

alter table public.vault enable row level security;

-- User can only select their own vault row
create policy "Users can select own vault"
  on public.vault for select
  using (auth.uid() = user_id);

-- User can insert their own vault row (first time)
create policy "Users can insert own vault"
  on public.vault for insert
  with check (auth.uid() = user_id);

-- User can update their own vault row
create policy "Users can update own vault"
  on public.vault for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- User can delete their own vault row (optional, e.g. account deletion)
create policy "Users can delete own vault"
  on public.vault for delete
  using (auth.uid() = user_id);
