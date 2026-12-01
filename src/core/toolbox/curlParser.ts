import type { ApiRequestDraft, HttpMethod, KeyValueRow } from '../../types/toolbox';
import {
  HTTP_METHODS,
  createEmptyApiDraft,
  createRowId,
  encodeBasicAuth,
  isForbiddenHeaderName,
  normalizeRequestUrl,
  syncParamsToUrl,
  syncUrlToParams,
} from './apiClient';

export interface ParsedCurlResult {
  ok: true;
  draft: ApiRequestDraft;
  notices: string[];
}

export type ParseCurlOutcome =
  | ParsedCurlResult
  | { ok: false; error: string };

function decodeAnsiCEscape(source: string, startIdx: number): {
  char: string;
  nextIdx: number;
} {
  const ch = source[startIdx];
  switch (ch) {
    case 'n':
      return { char: '\n', nextIdx: startIdx + 1 };
    case 'r':
      return { char: '\r', nextIdx: startIdx + 1 };
    case 't':
      return { char: '\t', nextIdx: startIdx + 1 };
    case '\\':
      return { char: '\\', nextIdx: startIdx + 1 };
    case "'":
      return { char: "'", nextIdx: startIdx + 1 };
    case '"':
      return { char: '"', nextIdx: startIdx + 1 };
    case 'u': {
      const hex = source.slice(startIdx + 1, startIdx + 5);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        return {
          char: String.fromCharCode(parseInt(hex, 16)),
          nextIdx: startIdx + 5,
        };
      }
      return { char: '\\u', nextIdx: startIdx + 1 };
    }
    case 'x': {
      const hex = source.slice(startIdx + 1, startIdx + 3);
      if (/^[0-9a-fA-F]{2}$/.test(hex)) {
        return {
          char: String.fromCharCode(parseInt(hex, 16)),
          nextIdx: startIdx + 3,
        };
      }
      return { char: '\\x', nextIdx: startIdx + 1 };
    }
    default:
      return { char: ch ?? '', nextIdx: startIdx + 1 };
  }
}

export function tokenizeShellCommand(input: string): string[] {
  const normalized = input.replace(/\\\r?\n/g, ' ');
  const tokens: string[] = [];
  let current = '';
  let hasToken = false;
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];

    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = '';
        hasToken = false;
      }
      i += 1;
      continue;
    }

    // ANSI-C quoting: $'...'
    if (ch === '$' && normalized[i + 1] === "'") {
      hasToken = true;
      i += 2;
      while (i < normalized.length && normalized[i] !== "'") {
        if (normalized[i] === '\\' && i + 1 < normalized.length) {
          const decoded = decodeAnsiCEscape(normalized, i + 1);
          current += decoded.char;
          i = decoded.nextIdx;
        } else {
          current += normalized[i];
          i += 1;
        }
      }
      i += 1; // skip closing '
      continue;
    }

    // Single quotes: '...'
    if (ch === "'") {
      hasToken = true;
      i += 1;
      while (i < normalized.length && normalized[i] !== "'") {
        current += normalized[i];
        i += 1;
      }
      i += 1; // skip closing '
      continue;
    }

    // Double quotes: "..."
    if (ch === '"') {
      hasToken = true;
      i += 1;
      while (i < normalized.length && normalized[i] !== '"') {
        if (normalized[i] === '\\' && i + 1 < normalized.length) {
          const next = normalized[i + 1];
          if (next === '"' || next === '\\' || next === '$' || next === '`') {
            current += next;
            i += 2;
            continue;
          }
        }
        current += normalized[i];
        i += 1;
      }
      i += 1; // skip closing "
      continue;
    }

    // Unquoted backslash escape
    if (ch === '\\' && i + 1 < normalized.length) {
      hasToken = true;
      current += normalized[i + 1];
      i += 2;
      continue;
    }

    hasToken = true;
    current += ch;
    i += 1;
  }

  if (hasToken) {
    tokens.push(current);
  }

  return tokens;
}

