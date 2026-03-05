import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { VaultStateService } from '../../core/services/vault-state.service';
import { VaultApiService } from '../../core/services/vault-api.service';
import { EncryptionService } from '../../core/services/encryption.service';
import { SettingsService } from '../../core/services/settings.service';
import { I18nService } from '../../core/services/i18n.service';
import type { VaultPayload } from '../../core/models';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelect } from '@angular/material/select';
import { MatOption } from '@angular/material/core';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatIcon } from '@angular/material/icon';
import { MatActionList, MatListItem, MatListItemTitle, MatListItemMeta } from '@angular/material/list';
import { MatDialog } from '@angular/material/dialog';
import { FormsModule } from '@angular/forms';
import { ConfirmDialogComponent } from '../../shared/dialog/confirm-dialog.component';
import { PromptDialogComponent } from '../../shared/dialog/prompt-dialog.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-settings',
  imports: [
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatSlideToggle,
    MatIcon,
    MatActionList,
    MatListItem,
    MatListItemTitle,
    MatListItemMeta,
    FormsModule,
    TranslatePipe,
    RouterLink,
  ],
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings {
  private readonly auth = inject(AuthService);
  private readonly vault = inject(VaultStateService);
  private readonly vaultApi = inject(VaultApiService);
  private readonly encryption = inject(EncryptionService);
  private readonly settings = inject(SettingsService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);

  readonly newFolderName = signal('');
  readonly changePasscodeCurrent = signal('');
  readonly changePasscodeNew = signal('');
  readonly changePasscodeConfirm = signal('');
  readonly changePasscodeError = signal('');
  readonly importCsvResult = signal('');

  readonly autoLockOptions = this.settings.autoLockOptions;
  readonly accentOptions = this.settings.accentOptions;
  readonly autoLock = this.settings.currentAutoLock;
  readonly lang = this.settings.currentLang;
  readonly theme = this.settings.currentTheme;
  readonly accent = this.settings.currentAccent;
  readonly customAccentHex = this.settings.currentCustomAccentHex;
  readonly folders = this.vault.folders;
  readonly customColorId = 'ip-settings-custom-accent';

  setAutoLock(m: number): void {
    this.settings.setAutoLock(m);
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
    const confirmed = await this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: this.i18n.translate('common.confirm'),
          message: this.i18n.translate('settings.deleteFolderConfirm'),
          warn: true,
        },
      })
      .afterClosed()
      .toPromise();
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
    } catch {
      this.changePasscodeError.set('passcode.invalid');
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
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data.salt || !data.encrypted || !data.iv) return;
    const pass = await this.dialog
      .open(PromptDialogComponent, {
        data: {
          title: this.i18n.translate('settings.importVault'),
          message: this.i18n.translate('settings.importPasscodePrompt'),
          label: this.i18n.translate('passcode.hint'),
          inputType: 'password',
        },
      })
      .afterClosed()
      .toPromise();
    if (!pass) return;
    const key = await this.encryption.deriveKey(pass, data.salt);
    const plain = await this.encryption.decrypt(data.encrypted, data.iv, key);
    const payload: VaultPayload = JSON.parse(plain);
    if (!payload.entries || !payload.folders) return;
    await this.vault.mergePayload(payload);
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

  async importCsv(file: File): Promise<void> {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    let imported = 0;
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
    const folderNames = this.folders().map((f) => f.name.toLowerCase());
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
        const match = this.folders().find(
          (f) => f.name.toLowerCase() === categoryName.toLowerCase()
        );
        folderId = match?.id;
      }
      await this.vault.addEntry({
        title,
        url,
        username,
        password,
        folderId,
        tags: [],
      });
      imported++;
    }
    this.importCsvResult.set(`Imported: ${imported}, skipped: ${skipped}, errors: ${errors}`);
  }

  private parseCsvLine(line: string): string[] {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        inQuotes = !inQuotes;
      } else if ((c === ',' && !inQuotes) || c === undefined) {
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

  async signOut(): Promise<void> {
    this.vault.lock();
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }
}
