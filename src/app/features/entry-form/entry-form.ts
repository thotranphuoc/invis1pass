import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  computed,
  effect,
  OnInit,
  OnDestroy,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { VaultStateService } from '../../core/services/vault-state.service';
import { PasswordGeneratorService } from '../../core/services/password-generator.service';
import { HibpService } from '../../core/services/hibp.service';
import { TotpService } from '../../core/services/totp.service';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelect } from '@angular/material/select';
import { MatOption } from '@angular/material/core';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { MatSlider, MatSliderThumb } from '@angular/material/slider';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { FormsModule } from '@angular/forms';
import { ConfirmDialogComponent } from '../../shared/dialog/confirm-dialog.component';
import { QrScannerDialogComponent } from '../../shared/dialog/qr-scanner-dialog.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { I18nService } from '../../core/services/i18n.service';

@Component({
  selector: 'app-entry-form',
  imports: [
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatIcon,
    MatTooltip,
    MatSlider,
    MatSliderThumb,
    FormsModule,
    TranslatePipe,
  ],
  templateUrl: './entry-form.html',
  styleUrl: './entry-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EntryForm implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly vault = inject(VaultStateService);
  private readonly passwordGen = inject(PasswordGeneratorService);
  private readonly hibp = inject(HibpService);
  private readonly totp = inject(TotpService);
  private readonly i18n = inject(I18nService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly id = signal<string | null>(null);
  readonly title = signal('');
  readonly url = signal('');
  readonly folderId = signal<string | undefined>(undefined);
  readonly tags = signal('');
  readonly username = signal('');
  readonly password = signal('');
  readonly notes = signal('');
  readonly showPassword = signal(false);
  readonly copied = signal(false);
  readonly genLength = signal(16);
  readonly breachStatus = signal<'idle' | 'checking' | 'breached' | 'ok'>('idle');

  readonly totpSecret = signal('');
  readonly totpError = signal('');
  readonly totpPreview = signal('');
  readonly totpRemaining = signal(30);

  readonly totpSecretValid = computed(() => {
    const s = this.totpSecret().trim().toUpperCase();
    return s.length >= 8 && this.totp.isValidSecret(s);
  });

  private totpTimer: ReturnType<typeof setInterval> | null = null;

  readonly folders = this.vault.folders;
  readonly isEdit = computed(() => !!this.id());

  readonly passwordStrength = computed((): 0 | 1 | 2 | 3 | 4 => {
    const p = this.password();
    if (!p) return 0;
    let score = 0;
    if (p.length >= 8) score++;
    if (p.length >= 14) score++;
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score++;
    if (/[0-9]/.test(p) && /[^A-Za-z0-9]/.test(p)) score++;
    return score as 0 | 1 | 2 | 3 | 4;
  });

  readonly strengthLabel = computed(() => {
    const labels = ['', 'entry.strengthWeak', 'entry.strengthFair', 'entry.strengthStrong', 'entry.strengthVeryStrong'];
    return labels[this.passwordStrength()] ?? '';
  });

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

    // Regenerate TOTP preview whenever secret changes
    effect(() => {
      const secret = this.totpSecret().trim().toUpperCase();
      if (this.totp.isValidSecret(secret)) {
        this.startTotpTimer(secret);
      } else {
        this.stopTotpTimer();
        this.totpPreview.set('');
        this.totpRemaining.set(30);
      }
    });
  }

  private startTotpTimer(secret: string): void {
    this.stopTotpTimer();
    const tick = async () => {
      try {
        this.totpPreview.set(await this.totp.generate(secret));
        this.totpRemaining.set(this.totp.remainingSeconds());
      } catch { this.totpPreview.set(''); }
    };
    tick();
    this.totpTimer = setInterval(tick, 1000);
  }

  private stopTotpTimer(): void {
    if (this.totpTimer) { clearInterval(this.totpTimer); this.totpTimer = null; }
  }

  ngOnDestroy(): void {
    this.stopTotpTimer();
  }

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
        this.notes.set(entry.notes ?? '');
        this.totpSecret.set(entry.totpSecret ?? '');
      }
    }
  }

  generatePassword(): void {
    this.password.set(this.passwordGen.generate(this.genLength()));
    this.showPassword.set(true);
    this.breachStatus.set('idle');
    this.copied.set(false);
  }

  async copyPassword(): Promise<void> {
    const pwd = this.password();
    if (!pwd) return;
    await navigator.clipboard.writeText(pwd);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2000);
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

  async scanQr(): Promise<void> {
    const result = await firstValueFrom(
      this.dialog.open(QrScannerDialogComponent, { width: '380px', disableClose: false })
        .afterClosed()
    );
    if (result) {
      this.totpSecret.set(result);
      this.totpError.set('');
    }
  }

  async save(): Promise<void> {
    const title = this.title().trim();
    const username = this.username().trim();
    const password = this.password();
    if (!title || !username || !password) {
      this.snackBar.open(
        this.i18n.translate('entry.requiredFields'),
        this.i18n.translate('common.ok'),
        { duration: 3000, panelClass: 'snack-error' }
      );
      return;
    }
    const entryId = this.id();
    // Validate TOTP secret if provided
    const totpRaw = this.totpSecret().trim().toUpperCase();
    if (totpRaw && !this.totp.isValidSecret(totpRaw)) {
      this.totpError.set('totp.invalidSecret');
      return;
    }
    this.totpError.set('');
    const payload = {
      title,
      url: this.url().trim(),
      folderId: this.folderId() || undefined,
      tags: this.tags().split(',').map((s) => s.trim()).filter(Boolean),
      username,
      password,
      totpSecret: totpRaw || undefined,
      notes: this.notes().trim() || undefined,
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
    const confirmed = await firstValueFrom(
      this.dialog
        .open(ConfirmDialogComponent, {
          data: {
            title: this.i18n.translate('common.confirm'),
            message: this.i18n.translate('entry.deleteConfirm'),
            warn: true,
          },
        })
        .afterClosed()
    );
    if (!confirmed) return;
    await this.vault.deleteEntry(entryId);
    this.router.navigate(['/dashboard']);
  }

  back(): void {
    this.router.navigate(['/dashboard']);
  }
}
