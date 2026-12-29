import { Injectable, signal, computed } from '@angular/core';
import type { VaultPayload, VaultEntry } from '../models';
import { DEFAULT_FOLDERS, PASSWORD_HISTORY_KEEP, PASSWORD_HISTORY_MAX_LOG } from '../models';
import { EncryptionService } from './encryption.service';
import { VaultApiService } from './vault-api.service';
import { AuthService } from './auth.service';
import { ErrorLogService } from './error-log.service';

/** What the active screen wants restored after an auto-lock + unlock. */
export interface LockSnapshot {
  returnUrl: string;
  draft?: unknown; // unsaved form state — encrypted in memory while locked
  autoSaved?: boolean;
}

export type BeforeLockHandler = () => Promise<LockSnapshot | null>;

interface PendingResume {
  returnUrl: string;
  draft?: { encrypted: string; iv: string };
  autoSaved: boolean;
}

/** Return a copy of `entry` with `newPassword` applied and the old one pushed to history. */
export function applyPasswordChange(entry: VaultEntry, newPassword: string, now = Date.now()): VaultEntry {
  if (newPassword === entry.password) return entry;
  const history = [{ changedAt: now, oldPassword: entry.password }, ...(entry.passwordHistory ?? [])]
    .slice(0, PASSWORD_HISTORY_MAX_LOG)
    .map((h, i) => (i < PASSWORD_HISTORY_KEEP ? h : { changedAt: h.changedAt }));
  return { ...entry, password: newPassword, passwordUpdatedAt: now, passwordHistory: history };
}

@Injectable({ providedIn: 'root' })
export class VaultStateService {
  private readonly key = signal<CryptoKey | null>(null);
  private readonly payload = signal<VaultPayload | null>(null);
  private readonly salt = signal<string | null>(null);
  private beforeLockHandler: BeforeLockHandler | null = null;
  private pendingResume: PendingResume | null = null;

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

  /** Full lock (sign out, manual lock): also forgets any screen to resume. */
  lock(): void {
    this.pendingResume = null;
    this.clearSecrets();
  }

  private clearSecrets(): void {
    this.key.set(null);
    this.payload.set(null);
    this.salt.set(null);
  }

  /** Register the active screen's hook that runs right before an auto-lock. */
  setBeforeLockHandler(handler: BeforeLockHandler): void {
    this.beforeLockHandler = handler;
  }

  clearBeforeLockHandler(handler: BeforeLockHandler): void {
    if (this.beforeLockHandler === handler) this.beforeLockHandler = null;
  }

  /**
   * Auto-lock: let the active screen auto-save / snapshot its state first,
   * keep that snapshot (draft encrypted with the vault key) in memory, then lock.
   */
  async autoLock(fallbackUrl: string): Promise<void> {
    let snap: LockSnapshot | null = null;
    if (this.beforeLockHandler) {
      try {
        snap = await this.beforeLockHandler();
      } catch (err) {
        await this.errorLog.log(err, 'before_lock');
      }
    }
    const resume: PendingResume = { returnUrl: snap?.returnUrl ?? fallbackUrl, autoSaved: !!snap?.autoSaved };
    const k = this.currentKey;
    if (snap?.draft !== undefined && k) {
      try {
        resume.draft = await this.encryption.encrypt(JSON.stringify(snap.draft), k);
      } catch (err) {
        await this.errorLog.log(err, 'before_lock_draft');
      }
    }
    this.clearSecrets();
    this.pendingResume = resume;
  }

  /** URL to go back to after unlock (consumed once the draft is read or the URL differs). */
  peekResumeUrl(): string | null {
    return this.pendingResume?.returnUrl ?? null;
  }

  /** Called by the resumed screen: returns its decrypted draft (if any) and clears the resume state. */
  async consumeResume<T>(url: string): Promise<{ draft: T | null; autoSaved: boolean } | null> {
    const r = this.pendingResume;
    if (!r || r.returnUrl !== url) return null;
    this.pendingResume = null;
    const k = this.currentKey;
    let draft: T | null = null;
    if (r.draft && k) {
      try {
        draft = JSON.parse(await this.encryption.decrypt(r.draft.encrypted, r.draft.iv, k)) as T;
      } catch {
        draft = null; // different key (e.g. passcode changed elsewhere) — drop silently
      }
    }
    return { draft, autoSaved: r.autoSaved };
  }

  clearResume(): void {
    this.pendingResume = null;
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

  /** Returns the new entry id. */
  async addEntry(entry: Omit<VaultEntry, 'id' | 'createdAt'>): Promise<string | null> {
    const p = this.currentPayload;
    if (!p) return null;
    const newEntry: VaultEntry = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    await this.writePayload({
      ...p,
      entries: [...p.entries, newEntry],
    });
    return newEntry.id;
  }

  async updateEntry(id: string, patch: Partial<Omit<VaultEntry, 'id' | 'createdAt'>>): Promise<void> {
    const p = this.currentPayload;
    if (!p) return;
    const { password, ...rest } = patch;
    const entries = p.entries.map((e) => {
      if (e.id !== id) return e;
      const merged = { ...e, ...rest };
      return password === undefined ? merged : applyPasswordChange(merged, password);
    });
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
