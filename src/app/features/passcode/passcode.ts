import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  computed,
  OnInit,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { VaultKeyMismatchError, VaultStateService, WrongPasscodeError } from '../../core/services/vault-state.service';
import { SignOutService } from '../../core/services/sign-out.service';
import { VaultApiService, type VaultRow } from '../../core/services/vault-api.service';
import { BiometricService, BiometricUnsupportedError } from '../../core/services/biometric.service';
import { I18nService } from '../../core/services/i18n.service';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-passcode',
  imports: [
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatIcon,
    MatTooltip,
    FormsModule,
    TranslatePipe,
  ],
  templateUrl: './passcode.html',
  styleUrl: './passcode.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Passcode implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly vault = inject(VaultStateService);
  private readonly vaultApi = inject(VaultApiService);
  private readonly biometric = inject(BiometricService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  private readonly signOutService = inject(SignOutService);
  private readonly snackBar = inject(MatSnackBar);

  readonly passcode = signal('');
  readonly confirmPasscode = signal('');
  readonly error = signal('');
  readonly loading = signal(false);
  readonly hasVault = signal<boolean | null>(null);
  readonly isCreating = computed(() => this.hasVault() === false);

  // biometric state
  readonly biometricAvailable = signal(false);
  readonly biometricRegistered = signal(false);
  readonly biometricLoading = signal(false);
  readonly loadFailed = signal(false);
  private readonly offerRequested = signal(false);
  /** Not after an auto-lock: the key to register is gone. */
  readonly offerBiometricRegister = computed(() => this.offerRequested() && this.vault.isUnlocked());
  readonly biometricUpgraded = computed(
    () => this.biometric.passcodeChangeAdvised() && !this.biometricRegistered()
  );

  get userEmail(): string | undefined {
    return this.auth.userEmail() ?? undefined;
  }

  async ngOnInit(): Promise<void> {
    this.biometricAvailable.set(this.biometric.isAvailable());
    this.biometricRegistered.set(this.biometric.isRegistered(this.auth.user()?.id));

    await this.loadVault();
  }

  async loadVault(): Promise<void> {
    this.loadFailed.set(false);
    this.error.set('');
    let row: VaultRow | null;
    try {
      row = await this.vaultApi.getVault();
    } catch {
      this.loadFailed.set(true);
      this.error.set('passcode.connectionError');
      return;
    }
    this.hasVault.set(!!row);

    // Auto-trigger biometric prompt when re-opening an existing vault
    if (row && this.biometricRegistered() && this.biometricAvailable()) {
      await this.tryBiometricUnlock();
    }
  }

  async tryBiometricUnlock(): Promise<void> {
    const uid = this.auth.user()?.id;
    if (!uid) return;
    this.biometricLoading.set(true);
    this.error.set('');
    try {
      const key = await this.biometric.authenticate(uid);
      await this.vault.unlockWithKey(key);
      this.goAfterUnlock();
    } catch (err) {
      if (err instanceof VaultKeyMismatchError) {
        this.biometricRegistered.set(false);
        this.error.set(err.message);
        return;
      }
      // User cancelled or biometric failed — fall back to passcode input silently
      const msg = err instanceof Error ? err.message : '';
      // Only show error if it was not a user-cancel (NotAllowedError)
      if (msg && !msg.includes('NotAllowedError') && !msg.includes('not allowed')) {
        this.error.set('biometric.authFailed');
      }
    } finally {
      this.biometricLoading.set(false);
    }
  }

  async submit(): Promise<void> {
    this.error.set('');
    if (this.hasVault() === null) return;
    const pass = this.passcode();
    const confirm = this.confirmPasscode();
    if (pass.length !== 8 || !/^\d{8}$/.test(pass)) {
      this.error.set('passcode.hint');
      return;
    }
    const creating = this.isCreating();
    if (creating) {
      if (pass !== confirm) {
        this.error.set('passcode.mismatch');
        return;
      }
    }
    this.loading.set(true);
    try {
      // Use extractable=true so we can offer biometric registration right after
      const shouldOfferBiometric =
        !creating &&
        this.biometricAvailable() &&
        !this.biometricRegistered();
      await this.vault.unlock(pass, shouldOfferBiometric);
      // This screen can come back after an auto-lock: never with the passcode filled in
      this.passcode.set('');
      this.confirmPasscode.set('');

      if (shouldOfferBiometric) {
        this.offerRequested.set(true);
        this.loading.set(false);
        return; // stay on page to show the offer
      }
      this.goAfterUnlock();
    } catch (err) {
      this.error.set(err instanceof WrongPasscodeError ? err.message : 'passcode.connectionError');
    } finally {
      this.loading.set(false);
    }
  }

  async acceptBiometricRegister(): Promise<void> {
    const key = this.vault.getCurrentKey();
    const email = this.auth.userEmail() ?? 'user';
    const uid = this.auth.user()?.id;
    if (!key || !uid) return;
    this.biometricLoading.set(true);
    try {
      await this.biometric.register(key, uid, email);
      this.biometricRegistered.set(true);
      this.offerRequested.set(false);
      this.goAfterUnlock();
    } catch (err) {
      // The vault is open, so this screen closes: say it in a snackbar
      const reason = err instanceof BiometricUnsupportedError ? err.message : 'biometric.registerFailed';
      this.snackBar.open(this.i18n.translate(reason), this.i18n.translate('common.ok'), { duration: 8000 });
      this.offerRequested.set(false);
      this.goAfterUnlock();
    } finally {
      this.biometricLoading.set(false);
    }
  }

  skipBiometricRegister(): void {
    this.offerRequested.set(false);
    this.goAfterUnlock();
  }

  /** After unlock, go back to the screen that was open when auto-lock kicked in. */
  private goAfterUnlock(): void {
    const url = this.vault.peekResumeUrl();
    if (url && url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/passcode')) {
      // Only the entry form consumes a resume snapshot; other screens just reopen
      if (!url.startsWith('/vault/')) this.vault.clearResume();
      this.router.navigateByUrl(url);
      return;
    }
    this.vault.clearResume();
    this.router.navigate(['/dashboard']);
  }

  signOut(): Promise<void> {
    return this.signOutService.signOut();
  }
}
