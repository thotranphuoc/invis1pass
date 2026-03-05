import { Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';

export interface VaultRow {
  user_id: string;
  salt: string;
  encrypted: string;
  iv: string;
  updated_at: string;
}

@Injectable({ providedIn: 'root' })
export class VaultApiService {
  constructor(private readonly supabase: SupabaseService) {}

  async getVault(): Promise<VaultRow | null> {
    const { data, error } = await this.supabase.supabase
      .from('vault')
      .select('user_id, salt, encrypted, iv, updated_at')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }

  async upsertVault(
    userId: string,
    payload: { salt: string; encrypted: string; iv: string }
  ): Promise<void> {
    const { error } = await this.supabase.supabase.from('vault').upsert(
      {
        user_id: userId,
        salt: payload.salt,
        encrypted: payload.encrypted,
        iv: payload.iv,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (error) throw new Error(error.message);
  }
}
