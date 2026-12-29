import { Injectable, signal, computed } from '@angular/core';
import type { VaultPayload, VaultEntry } from '../models';
import { DEFAULT_FOLDERS, PASSWORD_HISTORY_KEEP, PASSWORD_HISTORY_MAX_LOG } from '../models';
import { EncryptionService } from './encryption.service';
import { VaultApiService, type VaultRow } from './vault-api.service';
import { AuthService } from './auth.service';
import { ErrorLogService } from './error-log.service';
import { BiometricService } from './biometric.service';
import { mergeVaults } from './vault-merge';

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

/** The caller may choose the id, to recognise the entry before the save has finished. */
export type NewEntry = Omit<VaultEntry, 'id' | 'createdAt'> & { id?: string };

/** One unlocked vault. `latest` is what the user sees, `synced` what the server has. */
interface VaultSession {
  id: symbol;
  uid: string;
  key: CryptoKey;
  salt: string;
  version: string; // updated_at of the row `synced` came from
  synced: VaultPayload;
  latest: VaultPayload;
}

/** Changes that never reached the server, encrypted with the vault key while locked. */
interface UnsavedChanges {
  session: symbol;
  uid: string;
  encrypted: string;
  iv: string;
}

/** How often a save re-merges when other devices keep saving at the same time. */
const MAX_SAVE_ATTEMPTS = 5;

/** An error whose message is a translation key that can be shown to the user. */
export class VaultSaveError extends Error {}

/** The key does not open the vault data: a wrong passcode, not a network or server problem. */
export class WrongPasscodeError extends Error {
  constructor() {
    super('passcode.invalid');
  }
}

