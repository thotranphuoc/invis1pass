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
  let unlocked: boolean;
  const autoLock = vi.fn(async () => {});
  const authSignOut = vi.fn(async () => reachable);
  const snack = vi.fn();
  const navigate = vi.fn(async () => true);
  const open = vi.fn(() => ({ afterClosed: () => of(answer) }));

  beforeEach(() => {
    vi.clearAllMocks();
    reachable = true;
    unlocked = true;
    TestBed.configureTestingModule({
      providers: [
        { provide: VaultStateService, useValue: { lock, autoLock, isUnlocked: () => unlocked, hasPendingChanges: () => pending } },
        { provide: AuthService, useValue: { signOut: authSignOut } },
        { provide: MatDialog, useValue: { open } },
        { provide: Router, useValue: { navigate, url: '/dashboard' } },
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

  it('locks before waiting for the server', async () => {
    pending = false;
    let locked = false;
    autoLock.mockImplementationOnce(async () => void (locked = true));
    authSignOut.mockImplementationOnce(async () => {
      expect(locked).toBe(true);
      return true;
    });
    await TestBed.inject(SignOutService).signOut();
    expect(authSignOut).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('does not pretend to sign out, nor forget changes, when the server cannot be reached', async () => {
    pending = true;
    answer = true;
    reachable = false;
    await TestBed.inject(SignOutService).signOut();
    expect(snack).toHaveBeenCalledOnce();
    expect(autoLock).toHaveBeenCalledOnce();
    expect(lock).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/passcode']);
  });

  it('keeps the draft of an earlier auto-lock when already locked', async () => {
    pending = false;
    unlocked = false;
    reachable = false;
    await TestBed.inject(SignOutService).signOut();
    expect(autoLock).not.toHaveBeenCalled();
    expect(lock).not.toHaveBeenCalled();
  });

  it('signs out after the user accepts', async () => {
    pending = true;
    answer = true;
    await TestBed.inject(SignOutService).signOut();
    expect(authSignOut).toHaveBeenCalledOnce();
  });
});
