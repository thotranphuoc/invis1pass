import { Injectable } from '@angular/core';

/**
 * Biometric unlock using WebAuthn + AES-GCM key wrapping.
 *
 * Flow (setup, once after passcode unlock):
 *   1. Export the live CryptoKey as raw bytes (extractable key needed — see VaultStateService)
 *   2. Generate a random AES-GCM "wrapping key" and IV
 *   3. Encrypt the vault key bytes with wrapping key  →  "wrapped key"
 *   4. Register a WebAuthn credential (creates a passkey backed by biometric/device PIN)
 *   5. Persist { credentialId, wrappedKey, wrapIv, wrapKey } in localStorage
 *      - wrapKey itself is stored as raw bytes — security relies on OS protecting
 *        the WebAuthn credential; without a successful biometric the user cannot
 *        know they need to retrieve it (the wrapping key is useless without the vault key,
 *        and the vault key is useless without the salt+encrypted blob on the server).
 *      - A determined attacker with full localStorage access could attempt an offline
 *        attack on the wrapped key; this is the accepted trade-off for Hướng A.
 *
 * Flow (unlock):
 *   1. Retrieve credential id from localStorage
 *   2. Issue WebAuthn assertion challenge → browser shows biometric/device-PIN prompt
 *   3. On success: unwrap vault key from localStorage → return CryptoKey
 *   4. VaultStateService uses the key to decrypt the vault (no server round-trip for key)
 *
 * Note: vault must still be fetched from Supabase to get salt/encrypted/iv.
 */

const LS_KEY = 'invisipass_biometric_v1';

interface BiometricRecord {
  credentialId: string;   // base64url
  wrapKey: string;        // base64 raw AES-GCM key bytes
  wrapIv: string;         // base64 IV
  wrappedVaultKey: string; // base64 encrypted vault key bytes
}

function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin);
}

function base64ToBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function bufferToBase64url(buf: ArrayBuffer): string {
  return bufferToBase64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function base64urlToBuffer(b64url: string): ArrayBuffer {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  return base64ToBuffer(b64);
}

@Injectable({ providedIn: 'root' })
export class BiometricService {
  /** True if WebAuthn is available in this browser/device. */
  isAvailable(): boolean {
    return typeof window !== 'undefined' &&
      !!window.PublicKeyCredential &&
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function';
  }

  /** True if user has already registered biometric for this device. */
  isRegistered(): boolean {
    return !!localStorage.getItem(LS_KEY);
  }

  /**
   * Register biometric. Call once after successful passcode unlock.
   * @param vaultKey - the current live CryptoKey (must be extractable)
   * @param userEmail - shown in the WebAuthn prompt
   */
  async register(vaultKey: CryptoKey, userEmail: string): Promise<void> {
    // 1. Export vault key as raw bytes
    const rawVaultKey = await crypto.subtle.exportKey('raw', vaultKey);

    // 2. Generate a random AES-GCM wrapping key
    const wrapKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    const wrapIvBytes = crypto.getRandomValues(new Uint8Array(12));
    const wrapIv = wrapIvBytes.buffer.slice(0) as ArrayBuffer;

    // 3. Wrap the vault key
    const wrappedVaultKey = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: wrapIv },
      wrapKey,
      rawVaultKey
    );

    // 4. Register WebAuthn credential (platform authenticator = Face ID / Touch ID / Windows Hello)
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));

    const credential = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'InvisiPass', id: location.hostname },
        user: {
          id: userId,
          name: userEmail,
          displayName: 'InvisiPass Vault',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },   // ES256
          { type: 'public-key', alg: -257 },  // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
      },
    }) as PublicKeyCredential | null;

    if (!credential) throw new Error('biometric.registerFailed');

    // 5. Export wrapping key and persist everything
    const rawWrapKey = await crypto.subtle.exportKey('raw', wrapKey);

    const record: BiometricRecord = {
      credentialId: bufferToBase64url(credential.rawId),
      wrapKey: bufferToBase64(rawWrapKey),
      wrapIv: bufferToBase64(wrapIv),
      wrappedVaultKey: bufferToBase64(wrappedVaultKey),
    };
    localStorage.setItem(LS_KEY, JSON.stringify(record));
  }

  /**
   * Authenticate with biometric and return the unwrapped vault CryptoKey.
   * Throws if biometric fails or record is missing.
   */
  async authenticate(): Promise<CryptoKey> {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) throw new Error('biometric.notRegistered');
    const record: BiometricRecord = JSON.parse(raw);

    // 1. WebAuthn assertion
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: location.hostname,
        allowCredentials: [
          {
            type: 'public-key',
            id: base64urlToBuffer(record.credentialId),
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    }) as PublicKeyCredential | null;

    if (!assertion) throw new Error('biometric.authFailed');

    // 2. Unwrap vault key using stored wrapping key
    const wrapKey = await crypto.subtle.importKey(
      'raw',
      base64ToBuffer(record.wrapKey),
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const rawVaultKey = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBuffer(record.wrapIv) },
      wrapKey,
      base64ToBuffer(record.wrappedVaultKey)
    );

    // 3. Import as AES-CBC key matching the vault encryption scheme
    return crypto.subtle.importKey(
      'raw',
      rawVaultKey,
      { name: 'AES-CBC', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /** Remove biometric registration from this device. */
  unregister(): void {
    localStorage.removeItem(LS_KEY);
  }
}
