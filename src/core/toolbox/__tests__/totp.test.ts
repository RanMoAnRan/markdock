import { describe, expect, it } from 'vitest';
import {
  decodeBase32,
  formatTotpCode,
  generateTotp,
  getTotpCounter,
  getTotpRemainingSeconds,
  mergeImportedTotpAccounts,
  normalizeBase32Secret,
  parseOtpAuthUri,
  parseTotpInput,
} from '../totp';
import type { TotpAccount } from '../../../types/toolbox';

function asciiToBase32(str: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bytes = new TextEncoder().encode(str);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += alphabet[(value << (5 - bits)) & 31];
  }
  return out;
}

describe('totp core', () => {
  it('decodes Base32 secrets with spaces, hyphens, lowercase, and no padding', () => {
    const expected = new Uint8Array([
      0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x21, 0xde, 0xad, 0xbe, 0xef,
    ]);
    const a = decodeBase32('JBSWY3DPEHPK3PXP');
    const b = decodeBase32('jbsw-y3dp ehpk 3pxp===');
    expect(a).toEqual(b);
    expect(a).toEqual(expected);
    expect(normalizeBase32Secret(' jbsw-y3dp ')).toBe('JBSWY3DP');
  });

  it('rejects empty or invalid Base32 strings with descriptive errors', () => {
    expect(() => decodeBase32('')).toThrow();
    expect(() => decodeBase32('   ')).toThrow();
    expect(() => decodeBase32('INVALID0189')).toThrow();
  });

  it('matches RFC 6238 official test vectors for SHA-1, SHA-256, and SHA-512', async () => {
    const secretSha1 = asciiToBase32('12345678901234567890');
    const secretSha256 = asciiToBase32('12345678901234567890123456789012');
    const secretSha512 = asciiToBase32(
      '1234567890123456789012345678901234567890123456789012345678901234',
    );

    expect(
      (
        await generateTotp({
          secret: secretSha1,
          digits: 8,
          period: 30,
          algorithm: 'SHA-1',
          timestampMs: 59_000,
        })
      ).code,
    ).toBe('94287082');

    expect(
      (
        await generateTotp({
          secret: secretSha1,
          digits: 8,
          period: 30,
          algorithm: 'SHA-1',
          timestampMs: 1_111_111_109_000,
        })
      ).code,
    ).toBe('07081804');

    expect(
      (
        await generateTotp({
          secret: secretSha1,
          digits: 8,
          period: 30,
          algorithm: 'SHA-1',
          timestampMs: 1_234_567_890_000,
        })
      ).code,
    ).toBe('89005924');

    expect(
      (
        await generateTotp({
          secret: secretSha256,
          digits: 8,
          period: 30,
          algorithm: 'SHA-256',
          timestampMs: 59_000,
        })
      ).code,
    ).toBe('46119246');

    expect(
      (
        await generateTotp({
          secret: secretSha256,
          digits: 8,
          period: 30,
          algorithm: 'SHA-256',
          timestampMs: 1_111_111_109_000,
        })
      ).code,
    ).toBe('68084774');

    expect(
      (
        await generateTotp({
          secret: secretSha512,
          digits: 8,
          period: 30,
          algorithm: 'SHA-512',
          timestampMs: 59_000,
        })
      ).code,
    ).toBe('90693936');

    expect(
      (
        await generateTotp({
          secret: secretSha512,
          digits: 8,
          period: 30,
          algorithm: 'SHA-512',
          timestampMs: 1_234_567_890_000,
        })
      ).code,
    ).toBe('93441116');
  });

  it('parses standard otpauth://totp URIs and rejects hotp or invalid URIs', () => {
    const uri =
      'otpauth://totp/GitHub:alice%40example.com?secret=jbswy3dpehpk3pxp&issuer=GitHub&algorithm=SHA256&digits=6&period=30';
    const parsed = parseOtpAuthUri(uri);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data).toEqual({
        issuer: 'GitHub',
        account: 'alice@example.com',
        secret: 'JBSWY3DPEHPK3PXP',
        algorithm: 'SHA-256',
        digits: 6,
        period: 30,
        source: 'uri',
      });
    }

    const hotp = parseOtpAuthUri('otpauth://hotp/Test?secret=JBSWY3DPEHPK3PXP&counter=1');
    expect(hotp.ok).toBe(false);

    const noSecret = parseOtpAuthUri('otpauth://totp/Test?issuer=Demo');
    expect(noSecret.ok).toBe(false);

    // Malformed percent-encoding in label must never throw URIError
    expect(() =>
      parseOtpAuthUri('otpauth://totp/Acme:100%off?secret=JBSWY3DPEHPK3PXP'),
    ).not.toThrow();
    const percentRes = parseOtpAuthUri(
      'otpauth://totp/Acme:100%off?secret=JBSWY3DPEHPK3PXP',
    );
    expect(percentRes.ok).toBe(true);
    if (percentRes.ok) {
      expect(percentRes.data.issuer).toBe('Acme');
      expect(percentRes.data.account).toBe('100%off');
    }
  });

  it('auto-detects raw Base32 secret vs otpauth URI', () => {
    const raw = parseTotpInput('JBSWY3DP EHPK3PXP');
    expect(raw.ok).toBe(true);
    if (raw.ok) {
      expect(raw.data.source).toBe('secret');
      expect(raw.data.secret).toBe('JBSWY3DPEHPK3PXP');
      expect(raw.data.digits).toBe(6);
      expect(raw.data.period).toBe(30);
    }

    const fromUri = parseTotpInput(
      'otpauth://totp/Cloudflare:ops@acme.io?secret=JBSWY3DPEHPK3PXP',
    );
    expect(fromUri.ok).toBe(true);
    if (fromUri.ok) {
      expect(fromUri.data.source).toBe('uri');
      expect(fromUri.data.issuer).toBe('Cloudflare');
      expect(fromUri.data.account).toBe('ops@acme.io');
    }
  });

  it('formats codes, calculates remaining seconds, and computes time-step counter', () => {
    expect(formatTotpCode('482910')).toBe('482 910');
    expect(formatTotpCode('12345678')).toBe('1234 5678');
    expect(getTotpRemainingSeconds(30, 0)).toBe(30);
    expect(getTotpRemainingSeconds(30, 29_000)).toBe(1);
    expect(getTotpRemainingSeconds(30, 30_000)).toBe(30);
    expect(getTotpCounter(30, 0)).toBe(0);
    expect(getTotpCounter(30, 29_999)).toBe(0);
    expect(getTotpCounter(30, 30_000)).toBe(1);
    expect(getTotpCounter(15, 45_000)).toBe(3);
  });

  it('merges imported JSON accounts while deduplicating by normalized secret', () => {
    const existing: TotpAccount[] = [
      {
        id: '1',
        issuer: 'GitHub',
        account: 'alice',
        secret: 'JBSWY3DPEHPK3PXP',
        digits: 6,
        period: 30,
        algorithm: 'SHA-1',
        createdAt: 1000,
      },
    ];

    const payload = JSON.stringify([
      {
        issuer: 'GitHub Dup',
        account: 'alice',
        secret: 'jbsw-y3dp ehpk 3pxp',
      },
      {
        issuer: 'AWS',
        account: 'root',
        secret: 'GEZDGNBVGY3TQOJQ',
        note: '生产环境主账号',
        digits: 6,
        period: 30,
        algorithm: 'SHA-256',
      },
      { issuer: 'Broken', secret: '0189INVALID' },
    ]);

    const res = mergeImportedTotpAccounts(existing, payload);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.addedCount).toBe(1);
      expect(res.skippedCount).toBe(2);
      expect(res.accounts).toHaveLength(2);
      expect(res.accounts[1].issuer).toBe('AWS');
      expect(res.accounts[1].note).toBe('生产环境主账号');
      expect(res.accounts[1].algorithm).toBe('SHA-256');
    }
  });
});
