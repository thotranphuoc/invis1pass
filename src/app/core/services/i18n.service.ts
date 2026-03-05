import { ApplicationRef, Injectable, inject, signal, computed } from '@angular/core';
import { SettingsService } from './settings.service';

type Dict = Record<string, unknown>;

@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly translations = signal<Dict>({});
  readonly currentLang = computed(() => this.settings.currentLang());

  private readonly appRef = inject(ApplicationRef);

  constructor(private readonly settings: SettingsService) {}

  async load(lang: string): Promise<void> {
    try {
      const res = await fetch(`/i18n/${lang}.json`);
      const data = await res.json();
      this.translations.set(data);
      this.appRef.tick();
    } catch {
      this.translations.set({});
      this.appRef.tick();
    }
  }

  translate(key: string, params?: Record<string, string>): string {
    const keys = key.split('.');
    let value: unknown = this.translations();
    for (const k of keys) {
      value = (value as Dict)?.[k];
      if (value === undefined) return key;
    }
    let str = typeof value === 'string' ? value : key;
    if (params) {
      for (const [k, v] of Object.entries(params)) str = str.replace(`{{${k}}}`, v);
    }
    return str;
  }

  /** Call when user changes language in settings. */
  setLang(lang: 'en' | 'vi'): void {
    this.settings.setLang(lang);
    this.load(lang);
  }
}
