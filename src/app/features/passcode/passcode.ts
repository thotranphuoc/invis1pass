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
import { VaultStateService } from '../../core/services/vault-state.service';
import { VaultApiService } from '../../core/services/vault-api.service';
import { BiometricService } from '../../core/services/biometric.service';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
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
  readonly offerBiometricRegister = signal(false);

  get userEmail(): string | undefined {
    return this.auth.userEmail() ?? undefined;
  }

  async ngOnInit(): Promise<void> {
    this.biometricAvailable.set(this.biometric.isAvailable());
    this.biometricRegistered.set(this.biometric.isRegistered());

    const row = await this.vaultApi.getVault();
    this.hasVault.set(!!row);

    // Auto-trigger biometric prompt when re-opening an existing vault
    if (row && this.biometricRegistered() && this.biometricAvailable()) {
      await this.tryBiometricUnlock();
    }
  }

  async tryBiometricUnlock(): Promise<void> {
    this.biometricLoading.set(true);
    this.error.set('');
    try {
      const key = await this.biometric.authenticate();
      await this.vault.unlockWithKey(key);
      this.router.navigate(['/dashboard']);
    } catch (err) {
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

      if (shouldOfferBiometric) {
        this.offerBiometricRegister.set(true);
        this.loading.set(false);
        return; // stay on page to show the offer
      }
      this.router.navigate(['/dashboard']);
    } catch {
      this.error.set('passcode.invalid');
    } finally {
      this.loading.set(false);
    }
  }

  async acceptBiometricRegister(): Promise<void> {
    const key = this.vault.getCurrentKey();
    const email = this.auth.userEmail() ?? 'user';
    if (!key) return;
    this.biometricLoading.set(true);
    try {
      await this.biometric.register(key, email);
      this.biometricRegistered.set(true);
      this.offerBiometricRegister.set(false);
      this.router.navigate(['/dashboard']);
    } catch {
      this.error.set('biometric.registerFailed');
      this.offerBiometricRegister.set(false);
      this.router.navigate(['/dashboard']);
    } finally {
      this.biometricLoading.set(false);
    }
  }

  skipBiometricRegister(): void {
    this.offerBiometricRegister.set(false);
    this.router.navigate(['/dashboard']);
  }

  async signOut(): Promise<void> {
    this.vault.lock();
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }
}
