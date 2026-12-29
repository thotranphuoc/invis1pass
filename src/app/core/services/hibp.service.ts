import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class HibpService {
  private readonly apiBase = 'https://api.pwnedpasswords.com/range/';
  // Cache keyed by 5-char prefix only — never store full hash or password fingerprint
  private readonly cache = new Map<string, string>();

  constructor(private readonly http: HttpClient) {}

  /**
   * Check password with HIBP k-anonymity: only first 5 chars of SHA-1 are sent.
   * Returns true if password appears in breach list.
   * Response text is cached by prefix so repeated checks on similar passwords
   * don't make extra network requests without storing the full hash.
   */
  async isBreached(password: string): Promise<boolean> {
    const hash = await this.sha1(password);
    const prefix = hash.substring(0, 5).toUpperCase();
    const suffix = hash.substring(5).toUpperCase();

    let text = this.cache.get(prefix);
    if (!text) {
      text = await firstValueFrom(
        this.http.get(this.apiBase + prefix, { responseType: 'text' })
      );
      this.cache.set(prefix, text ?? '');
    }

    if (!text) return false;
    for (const line of text.split('\r\n')) {
      const [s, count] = line.split(':');
      if (s?.trim() === suffix && parseInt(count ?? '0', 10) > 0) return true;
    }
    return false;
  }

  private async sha1(str: string): Promise<string> {
    const buf = new TextEncoder().encode(str);
    const hash = await crypto.subtle.digest('SHA-1', buf);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
}