function isHttpMethod(val: string): val is HttpMethod {
  return (HTTP_METHODS as string[]).includes(val);
}

function safeDecodeFormPart(raw: string): string {
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' '));
  } catch {
    return raw.replace(/\+/g, ' ');
  }
}

function parseFormEncodedPairs(data: string): KeyValueRow[] {
  const rows: KeyValueRow[] = [];
  for (const part of data.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    const key =
      eqIdx === -1
        ? safeDecodeFormPart(part)
        : safeDecodeFormPart(part.slice(0, eqIdx));
    const value = eqIdx === -1 ? '' : safeDecodeFormPart(part.slice(eqIdx + 1));
    rows.push({ id: createRowId(), key, value, enabled: true });
  }
  return rows;
}

export function parseCurlCommand(input: string): ParseCurlOutcome {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: '请粘贴 cURL 命令' };
  }

  const tokens = tokenizeShellCommand(trimmed);
  if (tokens.length === 0 || tokens[0].toLowerCase() !== 'curl') {
    return { ok: false, error: '命令需以 curl 开头（例如从 DevTools 复制为 cURL）' };
  }

  const draft = createEmptyApiDraft();
  const notices: string[] = [];
  let explicitMethod: HttpMethod | null = null;
  let forceGet = false;
  let cookieDetected = false;
  const dataParts: string[] = [];
  let binaryFileRef: string | null = null;
  const formParts: Array<{ key: string; value: string; fieldType: 'text' | 'file' }> = [];
  let isUrlEncodedFlag = false;
  let contentTypeHeader = '';

  const pushHeader = (rawHeader: string) => {
    const colonIdx = rawHeader.indexOf(':');
    if (colonIdx === -1) return;
    const key = rawHeader.slice(0, colonIdx).trim();
    const value = rawHeader.slice(colonIdx + 1).trim();
    if (!key) return;
    const lower = key.toLowerCase();

    if (lower === 'cookie') {
      cookieDetected = true;
      return;
    }
    if (lower === 'content-type') {
      contentTypeHeader = value;
    }
    if (lower === 'authorization') {
      const bearerMatch = value.match(/^Bearer\s+(.+)$/i);
      if (bearerMatch) {
        draft.auth = { type: 'bearer', token: bearerMatch[1].trim() };
        return;
      }
      const basicMatch = value.match(/^Basic\s+(.+)$/i);
      if (basicMatch) {
        try {
          const binary = atob(basicMatch[1].trim());
          const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
          const decoded = new TextDecoder().decode(bytes);
          const sep = decoded.indexOf(':');
          if (sep !== -1) {
            draft.auth = {
              type: 'basic',
              username: decoded.slice(0, sep),
              password: decoded.slice(sep + 1),
            };
            return;
          }
        } catch {
          // Fall through to keep raw header
        }
      }
    }

    draft.headers.push({
      id: createRowId(),
      key,
      value,
      enabled: !isForbiddenHeaderName(key),
    });
  };

  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i];
    const next = () => {
      i += 1;
      return tokens[i] ?? '';
    };

    if (token === '-X' || token === '--request') {
      const m = next().toUpperCase();
      if (isHttpMethod(m)) explicitMethod = m;
    } else if (token.startsWith('-X') && token.length > 2) {
      const m = token.slice(2).toUpperCase();
      if (isHttpMethod(m)) explicitMethod = m;
    } else if (token === '-H' || token === '--header') {
      pushHeader(next());
    } else if (
      token === '-d' ||
      token === '--data' ||
      token === '--data-raw' ||
      token === '--data-binary' ||
      token === '--data-ascii'
    ) {
      const val = next();
      if (token === '--data-binary' && val.startsWith('@') && val.length > 1) {
        binaryFileRef = val.slice(1);
      } else {
        dataParts.push(val);
      }
    } else if (token === '--data-urlencode') {
      isUrlEncodedFlag = true;
      dataParts.push(next());
    } else if (token === '-F' || token === '--form') {
      const pair = next();
      const eqIdx = pair.indexOf('=');
      if (eqIdx !== -1) {
        const key = pair.slice(0, eqIdx);
        const rawVal = pair.slice(eqIdx + 1);
        if (rawVal.startsWith('@') && rawVal.length > 1) {
          formParts.push({
            key,
            value: rawVal.slice(1),
            fieldType: 'file',
          });
        } else {
          formParts.push({
            key,
            value: rawVal,
            fieldType: 'text',
          });
        }
      }
    } else if (token === '-u' || token === '--user') {
      const cred = next();
      const sep = cred.indexOf(':');
      draft.auth = {
        type: 'basic',
        username: sep === -1 ? cred : cred.slice(0, sep),
        password: sep === -1 ? '' : cred.slice(sep + 1),
      };
    } else if (token === '-b' || token === '--cookie') {
      void next();
      cookieDetected = true;
    } else if (token === '-A' || token === '--user-agent') {
      pushHeader(`User-Agent: ${next()}`);
    } else if (token === '-G' || token === '--get') {
      forceGet = true;
    } else if (token === '-I' || token === '--head') {
      explicitMethod = 'HEAD';
    } else if (token === '--url') {
      draft.url = next();
    } else if (
      token === '-e' ||
      token === '--referer' ||
      token === '-o' ||
      token === '--output' ||
      token === '--max-time' ||
      token === '-m' ||
      token === '--connect-timeout'
    ) {
      void next(); // Skip unsupported option value
    } else if (token.startsWith('-')) {
      // Skip boolean flags such as --compressed, -L, -s, -k, -v, -i
      continue;
    } else if (!draft.url) {
      draft.url = token;
    }
  }

  if (!draft.url) {
    return { ok: false, error: '未在 cURL 命令中找到有效的请求 URL' };
  }

  if (cookieDetected) {
    draft.includeCredentials = true;
    notices.push(
      '检测到 cURL 包含 Cookie，已自动开启「携带浏览器 Cookie」（浏览器 Fetch 限制直接伪造 Cookie 头，将复用当前域名的浏览器登录态）',
    );
  }

  draft.params = syncUrlToParams(draft.url);

  if (forceGet) {
    draft.method = 'GET';
    if (dataParts.length > 0) {
      const extraRows = parseFormEncodedPairs(dataParts.join('&'));
      draft.params = [...draft.params, ...extraRows];
      draft.url = syncParamsToUrl(draft.url, draft.params);
    }
    draft.bodyType = 'none';
  } else if (formParts.length > 0) {
    draft.method = explicitMethod ?? 'POST';
    draft.bodyType = 'formdata';
    draft.bodyForm = formParts.map((p) => ({
      id: createRowId(),
      key: p.key,
      value: p.value,
      enabled: true,
      fieldType: p.fieldType,
    }));
    if (formParts.some((p) => p.fieldType === 'file')) {
      notices.push('检测到 form-data 文件上传字段，请在 Body 表格中重新选择对应的本地文件');
    }
  } else if (binaryFileRef) {
    draft.method = explicitMethod ?? 'POST';
    draft.bodyType = 'binary';
    draft.binaryFileName = binaryFileRef;
    if (contentTypeHeader) {
      draft.binaryContentType = contentTypeHeader;
    }
    notices.push(`检测到二进制文件上传（${binaryFileRef}），请在 Body → binary 中重新选择本地文件`);
  } else if (dataParts.length > 0) {
    draft.method = explicitMethod ?? 'POST';
    const joined = dataParts.join('&');
    const lowerCt = contentTypeHeader.toLowerCase();

    if (
      isUrlEncodedFlag ||
      lowerCt.includes('application/x-www-form-urlencoded')
    ) {
      draft.bodyType = 'urlencoded';
      draft.bodyForm = parseFormEncodedPairs(joined);
    } else {
      let looksLikeJson = lowerCt.includes('json');
      if (!looksLikeJson) {
        try {
          const parsed = JSON.parse(joined);
          looksLikeJson = parsed !== null && typeof parsed === 'object';
        } catch {
          looksLikeJson = false;
        }
      }
      if (looksLikeJson) {
        draft.bodyType = 'json';
        draft.bodyText = joined;
      } else {
        draft.bodyType = 'raw';
        draft.bodyText = joined;
        draft.rawContentType = contentTypeHeader || 'text/plain';
      }
    }
  } else {
    draft.method = explicitMethod ?? 'GET';
  }

  return { ok: true, draft, notices };
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function generateCurlCommand(draft: ApiRequestDraft): string {
  const urlHasPlaceholder = /^\s*{{/.test(draft.url);
  const url = (urlHasPlaceholder ? draft.url.trim() : normalizeRequestUrl(draft.url)) || 'https://example.com';
  const lines: string[] = [
    `curl --request ${draft.method}`,
    ...(/{{[^{}]+}}/.test(url) ? ['--globoff'] : []),
    `--url ${shellQuote(url)}`,
  ];

  const hasAuthHeader = draft.headers.some(
    (h) => h.enabled && h.key.trim().toLowerCase() === 'authorization',
  );
  const hasContentTypeHeader = draft.headers.some(
    (h) => h.enabled && h.key.trim().toLowerCase() === 'content-type',
  );

  for (const h of draft.headers) {
    if (!h.enabled || !h.key.trim()) continue;
    lines.push(`--header ${shellQuote(`${h.key.trim()}: ${h.value}`)}`);
  }

  if (!hasAuthHeader) {
    if (draft.auth.type === 'bearer' && draft.auth.token.trim()) {
      lines.push(
        `--header ${shellQuote(`Authorization: Bearer ${draft.auth.token.trim()}`)}`,
      );
    } else if (
      draft.auth.type === 'basic' &&
      (draft.auth.username || draft.auth.password)
    ) {
      const { username, password } = draft.auth;
      lines.push(username.includes('{{') || password.includes('{{')
        ? `--user ${shellQuote(`${username}:${password}`)}`
        : `--header ${shellQuote(`Authorization: Basic ${encodeBasicAuth(username, password)}`)}`);
    }
  }

  if (draft.method !== 'GET' && draft.method !== 'HEAD') {
    if (draft.bodyType === 'json') {
      if (!hasContentTypeHeader) {
        lines.push(`--header ${shellQuote('Content-Type: application/json')}`);
      }
      lines.push(`--data ${shellQuote(draft.bodyText)}`);
    } else if (draft.bodyType === 'urlencoded') {
      if (!hasContentTypeHeader) {
        lines.push(
          `--header ${shellQuote('Content-Type: application/x-www-form-urlencoded')}`,
        );
      }
      for (const row of draft.bodyForm) {
        if (row.enabled && row.key.trim()) {
          lines.push(
            `--data-urlencode ${shellQuote(`${row.key.trim()}=${row.value}`)}`,
          );
        }
      }
    } else if (draft.bodyType === 'formdata') {
      for (const row of draft.bodyForm) {
        if (row.enabled && row.key.trim()) {
          if (row.fieldType === 'file') {
            const fileName = row.value.trim() || 'file.bin';
            lines.push(`--form ${shellQuote(`${row.key.trim()}=@${fileName}`)}`);
          } else {
            lines.push(`--form ${shellQuote(`${row.key.trim()}=${row.value}`)}`);
          }
        }
      }
    } else if (draft.bodyType === 'binary') {
      if (!hasContentTypeHeader && draft.binaryContentType) {
        lines.push(
          `--header ${shellQuote(`Content-Type: ${draft.binaryContentType}`)}`,
        );
      }
      const fileName = draft.binaryFileName?.trim() || 'file.bin';
      lines.push(`--data-binary ${shellQuote(`@${fileName}`)}`);
    } else if (draft.bodyType === 'raw') {
      if (!hasContentTypeHeader && draft.rawContentType) {
        lines.push(
          `--header ${shellQuote(`Content-Type: ${draft.rawContentType}`)}`,
        );
      }
      lines.push(`--data ${shellQuote(draft.bodyText)}`);
    }
  }

  return lines.join(' \\\n  ');
}
