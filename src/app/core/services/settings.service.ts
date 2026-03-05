import { Injectable, signal, computed } from '@angular/core';

const KEY_AUTO_LOCK = 'invisipass_auto_lock_minutes';
const KEY_LANG = 'invisipass_lang';
const KEY_THEME = 'invisipass_theme';
const KEY_ACCENT = 'invisipass_accent';
const KEY_CUSTOM_ACCENT = 'invisipass_custom_accent';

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
/** Chỉ màu có sẵn (không gồm custom). */
const ACCENT_PRESET: Exclude<Accent, 'custom'>[] = [
  'cyan',
  'blue',
  'amber',
  'gray',
  'green',
  'purple',
  'orange',
];
export const ACCENT_OPTIONS = ACCENT_PRESET;

/** Màu accent theo theme (light/dark). Chỉ màu có sẵn; custom dùng currentCustomAccentHex. */
export const ACCENT_COLORS: Record<
  Exclude<Accent, 'custom'>,
  { light: { main: string; hover: string }; dark: { main: string; hover: string } }
> = {
  cyan: { light: { main: '#0d9488', hover: '#0f766e' }, dark: { main: '#2dd4bf', hover: '#5eead4' } },
  blue: { light: { main: '#1976d2', hover: '#1565c0' }, dark: { main: '#42a5f5', hover: '#64b5f6' } },
  amber: { light: { main: '#ff8f00', hover: '#e65100' }, dark: { main: '#ffb74d', hover: '#ffca28' } },
  gray: { light: { main: '#616161', hover: '#424242' }, dark: { main: '#9e9e9e', hover: '#bdbdbd' } },
  green: { light: { main: '#2e7d32', hover: '#1b5e20' }, dark: { main: '#66bb6a', hover: '#81c784' } },
  purple: { light: { main: '#7b1fa2', hover: '#6a1b9a' }, dark: { main: '#ab47bc', hover: '#ba68c8' } },
  orange: { light: { main: '#e65100', hover: '#bf360c' }, dark: { main: '#ff9800', hover: '#ffb74d' } },
};

/** Từ hex trả về hex đậm hơn (light theme hover) hoặc sáng hơn (dark theme). */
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
  private readonly autoLockMinutes = signal<number>(this.getNumber(KEY_AUTO_LOCK, 5));
  private readonly lang = signal<Lang>(this.getLang());
  private readonly theme = signal<Theme>(this.getTheme());
  private readonly accent = signal<Accent>(this.getAccent());
  private readonly customAccentHex = signal<string>(this.getCustomAccentHex());

  readonly autoLockOptions = AUTO_LOCK_OPTIONS;
  readonly accentOptions = ACCENT_PRESET;
  readonly currentAutoLock = this.autoLockMinutes.asReadonly();
  readonly currentLang = this.lang.asReadonly();
  readonly currentTheme = this.theme.asReadonly();
  readonly currentAccent = this.accent.asReadonly();
  readonly currentCustomAccentHex = this.customAccentHex.asReadonly();

  private getNumber(key: string, defaultVal: number): number {
    if (typeof localStorage === 'undefined') return defaultVal;
    const v = localStorage.getItem(key);
    const n = v ? parseInt(v, 10) : NaN;
    return Number.isFinite(n) ? n : defaultVal;
  }

  private getLang(): Lang {
    const v = localStorage?.getItem(KEY_LANG);
    return v === 'vi' ? 'vi' : 'en';
  }

  private getTheme(): Theme {
    const v = localStorage?.getItem(KEY_THEME);
    return v === 'dark' ? 'dark' : 'light';
  }

  private getAccent(): Accent {
    const v = localStorage?.getItem(KEY_ACCENT);
    if (v === 'custom') return 'custom';
    return ACCENT_PRESET.includes(v as Exclude<Accent, 'custom'>) ? (v as Accent) : 'cyan';
  }

  private getCustomAccentHex(): string {
    const v = localStorage?.getItem(KEY_CUSTOM_ACCENT);
    if (!v || !/^#[0-9A-Fa-f]{6}$/.test(v)) return DEFAULT_CUSTOM_HEX;
    return v;
  }

  setAutoLock(minutes: number): void {
    this.autoLockMinutes.set(minutes);
    localStorage?.setItem(KEY_AUTO_LOCK, String(minutes));
  }

  setLang(lang: Lang): void {
    this.lang.set(lang);
    localStorage?.setItem(KEY_LANG, lang);
  }

  setTheme(theme: Theme): void {
    this.theme.set(theme);
    localStorage?.setItem(KEY_THEME, theme);
  }

  setAccent(accent: Accent): void {
    this.accent.set(accent);
    localStorage?.setItem(KEY_ACCENT, accent);
  }

  setCustomAccentHex(hex: string): void {
    const normalized = /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : DEFAULT_CUSTOM_HEX;
    this.customAccentHex.set(normalized);
    localStorage?.setItem(KEY_CUSTOM_ACCENT, normalized);
    this.accent.set('custom');
    localStorage?.setItem(KEY_ACCENT, 'custom');
  }

  getAutoLockMinutes(): number {
    return this.autoLockMinutes();
  }

  /** Áp theme và accent lên document (data-theme, --ml-primary, --ml-primary-dark, meta theme-color). */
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
