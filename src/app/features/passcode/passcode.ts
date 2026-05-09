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
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-passcode',
  imports: [
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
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
  private readonly router = inject(Router);

  readonly passcode = signal('');
  readonly confirmPasscode = signal('');
  readonly error = signal('');
  readonly loading = signal(false);
  readonly hasVault = signal<boolean | null>(null);
  readonly isCreating = computed(() => this.hasVault() === false);

  get userEmail(): string | undefined {
    return this.auth.userEmail() ?? undefined;
  }

  async ngOnInit(): Promise<void> {
    const row = await this.vaultApi.getVault();
    this.hasVault.set(!!row);
  }

  async submit(): Promise<void> {
    this.error.set('');
    // Block submission until we know whether the vault exists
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
      await this.vault.unlock(pass);
      this.router.navigate(['/dashboard']);
    } catch {
      this.error.set('passcode.invalid');
    } finally {
      this.loading.set(false);
    }
  }

  async signOut(): Promise<void> {
    this.vault.lock();
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }
}