/** The stored biometric key no longer opens the vault. */
export class VaultKeyMismatchError extends Error {}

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
  private session: VaultSession | null = null;
  private unsaved: UnsavedChanges | null = null;
  private saveQueue: Promise<unknown> = Promise.resolve();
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
    private readonly errorLog: ErrorLogService,
    private readonly biometric: BiometricService
  ) {}

  async unlock(passcode: string, extractable = false): Promise<void> {
    const row = await this.vaultApi.getVault();
    if (row) {
      const key = await this.encryption.deriveKey(passcode, row.salt, extractable);
      await this.openSession(key, row, await this.decryptRow(row, key));
    } else {
      const salt = this.encryption.generateSalt();
      const key = await this.encryption.deriveKey(passcode, salt, extractable);
      const initial: VaultPayload = { entries: [], folders: [...DEFAULT_FOLDERS] };
      const { encrypted, iv } = await this.encryption.encrypt(JSON.stringify(initial), key);
      const uid = this.auth.user()?.id;
      if (!uid) throw new Error('Not authenticated');
      const version = await this.vaultApi.insertVault(uid, { salt, encrypted, iv });
      this.startSession({ uid, key, salt, version, synced: initial, latest: initial });
    }
  }

  /**
   * Unlock vault using a CryptoKey returned by BiometricService.
   * The key was previously wrapped and is now unwrapped — skip PBKDF2.
   */
  async unlockWithKey(vaultKey: CryptoKey): Promise<void> {
    const row = await this.vaultApi.getVault();
    if (!row) throw new Error('Vault not found');
    let data: VaultPayload;
    try {
      data = await this.decryptRow(row, vaultKey);
    } catch {
      // Passcode changed on another device: this record can never work again
      this.biometric.unregister(row.user_id);
      throw new VaultKeyMismatchError('biometric.outdated');
    }
    await this.openSession(vaultKey, row, data);
  }

  private async decryptRow(row: VaultRow, key: CryptoKey): Promise<VaultPayload> {
    try {
      const data: VaultPayload = JSON.parse(await this.encryption.decrypt(row.encrypted, row.iv, key));
      if (data.entries && data.folders) return { entries: data.entries, folders: data.folders };
    } catch {
      // handled below
    }
    throw new WrongPasscodeError();
  }

  private startSession(data: Omit<VaultSession, 'id'>): void {
    const session: VaultSession = { id: Symbol(), ...data };
    this.session = session;
    this.unsaved = null;
    this.saveError.set(null);
    this.payload.set(session.latest);
    this.key.set(session.key);
  }

  /** Start from the server copy, then re-apply changes that could not be saved earlier. */
  private async openSession(key: CryptoKey, row: VaultRow, data: VaultPayload): Promise<void> {
    const { pending, lost } = await this.takeUnsaved(row.user_id, key);
    const latest = pending ? mergeVaults(pending.synced, pending.latest, data) : data;
    this.startSession({
      uid: row.user_id,
      key,
      salt: row.salt,
      version: row.updated_at,
      synced: data,
      latest,
    });
    if (pending) await this.save();
    else if (lost) this.saveError.set('vault.unsavedLost');
  }

  private async takeUnsaved(
    uid: string,
    key: CryptoKey
  ): Promise<{ pending: Pick<VaultSession, 'synced' | 'latest'> | null; lost: boolean }> {
    // Still unlocked: the login session expired and the user signed in again
    const live = this.session;
    if (live?.uid === uid && live.latest !== live.synced) return { pending: live, lost: false };
    const u = this.unsaved;
    if (u?.uid !== uid) return { pending: null, lost: false };
    try {
      return { pending: JSON.parse(await this.encryption.decrypt(u.encrypted, u.iv, key)), lost: false };
    } catch {
      return { pending: null, lost: true }; // passcode changed elsewhere: these changes can no longer be read
    }
  }

  /** Return the current key in extractable form for biometric registration. */
  getCurrentKey(): CryptoKey | null {
    return this.key();
  }

  /** Full lock (sign out, manual lock): also forgets any screen to resume. */
  lock(): void {
    this.pendingResume = null;
    this.unsaved = null;
    this.clearSecrets();
  }

  private clearSecrets(): void {
    this.key.set(null);
    this.payload.set(null);
    this.session = null;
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
    await this.stashUnsaved();
    this.clearSecrets();
    this.pendingResume = resume;
  }

  /** Keep changes the server does not have yet, so locking while offline does not lose them. */
  private async stashUnsaved(): Promise<void> {
    const s = this.session;
    if (!s || s.latest === s.synced) return;
    try {
      const blob = await this.encryption.encrypt(JSON.stringify({ synced: s.synced, latest: s.latest }), s.key);
      // The save that was running may have finished meanwhile
      if (s.latest !== s.synced) this.unsaved = { session: s.id, uid: s.uid, ...blob };
    } catch (err) {
      await this.errorLog.log(err, 'before_lock');
    }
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

  /** True while the screen shows changes the server has not confirmed. */
  hasUnsavedChanges(): boolean {
    const s = this.session;
    return !s || s.latest !== s.synced;
  }

  /** True when signing out now would lose changes, also while locked. */
  hasPendingChanges(): boolean {
    return this.session ? this.hasUnsavedChanges() : !!this.unsaved;
  }

  /** Writes to the server run one at a time, so this tab never conflicts with itself. */
  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.saveQueue.then(job);
    this.saveQueue = run.catch(() => {});
    return run;
  }

  /** Never throws: a failure is reported through `saveError`. */
  async save(): Promise<void> {
    const s = this.session;
    if (!s) return;
    await this.enqueue(async () => {
      this.saveError.set(null);
      try {
        await this.push(s);
      } catch (err) {
        this.saveError.set(err instanceof VaultSaveError ? err.message : 'vault.saveError');
        await this.errorLog.log(err, 'vault_save');
      }
    });
  }

  private assertSignedIn(s: VaultSession): void {
    if (this.auth.user()?.id !== s.uid) throw new VaultSaveError('vault.sessionExpired');
  }

  private async push(s: VaultSession): Promise<void> {
    for (let i = 0; i < MAX_SAVE_ATTEMPTS; i++) {
      this.assertSignedIn(s);
      const sent = s.latest;
      const blob = await this.encryption.encrypt(JSON.stringify(sent), s.key);
      const version = await this.vaultApi.updateVault(s.uid, s.version, { salt: s.salt, ...blob });
      if (version) {
        s.version = version;
        s.synced = sent;
        this.dropSavedCopy(s);
        return;
      }
      const row = await this.vaultApi.getVault();
      if (!row) throw new Error('Vault not found');
      if (row.salt !== s.salt) throw new VaultSaveError('vault.passcodeChangedElsewhere');
      await this.pull(s, row, s.key);
      this.dropSavedCopy(s);
    }
    throw new Error('Vault is being saved by another device');
  }

  /** Locked while a save was running: forget the copy kept for later once the server has it all. */
  private dropSavedCopy(s: VaultSession): void {
    if (s.latest === s.synced && this.unsaved?.session === s.id) this.unsaved = null;
  }

  /** Merge a newer server row into the session. */
  private async pull(s: VaultSession, row: VaultRow, key: CryptoKey): Promise<void> {
    const remote = await this.decryptRow(row, key);
    const merged = mergeVaults(s.synced, s.latest, remote);
    // Same object = nothing left to save
    s.latest = JSON.stringify(merged) === JSON.stringify(remote) ? remote : merged;
    s.synced = remote;
    s.version = row.updated_at;
    if (this.session === s) this.payload.set(s.latest);
  }

  private async writePayload(p: VaultPayload): Promise<void> {
    if (!this.session) return;
    this.session.latest = p;
    this.payload.set(p);
    await this.save();
  }

  getEntry(id: string): VaultEntry | undefined {
    return this.currentPayload?.entries.find((e) => e.id === id);
  }

  /** Returns the new entry id. */
  async addEntry(entry: NewEntry): Promise<string | null> {
    return (await this.addEntries([entry]))?.[0] ?? null;
  }

  /** Add all entries with a single save. Returns their ids, or null when the vault is locked. */
  async addEntries(entries: NewEntry[]): Promise<string[] | null> {
    const p = this.currentPayload;
    if (!p) return null;
    const createdAt = Date.now();
    const added = entries.map((e): VaultEntry => ({ ...e, id: e.id ?? crypto.randomUUID(), createdAt }));
    await this.writePayload({ ...p, entries: [...p.entries, ...added] });
    return added.map((e) => e.id);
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
    const s = this.session;
    if (!s) throw new Error('Vault not unlocked');
    await this.enqueue(() => this.reencrypt(s, currentPasscode, newPasscode));
    // The biometric record wraps the old key, which no longer opens the vault
    this.biometric.unregister(s.uid);
  }

  private async reencrypt(s: VaultSession, currentPasscode: string, newPasscode: string): Promise<void> {
    this.assertSignedIn(s);
    const row = await this.vaultApi.getVault();
    if (!row) throw new Error('Vault not found');
    // Will throw if the current passcode is wrong; also picks up changes from other devices
    const currentKey = await this.encryption.deriveKey(currentPasscode, row.salt);
    await this.pull(s, row, currentKey);
    // Key and version must always belong to the same row, even if the write below fails
    Object.assign(s, { key: currentKey, salt: row.salt });
    if (this.session === s) this.key.set(currentKey);

    // Guard: refuse to re-encrypt if in-memory payload looks unexpectedly empty
    // (catches the case where memory was somehow cleared before this call)
    const sent = s.latest;
    if (sent.entries.length === 0 && sent.folders.length === 0) {
      throw new Error('Refusing to overwrite vault with empty data');
    }

    const salt = this.encryption.generateSalt();
    const key = await this.encryption.deriveKey(newPasscode, salt);
    const blob = await this.encryption.encrypt(JSON.stringify(sent), key);
    const version = await this.vaultApi.updateVault(s.uid, s.version, { salt, ...blob });
    if (!version) throw new Error('Vault changed on another device, try again');
    Object.assign(s, { key, salt, version, synced: sent });
    if (this.session === s) this.key.set(key);
  }
}
