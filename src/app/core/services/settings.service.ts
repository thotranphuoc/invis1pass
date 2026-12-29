import { Injectable, signal, inject } from '@angular/core';
import { UserSettingsApiService } from './user-settings-api.service';
import { AuthService } from './auth.service';

const KEY_AUTO_LOCK = 'invisipass_auto_lock_minutes';
const KEY_CLIPBOARD_CLEAR = 'invisipass_clipboard_clear_seconds';

export const CLIPBOARD_CLEAR_OPTIONS = [15, 30, 60, 0] as const; // 0 = never

export type Lang = 'en' | 'vi';
export type Theme = 'light' | 'dark';
export type Accent =
  | 'cyan'
  | 'blue'
  | 'amber'
  | 'gray'
  | 'green'
  | 'purple'
  | 'orange'
  | 'custom';

const AUTO_LOCK_OPTIONS = [0, 1, 5, 15, 60] as const;
const ACCENT_PRESET: Exclude<Accent, 'custom'>[] = [
  'cyan', 'blue', 'amber', 'gray', 'green', 'purple', 'orange',
];
export const ACCENT_OPTIONS = ACCENT_PRESET;

export const ACCENT_COLORS: Record<
  Exclude<Accent, 'custom'>,
  { light: { main: string; hover: string }; dark: { main: string; hover: string } }
> = {
  cyan:   { light: { main: '#0d9488', hover: '#0f766e' }, dark: { main: '#2dd4bf', hover: '#5eead4' } },
  blue:   { light: { main: '#1976d2', hover: '#1565c0' }, dark: { main: '#42a5f5', hover: '#64b5f6' } },
  amber:  { light: { main: '#ff8f00', hover: '#e65100' }, dark: { main: '#ffb74d', hover: '#ffca28' } },
  gray:   { light: { main: '#616161', hover: '#424242' }, dark: { main: '#9e9e9e', hover: '#bdbdbd' } },
  green:  { light: { main: '#2e7d32', hover: '#1b5e20' }, dark: { main: '#66bb6a', hover: '#81c784' } },
  purple: { light: { main: '#7b1fa2', hover: '#6a1b9a' }, dark: { main: '#ab47bc', hover: '#ba68c8' } },
  orange: { light: { main: '#e65100', hover: '#bf360c' }, dark: { main: '#ff9800', hover: '#ffb74d' } },
};

