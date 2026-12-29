import { afterEach, describe, expect, it, vi } from 'vitest';
import { TotpService } from './totp.service';

describe('TotpService', () => {
  const totp = new TotpService();
  const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"

  afterEach(() => vi.useRealTimers());

  // RFC 6238 appendix B, SHA-1, last six digits
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1234567890, '005924'],
    [20000000000, '353130'],
  ])('matches the RFC 6238 code at %i seconds', async (seconds, code) => {
    vi.useFakeTimers({ now: seconds * 1000, toFake: ['Date'] });
    expect(await totp.generate(RFC_SECRET)).toBe(code);
  });

  it('accepts a standard otpauth QR code', () => {
    const uri = `otpauth://totp/GitHub:me%40example.com?secret=${RFC_SECRET.toLowerCase()}&issuer=GitHub`;
    expect(totp.parseOtpauthUri(uri)).toEqual({
      secret: RFC_SECRET, issuer: 'GitHub', account: 'me@example.com', supported: true,
    });
    expect(totp.parseOtpauthUri(`${uri}&algorithm=sha1&digits=6&period=30`)?.supported).toBe(true);
  });

  it.each(['algorithm=SHA256', 'digits=8', 'period=60'])('flags %s, whose codes would be wrong', (param) => {
    expect(totp.parseOtpauthUri(`otpauth://totp/x?secret=${RFC_SECRET}&${param}`)?.supported).toBe(false);
  });

  it('rejects anything that is not a TOTP code', () => {
    expect(totp.parseOtpauthUri('https://example.com')).toBeNull();
    expect(totp.parseOtpauthUri(`otpauth://hotp/x?secret=${RFC_SECRET}&counter=1`)).toBeNull();
    expect(totp.parseOtpauthUri('otpauth://totp/x')).toBeNull();
  });
});
