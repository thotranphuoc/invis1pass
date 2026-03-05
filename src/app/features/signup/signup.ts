import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-signup',
  imports: [
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    FormsModule,
    RouterLink,
    TranslatePipe,
  ],
  templateUrl: './signup.html',
  styleUrl: './signup.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Signup {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly email = signal('');
  readonly password = signal('');
  readonly confirmPassword = signal('');
  readonly error = signal('');
  readonly success = signal(false);
  readonly loading = signal(false);

  async submit(): Promise<void> {
    this.error.set('');
    const e = this.email().trim();
    const p = this.password();
    const c = this.confirmPassword();
    if (!e || !p || !c) {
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
      const { error } = await this.auth.signUp(e, p);
      if (error) {
        this.error.set(error.message || 'auth.signUpError');
      } else {
        this.success.set(true);
        // If Supabase has email confirmation disabled, user is already signed in
        if (this.auth.isSignedIn()) {
          this.router.navigate(['/passcode']);
        }
      }
    } finally {
      this.loading.set(false);
    }
  }
}
