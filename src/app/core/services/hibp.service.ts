import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class HibpService {
  private readonly prefix = 'https://api.pwnedpasswords.com/range/';

  constructor(private readonly http: HttpClient) {}

  /**
   * Check password with HIBP k-anonymity: only first 5 chars of SHA-1 are sent.
   * Returns true if password appears in breach list.
   */
  async isBreached(password: string): Promise<boolean> {
    const hash = await this.sha1(password);
    const prefix = hash.substring(0, 5).toUpperCase();
    const suffix = hash.substring(5).toUpperCase();
    const text = await firstValueFrom(
      this.http.get(this.prefix + prefix, { responseType: 'text' })
    );
    if (!text) return false;
    const lines = text.split('\r\n');
    for (const line of lines) {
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
