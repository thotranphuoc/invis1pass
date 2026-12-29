import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { VaultKeyMismatchError, VaultStateService, WrongPasscodeError } from './vault-state.service';
import { EncryptionService } from './encryption.service';
import { VaultApiService, type VaultBlob, type VaultRow } from './vault-api.service';
import type { SupabaseService } from './supabase.service';
import type { AuthService } from './auth.service';
import type { ErrorLogService } from './error-log.service';
import type { BiometricService } from './biometric.service';

const PASSCODE = '12345678';
const NEW_PASSCODE = '87654321';
const newEntry = (title: string) => ({ title, url: '', username: 'u', password: 'p' });

/** One server row shared by several devices, with the same version check as the real API. */
class FakeServer {
  row: VaultRow | null = null;
  offline = false;
  failWrites = false;
  heldWrites = 0;
  private gate: Promise<void> = Promise.resolve();
  private n = 0;

  /** Keep updates waiting, like a slow connection, until the returned function is called. */
  holdWrites(): () => void {
    let release!: () => void;
    this.gate = new Promise((r) => (release = r));
    return release;
  }

  private write(user_id: string, blob: VaultBlob): string {
    this.row = { user_id, ...blob, updated_at: `v${++this.n}` };
    return this.row.updated_at;
  }
  private check(): void {
    if (this.offline) throw new Error('offline');
  }
  getVault = async () => {
    this.check();
    return this.row;
  };
  insertVault = async (uid: string, blob: VaultBlob) => {
    this.check();
    if (this.row) throw new Error('duplicate key');
    return this.write(uid, blob);
  };
  updateVault = async (uid: string, version: string, blob: VaultBlob) => {
    this.check();
    if (this.failWrites) throw new Error('write failed');
    this.heldWrites++;
    await this.gate;
    return this.row?.updated_at === version ? this.write(uid, blob) : null;
  };
}

function device(server: FakeServer) {
  const auth = { uid: 'u1' as string | null };
  const unregister = vi.fn();
  const vault = new VaultStateService(
    new EncryptionService(),
    server as unknown as VaultApiService,
    { user: () => (auth.uid ? { id: auth.uid } : null) } as unknown as AuthService,
    { log: async () => {} } as unknown as ErrorLogService,
    { unregister } as unknown as BiometricService
  );
  const titles = () => vault.entries().map((e) => e.title).sort();
  return { vault, auth, unregister, titles };
}

async function storedTitles(server: FakeServer, passcode = PASSCODE): Promise<string[]> {
  const d = device(server);
  await d.vault.unlock(passcode);
  return d.titles();
}

