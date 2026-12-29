import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ClipboardService } from './clipboard.service';
import { SettingsService } from './settings.service';

describe('ClipboardService', () => {
  let clipboard: ClipboardService;
  let content: string;
  let focused: boolean;
  let seconds: number;
  const open = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    content = '';
    focused = true;
    seconds = 30;
    open.mockClear();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          if (!focused) throw new DOMException('Document is not focused.', 'NotAllowedError');
          content = text;
        },
      },
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsService, useValue: { getClipboardClearSeconds: () => seconds, currentLang: () => 'en' } },
        { provide: MatSnackBar, useValue: { open } },
      ],
    });
    clipboard = TestBed.inject(ClipboardService);
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('clears a copied password after the chosen time', async () => {
    await clipboard.copyPassword('secret');
    expect(clipboard.countdown()).toBe(30);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(content).toBe('secret');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(content).toBe('');
    expect(clipboard.countdown()).toBe(0);
  });

  it('clears on return when the page was not focused at that moment', async () => {
    await clipboard.copyPassword('secret');
    focused = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(content).toBe('secret');
    focused = true;
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(content).toBe('');
  });

  it('leaves something copied later alone', async () => {
    await clipboard.copyPassword('secret');
    await clipboard.copy('username');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(content).toBe('username');
  });

  it('keeps the password when clearing is turned off', async () => {
    seconds = 0;
    await clipboard.copyPassword('secret');
    await vi.advanceTimersByTimeAsync(600_000);
    expect(content).toBe('secret');
  });

  it('says so when copying fails', async () => {
    focused = false;
    expect(await clipboard.copyPassword('secret')).toBe(false);
    expect(open).toHaveBeenCalledOnce();
    expect(clipboard.countdown()).toBe(0);
  });
});
