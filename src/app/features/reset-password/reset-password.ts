import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-reset-password',
  imports: [
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    FormsModule,
    RouterLink,
    TranslatePipe,
  ],
  templateUrl: './reset-password.html',
  styleUrl: './reset-password.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetPassword {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly password = signal('');
  readonly confirmPassword = signal('');
  readonly error = signal('');
  readonly success = signal(false);
  readonly loading = signal(false);

  async submit(): Promise<void> {
    this.error.set('');
    const p = this.password();
    const c = this.confirmPassword();
    if (!p || !c) {
      this.error.set('auth.fillRequired');
      return;
    }
    if (p.length < 6) {
      this.error.set('auth.passwordMinLength');
      return;
    }
    if (p !== c) {
      this.error.set('auth.passwordMismatch');
      return;
    }
    this.loading.set(true);
    try {
      const { error } = await this.auth.updatePassword(p);
      if (error) {
        this.error.set(error.message || 'auth.resetError');
      } else {
        this.success.set(true);
        setTimeout(() => this.router.navigate(['/passcode']), 1500);
      }
    } finally {
      this.loading.set(false);
    }
  }
}
