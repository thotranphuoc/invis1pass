import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  computed,
  effect,
  OnInit,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';
import { VaultSaveError, VaultStateService, WrongPasscodeError } from '../../core/services/vault-state.service';
import { SignOutService } from '../../core/services/sign-out.service';
import { VaultApiService } from '../../core/services/vault-api.service';
import { EncryptionService } from '../../core/services/encryption.service';
import { SettingsService } from '../../core/services/settings.service';
import { BiometricService } from '../../core/services/biometric.service';
import { I18nService } from '../../core/services/i18n.service';
import {
  BackupSettingsApiService,
  BACKUP_FREQUENCIES,
  type BackupFrequency,
} from '../../core/services/backup-settings-api.service';
import type { VaultPayload } from '../../core/models';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelect } from '@angular/material/select';
import { MatOption } from '@angular/material/core';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatActionList, MatListItem, MatListItemTitle, MatListItemMeta } from '@angular/material/list';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { FormsModule } from '@angular/forms';
import { ConfirmDialogComponent } from '../../shared/dialog/confirm-dialog.component';
import { PromptDialogComponent } from '../../shared/dialog/prompt-dialog.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

@Component({
  selector: 'app-settings',
  imports: [
    MatButton,
    MatIconButton,
    MatIcon,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatSlideToggle,
    MatActionList,
    MatListItem,
    MatListItemTitle,
    MatListItemMeta,
    FormsModule,
    TranslatePipe,
    RouterLink,
    DatePipe,
  ],
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly vault = inject(VaultStateService);
  private readonly vaultApi = inject(VaultApiService);
  private readonly encryption = inject(EncryptionService);
  private readonly settings = inject(SettingsService);
  private readonly biometric = inject(BiometricService);
  private readonly i18n = inject(I18nService);
  private readonly signOutService = inject(SignOutService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly backupApi = inject(BackupSettingsApiService);

  readonly newFolderName = signal('');
  readonly changePasscodeCurrent = signal('');
  readonly changePasscodeNew = signal('');
  readonly changePasscodeConfirm = signal('');
  readonly changePasscodeError = signal('');
  readonly importCsvResult = signal('');

  // Scheduled email backup (to a separate backup email, not the login email)
  readonly backupFrequencies = BACKUP_FREQUENCIES;
  readonly backupEmail = signal('');
  readonly backupFrequency = signal<BackupFrequency>('weekly');
  readonly backupLastSentAt = signal<string | null>(null);
  // What is actually stored on the server — the cron job uses these, not the form fields
  readonly backupSavedEmail = signal('');
  readonly backupSavedFrequency = signal<BackupFrequency | null>(null);
  readonly backupDirty = computed(
    () =>
      this.backupEmail().trim() !== this.backupSavedEmail() ||
      this.backupFrequency() !== this.backupSavedFrequency()
  );
  /** When the daily cron (01:00 UTC) will next send — mirrors isDue() in the Edge Function. */
  readonly backupNextAutoAt = computed(() => {
    const freq = this.backupSavedFrequency();
    const days = freq === 'daily' ? 1 : freq === 'weekly' ? 7 : freq === 'monthly' ? 30 : 0;
    if (!days) return null;
    const last = this.backupLastSentAt();
    const now = Date.now();
    const earliest = last ? new Date(last).getTime() + days * DAY_MS - 2 * HOUR_MS : now;
    const next = new Date(Math.max(earliest, now));
    const run = Date.UTC(next.getUTCFullYear(), next.getUTCMonth(), next.getUTCDate(), 1);
    return new Date(run >= next.getTime() ? run : run + DAY_MS);
  });
  readonly backupLastStatus = signal<string | null>(null);
  readonly backupSaved = signal(false);
  readonly backupBusy = signal(false);
  readonly backupMessage = signal('');
  readonly backupError = signal(false);

  readonly biometricAvailable = signal(this.biometric.isAvailable());
  readonly biometricRegistered = signal(this.biometric.isRegistered(this.auth.user()?.id));
  readonly passcodeChangeAdvised = this.biometric.passcodeChangeAdvised;

  readonly autoLockOptions = this.settings.autoLockOptions;
  readonly clipboardClearOptions = this.settings.clipboardClearOptions;
  readonly accentOptions = this.settings.accentOptions;
  readonly autoLock = this.settings.currentAutoLock;
  readonly clipboardClear = this.settings.currentClipboardClear;
  readonly lang = this.settings.currentLang;
  readonly theme = this.settings.currentTheme;
  readonly accent = this.settings.currentAccent;
  readonly customAccentHex = this.settings.currentCustomAccentHex;
  readonly folders = this.vault.folders;
  readonly customColorId = 'ip-settings-custom-accent';

  constructor() {
    effect(() => {
      const err = this.vault.saveError();
      if (err) {
        this.snackBar.open(this.i18n.translate(err), this.i18n.translate('common.ok'), {
          duration: 5000,
          panelClass: 'snack-error',
        });
      }
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const row = await this.backupApi.getSettings();
      if (row) {
        this.backupEmail.set(row.email);
        this.backupFrequency.set(row.frequency);
        this.backupSavedEmail.set(row.email);
        this.backupSavedFrequency.set(row.frequency);
        this.backupLastSentAt.set(row.last_sent_at);
        this.backupLastStatus.set(row.last_status);
        this.backupSaved.set(true);
      }
    } catch {
      // Table missing / offline — section still usable, save will report the error
    }
  }

  private setBackupMessage(key: string, isError: boolean): void {
    this.backupMessage.set(this.i18n.translate(key));
    this.backupError.set(isError);
  }

  async saveBackupSettings(): Promise<void> {
    const email = this.backupEmail().trim();
    const uid = this.auth.user()?.id;
    if (!uid) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      this.setBackupMessage('settings.emailBackupInvalidEmail', true);
      return;
    }
    if (email.toLowerCase() === (this.auth.userEmail() ?? '').toLowerCase()) {
      this.setBackupMessage('settings.emailBackupSameAsLogin', true);
      return;
    }
    this.backupBusy.set(true);
    try {
      await this.backupApi.upsertSettings(uid, email, this.backupFrequency());
      this.backupEmail.set(email);
      this.backupSavedEmail.set(email);
      this.backupSavedFrequency.set(this.backupFrequency());
      this.backupSaved.set(true);
      this.setBackupMessage('settings.emailBackupSaved', false);
    } catch {
      this.setBackupMessage('settings.emailBackupSaveError', true);
    } finally {
      this.backupBusy.set(false);
    }
  }

  async sendBackupNow(): Promise<void> {
    this.backupBusy.set(true);
    this.backupMessage.set('');
    try {
      const err = await this.backupApi.sendNow();
      if (!err) {
        this.backupLastSentAt.set(new Date().toISOString());
        this.backupLastStatus.set('ok');
        this.setBackupMessage('settings.emailBackupSent', false);
      } else if (err === 'rate_limited') {
        this.setBackupMessage('settings.emailBackupRateLimited', true);
      } else {
        this.setBackupMessage('settings.emailBackupSendError', true);
      }
    } finally {
      this.backupBusy.set(false);
    }
  }

  setAutoLock(m: number): void {
    this.settings.setAutoLock(m);
  }

  setClipboardClear(s: number): void {
    this.settings.setClipboardClear(s);
  }

  setLang(l: 'en' | 'vi'): void {
    this.i18n.setLang(l);
  }

  setTheme(t: 'light' | 'dark'): void {
    this.settings.setTheme(t);
    document.documentElement.setAttribute('data-theme', t);
  }

  setAccent(a: string): void {
    this.settings.setAccent(a as Parameters<SettingsService['setAccent']>[0]);
  }

  onCustomColorChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input?.value) this.settings.setCustomAccentHex(input.value);
  }

  async addFolder(): Promise<void> {
    const name = this.newFolderName().trim();
    if (!name) return;
    await this.vault.addFolder(name);
    this.newFolderName.set('');
  }

  async deleteFolder(id: string): Promise<void> {
    const confirmed = await firstValueFrom(
      this.dialog
        .open(ConfirmDialogComponent, {
          data: {
            title: this.i18n.translate('common.confirm'),
            message: this.i18n.translate('settings.deleteFolderConfirm'),
            warn: true,
          },
        })
        .afterClosed()
    );
    if (!confirmed) return;
    await this.vault.deleteFolder(id);
  }

  async changePasscodeSubmit(): Promise<void> {
    this.changePasscodeError.set('');
    const cur = this.changePasscodeCurrent();
    const newP = this.changePasscodeNew();
    const conf = this.changePasscodeConfirm();
    if (cur.length !== 8 || !/^\d{8}$/.test(cur) || newP.length !== 8 || !/^\d{8}$/.test(newP)) {
      this.changePasscodeError.set('passcode.hint');
      return;
    }
    if (newP !== conf) {
      this.changePasscodeError.set('passcode.mismatch');
      return;
    }
    try {
      await this.vault.changePasscode(cur, newP);
      this.changePasscodeCurrent.set('');
      this.changePasscodeNew.set('');
      this.changePasscodeConfirm.set('');
      this.biometric.clearPasscodeChangeAdvice();
      if (this.biometricRegistered()) {
        this.biometricRegistered.set(this.biometric.isRegistered(this.auth.user()?.id));
        this.snackBar.open(
          this.i18n.translate('biometric.removedAfterPasscodeChange'),
          this.i18n.translate('common.ok'),
          { duration: 8000 }
        );
      }
    } catch (err) {
      this.changePasscodeError.set(
        err instanceof WrongPasscodeError || err instanceof VaultSaveError
          ? err.message
          : 'settings.passcodeChangeFailed'
      );
    }
  }

  async exportVault(): Promise<void> {
    const row = await this.vaultApi.getVault();
    if (!row) return;
    const blob = JSON.stringify({
      version: 1,
      salt: row.salt,
      encrypted: row.encrypted,
      iv: row.iv,
      updatedAt: row.updated_at,
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([blob], { type: 'application/json' }));
    a.download = `invisipass-vault-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async importVault(file: File): Promise<void> {
    let data: { salt?: unknown; encrypted?: unknown; iv?: unknown };
    try {
      data = JSON.parse(await file.text());
    } catch {
      this.importCsvResult.set(this.i18n.translate('settings.importInvalidFile'));
      return;
    }
    if (typeof data.salt !== 'string' || typeof data.encrypted !== 'string' || typeof data.iv !== 'string') {
      this.importCsvResult.set(this.i18n.translate('settings.importInvalidFile'));
      return;
    }
    let pass: string | null;
    try {
      pass = await firstValueFrom(
        this.dialog
          .open(PromptDialogComponent, {
            data: {
              title: this.i18n.translate('settings.importVault'),
              message: this.i18n.translate('settings.importPasscodePrompt'),
              label: this.i18n.translate('passcode.hint'),
              inputType: 'password',
            },
          })
          .afterClosed()
      );
    } catch {
      return;
    }
    if (!pass) return;
    let payload: VaultPayload;
    try {
      const key = await this.encryption.deriveKey(pass, data.salt);
      const plain = await this.encryption.decrypt(data.encrypted, data.iv, key);
      payload = JSON.parse(plain);
    } catch {
      this.importCsvResult.set(this.i18n.translate('passcode.invalid'));
      return;
    }
    if (!Array.isArray(payload.entries) || !Array.isArray(payload.folders)) {
      this.importCsvResult.set(this.i18n.translate('settings.importInvalidFile'));
      return;
    }
    // Validate each entry has the minimum required fields
    const validEntries = payload.entries.filter(
      (e) => e && typeof e.id === 'string' && typeof e.title === 'string' && typeof e.password === 'string'
    );
    const validFolders = payload.folders.filter(
      (f) => f && typeof f.id === 'string' && typeof f.name === 'string'
    );
    await this.vault.mergePayload({ entries: validEntries, folders: validFolders });
    this.importCsvResult.set(
      this.vault.hasUnsavedChanges()
        ? this.notSavedMessage(validEntries.length)
        : this.i18n.translate('settings.importVaultSuccess')
    );
  }

  exportCsvTemplate(): void {
    const header = 'title,username,password,url,category\n';
    const example = 'Example Mail,user@example.com,YourPassword,https://example.com,\n';
    const blob = new Blob(['\uFEFF' + header + example], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'invisipass-import-template.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  private notSavedMessage(count: number): string {
    const err = this.vault.saveError();
    // After a passcode change elsewhere, a later save cannot succeed either
    return err === 'vault.passcodeChangedElsewhere'
      ? this.i18n.translate(err)
      : this.i18n.translate('settings.importNotSaved', { count: `${count}` });
  }

  async importCsv(file: File): Promise<void> {
    if (file.size > 5 * 1024 * 1024) {
      this.importCsvResult.set('File too large (max 5 MB).');
      return;
    }
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const newEntries: Parameters<VaultStateService['addEntries']>[0] = [];
    let skipped = 0;
    let errors = 0;
    const headers = this.parseCsvLine(lines[0] ?? '');
    const titleIdx = this.findColumnIndex(headers, ['title', 'name', 'website', 'service', 'site']);
    const userIdx = this.findColumnIndex(headers, ['username', 'login', 'email', 'user', 'account']);
    const passIdx = this.findColumnIndex(headers, ['password', 'pass', 'pwd', 'secret']);
    const urlIdx = this.findColumnIndex(headers, ['url', 'website', 'link', 'site', 'web']);
    const catIdx = this.findColumnIndex(headers, ['category', 'folder', 'group']);
    if (titleIdx < 0 || userIdx < 0 || passIdx < 0) {
      this.importCsvResult.set('Invalid CSV: need title, username, password columns.');
      return;
    }
    const currentFolders = this.folders();
    for (let i = 1; i < lines.length; i++) {
      const cells = this.parseCsvLine(lines[i]!);
      if (cells[0]?.trim().startsWith('#')) {
        skipped++;
        continue;
      }
      const title = (cells[titleIdx] ?? '').trim();
      const username = (cells[userIdx] ?? '').trim();
      const password = (cells[passIdx] ?? '').trim();
      if (!title || !username || !password) {
        errors++;
        continue;
      }
      const url = (cells[urlIdx] ?? '').trim();
      const categoryName = (cells[catIdx] ?? '').trim();
      let folderId: string | undefined;
      if (categoryName) {
        folderId = currentFolders.find(
          (f) => f.name.toLowerCase() === categoryName.toLowerCase()
        )?.id;
      }
      newEntries.push({ title, url, username, password, folderId, tags: [] });
    }
    if (newEntries.length) {
      // One save for the whole file: an auto-lock halfway must not drop the remaining rows
      await this.vault.addEntries(newEntries);
      if (this.vault.hasUnsavedChanges()) {
        this.importCsvResult.set(this.notSavedMessage(newEntries.length));
        return;
      }
    }
    this.importCsvResult.set(`Imported: ${newEntries.length}, skipped: ${skipped}, errors: ${errors}`);
  }

  private parseCsvLine(line: string): string[] {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (inQuotes && line[i + 1] === '"') {
          // RFC 4180: "" inside quoted field → literal "
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (c === ',' && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += c;
      }
    }
    out.push(cur);
    return out;
  }

  private findColumnIndex(headers: string[], aliases: string[]): number {
    const h = headers.map((x) => x.trim().toLowerCase());
    for (const a of aliases) {
      const i = h.indexOf(a.toLowerCase());
      if (i >= 0) return i;
    }
    return -1;
  }

  onImportVaultFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.importVault(file);
    input.value = '';
  }

  onImportCsvFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.importCsv(file);
    input.value = '';
  }

  removeBiometric(): void {
    const uid = this.auth.user()?.id;
    if (uid) this.biometric.unregister(uid);
    this.biometricRegistered.set(false);
  }

  signOut(): Promise<void> {
    return this.signOutService.signOut();
  }
}
