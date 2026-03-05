import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  computed,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { VaultStateService } from '../../core/services/vault-state.service';
import { ActivityService } from '../../core/services/activity.service';
import { SettingsService } from '../../core/services/settings.service';
import type { VaultEntry } from '../../core/models';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelect } from '@angular/material/select';
import { MatOption } from '@angular/material/core';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatTooltip } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ConfirmDialogComponent } from '../../shared/dialog/confirm-dialog.component';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { I18nService } from '../../core/services/i18n.service';

@Component({
  selector: 'app-dashboard',
  imports: [
    MatButton,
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
export class Dashboard {
  private readonly auth = inject(AuthService);
  private readonly vault = inject(VaultStateService);
  private readonly activity = inject(ActivityService);
  private readonly settings = inject(SettingsService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  private readonly dialog = inject(MatDialog);

  readonly searchQuery = signal('');
  readonly folderFilter = signal<string>('');
  readonly revealedId = signal<string | null>(null);

  readonly entries = this.vault.entries;
  readonly folders = this.vault.folders;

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

  constructor() {
    this.activity.startTracking(() => this.settings.getAutoLockMinutes());
  }

  get userEmail(): string | undefined {
    return this.auth.userEmail() ?? undefined;
  }

  getFolderName(id: string | undefined): string {
    if (!id) return '';
    return this.folders().find((f) => f.id === id)?.name ?? '';
  }

  toggleReveal(entry: VaultEntry): void {
    this.revealedId.set(this.revealedId() === entry.id ? null : entry.id);
  }

  async copyPassword(entry: VaultEntry): Promise<void> {
    await navigator.clipboard.writeText(entry.password);
  }

  async deleteEntry(entry: VaultEntry): Promise<void> {
    const confirmed = await this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: this.i18n.translate('common.confirm'),
          message: this.i18n.translate('vault.deleteConfirm'),
          warn: true,
        },
      })
      .afterClosed()
      .toPromise();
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
