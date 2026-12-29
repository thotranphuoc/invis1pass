import { Injectable } from '@angular/core';

// Base32 alphabet per RFC 4648
const BASE32_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(input: string): Uint8Array<ArrayBuffer> {
  const s = input.replace(/=+$/, '').toUpperCase().replace(/\s/g, '');
  let bits = 0;
  let value = 0;
  let idx = 0;
  const output = new Uint8Array(Math.floor((s.length * 5) / 8)) as Uint8Array<ArrayBuffer>;
  for (let i = 0; i < s.length; i++) {
    const charIdx = BASE32_CHARS.indexOf(s[i]!);
    if (charIdx === -1) continue;
    value = (value << 5) | charIdx;
    bits += 5;
    if (bits >= 8) {
      output[idx++] = (value >>> (bits - 8)) & 0xff;
      bits -= 8;
    }
  }
  return output.slice(0, idx) as Uint8Array<ArrayBuffer>;
}

function numberToBytes(n: number): Uint8Array<ArrayBuffer> {
  // 8-byte big-endian counter
  const buf = new Uint8Array(8) as Uint8Array<ArrayBuffer>;
  // JavaScript bitwise ops are 32-bit; handle high 32 bits separately
  const hi = Math.floor(n / 0x100000000);
  const lo = n >>> 0;
  buf[0] = (hi >>> 24) & 0xff;
  buf[1] = (hi >>> 16) & 0xff;
  buf[2] = (hi >>> 8) & 0xff;
  buf[3] = hi & 0xff;
  buf[4] = (lo >>> 24) & 0xff;
  buf[5] = (lo >>> 16) & 0xff;
  buf[6] = (lo >>> 8) & 0xff;
  buf[7] = lo & 0xff;
  return buf;
}

@Injectable({ providedIn: 'root' })
export class TotpService {
  readonly stepSeconds = 30;

  /**
   * Generate the current TOTP code for the given base32 secret.
   * Returns a zero-padded 6-digit string.
   */
  async generate(secret: string): Promise<string> {
    return this.hotp(secret, this.currentStep());
  }

  /** Number of the current 30-second window; a code is stale once this changes. */
  currentStep(): number {
    return Math.floor(Date.now() / 1000 / this.stepSeconds);
  }

  /**
   * Seconds remaining until the current TOTP code expires.
   */
  remainingSeconds(): number {
    return this.stepSeconds - (Math.floor(Date.now() / 1000) % this.stepSeconds);
  }

  /**
   * HOTP(secret, counter) — RFC 4226 core algorithm.
   */
  async hotp(secret: string, counter: number): Promise<string> {
    const keyBytes = base32Decode(secret);
    if (keyBytes.length === 0) throw new Error('totp.invalidSecret');

    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'HMAC', hash: 'SHA-1' },
      false,
      ['sign']
    );

    const counterBytes = numberToBytes(counter);
    const hmacBytes = new Uint8Array(
      await crypto.subtle.sign('HMAC', cryptoKey, counterBytes)
    );

    // Dynamic truncation (RFC 4226 §5.3)
    const offset = hmacBytes[19]! & 0x0f;
    const code =
      (((hmacBytes[offset]! & 0x7f) << 24) |
        ((hmacBytes[offset + 1]! & 0xff) << 16) |
        ((hmacBytes[offset + 2]! & 0xff) << 8) |
        (hmacBytes[offset + 3]! & 0xff)) %
      1_000_000;

    return code.toString().padStart(6, '0');
  }

  /** Validate that a string looks like a valid base32 TOTP secret. */
  isValidSecret(secret: string): boolean {
    const s = secret.replace(/\s/g, '').toUpperCase();
    return s.length >= 8 && /^[A-Z2-7]+=*$/.test(s);
  }

  /**
   * Parse an otpauth:// URI (from QR code text).
   * Returns { secret, issuer, account } or null if invalid. `supported` is false for
   * parameters other than SHA-1, 6 digits and 30 seconds: the codes would be wrong.
   */
  parseOtpauthUri(uri: string): { secret: string; issuer: string; account: string; supported: boolean } | null {
    try {
      const url = new URL(uri);
      if (url.protocol !== 'otpauth:' || url.hostname !== 'totp') return null;
      const secret = url.searchParams.get('secret');
      if (!secret) return null;
      const issuer = url.searchParams.get('issuer') ?? '';
      const account = decodeURIComponent(url.pathname.replace(/^\/+/, '').split(':').pop() ?? '');
      const param = (name: string, standard: string) => url.searchParams.get(name)?.toUpperCase() ?? standard;
      const supported =
        param('algorithm', 'SHA1').replace('-', '') === 'SHA1' &&
        param('digits', '6') === '6' &&
        param('period', '30') === String(this.stepSeconds);
      return { secret: secret.toUpperCase(), issuer, account, supported };
    } catch {
      return null;
    }
  }
}
