import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { Passcode } from './passcode';
import { AuthService } from '../../core/services/auth.service';
import { BiometricService, BiometricUnsupportedError } from '../../core/services/biometric.service';
import { EncryptionService } from '../../core/services/encryption.service';
import { ErrorLogService } from '../../core/services/error-log.service';
import { VaultApiService, type VaultRow } from '../../core/services/vault-api.service';
import { VaultStateService } from '../../core/services/vault-state.service';

const PASSCODE = '12345678';

describe('Passcode screen', () => {
  let offline: boolean;
  let vault: VaultStateService;
  let fixture: ComponentFixture<Passcode>;
  let register: () => Promise<void>;
  const snack = vi.fn();
  // No translations are loaded in tests, so the page shows the keys
  const text = () => fixture.nativeElement.textContent as string;

  async function open(biometricAvailable = false): Promise<Passcode> {
    const encryption = new EncryptionService();
    const salt = encryption.generateSalt();
    const blob = await encryption.encrypt(
      JSON.stringify({ entries: [], folders: [] }),
      await encryption.deriveKey(PASSCODE, salt)
    );
    const row: VaultRow = { user_id: 'u1', salt, ...blob, updated_at: 'v1' };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: VaultApiService,
          useValue: {
            getVault: async () => {
              if (offline) throw new Error('offline');
              return row;
            },
          },
        },
        { provide: AuthService, useValue: { user: () => ({ id: 'u1' }), userEmail: () => 'me@example.com' } },
        { provide: ErrorLogService, useValue: { log: async () => {} } },
        { provide: MatSnackBar, useValue: { open: snack } },
        {
          provide: BiometricService,
          useValue: {
            isAvailable: () => biometricAvailable,
            isRegistered: () => false,
            passcodeChangeAdvised: () => false,
            register: () => register(),
          },
        },
      ],
    });
    vault = TestBed.inject(VaultStateService);
    fixture = TestBed.createComponent(Passcode);
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  async function enter(screen: Passcode, code: string): Promise<void> {
    screen.passcode.set(code);
    await screen.submit();
    await fixture.whenStable();
  }

  beforeEach(() => {
    offline = false;
    register = async () => {};
    snack.mockClear();
  });

  it('offers a retry when the vault cannot be loaded, instead of loading forever', async () => {
    offline = true;
    const screen = await open();
    expect(text()).toContain('passcode.connectionError');
    expect(text()).toContain('common.retry');
    expect(text()).not.toContain('common.loading');
    offline = false;
    await screen.loadVault();
    await fixture.whenStable();
    expect(text()).not.toContain('passcode.connectionError');
    await enter(screen, PASSCODE);
    expect(vault.isUnlocked()).toBe(true);
  });

  it('tells a wrong passcode from a connection problem', async () => {
    const screen = await open();
    await enter(screen, '00000000');
    expect(screen.error()).toBe('passcode.invalid');
    offline = true;
    await enter(screen, PASSCODE);
    expect(screen.error()).toBe('passcode.connectionError');
  });

  it('withdraws the biometric offer when the vault locks', async () => {
    const screen = await open(true);
    await enter(screen, PASSCODE);
    expect(text()).toContain('biometric.offerTitle');
    await vault.autoLock('/passcode');
    await fixture.whenStable();
    expect(text()).not.toContain('biometric.offerTitle');
    expect(text()).toContain('passcode.hint');
    // The form is back: it must not hold the passcode that was typed before
    expect(screen.passcode()).toBe('');
    await screen.submit();
    expect(vault.isUnlocked()).toBe(false);
  });

  it('explains when the device cannot do biometric unlock', async () => {
    register = async () => {
      throw new BiometricUnsupportedError();
    };
    const screen = await open(true);
    await enter(screen, PASSCODE);
    await screen.acceptBiometricRegister();
    expect(snack.mock.calls[0]![0]).toBe('biometric.unsupported');
    expect(vault.isUnlocked()).toBe(true);
  });
});