describe('saving the vault', () => {
  let server: FakeServer;
  let a: ReturnType<typeof device>;
  let b: ReturnType<typeof device>;

  beforeEach(async () => {
    server = new FakeServer();
    a = device(server);
    b = device(server);
    await a.vault.unlock(PASSCODE);
    await b.vault.unlock(PASSCODE);
  });

  describe('two devices', () => {
    it('keeps what the other device saved and shows it here', async () => {
      await a.vault.addEntry(newEntry('A'));
      await b.vault.addEntry(newEntry('B'));
      expect(await storedTitles(server)).toEqual(['A', 'B']);
      expect(b.titles()).toEqual(['A', 'B']);
      expect(b.vault.hasUnsavedChanges()).toBe(false);
    });

    it('keeps everything when both save at the same moment', async () => {
      await Promise.all([
        a.vault.addEntry(newEntry('A1')),
        b.vault.addEntry(newEntry('B1')),
        a.vault.addEntry(newEntry('A2')),
        b.vault.addEntry(newEntry('B2')),
      ]);
      expect(await storedTitles(server)).toEqual(['A1', 'A2', 'B1', 'B2']);
    });

    it('does not overwrite a vault re-encrypted with a new passcode elsewhere', async () => {
      await a.vault.changePasscode(PASSCODE, NEW_PASSCODE);
      const row = server.row;
      await b.vault.addEntry(newEntry('B'));
      expect(b.vault.saveError()).toBe('vault.passcodeChangedElsewhere');
      expect(server.row).toBe(row);
    });

    it('does not overwrite a vault created by another device during setup', async () => {
      const fresh = new FakeServer();
      const c = device(fresh);
      const d = device(fresh);
      const results = await Promise.allSettled([c.vault.unlock(PASSCODE), d.vault.unlock(NEW_PASSCODE)]);
      expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    });
  });

  describe('failed saves', () => {
    it('reports an expired session and saves the change after signing in again', async () => {
      a.auth.uid = null;
      await a.vault.addEntry(newEntry('A'));
      expect(a.vault.saveError()).toBe('vault.sessionExpired');
      expect(a.vault.hasUnsavedChanges()).toBe(true);
      expect(await storedTitles(server)).toEqual([]);

      a.auth.uid = 'u1';
      await a.vault.unlock(PASSCODE);
      expect(a.vault.saveError()).toBeNull();
      expect(await storedTitles(server)).toEqual(['A']);
    });

    it('never saves into another account', async () => {
      const row = server.row;
      a.auth.uid = 'u2';
      await a.vault.addEntry(newEntry('A'));
      expect(a.vault.saveError()).toBe('vault.sessionExpired');
      expect(server.row).toBe(row);
    });

    it('keeps offline changes through an auto-lock and merges them after unlock', async () => {
      server.offline = true;
      await a.vault.addEntry(newEntry('A'));
      expect(a.vault.saveError()).toBe('vault.saveError');
      await a.vault.autoLock('/dashboard');
      expect(a.vault.entries()).toEqual([]);

      server.offline = false;
      await b.vault.addEntry(newEntry('B'));
      await a.vault.unlock(PASSCODE);
      expect(a.titles()).toEqual(['A', 'B']);
      expect(await storedTitles(server)).toEqual(['A', 'B']);
    });

    it('forgets the kept copy once a save that was running during the lock succeeds', async () => {
      const release = server.holdWrites();
      const saving = a.vault.addEntry(newEntry('A'));
      await vi.waitFor(() => expect(server.heldWrites).toBe(1));
      await a.vault.autoLock('/dashboard');
      expect(a.vault.hasPendingChanges()).toBe(true);
      release();
      await saving;
      expect(a.vault.hasPendingChanges()).toBe(false);

      // Deleted elsewhere before the next unlock: it must stay deleted
      await b.vault.addEntry(newEntry('B'));
      await b.vault.deleteEntry(b.vault.entries().find((e) => e.title === 'A')!.id);
      await a.vault.unlock(PASSCODE);
      expect(a.titles()).toEqual(['B']);
    });

    it('keeps no copy when the save ends while the vault is locking', async () => {
      const release = server.holdWrites();
      const saving = a.vault.addEntry(newEntry('A'));
      await vi.waitFor(() => expect(server.heldWrites).toBe(1));
      const locking = a.vault.autoLock('/dashboard');
      release();
      await Promise.all([saving, locking]);
      expect(a.vault.hasPendingChanges()).toBe(false);
    });

    it('says so when offline changes cannot be read after the passcode changed elsewhere', async () => {
      server.offline = true;
      await a.vault.addEntry(newEntry('A'));
      await a.vault.autoLock('/dashboard');
      expect(a.vault.hasPendingChanges()).toBe(true);
      server.offline = false;
      await b.vault.changePasscode(PASSCODE, NEW_PASSCODE);
      await a.vault.unlock(NEW_PASSCODE);
      expect(a.vault.saveError()).toBe('vault.unsavedLost');
      expect(a.vault.hasPendingChanges()).toBe(false);
    });

    it('drops unsaved changes on a full lock (sign out)', async () => {
      server.offline = true;
      await a.vault.addEntry(newEntry('A'));
      a.vault.lock();
      server.offline = false;
      await a.vault.unlock(PASSCODE);
      expect(a.titles()).toEqual([]);
    });
  });

  describe('changing the passcode', () => {
    it('removes the biometric record, which holds the old key', async () => {
      await a.vault.changePasscode(PASSCODE, NEW_PASSCODE);
      expect(a.unregister).toHaveBeenCalledExactlyOnceWith('u1');
    });

    it('has nothing pending after a failed change of a fully saved vault', async () => {
      await b.vault.addEntry(newEntry('B'));
      server.failWrites = true;
      await expect(a.vault.changePasscode(PASSCODE, NEW_PASSCODE)).rejects.toThrow();
      expect(a.vault.hasPendingChanges()).toBe(false);
      expect(a.titles()).toEqual(['B']);
    });

    it('tells a wrong passcode from a connection problem', async () => {
      await expect(a.vault.changePasscode('00000000', NEW_PASSCODE)).rejects.toBeInstanceOf(WrongPasscodeError);
      server.offline = true;
      await expect(a.vault.changePasscode(PASSCODE, NEW_PASSCODE)).rejects.not.toBeInstanceOf(WrongPasscodeError);
    });

    it('keeps the biometric record when the current passcode is wrong', async () => {
      await expect(a.vault.changePasscode('00000000', NEW_PASSCODE)).rejects.toThrow();
      expect(a.unregister).not.toHaveBeenCalled();
      await a.vault.addEntry(newEntry('A'));
      expect(await storedTitles(server)).toEqual(['A']);
    });

    it('keeps entries another device saved since the last sync', async () => {
      await b.vault.addEntry(newEntry('B'));
      await a.vault.changePasscode(PASSCODE, NEW_PASSCODE);
      await a.vault.addEntry(newEntry('A'));
      expect(await storedTitles(server, NEW_PASSCODE)).toEqual(['A', 'B']);
    });

    it('does not bring back an old passcode when the final write fails', async () => {
      await a.vault.changePasscode(PASSCODE, NEW_PASSCODE);
      const update = server.updateVault;
      server.updateVault = async () => {
        throw new Error('offline');
      };
      await expect(b.vault.changePasscode(NEW_PASSCODE, '11112222')).rejects.toThrow();
      server.updateVault = update;
      await b.vault.addEntry(newEntry('B'));
      expect(await storedTitles(server, NEW_PASSCODE)).toEqual(['B']);
    });

    it('drops a stale biometric key left by a change on another device', async () => {
      const c = device(server);
      await c.vault.unlock(PASSCODE, true);
      const oldKey = c.vault.getCurrentKey()!;
      c.vault.lock();
      await a.vault.changePasscode(PASSCODE, NEW_PASSCODE);
      await expect(c.vault.unlockWithKey(oldKey)).rejects.toBeInstanceOf(VaultKeyMismatchError);
      expect(c.unregister).toHaveBeenCalledExactlyOnceWith('u1');
    });

    it('keeps the biometric record when the server cannot be reached', async () => {
      const key = a.vault.getCurrentKey()!;
      server.offline = true;
      await expect(a.vault.unlockWithKey(key)).rejects.toThrow('offline');
      expect(a.unregister).not.toHaveBeenCalled();
    });
  });
});

