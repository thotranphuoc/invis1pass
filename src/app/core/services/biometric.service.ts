import { Injectable, signal } from '@angular/core';

/**
 * Biometric unlock using the WebAuthn PRF extension.
 *
 * The authenticator computes a secret (PRF output) that it only releases after a successful
 * biometric / device-PIN check. That secret, run through HKDF, is the key that wraps the vault key.
 * It is never stored: localStorage holds only the credential id, a random PRF salt and the
 * wrapped vault key, which cannot be opened without the authenticator.
 *
 * A device without PRF support cannot use biometric unlock; there is no weaker fallback.
 * The vault must still be fetched from Supabase to get salt/encrypted/iv.
 */

const LS_PREFIX = 'invisipass_biometric_v2:';
/** Record format before PRF. It is deleted on startup and never used to unlock. */
const LS_LEGACY = 'invisipass_biometric_v1';
/** Set when a legacy record was deleted, until the user changes the passcode. */
const LS_UPGRADED = 'invisipass_biometric_upgraded';
/** User agent on which PRF turned out to be missing; a browser update makes us try again. */
const LS_NO_PRF = 'invisipass_biometric_no_prf';

const HKDF_INFO = 'InvisiPass biometric vault key v2';

interface BiometricRecord {
  credentialId: string; // base64url
  prfSalt: string; // base64
  iv: string; // base64
  wrappedVaultKey: string; // base64
}

/** This device or browser cannot derive a key from the biometric check. */
export class BiometricUnsupportedError extends Error {
  constructor() {
    super('biometric.unsupported');
  }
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

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

function toArrayBuffer(source: BufferSource): ArrayBuffer {
  return source instanceof ArrayBuffer
    ? source
    : (new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice().buffer as ArrayBuffer);
}

function prfOutput(credential: PublicKeyCredential): ArrayBuffer | null {
  const first = credential.getClientExtensionResults().prf?.results?.first;
  return first ? toArrayBuffer(first) : null;
}

@Injectable({ providedIn: 'root' })
export class BiometricService {
  /** True after a legacy record was removed: the user should change the passcode. */
  readonly passcodeChangeAdvised = signal(false);

  constructor() {
    if (localStorage.getItem(LS_LEGACY) !== null) {
      localStorage.setItem(LS_UPGRADED, '1');
      localStorage.removeItem(LS_LEGACY);
    }
    this.passcodeChangeAdvised.set(localStorage.getItem(LS_UPGRADED) !== null);
  }

  /** Call after the passcode was changed: a key from a legacy record no longer opens the vault. */
  clearPasscodeChangeAdvice(): void {
    localStorage.removeItem(LS_UPGRADED);
    this.passcodeChangeAdvised.set(false);
  }

  /** True if WebAuthn is available and this browser is not known to lack PRF. */
  isAvailable(): boolean {
    return typeof window !== 'undefined' &&
      !!window.PublicKeyCredential &&
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function' &&
      localStorage.getItem(LS_NO_PRF) !== navigator.userAgent;
  }

  /** True if this user has registered biometric on this device. */
  isRegistered(uid: string | undefined): boolean {
    return !!uid && localStorage.getItem(LS_PREFIX + uid) !== null;
  }

  /**
   * Register biometric. Call once after successful passcode unlock.
   * Some authenticators return the PRF output only on a second prompt.
   * @param vaultKey - the current live CryptoKey (must be extractable)
   * @param userEmail - shown in the WebAuthn prompt
   */
  async register(vaultKey: CryptoKey, uid: string, userEmail: string): Promise<void> {
    const prfSalt = randomBytes(32);
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: randomBytes(32),
        rp: { name: 'InvisiPass', id: location.hostname },
        user: {
          // Random on purpose: a fixed id would replace the synced passkey other devices rely on
          id: randomBytes(16),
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
        extensions: { prf: { eval: { first: prfSalt } } },
      },
    }) as PublicKeyCredential | null;
    if (!credential) throw new Error('biometric.registerFailed');

    const credentialId = bufferToBase64url(credential.rawId);
    let secret = prfOutput(credential);
    if (!secret && credential.getClientExtensionResults().prf?.enabled !== false) {
      secret = await this.evaluatePrf(credentialId, prfSalt);
    }
    if (!secret) {
      localStorage.setItem(LS_NO_PRF, navigator.userAgent);
      throw new BiometricUnsupportedError();
    }

    const iv = randomBytes(12);
    const rawVaultKey = await crypto.subtle.exportKey('raw', vaultKey);
    const wrappedVaultKey = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: this.binding(uid, credentialId) },
      await this.deriveWrappingKey(secret, prfSalt),
      rawVaultKey
    );
    new Uint8Array(rawVaultKey).fill(0);

    const record: BiometricRecord = {
      credentialId,
      prfSalt: bufferToBase64(prfSalt.buffer),
      iv: bufferToBase64(iv.buffer),
      wrappedVaultKey: bufferToBase64(wrappedVaultKey),
    };
    localStorage.setItem(LS_PREFIX + uid, JSON.stringify(record));
  }

  /**
   * Authenticate with biometric and return the unwrapped vault CryptoKey.
   * Throws if biometric fails or this user has no record on this device.
   */
  async authenticate(uid: string): Promise<CryptoKey> {
    const raw = localStorage.getItem(LS_PREFIX + uid);
    if (!raw) throw new Error('biometric.notRegistered');
    const record: BiometricRecord = JSON.parse(raw);
    const prfSalt = new Uint8Array(base64ToBuffer(record.prfSalt));

    const secret = await this.evaluatePrf(record.credentialId, prfSalt);
    if (!secret) throw new Error('biometric.authFailed');

    const rawVaultKey = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64ToBuffer(record.iv),
        additionalData: this.binding(uid, record.credentialId),
      },
      await this.deriveWrappingKey(secret, prfSalt),
      base64ToBuffer(record.wrappedVaultKey)
    );
    // AES-CBC key matching the vault encryption scheme
    const vaultKey = await crypto.subtle.importKey(
      'raw',
      rawVaultKey,
      { name: 'AES-CBC', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    new Uint8Array(rawVaultKey).fill(0);
    return vaultKey;
  }

  /** Remove this user's biometric registration from this device. */
  unregister(uid: string): void {
    localStorage.removeItem(LS_PREFIX + uid);
  }

  /** Show the biometric prompt; null when the authenticator gives no PRF output. */
  private async evaluatePrf(credentialId: string, prfSalt: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer | null> {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        rpId: location.hostname,
        allowCredentials: [{ type: 'public-key', id: base64urlToBuffer(credentialId) }],
        userVerification: 'required',
        timeout: 60000,
        extensions: { prf: { eval: { first: prfSalt } } },
      },
    }) as PublicKeyCredential | null;
    if (!assertion) throw new Error('biometric.authFailed');
    return prfOutput(assertion);
  }

  private async deriveWrappingKey(secret: ArrayBuffer, prfSalt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
    const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: prfSalt, info: new TextEncoder().encode(HKDF_INFO) },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /** Authenticated with the wrapped key, so a record cannot be moved to another user or credential. */
  private binding(uid: string, credentialId: string): Uint8Array<ArrayBuffer> {
    return new TextEncoder().encode(`${uid}|${credentialId}`);
  }
}
