import { describe, it, expect, beforeEach } from 'vitest';
import { VaultStateService } from './vault-state.service';
import { EncryptionService } from './encryption.service';
import type { VaultApiService, VaultBlob, VaultRow } from './vault-api.service';
import type { AuthService } from './auth.service';
import type { ErrorLogService } from './error-log.service';
import type { BiometricService } from './biometric.service';

const PASSCODE = '12345678';

/** In-memory stand-in for the Supabase vault table. */
function setup() {
  let row: VaultRow | null = null;
  const api = {
    getVault: async () => row,
    insertVault: async (user_id: string, p: VaultBlob) => {
      row = { user_id, ...p, updated_at: 'v1' };
      return row.updated_at;
    },
    updateVault: async (user_id: string, _version: string, p: VaultBlob) => {
      row = { user_id, ...p, updated_at: 'v2' };
      return row.updated_at;
    },
  } as unknown as VaultApiService;
  const auth = { user: () => ({ id: 'u1' }) } as unknown as AuthService;
  const errorLog = { log: async () => {} } as unknown as ErrorLogService;
  const biometric = { unregister: () => {} } as unknown as BiometricService;
  const vault = new VaultStateService(new EncryptionService(), api, auth, errorLog, biometric);
  return { vault, getRow: () => row };
}

describe('auto-lock with entry snapshot', () => {
  let ctx: ReturnType<typeof setup>;

  beforeEach(async () => {
    ctx = setup();
    await ctx.vault.unlock(PASSCODE);
    await ctx.vault.addEntry({ title: 'Gmail', url: 'gmail.com', username: 'me', password: 'old-pass' });
  });

  it('auto-saves a changed password before locking and keeps the old one in history', async () => {
    const id = ctx.vault.entries()[0]!.id;
    // What EntryForm's before-lock handler does when the form is valid
    ctx.vault.setBeforeLockHandler(async () => {
      await ctx.vault.updateEntry(id, { password: 'new-generated-pass' });
      return { returnUrl: `/vault/edit/${id}`, autoSaved: true };
    });

    await ctx.vault.autoLock('/dashboard');
    expect(ctx.vault.isUnlocked()).toBe(false);
    expect(ctx.vault.peekResumeUrl()).toBe(`/vault/edit/${id}`);

    // Unlock again → the server copy has the new password + history
    await ctx.vault.unlock(PASSCODE);
    const e = ctx.vault.getEntry(id)!;
    expect(e.password).toBe('new-generated-pass');
    expect(e.passwordHistory?.[0]?.oldPassword).toBe('old-pass');
    expect(e.passwordUpdatedAt).toBeTypeOf('number');

    const resume = await ctx.vault.consumeResume(`/vault/edit/${id}`);
    expect(resume).toEqual({ draft: null, autoSaved: true });
    expect(ctx.vault.peekResumeUrl()).toBeNull();
  });

  it('keeps an unsaved draft encrypted while locked and restores it after unlock', async () => {
    const draft = { title: '', password: 'half-typed' };
    ctx.vault.setBeforeLockHandler(async () => ({ returnUrl: '/vault/new', draft }));

    await ctx.vault.autoLock('/dashboard');
    await ctx.vault.unlock(PASSCODE);

    expect(await ctx.vault.consumeResume('/other')).toBeNull();
    expect(await ctx.vault.consumeResume('/vault/new')).toEqual({ draft, autoSaved: false });
  });

  it('forgets the resume state on a full lock (sign out)', async () => {
    ctx.vault.setBeforeLockHandler(async () => ({ returnUrl: '/vault/new', draft: { a: 1 } }));
    await ctx.vault.autoLock('/dashboard');
    ctx.vault.lock();
    expect(ctx.vault.peekResumeUrl()).toBeNull();
  });
});
