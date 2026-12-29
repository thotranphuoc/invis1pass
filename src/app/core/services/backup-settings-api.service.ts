import { Injectable } from '@angular/core';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';

export type BackupFrequency = 'off' | 'daily' | 'weekly' | 'monthly';
export const BACKUP_FREQUENCIES: BackupFrequency[] = ['off', 'daily', 'weekly', 'monthly'];

export interface BackupSettingsRow {
  user_id: string;
  email: string;
  frequency: BackupFrequency;
  last_sent_at: string | null;
  last_status: string | null;
  updated_at: string;
}

@Injectable({ providedIn: 'root' })
export class BackupSettingsApiService {
  constructor(private readonly supabase: SupabaseService) {}

  async getSettings(): Promise<BackupSettingsRow | null> {
    const { data, error } = await this.supabase.supabase
      .from('backup_settings')
      .select('user_id, email, frequency, last_sent_at, last_status, updated_at')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }

  async upsertSettings(userId: string, email: string, frequency: BackupFrequency): Promise<void> {
    const { error } = await this.supabase.supabase.from('backup_settings').upsert(
      { user_id: userId, email, frequency, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    );
    if (error) throw new Error(error.message);
  }

  /** Ask the Edge Function to email the backup now. Returns null on success or an error code. */
  async sendNow(): Promise<string | null> {
    const { error } = await this.supabase.supabase.functions.invoke('send-vault-backup', {
      body: { mode: 'manual' },
    });
    if (!error) return null;
    if (error instanceof FunctionsHttpError) {
      try {
        const body = await error.context.json();
        return typeof body?.error === 'string' ? body.error : 'failed';
      } catch {
        return 'failed';
      }
    }
    return 'failed';
  }
}
