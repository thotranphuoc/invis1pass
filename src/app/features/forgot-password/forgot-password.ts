import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-forgot-password',
  imports: [
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    FormsModule,
    RouterLink,
    TranslatePipe,
  ],
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPassword {
  private readonly auth = inject(AuthService);

  readonly email = signal('');
  readonly error = signal('');
  readonly success = signal(false);
  readonly loading = signal(false);

  async submit(): Promise<void> {
    this.error.set('');
    const e = this.email().trim();
    if (!e) {
      this.error.set('auth.fillRequired');
      return;
    }
    this.loading.set(true);
    try {
      const { error } = await this.auth.resetPasswordForEmail(e);
      if (error) {
        this.error.set(error.message || 'auth.resetError');
      } else {
        this.success.set(true);
      }
    } finally {
      this.loading.set(false);
    }
  }
}
