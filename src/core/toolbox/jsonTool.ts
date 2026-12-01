export interface JsonValidationSuccess {
  valid: true;
  value: unknown;
  topLevelType: 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';
  itemCount: number;
  byteSize: number;
}

export interface JsonValidationError {
  valid: false;
  message: string;
  line?: number;
  column?: number;
  position?: number;
}

export type JsonValidationResult = JsonValidationSuccess | JsonValidationError;

export const SAMPLE_JSON = JSON.stringify(
  {
    service: 'markdock-toolbox',
    version: '1.2.0',
    localOnly: true,
    features: ['json-formatter', '2fa-totp', 'apipost'],
    metrics: {
      latencyMs: 18,
      successRate: 0.998,
      notes: '纯本地运行，零数据上传',
    },
    optional: null,
  },
  null,
  2,
);

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function positionToLineColumn(
  text: string,
  position: number,
): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(position, text.length));
  let line = 1;
  let column = 1;
  for (let i = 0; i < clamped; i += 1) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
  }
  return { line, column };
}

function findJsonErrorPosition(input: string): number {
  let i = 0;
  const n = input.length;

  const skipWs = () => {
    while (i < n && (input[i] === ' ' || input[i] === '\t' || input[i] === '\n' || input[i] === '\r')) {
      i += 1;
    }
  };

  const parseString = (): boolean => {
    if (input[i] !== '"') return false;
    i += 1;
    while (i < n) {
      const ch = input[i];
      if (ch === '"') {
        i += 1;
        return true;
      }
      if (ch === '\\') {
        i += 1;
        if (i >= n) return false;
        const esc = input[i];
        if (esc === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(input.slice(i + 1, i + 5))) return false;
          i += 5;
        } else if ('"\\/bfnrt'.includes(esc)) {
          i += 1;
        } else {
          return false;
        }
      } else if (ch.charCodeAt(0) < 0x20) {
        return false;
      } else {
        i += 1;
      }
    }
    return false;
  };

  const parseValue = (): boolean => {
    skipWs();
    if (i >= n) return false;
    const ch = input[i];
    if (ch === '{') {
      i += 1;
      skipWs();
      if (input[i] === '}') {
        i += 1;
        return true;
      }
      while (i < n) {
        skipWs();
        if (!parseString()) return false;
        skipWs();
        if (input[i] !== ':') return false;
        i += 1;
        if (!parseValue()) return false;
        skipWs();
        if (input[i] === ',') {
          i += 1;
          continue;
        }
        if (input[i] === '}') {
          i += 1;
          return true;
        }
        return false;
      }
      return false;
    }
    if (ch === '[') {
      i += 1;
      skipWs();
      if (input[i] === ']') {
        i += 1;
        return true;
      }
      while (i < n) {
        if (!parseValue()) return false;
        skipWs();
        if (input[i] === ',') {
          i += 1;
          continue;
        }
        if (input[i] === ']') {
          i += 1;
          return true;
        }
        return false;
      }
      return false;
    }
    if (ch === '"') return parseString();
    if (input.startsWith('true', i)) {
      i += 4;
      return true;
    }
    if (input.startsWith('false', i)) {
      i += 5;
      return true;
    }
    if (input.startsWith('null', i)) {
      i += 4;
      return true;
    }
    const numMatch = input.slice(i).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);
    if (numMatch) {
      i += numMatch[0].length;
      return true;
    }
    return false;
  };

  if (!parseValue()) return i;
  skipWs();
  return i;
}

function extractSyntaxErrorLocation(
  input: string,
  message: string,
): { line?: number; column?: number; position?: number } {
  const lineColMatch = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  const posMatch = message.match(/position\s+(\d+)/i);
  const position = posMatch ? Number(posMatch[1]) : undefined;

  if (lineColMatch) {
    return {
      line: Number(lineColMatch[1]),
      column: Number(lineColMatch[2]),
      position,
    };
  }

  if (position !== undefined && Number.isFinite(position)) {
    const { line, column } = positionToLineColumn(input, position);
    return { line, column, position };
  }

  const scannedPos = findJsonErrorPosition(input);
  const { line, column } = positionToLineColumn(input, scannedPos);
  return { line, column, position: scannedPos };
}

