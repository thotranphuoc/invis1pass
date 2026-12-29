import { Injectable, inject, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { I18nService } from './i18n.service';
import { SettingsService } from './settings.service';

/** App-wide, so a copied password is still cleared after leaving the screen it was copied on. */
@Injectable({ providedIn: 'root' })
export class ClipboardService {
  private readonly settings = inject(SettingsService);
  private readonly i18n = inject(I18nService);
  private readonly snackBar = inject(MatSnackBar);

  /** Seconds until the copied password is cleared, 0 when nothing is pending. */
  readonly countdown = signal(0);
  private timer: ReturnType<typeof setInterval> | null = null;

  /** Copy something that is not a password. */
  async copy(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      this.snackBar.open(this.i18n.translate('vault.copyFailed'), this.i18n.translate('common.ok'), {
        duration: 5000,
        panelClass: 'snack-error',
      });
      return false;
    }
    // The clipboard no longer holds the previous password
    this.stop();
    return true;
  }

  /** Copy a password and clear it after the time chosen in Settings. */
  async copyPassword(password: string): Promise<boolean> {
    if (!(await this.copy(password))) return false;
    const seconds = this.settings.getClipboardClearSeconds();
    if (seconds > 0) {
      const clearAt = Date.now() + seconds * 1000;
      this.countdown.set(seconds);
      this.timer = setInterval(() => {
        const left = Math.ceil((clearAt - Date.now()) / 1000);
        if (left > 0) {
          this.countdown.set(left);
        } else {
          this.stop();
          void this.clear();
        }
      }, 1000);
    }
    return true;
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.countdown.set(0);
    window.removeEventListener('focus', this.clear);
  }

  /** Browsers refuse clipboard writes from an unfocused page: then clear on return. */
  private readonly clear = async (): Promise<void> => {
    window.removeEventListener('focus', this.clear);
    try {
      await navigator.clipboard.writeText('');
    } catch {
      window.addEventListener('focus', this.clear);
    }
  };
}
