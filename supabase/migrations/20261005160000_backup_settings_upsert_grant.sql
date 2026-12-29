-- supabase-js upsert = INSERT ... ON CONFLICT DO UPDATE SET <every column sent>, including user_id,
-- so authenticated needs UPDATE on user_id too. RLS (with check auth.uid() = user_id) still
-- prevents pointing a row at another user.
grant update (user_id) on public.backup_settings to authenticated;
