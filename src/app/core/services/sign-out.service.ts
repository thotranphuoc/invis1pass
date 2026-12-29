import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ConfirmDialogComponent } from '../../shared/dialog/confirm-dialog.component';
import { AuthService } from './auth.service';
import { I18nService } from './i18n.service';
import { VaultStateService } from './vault-state.service';

@Injectable({ providedIn: 'root' })
export class SignOutService {
  private readonly auth = inject(AuthService);
  private readonly vault = inject(VaultStateService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly i18n = inject(I18nService);

  /** Lock and sign out. Asks first when changes have not reached the server: they would be lost. */
  async signOut(): Promise<void> {
    if (this.vault.hasPendingChanges() && !(await this.confirmLoss())) return;
    this.vault.lock();
    await this.auth.signOut();
    await this.router.navigate(['/login']);
  }

  private confirmLoss(): Promise<boolean | undefined> {
    return firstValueFrom(
      this.dialog
        .open(ConfirmDialogComponent, {
          data: {
            title: this.i18n.translate('common.confirm'),
            message: this.i18n.translate('vault.signOutUnsaved'),
            confirmLabel: this.i18n.translate('settings.signOut'),
            warn: true,
          },
        })
        .afterClosed()
    );
  }
}