describe('VaultApiService.updateVault', () => {
  const version = '2026-10-05T12:00:00.123456+00:00';
  const blob = { salt: 's', encrypted: 'e', iv: 'i' };
  function api(rows: unknown[]) {
    const request = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify(rows), { status: 200, headers: { 'Content-Type': 'application/json' } })
    );
    const supabase = createClient('https://example.supabase.co', 'key', {
      global: { fetch: request },
      auth: { persistSession: false, storageKey: `test-${Math.random()}` },
    });
    return { request, service: new VaultApiService({ supabase } as unknown as SupabaseService) };
  }

  it('updates only the row at the expected version', async () => {
    const { request, service } = api([{ updated_at: 'next' }]);
    expect(await service.updateVault('u1', version, blob)).toBe('next');
    const [url, init] = request.mock.calls[0]!;
    const params = new URL(String(url)).searchParams;
    expect(init?.method).toBe('PATCH');
    expect(params.get('user_id')).toBe('eq.u1');
    expect(params.get('updated_at')).toBe(`eq.${version}`);
  });

  it('can be cut off, so a hanging request does not hold back the auto-lock', async () => {
    const { request, service } = api([{ updated_at: 'next' }]);
    await service.updateVault('u1', version, blob);
    expect(request.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('returns null when no row matched', async () => {
    expect(await api([]).service.updateVault('u1', version, blob)).toBeNull();
  });
});
