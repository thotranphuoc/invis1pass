import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  computed,
  OnInit,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { VaultStateService } from '../../core/services/vault-state.service';
import { PasswordGeneratorService } from '../../core/services/password-generator.service';
import { HibpService } from '../../core/services/hibp.service';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelect } from '@angular/material/select';
import { MatOption } from '@angular/material/core';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { FormsModule } from '@angular/forms';
import { ConfirmDialogComponent } from '../../shared/dialog/confirm-dialog.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { I18nService } from '../../core/services/i18n.service';

@Component({
  selector: 'app-entry-form',
  imports: [
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatIcon,
    MatTooltip,
    FormsModule,
    TranslatePipe,
  ],
  templateUrl: './entry-form.html',
  styleUrl: './entry-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EntryForm implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly vault = inject(VaultStateService);
  private readonly passwordGen = inject(PasswordGeneratorService);
  private readonly hibp = inject(HibpService);
  private readonly i18n = inject(I18nService);
  private readonly dialog = inject(MatDialog);

  readonly id = signal<string | null>(null);
  readonly title = signal('');
  readonly url = signal('');
  readonly folderId = signal<string | undefined>(undefined);
  readonly tags = signal('');
  readonly username = signal('');
  readonly password = signal('');
  readonly breachStatus = signal<'idle' | 'checking' | 'breached' | 'ok'>('idle');

  readonly folders = this.vault.folders;
  readonly isEdit = computed(() => !!this.id());

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.id.set(id);
      const entry = this.vault.getEntry(id);
      if (entry) {
        this.title.set(entry.title);
        this.url.set(entry.url);
        this.folderId.set(entry.folderId);
        this.tags.set(entry.tags?.join(', ') ?? '');
        this.username.set(entry.username);
        this.password.set(entry.password);
      }
    }
  }

  generatePassword(): void {
    this.password.set(this.passwordGen.generate(16));
  }

  async checkBreach(): Promise<void> {
    const pwd = this.password();
    if (!pwd) return;
    this.breachStatus.set('checking');
    try {
      const breached = await this.hibp.isBreached(pwd);
      this.breachStatus.set(breached ? 'breached' : 'ok');
    } catch {
      this.breachStatus.set('idle');
    }
  }

  async save(): Promise<void> {
    const entryId = this.id();
    const payload = {
      title: this.title().trim(),
      url: this.url().trim(),
      folderId: this.folderId() || undefined,
      tags: this.tags()
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      username: this.username().trim(),
      password: this.password(),
    };
    if (entryId) {
      await this.vault.updateEntry(entryId, payload);
    } else {
      await this.vault.addEntry(payload);
    }
    this.router.navigate(['/dashboard']);
  }

  async deleteEntry(): Promise<void> {
    const entryId = this.id();
    if (!entryId) return;
    const confirmed = await this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: this.i18n.translate('common.confirm'),
          message: this.i18n.translate('entry.deleteConfirm'),
          warn: true,
        },
      })
      .afterClosed()
      .toPromise();
    if (!confirmed) return;
    await this.vault.deleteEntry(entryId);
    this.router.navigate(['/dashboard']);
  }

  back(): void {
    this.router.navigate(['/dashboard']);
  }
}
