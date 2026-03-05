import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { VaultStateService } from '../services/vault-state.service';

export const vaultUnlockedGuard: CanActivateFn = () => {
  const vault = inject(VaultStateService);
  const router = inject(Router);
  return vault.isUnlocked() ? true : router.createUrlTree(['/passcode']);
};