function getTopLevelType(
  value: unknown,
): JsonValidationSuccess['topLevelType'] {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  const t = typeof value;
  if (t === 'object') return 'object';
  if (t === 'string') return 'string';
  if (t === 'number') return 'number';
  return 'boolean';
}

function getItemCount(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  if (value !== null && typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>).length;
  }
  return 1;
}

export function validateJson(input: string): JsonValidationResult {
  if (!input.trim()) {
    return {
      valid: false,
      message: '请输入 JSON 内容',
    };
  }

  try {
    const value = JSON.parse(input);
    return {
      valid: true,
      value,
      topLevelType: getTopLevelType(value),
      itemCount: getItemCount(value),
      byteSize: utf8ByteLength(input),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'JSON 语法错误';
    const loc = extractSyntaxErrorLocation(input, message);
    return {
      valid: false,
      message,
      ...loc,
    };
  }
}

export function formatJson(
  input: string,
  indent: 2 | 4 = 2,
): { ok: true; output: string } | { ok: false; error: JsonValidationError } {
  const res = validateJson(input);
  if (!res.valid) return { ok: false, error: res };
  return { ok: true, output: JSON.stringify(res.value, null, indent) };
}

export function minifyJson(
  input: string,
): { ok: true; output: string } | { ok: false; error: JsonValidationError } {
  const res = validateJson(input);
  if (!res.valid) return { ok: false, error: res };
  return { ok: true, output: JSON.stringify(res.value) };
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort((a, b) => a.localeCompare(b))) {
      sorted[key] = sortKeysDeep(record[key]);
    }
    return sorted;
  }
  return value;
}

export function sortJsonKeys(
  input: string,
  indent: 2 | 4 = 2,
): { ok: true; output: string } | { ok: false; error: JsonValidationError } {
  const res = validateJson(input);
  if (!res.valid) return { ok: false, error: res };
  const sorted = sortKeysDeep(res.value);
  return { ok: true, output: JSON.stringify(sorted, null, indent) };
}

export function escapeJsonString(input: string): string {
  return JSON.stringify(input).slice(1, -1);
}

export function unescapeJsonString(
  input: string,
): { ok: true; output: string; isJson: boolean } | { ok: false; error: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: '请输入需要去转义的文本' };
  }

  try {
    let output: string;
    if (trimmed.startsWith('"')) {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed !== 'string') {
        return { ok: false, error: '内容不是转义后的字符串' };
      }
      output = parsed;
    } else {
      // Escape raw unescaped double quotes and literal control chars before JSON.parse
      let safe = '';
      for (let i = 0; i < trimmed.length; i += 1) {
        const ch = trimmed[i];
        if (ch === '\\') {
          if (i + 1 >= trimmed.length) {
            return { ok: false, error: '末尾存在不完整的转义反斜杠' };
          }
          safe += ch + trimmed[i + 1];
          i += 1;
        } else if (ch === '"') {
          safe += '\\"';
        } else if (ch === '\n') {
          safe += '\\n';
        } else if (ch === '\r') {
          safe += '\\r';
        } else if (ch === '\t') {
          safe += '\\t';
        } else {
          safe += ch;
        }
      }
      output = JSON.parse(`"${safe}"`) as string;
    }

    let isJson = false;
    try {
      JSON.parse(output);
      isJson = true;
    } catch {
      isJson = false;
    }

    return { ok: true, output, isJson };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `去转义失败：${err.message}` : '去转义失败',
    };
  }
}

export function buildJsonPath(segments: Array<string | number>): string {
  let path = '$';
  for (const seg of segments) {
    if (typeof seg === 'number') {
      path += `[${seg}]`;
    } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(seg)) {
      path += `.${seg}`;
    } else {
      const escaped = seg.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      path += `['${escaped}']`;
    }
  }
  return path;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
