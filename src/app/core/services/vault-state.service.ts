import { Injectable, signal, computed } from '@angular/core';
import type { VaultPayload, VaultEntry, Folder } from '../models';
import { DEFAULT_FOLDERS } from '../models';
import { EncryptionService } from './encryption.service';
import { VaultApiService } from './vault-api.service';
import { AuthService } from './auth.service';
import { ErrorLogService } from './error-log.service';

@Injectable({ providedIn: 'root' })
export class VaultStateService {
  private readonly key = signal<CryptoKey | null>(null);
  private readonly payload = signal<VaultPayload | null>(null);
  private readonly salt = signal<string | null>(null);

  readonly isUnlocked = computed(() => !!this.key());
  readonly entries = computed(() => this.payload()?.entries ?? []);
  readonly folders = computed(() => this.payload()?.folders ?? []);
  readonly saveError = signal<string | null>(null);

  constructor(
    private readonly encryption: EncryptionService,
    private readonly vaultApi: VaultApiService,
    private readonly auth: AuthService,
    private readonly errorLog: ErrorLogService
  ) {}

  async unlock(passcode: string, extractable = false): Promise<void> {
    const row = await this.vaultApi.getVault();
    if (row) {
      const key = await this.encryption.deriveKey(passcode, row.salt, extractable);
      const plain = await this.encryption.decrypt(row.encrypted, row.iv, key);
      const data: VaultPayload = JSON.parse(plain);
      if (!data.entries || !data.folders) throw new Error('Invalid vault data');
      this.key.set(key);
      this.salt.set(row.salt);
      this.payload.set({ entries: data.entries, folders: data.folders });
    } else {
      const salt = this.encryption.generateSalt();
      const key = await this.encryption.deriveKey(passcode, salt, extractable);
      const initial: VaultPayload = { entries: [], folders: [...DEFAULT_FOLDERS] };
      const { encrypted, iv } = await this.encryption.encrypt(JSON.stringify(initial), key);
      const uid = this.auth.user()?.id;
      if (!uid) throw new Error('Not authenticated');
      await this.vaultApi.upsertVault(uid, { salt, encrypted, iv });
      this.key.set(key);
      this.salt.set(salt);
      this.payload.set(initial);
    }
  }

  /**
   * Unlock vault using a CryptoKey returned by BiometricService.
   * The key was previously wrapped and is now unwrapped — skip PBKDF2.
   */
  async unlockWithKey(vaultKey: CryptoKey): Promise<void> {
    const row = await this.vaultApi.getVault();
    if (!row) throw new Error('Vault not found');
    const plain = await this.encryption.decrypt(row.encrypted, row.iv, vaultKey);
    const data: VaultPayload = JSON.parse(plain);
    if (!data.entries || !data.folders) throw new Error('Invalid vault data');
    this.key.set(vaultKey);
    this.salt.set(row.salt);
    this.payload.set({ entries: data.entries, folders: data.folders });
  }

  /** Return the current key in extractable form for biometric registration. */
  getCurrentKey(): CryptoKey | null {
    return this.key();
  }

  lock(): void {
    this.key.set(null);
    this.payload.set(null);
    this.salt.set(null);
  }

  private get currentKey(): CryptoKey | null {
    return this.key();
  }

  private get currentPayload(): VaultPayload | null {
    return this.payload();
  }

  private get currentSalt(): string | null {
    return this.salt();
  }

  async save(): Promise<void> {
    const k = this.currentKey;
    const p = this.currentPayload;
    const s = this.currentSalt;
    const uid = this.auth.user()?.id;
    if (!k || !p || !s || !uid) return;
    try {
      const { encrypted, iv } = await this.encryption.encrypt(JSON.stringify(p), k);
      await this.vaultApi.upsertVault(uid, { salt: s, encrypted, iv });
      this.saveError.set(null);
    } catch (err) {
      this.saveError.set('vault.saveError');
      await this.errorLog.log(err, 'vault_save');
    }
  }

