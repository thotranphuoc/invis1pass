import { Injectable } from '@angular/core';

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const SPECIAL = '!@#$%^&*()_+-=[]{}|;:,.<>?';

/** Rejection-sampling random index: no modulo bias. */
function unbiasedRandom(poolSize: number): number {
  const limit = 256 - (256 % poolSize);
  const buf = new Uint8Array(1);
  do {
    crypto.getRandomValues(buf);
  } while ((buf[0] as number) >= limit);
  return (buf[0] as number) % poolSize;
}

@Injectable({ providedIn: 'root' })
export class PasswordGeneratorService {
  generate(length = 16): string {
    const pool = LOWER + UPPER + DIGITS + SPECIAL;
    const chars: string[] = [];
    // Guarantee at least one character from each required set
    chars.push(LOWER[unbiasedRandom(LOWER.length)] as string);
    chars.push(UPPER[unbiasedRandom(UPPER.length)] as string);
    chars.push(DIGITS[unbiasedRandom(DIGITS.length)] as string);
    chars.push(SPECIAL[unbiasedRandom(SPECIAL.length)] as string);
    while (chars.length < length) {
      chars.push(pool[unbiasedRandom(pool.length)] as string);
    }
    return this.shuffle(chars);
  }

  private shuffle(chars: string[]): string {
    const a = [...chars];
    const rand = new Uint32Array(a.length);
    crypto.getRandomValues(rand);
    for (let i = a.length - 1; i > 0; i--) {
      const j = (rand[i] as number) % (i + 1);
      [a[i], a[j]] = [a[j] as string, a[i] as string];
    }
    return a.join('');
  }
}
