import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  computed,
  effect,
  OnInit,
  OnDestroy,
  HostListener,
} from '@angular/core';
import { DatePipe, Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { VaultStateService, type LockSnapshot } from '../../core/services/vault-state.service';
import type { PasswordHistoryItem } from '../../core/models';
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
import { ClipboardService } from '../../core/services/clipboard.service';
import { I18nService } from '../../core/services/i18n.service';

/** Plain form state — used for dirty-checking and in the auto-lock draft. */
interface EntryDraft {
  title: string;
  url: string;
  folderId?: string;
  tags: string;
  username: string;
  password: string;
  notes: string;
  totpSecret: string;
}

/** What the auto-lock keeps: `base` tells which fields the user had changed. */
interface LockedDraft {
  base: EntryDraft;
  form: EntryDraft;
}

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
    DatePipe,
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
  private readonly location = inject(Location);
  private readonly clipboard = inject(ClipboardService);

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
  readonly passwordHistory = signal<PasswordHistoryItem[]>([]);
  readonly passwordUpdatedAt = signal<number | null>(null);
  readonly revealedHistory = signal<number | null>(null);

  /** Form state as last loaded/saved — the form is dirty when it differs. */
  private readonly baseline = signal<string>('');
  readonly isDirty = computed(() => JSON.stringify(this.formState()) !== this.baseline());
  private saving = false;
  private deleting = false;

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
    this.vault.clearBeforeLockHandler(this.onBeforeLock);
  }

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.id.set(id);
      this.loadEntry(id);
    }
    this.baseline.set(JSON.stringify(this.formState()));

    // Coming back from an auto-lock: restore unsaved input, tell the user what happened
    const resume = await this.vault.consumeResume<LockedDraft>(this.currentUrl());
    if (resume?.draft) this.applyDraft(resume.draft);
    if (resume?.autoSaved) {
      this.snackBar.open(this.i18n.translate('entry.autoSavedBeforeLock'), this.i18n.translate('common.ok'), { duration: 6000 });
    } else if (resume?.draft) {
      this.snackBar.open(this.i18n.translate('entry.draftRestored'), this.i18n.translate('common.ok'), { duration: 6000 });
    }

    this.vault.setBeforeLockHandler(this.onBeforeLock);
  }

  private loadEntry(id: string): void {
    const entry = this.vault.getEntry(id);
    if (!entry) return;
    this.title.set(entry.title);
    this.url.set(entry.url);
    this.folderId.set(entry.folderId);
    this.tags.set(entry.tags?.join(', ') ?? '');
    this.username.set(entry.username);
    this.password.set(entry.password);
    this.notes.set(entry.notes ?? '');
    this.totpSecret.set(entry.totpSecret ?? '');
    this.passwordHistory.set(entry.passwordHistory ?? []);
    this.passwordUpdatedAt.set(entry.passwordUpdatedAt ?? null);
  }

  formState(): EntryDraft {
    return {
      title: this.title(),
      url: this.url(),
      folderId: this.folderId(),
      tags: this.tags(),
      username: this.username(),
      password: this.password(),
      notes: this.notes(),
      totpSecret: this.totpSecret(),
    };
  }

  /** Restore only what the user had changed: other fields may be newer on the server. */
  private applyDraft({ base, form }: LockedDraft): void {
    const changed = <K extends keyof EntryDraft>(key: K, apply: (value: EntryDraft[K]) => void) => {
      if (form[key] !== base[key]) apply(form[key]);
    };
    changed('title', (v) => this.title.set(v));
    changed('url', (v) => this.url.set(v));
    changed('folderId', (v) => this.folderId.set(v));
    changed('tags', (v) => this.tags.set(v));
    changed('username', (v) => this.username.set(v));
    changed('password', (v) => this.password.set(v));
    changed('notes', (v) => this.notes.set(v));
    changed('totpSecret', (v) => this.totpSecret.set(v));
  }

  private currentUrl(): string {
    const id = this.id();
    return id ? `/vault/edit/${id}` : '/vault/new';
  }

  /** Runs right before auto-lock: save if possible, otherwise hand over a draft to restore. */
  private readonly onBeforeLock = async (): Promise<LockSnapshot> => {
    if (!this.isDirty()) return { returnUrl: this.currentUrl() };
    const draft: LockedDraft = { base: JSON.parse(this.baseline()), form: this.formState() };
    const saved = await this.persist(true);
    return { returnUrl: this.currentUrl(), draft: saved ? undefined : draft, autoSaved: saved };
  };

  /**
   * Leaving the app (switching to Gmail to paste a new password, PWA sent to background):
   * save right away, since the page may be killed before auto-lock ever runs.
   * The replaced password stays in the entry's password history.
   */
  @HostListener('document:visibilitychange')
  async onVisibilityChange(): Promise<void> {
    if (document.visibilityState !== 'hidden' || !this.isDirty()) return;
    if (await this.persist(true)) {
      this.snackBar.open(this.i18n.translate('entry.autoSaved'), this.i18n.translate('common.ok'), { duration: 4000 });
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.isDirty()) event.preventDefault();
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
    if (!(await this.clipboard.copyPassword(pwd))) return;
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
    if (await this.persist(false)) this.router.navigate(['/dashboard']);
  }

  /**
   * Validate and write the form to the vault. `silent` = auto-save: no validation
   * messages. Returns true when the vault was written successfully.
   */
  private async persist(silent: boolean): Promise<boolean> {
    if (this.saving || this.deleting) return false;
    const title = this.title().trim();
    const username = this.username().trim();
    const password = this.password();
    if (!title || !username || !password) {
      if (silent) return false;
      this.snackBar.open(
        this.i18n.translate('entry.requiredFields'),
        this.i18n.translate('common.ok'),
        { duration: 3000, panelClass: 'snack-error' }
      );
      return false;
    }
    const entryId = this.id();
    // Validate TOTP secret if provided
    const totpRaw = this.totpSecret().trim().toUpperCase();
    if (totpRaw && !this.totp.isValidSecret(totpRaw)) {
      if (!silent) this.totpError.set('totp.invalidSecret');
      return false;
    }
    this.totpError.set('');
    const snapshot = JSON.stringify(this.formState());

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
    this.saving = true;
    try {
      // The entry may be gone (deleted on another device): then save it as a new one
      if (entryId && this.vault.getEntry(entryId)) {
        await this.vault.updateEntry(entryId, payload);
      } else {
        // From now on this form edits that entry, even if the vault locks before the save ends:
        // no duplicate on the next save
        const newId = crypto.randomUUID();
        this.id.set(newId);
        this.location.replaceState(`/vault/edit/${newId}`);
        if (!(await this.vault.addEntry({ ...payload, id: newId }))) return false;
      }
    } finally {
      this.saving = false;
    }
    if (this.vault.hasUnsavedChanges()) return false;
    this.baseline.set(snapshot);
    if (JSON.stringify(this.formState()) === snapshot) {
      // Show what was really stored: it may include changes merged from another device
      this.loadEntry(this.id()!);
      this.baseline.set(JSON.stringify(this.formState()));
    }
    const saved = this.vault.getEntry(this.id()!);
    this.passwordHistory.set(saved?.passwordHistory ?? []);
    this.passwordUpdatedAt.set(saved?.passwordUpdatedAt ?? null);
    return true;
  }

  toggleHistoryReveal(i: number): void {
    this.revealedHistory.set(this.revealedHistory() === i ? null : i);
  }

  async copyHistoryPassword(pwd: string): Promise<void> {
    if (!(await this.clipboard.copyPassword(pwd))) return;
    this.snackBar.open(this.i18n.translate('vault.copied'), undefined, { duration: 2000 });
  }

  /** Put an old password back in the field; saving moves the current one into history. */
  restoreHistoryPassword(pwd: string): void {
    this.password.set(pwd);
    this.showPassword.set(true);
    this.breachStatus.set('idle');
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
    // Leaving the app now must not auto-save the form as a new entry
    this.deleting = true;
    await this.vault.deleteEntry(entryId);
    this.router.navigate(['/dashboard']);
  }

  back(): void {
    this.router.navigate(['/dashboard']);
  }
}