function adjustHex(hex: string, darken: boolean, amount: number): string {
  const n = hex.replace(/^#/, '');
  if (n.length !== 6) return hex;
  const r = Math.max(0, Math.min(255, parseInt(n.slice(0, 2), 16) + (darken ? -amount : amount)));
  const g = Math.max(0, Math.min(255, parseInt(n.slice(2, 4), 16) + (darken ? -amount : amount)));
  const b = Math.max(0, Math.min(255, parseInt(n.slice(4, 6), 16) + (darken ? -amount : amount)));
  return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const DEFAULT_CUSTOM_HEX = '#0d7377';

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly api = inject(UserSettingsApiService);
  private readonly auth = inject(AuthService);

  // auto-lock + clipboard clear: localStorage only (per-device preference)
  private readonly autoLockMinutes = signal<number>(this.getStoredNumber(KEY_AUTO_LOCK, 1));
  private readonly clipboardClearSeconds = signal<number>(this.getStoredNumber(KEY_CLIPBOARD_CLEAR, 30));

  // these three sync with Supabase
  private readonly lang = signal<Lang>(this.getStoredLang());
  private readonly theme = signal<Theme>(this.getStoredTheme());
  private readonly accent = signal<Accent>(this.getStoredAccent());
  private readonly customAccentHex = signal<string>(this.getStoredCustomAccentHex());

  readonly autoLockOptions = AUTO_LOCK_OPTIONS;
  readonly clipboardClearOptions = CLIPBOARD_CLEAR_OPTIONS;
  readonly accentOptions = ACCENT_PRESET;
  readonly currentAutoLock = this.autoLockMinutes.asReadonly();
  readonly currentClipboardClear = this.clipboardClearSeconds.asReadonly();
  readonly currentLang = this.lang.asReadonly();
  readonly currentTheme = this.theme.asReadonly();
  readonly currentAccent = this.accent.asReadonly();
  readonly currentCustomAccentHex = this.customAccentHex.asReadonly();

  private syncTimer: ReturnType<typeof setTimeout> | null = null;

  // --- Loaders from localStorage (used as fast initial values before remote loads) ---

  private getStoredNumber(key: string, defaultVal: number): number {
    if (typeof localStorage === 'undefined') return defaultVal;
    const v = localStorage.getItem(key);
    const n = v ? parseInt(v, 10) : NaN;
    return Number.isFinite(n) ? n : defaultVal;
  }

  private getStoredLang(): Lang {
    const v = localStorage?.getItem('invisipass_lang');
    return v === 'vi' ? 'vi' : 'en';
  }

  private getStoredTheme(): Theme {
    const v = localStorage?.getItem('invisipass_theme');
    return v === 'dark' ? 'dark' : 'light';
  }

  private getStoredAccent(): Accent {
    const v = localStorage?.getItem('invisipass_accent');
    if (v === 'custom') return 'custom';
    return ACCENT_PRESET.includes(v as Exclude<Accent, 'custom'>) ? (v as Accent) : 'cyan';
  }

  private getStoredCustomAccentHex(): string {
    const v = localStorage?.getItem('invisipass_custom_accent');
    if (!v || !/^#[0-9A-Fa-f]{6}$/.test(v)) return DEFAULT_CUSTOM_HEX;
    return v;
  }

  // --- Load from Supabase (called after login) ---

  async loadRemoteSettings(): Promise<void> {
    try {
      const row = await this.api.getSettings();
      if (!row) return;
      // Apply remote values — remote wins over localStorage
      if (row.lang) this.applyLang(row.lang, false);
      if (row.theme) this.applyTheme(row.theme, false);
      if (row.accent) {
        if (row.accent === 'custom' && row.custom_accent_hex) {
          this.applyCustomAccentHex(row.custom_accent_hex, false);
        } else {
          this.applyAccent(row.accent, false);
        }
      }
      this.applyThemeAndAccent();
    } catch {
      // Remote unavailable — silently keep localStorage values
    }
  }

  // --- Setters: update signal + localStorage + debounced Supabase sync ---

  setAutoLock(minutes: number): void {
    this.autoLockMinutes.set(minutes);
    localStorage?.setItem(KEY_AUTO_LOCK, String(minutes));
  }

  setClipboardClear(seconds: number): void {
    this.clipboardClearSeconds.set(seconds);
    localStorage?.setItem(KEY_CLIPBOARD_CLEAR, String(seconds));
  }

  getClipboardClearSeconds(): number {
    return this.clipboardClearSeconds();
  }

  setLang(lang: Lang): void {
    this.applyLang(lang, true);
    this.scheduleSyncToRemote();
  }

  setTheme(theme: Theme): void {
    this.applyTheme(theme, true);
    this.applyThemeAndAccent();
    this.scheduleSyncToRemote();
  }

  setAccent(accent: Accent): void {
    this.applyAccent(accent, true);
    this.applyThemeAndAccent();
    this.scheduleSyncToRemote();
  }

  setCustomAccentHex(hex: string): void {
    this.applyCustomAccentHex(hex, true);
    this.applyThemeAndAccent();
    this.scheduleSyncToRemote();
  }

  getAutoLockMinutes(): number {
    return this.autoLockMinutes();
  }

  // --- Internal appliers (skip localStorage write when loading from remote) ---

  private applyLang(lang: Lang, persist: boolean): void {
    this.lang.set(lang);
    if (persist) localStorage?.setItem('invisipass_lang', lang);
  }

  private applyTheme(theme: Theme, persist: boolean): void {
    this.theme.set(theme);
    if (persist) localStorage?.setItem('invisipass_theme', theme);
  }

  private applyAccent(accent: Accent, persist: boolean): void {
    this.accent.set(accent);
    if (persist) localStorage?.setItem('invisipass_accent', accent);
  }

  private applyCustomAccentHex(hex: string, persist: boolean): void {
    const normalized = /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : DEFAULT_CUSTOM_HEX;
    this.customAccentHex.set(normalized);
    this.accent.set('custom');
    if (persist) {
      localStorage?.setItem('invisipass_custom_accent', normalized);
      localStorage?.setItem('invisipass_accent', 'custom');
    }
  }

  // Debounce: batch rapid changes (e.g. dragging accent picker) into one request
  private scheduleSyncToRemote(): void {
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      this.pushToRemote();
    }, 800);
  }

  private async pushToRemote(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!userId) return;
    try {
      await this.api.upsertSettings(userId, {
        lang: this.lang(),
        theme: this.theme(),
        accent: this.accent(),
        custom_accent_hex: this.accent() === 'custom' ? this.customAccentHex() : null,
      });
    } catch {
      // Fire-and-forget — localStorage already updated, remote failure is non-critical
    }
  }

  applyThemeAndAccent(): void {
    if (typeof document === 'undefined') return;
    const theme = this.theme();
    const accent = this.accent();
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    let main: string;
    let hover: string;
    if (accent === 'custom') {
      main = this.customAccentHex();
      hover = adjustHex(main, theme === 'light', theme === 'light' ? 18 : 25);
    } else {
      const colors = ACCENT_COLORS[accent][theme];
      main = colors.main;
      hover = colors.hover;
    }
    document.documentElement.style.setProperty('--ml-primary', main);
    document.documentElement.style.setProperty('--ml-primary-dark', hover);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', main);
  }
}
