import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BiometricService, BiometricUnsupportedError } from './biometric.service';
import { EncryptionService } from './encryption.service';

const PREFIX = 'invisipass_biometric_v2:';

/** Platform authenticator: one HMAC secret per credential, like the real PRF extension. */
class FakeAuthenticator {
  prf = true;
  prfOnCreate = true;
  cancel = false;
  prompts = 0;
  private readonly secrets = new Map<string, CryptoKey>();

  private id(raw: BufferSource): string {
    const bytes = raw instanceof ArrayBuffer ? new Uint8Array(raw) : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    return Array.from(bytes).join();
  }

  private async respond(rawId: Uint8Array<ArrayBuffer>, options: { extensions?: AuthenticationExtensionsClientInputs }, creating: boolean) {
    const salt = options.extensions?.prf?.eval?.first;
    const evaluate = this.prf && salt && (!creating || this.prfOnCreate);
    const first = evaluate ? await crypto.subtle.sign('HMAC', this.secrets.get(this.id(rawId))!, salt) : undefined;
    const prf = { ...(creating ? { enabled: this.prf } : {}), ...(first ? { results: { first } } : {}) };
    return { rawId: rawId.buffer, getClientExtensionResults: () => ({ prf }) };
  }

  private prompt(verification: string | undefined): void {
    this.prompts++;
    expect(verification).toBe('required');
    if (this.cancel) throw new DOMException('The operation was not allowed', 'NotAllowedError');
  }

  create = async ({ publicKey }: { publicKey: PublicKeyCredentialCreationOptions }) => {
    this.prompt(publicKey.authenticatorSelection?.userVerification);
    const rawId = crypto.getRandomValues(new Uint8Array(16));
    const secret = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    this.secrets.set(this.id(rawId), secret);
    return this.respond(rawId, publicKey, true);
  };

  get = async ({ publicKey }: { publicKey: PublicKeyCredentialRequestOptions }) => {
    this.prompt(publicKey.userVerification);
    const id = publicKey.allowCredentials![0]!.id as ArrayBuffer;
    if (!this.secrets.has(this.id(id))) throw new DOMException('Unknown credential', 'NotAllowedError');
    return this.respond(new Uint8Array(id), publicKey, false);
  };
}

describe('BiometricService', () => {
  const encryption = new EncryptionService();
  let authenticator: FakeAuthenticator;
  let biometric: BiometricService;
  let vaultKey: CryptoKey;

  const opens = async (key: CryptoKey) => {
    const { encrypted, iv } = await encryption.encrypt('vault', vaultKey);
    return (await encryption.decrypt(encrypted, iv, key)) === 'vault';
  };
  const stored = () => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]));

  beforeEach(async () => {
    localStorage.clear();
    authenticator = new FakeAuthenticator();
    vi.stubGlobal('PublicKeyCredential', { isUserVerifyingPlatformAuthenticatorAvailable: async () => true });
    Object.defineProperty(navigator, 'credentials', { value: authenticator, configurable: true });
    biometric = new BiometricService();
    vaultKey = await encryption.deriveKey('12345678', encryption.generateSalt(), true);
  });

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'credentials');
  });

  it('gives back a key that opens the vault, also after a restart', async () => {
    await biometric.register(vaultKey, 'u1', 'me@example.com');
    expect(authenticator.prompts).toBe(1);
    const key = await new BiometricService().authenticate('u1');
    expect(await opens(key)).toBe(true);
    expect(key.extractable).toBe(false);
  });

  it('asks a second time when the authenticator gives no output on creation', async () => {
    authenticator.prfOnCreate = false;
    await biometric.register(vaultKey, 'u1', 'me@example.com');
    expect(authenticator.prompts).toBe(2);
    expect(await opens(await biometric.authenticate('u1'))).toBe(true);
  });

  it('stores only public parameters and the wrapped key', async () => {
    await biometric.register(vaultKey, 'u1', 'me@example.com');
    expect(Object.keys(stored())).toEqual([PREFIX + 'u1']);
    const record = JSON.parse(localStorage.getItem(PREFIX + 'u1')!);
    expect(Object.keys(record).sort()).toEqual(['credentialId', 'iv', 'prfSalt', 'wrappedVaultKey']);

    // Nothing stored works as the wrapping key or is the vault key itself
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', vaultKey));
    const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    expect(Object.values<string>(record).some((v) => bytes(v).join().includes(raw.join()))).toBe(false);
    const guess = await crypto.subtle.importKey('raw', bytes(record.prfSalt), 'AES-GCM', false, ['decrypt']);
    await expect(
      crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(record.iv) }, guess, bytes(record.wrappedVaultKey))
    ).rejects.toThrow();
  });

  it('refuses a device without PRF, stores no key and stops offering', async () => {
    authenticator.prf = false;
    await expect(biometric.register(vaultKey, 'u1', 'me@example.com')).rejects.toBeInstanceOf(BiometricUnsupportedError);
    expect(biometric.isRegistered('u1')).toBe(false);
    expect(Object.keys(stored())).toEqual(['invisipass_biometric_no_prf']);
    expect(biometric.isAvailable()).toBe(false);
  });

  it('offers again after a browser update', () => {
    localStorage.setItem('invisipass_biometric_no_prf', 'an older browser version');
    expect(biometric.isAvailable()).toBe(true);
  });

  it('keeps the record when the user cancels, and stores nothing on a cancelled setup', async () => {
    authenticator.cancel = true;
    await expect(biometric.register(vaultKey, 'u1', 'me@example.com')).rejects.toThrow();
    expect(stored()).toEqual({});
    authenticator.cancel = false;
    await biometric.register(vaultKey, 'u1', 'me@example.com');
    authenticator.cancel = true;
    await expect(biometric.authenticate('u1')).rejects.toThrow();
    expect(biometric.isRegistered('u1')).toBe(true);
  });

  it('belongs to one user', async () => {
    await biometric.register(vaultKey, 'u1', 'me@example.com');
    expect(biometric.isRegistered('u2')).toBe(false);
    expect(biometric.isRegistered(undefined)).toBe(false);
    await expect(biometric.authenticate('u2')).rejects.toThrow('biometric.notRegistered');

    // A record copied to another user does not open either
    localStorage.setItem(PREFIX + 'u2', localStorage.getItem(PREFIX + 'u1')!);
    await expect(biometric.authenticate('u2')).rejects.toThrow();

    biometric.unregister('u2');
    expect(biometric.isRegistered('u1')).toBe(true);
    biometric.unregister('u1');
    expect(biometric.isRegistered('u1')).toBe(false);
  });

  it('deletes a legacy record on startup and advises a new passcode until it is changed', () => {
    expect(biometric.passcodeChangeAdvised()).toBe(false);
    localStorage.setItem('invisipass_biometric_v1', '{"credentialId":"x"}');
    const upgraded = new BiometricService();
    expect(localStorage.getItem('invisipass_biometric_v1')).toBeNull();
    expect(upgraded.isRegistered('u1')).toBe(false);
    expect(new BiometricService().passcodeChangeAdvised()).toBe(true);
    upgraded.clearPasscodeChangeAdvice();
    expect(upgraded.passcodeChangeAdvised()).toBe(false);
    expect(new BiometricService().passcodeChangeAdvised()).toBe(false);
  });
});
