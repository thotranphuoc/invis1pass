import { Injectable } from '@angular/core';

const PBKDF2_ITERATIONS = 100_000;
const KEY_LENGTH = 256;
const AES_BLOCK_SIZE = 16;

function base64ToBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return arr as Uint8Array<ArrayBuffer>;
}

@Injectable({ providedIn: 'root' })
export class EncryptionService {
  /**
   * Derive AES key from passcode (8 digits) and salt (base64).
   * PBKDF2, 100_000 iterations, SHA-256, 256-bit key.
   */
  async deriveKey(passcode: string, saltBase64: string, extractable = false): Promise<CryptoKey> {
    const salt = base64ToBuffer(saltBase64);
    const passcodeKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(passcode),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      passcodeKey,
      { name: 'AES-CBC', length: KEY_LENGTH },
      extractable,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Generate a new random salt (base64).
   */
  generateSalt(): string {
    return bufferToBase64(randomBytes(16).buffer.slice(0));
  }

  /**
   * Encrypt plaintext JSON string. Returns { encrypted: base64, iv: base64 }.
   */
  async encrypt(plaintext: string, key: CryptoKey): Promise<{ encrypted: string; iv: string }> {
    const ivArr = randomBytes(AES_BLOCK_SIZE);
    const iv = ivArr.buffer.slice(0) as ArrayBuffer;
    const encoded = new TextEncoder().encode(plaintext);
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-CBC', iv },
      key,
      encoded
    );
    return {
      encrypted: bufferToBase64(cipher),
      iv: bufferToBase64(iv),
    };
  }

  /**
   * Decrypt ciphertext (base64) with key and iv (base64).
   */
  async decrypt(encryptedBase64: string, ivBase64: string, key: CryptoKey): Promise<string> {
    const cipher = base64ToBuffer(encryptedBase64);
    const iv = base64ToBuffer(ivBase64);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-CBC', iv },
      key,
      cipher
    );
    return new TextDecoder().decode(decrypted);
  }
}
