import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { Settings } from './settings';
import { AuthService } from '../../core/services/auth.service';
import { BackupSettingsApiService } from '../../core/services/backup-settings-api.service';
import { EncryptionService } from '../../core/services/encryption.service';
import { ErrorLogService } from '../../core/services/error-log.service';
import { VaultApiService, type VaultBlob, type VaultRow } from '../../core/services/vault-api.service';
import { VaultStateService } from '../../core/services/vault-state.service';

const PASSCODE = '12345678';
const HEADER = 'title,username,password,url,category';

function csv(...lines: string[]): File {
  const text = [HEADER, ...lines].join('\n');
  return { size: text.length, text: async () => text } as File;
}

const rows = (n: number) => Array.from({ length: n }, (_, i) => `Site ${i + 1},user${i + 1},pass${i + 1},,`);

describe('Settings CSV import', () => {
  let vault: VaultStateService;
  let settings: Settings;
  let updates: number;
  let offline: boolean;
  let onUpdate: (() => void) | null;
  let dialogAnswer: string;

  beforeEach(async () => {
    updates = 0;
    offline = false;
    onUpdate = null;
    let row: VaultRow | null = null;
    let version = 0;
    const write = async (user_id: string, blob: VaultBlob) => {
      row = { user_id, ...blob, updated_at: `v${++version}` };
      return row.updated_at;
    };
    const api = {
      getVault: async () => row,
      insertVault: write,
      updateVault: async (user: string, expected: string, blob: VaultBlob) => {
        updates++;
        onUpdate?.();
        if (offline) throw new Error('offline');
        return row?.updated_at === expected ? write(user, blob) : null;
      },
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: VaultApiService, useValue: api },
        { provide: AuthService, useValue: { user: () => ({ id: 'u1' }), userEmail: () => 'me@example.com' } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(dialogAnswer) }) } },
        { provide: ErrorLogService, useValue: { log: async () => {} } },
        { provide: BackupSettingsApiService, useValue: { getSettings: async () => null } },
      ],
    });
    vault = TestBed.inject(VaultStateService);
    await vault.unlock(PASSCODE);
    settings = TestBed.createComponent(Settings).componentInstance;
  });

  it('keeps every row when the vault auto-locks during the import', async () => {
    let locking: Promise<void> | null = null;
    onUpdate = () => (locking ??= vault.autoLock('/settings'));
    await settings.importCsv(csv(...rows(20)));
    await locking;
    onUpdate = null;
    await vault.unlock(PASSCODE);
    expect(vault.entries()).toHaveLength(20);
  });

  it('saves the whole file in one write and reports the counts', async () => {
    await settings.importCsv(csv('# comment,,,,', ...rows(3), 'No password,user,,,', 'Mail,me,secret,https://example.com,work'));
    expect(updates).toBe(1);
    expect(settings.importCsvResult()).toBe('Imported: 4, skipped: 1, errors: 1');
    const work = vault.folders().find((f) => f.name === 'Work')!;
    expect(vault.entries().at(-1)).toMatchObject({ title: 'Mail', url: 'https://example.com', folderId: work.id });
    expect(new Set(vault.entries().map((e) => e.id)).size).toBe(4);
  });

  it('does not claim success when the save fails, and the rows go out with the next save', async () => {
    offline = true;
    await settings.importCsv(csv(...rows(2)));
    expect(settings.importCsvResult()).toBe('settings.importNotSaved');
    offline = false;
    await vault.save();
    vault.lock();
    await vault.unlock(PASSCODE);
    expect(vault.entries()).toHaveLength(2);
  });

  it('gives the real reason when the passcode was changed on another device', async () => {
    vault.save = async () => vault.saveError.set('vault.passcodeChangedElsewhere');
    await settings.importCsv(csv(...rows(2)));
    expect(settings.importCsvResult()).toBe('vault.passcodeChangedElsewhere');
  });

  it('writes nothing when no row is usable', async () => {
    await settings.importCsv(csv('No password,user,,,'));
    expect(updates).toBe(0);
    expect(settings.importCsvResult()).toBe('Imported: 0, skipped: 0, errors: 1');
  });

  it('does not claim a vault file was imported when the save fails', async () => {
    const encryption = new EncryptionService();
    const salt = encryption.generateSalt();
    const entry = { id: 'x', title: 'X', url: '', username: 'u', password: 'p', createdAt: 1 };
    const blob = await encryption.encrypt(
      JSON.stringify({ entries: [entry], folders: [] }),
      await encryption.deriveKey('87654321', salt)
    );
    const file = { text: async () => JSON.stringify({ salt, ...blob }) } as File;
    dialogAnswer = '87654321';
    offline = true;
    await settings.importVault(file);
    expect(settings.importCsvResult()).toBe('settings.importNotSaved');
    offline = false;
    await vault.save();
    await settings.importVault(file);
    expect(settings.importCsvResult()).toBe('settings.importVaultSuccess');
    expect(vault.entries()).toHaveLength(1);
  });
});
