import { describe, expect, it } from 'vitest';
import {
  SAMPLE_JSON,
  buildJsonPath,
  escapeJsonString,
  formatByteSize,
  formatJson,
  minifyJson,
  sortJsonKeys,
  unescapeJsonString,
  validateJson,
} from '../jsonTool';

describe('jsonTool', () => {
  it('validates JSON and computes UTF-8 byte size accurately', () => {
    const input = '{"a":1,"中文":"测试"}';
    const res = validateJson(input);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.topLevelType).toBe('object');
      expect(res.itemCount).toBe(2);
      expect(res.byteSize).toBe(new TextEncoder().encode(input).length);
      expect(res.byteSize).toBeGreaterThan(input.length);
    }

    const arrRes = validateJson('[1, 2, 3]');
    expect(arrRes.valid).toBe(true);
    if (arrRes.valid) {
      expect(arrRes.topLevelType).toBe('array');
      expect(arrRes.itemCount).toBe(3);
    }

    const nullRes = validateJson('null');
    expect(nullRes.valid).toBe(true);
    if (nullRes.valid) {
      expect(nullRes.topLevelType).toBe('null');
    }
  });

  it('extracts line and column location on JSON syntax errors', () => {
    const bad = '{\n  "a": 1,\n  "b": \n}';
    const res = validateJson(bad);
    expect(res.valid).toBe(false);
    if (!res.valid) {
      expect(res.message.length).toBeGreaterThan(0);
      expect(res.line).toBeGreaterThanOrEqual(3);
      expect(res.column).toBeGreaterThanOrEqual(1);
    }
  });

  it('formats with 2 or 4 spaces and minifies', () => {
    const src = '{"b":2,"a":[1,2]}';
    const f2 = formatJson(src, 2);
    expect(f2.ok).toBe(true);
    if (f2.ok) {
      expect(f2.output).toBe('{\n  "b": 2,\n  "a": [\n    1,\n    2\n  ]\n}');
    }

    const f4 = formatJson(src, 4);
    expect(f4.ok).toBe(true);
    if (f4.ok) {
      expect(f4.output).toBe(
        '{\n    "b": 2,\n    "a": [\n        1,\n        2\n    ]\n}',
      );
    }

    const min = minifyJson('{\n  "a": [1, 2]\n}');
    expect(min.ok).toBe(true);
    if (min.ok) {
      expect(min.output).toBe('{"a":[1,2]}');
    }
  });

  it('recursively sorts object keys while preserving array order', () => {
    const src = '{"z":1,"a":{"d":4,"b":2},"arr":[{"y":1,"x":2},{"b":3,"a":4}]}';
    const res = sortJsonKeys(src, 2);
    expect(res.ok).toBe(true);
    if (res.ok) {
      const parsed = JSON.parse(res.output);
      expect(Object.keys(parsed)).toEqual(['a', 'arr', 'z']);
      expect(Object.keys(parsed.a)).toEqual(['b', 'd']);
      expect(Object.keys(parsed.arr[0])).toEqual(['x', 'y']);
      expect(Object.keys(parsed.arr[1])).toEqual(['a', 'b']);
      expect(parsed.arr[0].x).toBe(2);
    }
  });

  it('escapes and unescapes JSON strings cleanly', () => {
    const raw = '{"a":"hello\\nworld"}';
    const escaped = escapeJsonString(raw);
    expect(escaped).toBe('{\\"a\\":\\"hello\\\\nworld\\"}');

    const unescapedUnquoted = unescapeJsonString('{\\"a\\":1,\\"b\\":\\"hi\\"}');
    expect(unescapedUnquoted.ok).toBe(true);
    if (unescapedUnquoted.ok) {
      expect(unescapedUnquoted.output).toBe('{"a":1,"b":"hi"}');
      expect(unescapedUnquoted.isJson).toBe(true);
    }

    const unescapedQuoted = unescapeJsonString('"{\\"k\\":\\"v\\"}"');
    expect(unescapedQuoted.ok).toBe(true);
    if (unescapedQuoted.ok) {
      expect(unescapedQuoted.output).toBe('{"k":"v"}');
      expect(unescapedQuoted.isJson).toBe(true);
    }

    const badEscape = unescapeJsonString('"unterminated');
    expect(badEscape.ok).toBe(false);
  });

  it('builds valid JSONPath strings including special keys', () => {
    expect(buildJsonPath([])).toBe('$');
    expect(
      buildJsonPath(['data', 'items', 0, 'user.name', 'first name', "o'brien"]),
    ).toBe("$.data.items[0]['user.name']['first name']['o\\'brien']");
  });

  it('formats byte sizes and provides valid SAMPLE_JSON', () => {
    expect(formatByteSize(0)).toBe('0 B');
    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(1536)).toBe('1.50 KB');
    expect(formatByteSize(1048576)).toBe('1.00 MB');
    expect(validateJson(SAMPLE_JSON).valid).toBe(true);
  });
});
