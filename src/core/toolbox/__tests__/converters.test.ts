import { describe, expect, it } from 'vitest';
import { convertText, MAX_CONVERSION_BYTES } from '../converters';

describe('text converters', () => {
  it('distinguishes seconds from milliseconds and honors explicit time zones', () => {
    expect(convertText('seconds', '-1')).toContain('UTC：1969-12-31T23:59:59.000Z');
    expect(convertText('milliseconds', '1')).toContain('UTC：1970-01-01T00:00:00.001Z');
    expect(convertText('date', '1970-01-01T08:00:00.123+08:00')).toBe('秒：0\n毫秒：123');
    expect(convertText('date', '1970-01-01 00:00:01Z')).toBe('秒：1\n毫秒：1000');
    expect(() => convertText('date', '2025-02-29T00:00Z')).toThrow('无效');
    expect(() => convertText('milliseconds', '8640000000000001')).toThrow('有效范围');
  });

  it('URL-encodes UTF-8 components and preserves literal plus signs when decoding', () => {
    const input = '中文 空格 &+😀';
    expect(convertText('urlDecode', convertText('urlEncode', input))).toBe(input);
    expect(convertText('urlDecode', 'a+b%2Bc')).toBe('a+b+c');
    expect(() => convertText('urlDecode', 'a%E4')).toThrow('UTF-8');
  });

  it('round-trips UTF-8 Base64, accepts Base64URL, and reports malformed data', () => {
    const input = '\uFEFF你好😀\n';
    expect(convertText('base64Decode', convertText('base64Encode', input))).toBe(input);
    expect(convertText('base64Decode', '8J-YgA')).toBe('😀');
    expect(() => convertText('base64Decode', '!')).toThrow('无效的 Base64');
    expect(() => convertText('base64Decode', '/w==')).toThrow('UTF-8');
  });

  it('applies the limit to UTF-8 bytes, not just characters', () => {
    expect(convertText('urlEncode', 'x'.repeat(MAX_CONVERSION_BYTES))).toHaveLength(MAX_CONVERSION_BYTES);
    expect(() => convertText('base64Encode', '中'.repeat(Math.floor(MAX_CONVERSION_BYTES / 3) + 1))).toThrow('64 KiB');
  });
});
