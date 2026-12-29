import { Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';
import type { Lang, Theme, Accent } from './settings.service';

export interface UserSettingsRow {
  user_id: string;
  lang: Lang;
  theme: Theme;
  accent: Accent;
  custom_accent_hex: string | null;
  updated_at: string;
}

@Injectable({ providedIn: 'root' })
export class UserSettingsApiService {
  constructor(private readonly supabase: SupabaseService) {}

  async getSettings(): Promise<UserSettingsRow | null> {
    const { data, error } = await this.supabase.supabase
      .from('user_settings')
      .select('user_id, lang, theme, accent, custom_accent_hex, updated_at')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }

  async upsertSettings(
    userId: string,
    patch: Partial<Pick<UserSettingsRow, 'lang' | 'theme' | 'accent' | 'custom_accent_hex'>>
  ): Promise<void> {
    const { error } = await this.supabase.supabase.from('user_settings').upsert(
      { user_id: userId, ...patch, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    );
    if (error) throw new Error(error.message);
  }
}
