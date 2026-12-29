import { Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';

export interface VaultRow {
  user_id: string;
  salt: string;
  encrypted: string;
  iv: string;
  updated_at: string;
}

export type VaultBlob = Pick<VaultRow, 'salt' | 'encrypted' | 'iv'>;

/** A hanging request must fail: the entry form saves before an auto-lock and waits for it. */
export const VAULT_REQUEST_TIMEOUT_MS = 15_000;

@Injectable({ providedIn: 'root' })
export class VaultApiService {
  constructor(private readonly supabase: SupabaseService) {}

  async getVault(): Promise<VaultRow | null> {
    const { data, error } = await this.supabase.supabase
      .from('vault')
      .select('user_id, salt, encrypted, iv, updated_at')
      .abortSignal(AbortSignal.timeout(VAULT_REQUEST_TIMEOUT_MS))
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }

  /** Create the user's row. Fails if one already exists, so it never overwrites a vault. */
  async insertVault(userId: string, blob: VaultBlob): Promise<string> {
    const { data, error } = await this.supabase.supabase
      .from('vault')
      .insert({ user_id: userId, ...blob, updated_at: new Date().toISOString() })
      .select('updated_at')
      .abortSignal(AbortSignal.timeout(VAULT_REQUEST_TIMEOUT_MS))
      .single();
    if (error) throw new Error(error.message);
    return data.updated_at;
  }

  /**
   * Replace the blob only if the row is still at `expectedVersion` (its updated_at).
   * Returns the new version, or null when another device saved in the meantime.
   */
  async updateVault(userId: string, expectedVersion: string, blob: VaultBlob): Promise<string | null> {
    const { data, error } = await this.supabase.supabase
      .from('vault')
      .update({ ...blob, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('updated_at', expectedVersion)
      .select('updated_at')
      .abortSignal(AbortSignal.timeout(VAULT_REQUEST_TIMEOUT_MS));
    if (error) throw new Error(error.message);
    return data[0]?.updated_at ?? null;
  }
}