  private async writePayload(p: VaultPayload): Promise<void> {
    this.payload.set(p);
    await this.save();
  }

  getEntry(id: string): VaultEntry | undefined {
    return this.currentPayload?.entries.find((e) => e.id === id);
  }

  async addEntry(entry: Omit<VaultEntry, 'id' | 'createdAt'>): Promise<void> {
    const p = this.currentPayload;
    if (!p) return;
    const newEntry: VaultEntry = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    await this.writePayload({
      ...p,
      entries: [...p.entries, newEntry],
    });
  }

  async updateEntry(id: string, patch: Partial<Omit<VaultEntry, 'id' | 'createdAt'>>): Promise<void> {
    const p = this.currentPayload;
    if (!p) return;
    const entries = p.entries.map((e) => (e.id === id ? { ...e, ...patch } : e));
    await this.writePayload({ ...p, entries });
  }

  async deleteEntry(id: string): Promise<void> {
    const p = this.currentPayload;
    if (!p) return;
    await this.writePayload({
      ...p,
      entries: p.entries.filter((e) => e.id !== id),
    });
  }

  async addFolder(name: string): Promise<void> {
    const p = this.currentPayload;
    if (!p) return;
    const id = 'folder-' + crypto.randomUUID();
    await this.writePayload({
      ...p,
      folders: [...p.folders, { id, name: name.trim() }],
    });
  }

  async deleteFolder(folderId: string): Promise<void> {
    const p = this.currentPayload;
    if (!p) return;
    const folders = p.folders.filter((f) => f.id !== folderId);
    const entries = p.entries.map((e) =>
      e.folderId === folderId ? { ...e, folderId: undefined } : e
    );
    await this.writePayload({ entries, folders });
  }

  /** Merge another payload (e.g. from backup import) into current vault. */
  async mergePayload(other: VaultPayload): Promise<void> {
    const p = this.currentPayload;
    if (!p) return;
    const seenIds = new Set(p.entries.map((e) => e.id));
    const entries = [...p.entries];
    for (const e of other.entries) {
      if (!seenIds.has(e.id)) {
        entries.push(e);
        seenIds.add(e.id);
      }
    }
    const seenFids = new Set(p.folders.map((f) => f.id));
    const folders = [...p.folders];
    for (const f of other.folders) {
      if (!seenFids.has(f.id)) {
        folders.push(f);
        seenFids.add(f.id);
      }
    }
    await this.writePayload({ entries, folders });
  }

  async changePasscode(currentPasscode: string, newPasscode: string): Promise<void> {
    const p = this.currentPayload;
    const s = this.currentSalt;
    if (!p || !s) throw new Error('Vault not unlocked');

    // Verify current passcode by attempting to decrypt the live vault row
    const row = await this.vaultApi.getVault();
    if (!row) throw new Error('Vault not found');
    const currentKey = await this.encryption.deriveKey(currentPasscode, row.salt);
    // Will throw DOMException if passcode is wrong (AES-CBC padding check)
    await this.encryption.decrypt(row.encrypted, row.iv, currentKey);

    // Guard: refuse to re-encrypt if in-memory payload looks unexpectedly empty
    // (catches the case where memory was somehow cleared before this call)
    if (p.entries.length === 0 && p.folders.length === 0) {
      throw new Error('Refusing to overwrite vault with empty data');
    }

    const newSalt = this.encryption.generateSalt();
    const newKey = await this.encryption.deriveKey(newPasscode, newSalt);
    const { encrypted, iv } = await this.encryption.encrypt(JSON.stringify(p), newKey);
    const uid = this.auth.user()?.id;
    if (!uid) throw new Error('Not authenticated');
    await this.vaultApi.upsertVault(uid, { salt: newSalt, encrypted, iv });
    this.key.set(newKey);
    this.salt.set(newSalt);
  }
}
