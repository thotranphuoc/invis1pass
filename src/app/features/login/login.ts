import { ChangeDetectionStrategy, Component, inject, signal, effect } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatIcon } from '@angular/material/icon';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-login',
  imports: [
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatIcon,
    FormsModule,
    RouterLink,
    TranslatePipe,
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly email = signal('');
  readonly password = signal('');
  readonly showPassword = signal(false);
  readonly error = signal('');
  readonly loading = signal(false);

  constructor() {
    effect(() => {
      if (this.auth.isSignedIn()) {
        this.router.navigate(['/passcode']);
      }
    });
  }

  async submit(): Promise<void> {
    this.error.set('');
    const e = this.email().trim();
    const p = this.password();
    if (!e || !p) {
      this.error.set('login.fillRequired');
      return;
    }
    this.loading.set(true);
    try {
      const { error } = await this.auth.signInWithPassword(e, p);
      if (error) {
        this.error.set(error);
      } else {
        this.router.navigate(['/passcode']);
      }
    } finally {
      this.loading.set(false);
    }
  }
}
