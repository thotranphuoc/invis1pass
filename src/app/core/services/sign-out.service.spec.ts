import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from './auth.service';
import { SignOutService } from './sign-out.service';
import { VaultStateService } from './vault-state.service';

describe('SignOutService', () => {
  let pending: boolean;
  let answer: boolean | undefined;
  const lock = vi.fn();
  let reachable: boolean;
  const authSignOut = vi.fn(async () => reachable);
  const snack = vi.fn();
  const navigate = vi.fn(async () => true);
  const open = vi.fn(() => ({ afterClosed: () => of(answer) }));

  beforeEach(() => {
    vi.clearAllMocks();
    reachable = true;
    TestBed.configureTestingModule({
      providers: [
        { provide: VaultStateService, useValue: { lock, hasPendingChanges: () => pending } },
        { provide: AuthService, useValue: { signOut: authSignOut } },
        { provide: MatDialog, useValue: { open } },
        { provide: Router, useValue: { navigate } },
        { provide: MatSnackBar, useValue: { open: snack } },
      ],
    });
  });

  it('signs out at once when everything is saved', async () => {
    pending = false;
    await TestBed.inject(SignOutService).signOut();
    expect(open).not.toHaveBeenCalled();
    expect(lock).toHaveBeenCalledOnce();
    expect(authSignOut).toHaveBeenCalledOnce();
  });

  it.each([false, undefined])('stays signed in when the user does not accept losing changes (%s)', async (a) => {
    pending = true;
    answer = a;
    await TestBed.inject(SignOutService).signOut();
    expect(lock).not.toHaveBeenCalled();
    expect(authSignOut).not.toHaveBeenCalled();
  });

  it('keeps unsaved changes when the server cannot be reached', async () => {
    pending = true;
    answer = true;
    reachable = false;
    await TestBed.inject(SignOutService).signOut();
    expect(snack).toHaveBeenCalledOnce();
    expect(lock).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('locks a saved vault but does not pretend to sign out when the server cannot be reached', async () => {
    pending = false;
    reachable = false;
    await TestBed.inject(SignOutService).signOut();
    expect(lock).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(['/passcode']);
  });

  it('signs out after the user accepts', async () => {
    pending = true;
    answer = true;
    await TestBed.inject(SignOutService).signOut();
    expect(authSignOut).toHaveBeenCalledOnce();
  });
});
