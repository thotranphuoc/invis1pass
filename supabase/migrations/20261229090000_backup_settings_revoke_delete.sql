-- A backup_settings row lives as long as its user (removed by the auth.users cascade).
-- The app turns backups off with frequency = 'off' and never deletes the row.
drop policy if exists "Users can delete own backup settings" on public.backup_settings;
revoke delete, truncate on public.backup_settings from anon, authenticated;
