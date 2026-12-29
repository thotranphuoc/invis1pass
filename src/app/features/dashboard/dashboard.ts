import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  computed,
  effect,
  OnDestroy,
} from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { VaultStateService } from '../../core/services/vault-state.service';
import type { VaultEntry } from '../../core/models';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelect } from '@angular/material/select';
import { MatOption } from '@angular/material/core';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatTooltip } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ConfirmDialogComponent } from '../../shared/dialog/confirm-dialog.component';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { I18nService } from '../../core/services/i18n.service';
import { SettingsService } from '../../core/services/settings.service';
import { TotpService } from '../../core/services/totp.service';

@Component({
  selector: 'app-dashboard',
  imports: [
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatIcon,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    MatTooltip,
    RouterLink,
    RouterLinkActive,
    FormsModule,
    TranslatePipe,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard implements OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly vault = inject(VaultStateService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  private readonly settings = inject(SettingsService);
  readonly totpSvc = inject(TotpService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly searchQuery = signal('');
  readonly folderFilter = signal<string>('');
  readonly revealedId = signal<string | null>(null);
  readonly copiedId = signal<string | null>(null);
  readonly copiedUsernameId = signal<string | null>(null);
  readonly clipboardCountdown = signal<number>(0);
  private clipboardTimer: ReturnType<typeof setInterval> | null = null;

  // TOTP: tick every second to keep codes fresh
  readonly totpCodes = signal<Map<string, string>>(new Map());
  readonly totpRemaining = signal<number>(this.totpSvc.remainingSeconds());
  readonly copiedTotpId = signal<string | null>(null);
  private totpTimer: ReturnType<typeof setInterval> | null = null;

  readonly entries = this.vault.entries;
  readonly folders = this.vault.folders;
  readonly saveError = this.vault.saveError;

  constructor() {
    effect(() => {
      const err = this.saveError();
      if (err) {
        this.snackBar.open(this.i18n.translate(err), this.i18n.translate('common.ok'), {
          duration: 5000,
          panelClass: 'snack-error',
        });
      }
    });

    // Refresh TOTP codes when entries change
    effect(() => {
      const entries = this.entries();
      this.refreshTotpCodes(entries);
    });

    // Tick every second: update remaining + refresh codes on window boundary
    this.totpTimer = setInterval(() => {
      const rem = this.totpSvc.remainingSeconds();
      this.totpRemaining.set(rem);
      // Refresh codes at the start of every 30-second window
      if (rem === this.totpSvc.stepSeconds) {
        this.refreshTotpCodes(this.entries());
      }
    }, 1000);
  }

  ngOnDestroy(): void {
    if (this.totpTimer) clearInterval(this.totpTimer);
    if (this.clipboardTimer) clearInterval(this.clipboardTimer);
  }

  private refreshTotpCodes(entries: { id: string; totpSecret?: string }[]): void {
    const hasTotpEntries = entries.some((e) => !!e.totpSecret);
    if (!hasTotpEntries) return;
    const newMap = new Map<string, string>();
    const promises = entries
      .filter((e) => !!e.totpSecret)
      .map((e) =>
        this.totpSvc.generate(e.totpSecret!).then((code) => newMap.set(e.id, code)).catch(() => {})
      );
    Promise.all(promises).then(() => this.totpCodes.set(new Map(newMap)));
  }

  readonly filteredEntries = computed(() => {
    const list = this.entries();
    const q = this.searchQuery().toLowerCase().trim();
    const folderId = this.folderFilter();
    let result = list;
    if (folderId) {
      result = result.filter((e) => e.folderId === folderId);
    }
    if (q) {
      result = result.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.url.toLowerCase().includes(q) ||
          e.username.toLowerCase().includes(q)
      );
    }
    return result;
  });

  get userEmail(): string | undefined {
    return this.auth.userEmail() ?? undefined;
  }

  getFolderName(id: string | undefined): string {
    if (!id) return '';
    return this.folders().find((f) => f.id === id)?.name ?? '';
  }

  /** Hostnames whose favicon failed to load — show the fallback icon instead of retrying. */
  private readonly failedFavicons = signal<ReadonlySet<string>>(new Set());

  getFaviconUrl(url: string): string | null {
    const hostname = this.getHostname(url);
    if (!hostname || this.failedFavicons().has(hostname)) return null;
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=32`;
  }

  onFaviconError(url: string): void {
    const hostname = this.getHostname(url);
    if (hostname) this.failedFavicons.update((s) => new Set(s).add(hostname));
  }

  /** Real domain only (e.g. "mail.google.com") — free text like an address or "office" yields null. */
  private getHostname(url: string): string | null {
    const raw = url?.trim();
    if (!raw || /\s/.test(raw)) return null;
    try {
      const hostname = new URL(this.normalizeUrl(raw)).hostname.toLowerCase();
      return /^([a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(hostname) && !/^[\d.]+$/.test(hostname)
        ? hostname
        : null;
    } catch {
      return null;
    }
  }

  normalizeUrl(url: string): string {
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`;
  }

  toggleReveal(entry: VaultEntry): void {
    this.revealedId.set(this.revealedId() === entry.id ? null : entry.id);
  }

  async copyUsername(entry: VaultEntry): Promise<void> {
    if (!entry.username) return;
    await navigator.clipboard.writeText(entry.username);
    this.copiedUsernameId.set(entry.id);
    setTimeout(() => this.copiedUsernameId.set(null), 2000);
  }

  async copyPassword(entry: VaultEntry): Promise<void> {
    await navigator.clipboard.writeText(entry.password);
    this.copiedId.set(entry.id);

    if (this.clipboardTimer) {
      clearInterval(this.clipboardTimer);
      this.clipboardTimer = null;
    }

    const clearSecs = this.settings.getClipboardClearSeconds();
    if (clearSecs > 0) {
      this.clipboardCountdown.set(clearSecs);
      this.clipboardTimer = setInterval(() => {
        const remaining = this.clipboardCountdown() - 1;
        if (remaining <= 0) {
          clearInterval(this.clipboardTimer!);
          this.clipboardTimer = null;
          navigator.clipboard.writeText('').catch(() => {});
          this.copiedId.set(null);
          this.clipboardCountdown.set(0);
        } else {
          this.clipboardCountdown.set(remaining);
        }
      }, 1000);
    } else {
      // "never" mode — just show check icon briefly
      setTimeout(() => this.copiedId.set(null), 2000);
    }
  }

  async copyTotp(entry: VaultEntry): Promise<void> {
    const code = this.totpCodes().get(entry.id);
    if (!code) return;
    await navigator.clipboard.writeText(code);
    this.copiedTotpId.set(entry.id);
    setTimeout(() => this.copiedTotpId.set(null), 2000);
  }

  async deleteEntry(entry: VaultEntry): Promise<void> {
    const confirmed = await firstValueFrom(
      this.dialog
        .open(ConfirmDialogComponent, {
          data: {
            title: this.i18n.translate('common.confirm'),
            message: this.i18n.translate('vault.deleteConfirm'),
            warn: true,
          },
        })
        .afterClosed()
    );
    if (!confirmed) return;
    await this.vault.deleteEntry(entry.id);
  }

  goToSettings(): void {
    this.router.navigate(['/settings']);
  }

  goToNew(): void {
    this.router.navigate(['/vault/new']);
  }

  goToEdit(id: string): void {
    this.router.navigate(['/vault/edit', id]);
  }

  async signOut(): Promise<void> {
    this.vault.lock();
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }
}
