import { Injectable } from '@angular/core';

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const SPECIAL = '!@#$%^&*()_+-=[]{}|;:,.<>?';

@Injectable({ providedIn: 'root' })
export class PasswordGeneratorService {
  generate(length = 16): string {
    const pool = LOWER + UPPER + DIGITS + SPECIAL;
    const arr = new Uint8Array(length);
    crypto.getRandomValues(arr);
    let result = '';
    result += LOWER[arr[0]! % LOWER.length];
    result += UPPER[arr[1]! % UPPER.length];
    result += DIGITS[arr[2]! % DIGITS.length];
    result += SPECIAL[arr[3]! % SPECIAL.length];
    for (let i = 4; i < length; i++) {
      result += pool[arr[i]! % pool.length];
    }
    return this.shuffle(result);
  }

  private shuffle(str: string): string {
    const a = str.split('');
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a.join('');
  }
}
