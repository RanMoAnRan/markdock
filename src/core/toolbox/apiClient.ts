import type {
  ApiRequestDraft,
  ApiRuntimeFiles,
  HttpMethod,
  KeyValueRow,
} from '../../types/toolbox';

export interface ApiResponseData {
  status: number;
  statusText: string;
  ok: boolean;
  durationMs: number;
  sizeBytes: number;
  headers: Array<{ key: string; value: string }>;
  contentType: string;
  bodyText: string;
  prettyJson: string | null;
  isBinary: boolean;
  binaryBlob?: Blob;
}

export type ApiExecutionResult =
  | { ok: true; response: ApiResponseData; warnings: string[] }
  | {
      ok: false;
      error: string;
      aborted: boolean;
      timedOut: boolean;
      durationMs: number;
    };

export const HTTP_METHODS: HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
];

export const COMMON_HEADERS = [
  'Accept',
  'Authorization',
  'Cache-Control',
  'Content-Type',
  'User-Agent',
  'X-Requested-With',
  'X-API-Key',
  'X-Trace-Id',
];

const FORBIDDEN_HEADER_NAMES = new Set([
  'accept-charset',
  'accept-encoding',
  'access-control-request-headers',
  'access-control-request-method',
  'connection',
  'content-length',
  'cookie',
  'cookie2',
  'date',
  'dnt',
  'expect',
  'host',
  'keep-alive',
  'origin',
  'referer',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'via',
]);

let rowSeq = 1;

export function createRowId(): string {
  rowSeq += 1;
  return `row-${Date.now().toString(36)}-${rowSeq}`;
}

export function createEmptyApiDraft(): ApiRequestDraft {
  return {
    method: 'GET',
    url: '',
    params: [],
    headers: [],
    auth: { type: 'none' },
    bodyType: 'none',
    bodyText: '',
    bodyForm: [],
    rawContentType: 'text/plain',
    includeCredentials: false,
  };
}

export function normalizeRequestUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }
  if (
    /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/|\?|#|$)/i.test(
      trimmed,
    )
  ) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}

function splitUrlParts(url: string): {
  base: string;
  query: string;
  hash: string;
} {
  const hashIdx = url.indexOf('#');
  const withoutHash = hashIdx === -1 ? url : url.slice(0, hashIdx);
  const hash = hashIdx === -1 ? '' : url.slice(hashIdx);
  const queryIdx = withoutHash.indexOf('?');
  if (queryIdx === -1) {
    return { base: withoutHash, query: '', hash };
  }
  return {
    base: withoutHash.slice(0, queryIdx),
    query: withoutHash.slice(queryIdx + 1),
    hash,
  };
}

function safeDecodeQueryComponent(part: string): string {
  try {
    return decodeURIComponent(part.replace(/\+/g, ' '));
  } catch {
    return part;
  }
}

export function syncUrlToParams(
  url: string,
  existingParams: KeyValueRow[] = [],
): KeyValueRow[] {
  const { query } = splitUrlParts(url);
  const disabledRows = existingParams.filter((r) => !r.enabled);
  const enabledExisting = existingParams.filter((r) => r.enabled);

  if (!query) {
    return disabledRows;
  }

  const parsedEnabled: KeyValueRow[] = [];
  const pairs = query.split('&').filter((segment) => segment.length > 0);
  pairs.forEach((segment, idx) => {
    const eqIdx = segment.indexOf('=');
    const key =
      eqIdx === -1
        ? safeDecodeQueryComponent(segment)
        : safeDecodeQueryComponent(segment.slice(0, eqIdx));
    const value =
      eqIdx === -1 ? '' : safeDecodeQueryComponent(segment.slice(eqIdx + 1));
    const reusedId = enabledExisting[idx]?.id ?? createRowId();
    parsedEnabled.push({
      id: reusedId,
      key,
      value,
      enabled: true,
    });
  });

  return [...parsedEnabled, ...disabledRows];
}

export function syncParamsToUrl(url: string, params: KeyValueRow[]): string {
  const { base, hash } = splitUrlParts(url);
  const activePairs = params
    .filter((r) => r.enabled && r.key.trim() !== '')
    .map(
      (r) =>
        `${encodeURIComponent(r.key)}=${encodeURIComponent(r.value)}`,
    );

  if (activePairs.length === 0) {
    return `${base}${hash}`;
  }
  return `${base}?${activePairs.join('&')}${hash}`;
}

export function encodeBasicAuth(username: string, password: string): string {
  const raw = `${username}:${password}`;
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function isForbiddenHeaderName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  if (!lower) return false;
  return (
    FORBIDDEN_HEADER_NAMES.has(lower) ||
    lower.startsWith('proxy-') ||
    lower.startsWith('sec-')
  );
}

export function findForbiddenHeaders(headers: KeyValueRow[]): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const row of headers) {
    if (!row.enabled) continue;
    const key = row.key.trim();
    if (!key) continue;
    if (isForbiddenHeaderName(key)) {
      const lower = key.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        found.push(key);
      }
    }
  }
  return found;
}

function hasHeaderCaseInsensitive(
  headers: Record<string, string>,
  targetName: string,
): boolean {
  const lower = targetName.toLowerCase();
  return Object.keys(headers).some((k) => k.toLowerCase() === lower);
}

export function buildFetchInit(
  draft: ApiRequestDraft,
  runtimeFiles?: ApiRuntimeFiles,
): {
  url: string;
  init: RequestInit;
  warnings: string[];
  effectiveHeaders: Record<string, string>;
} {
  const warnings: string[] = [];
  const effectiveHeaders: Record<string, string> = {};

  const forbidden = findForbiddenHeaders(draft.headers);
  if (forbidden.length > 0) {
    warnings.push(
      `以下请求头由浏览器自动托管，无需手动设置（发送时自动忽略手动值）：${forbidden.join(', ')}${
        forbidden.some((h) => h.toLowerCase() === 'cookie')
          ? '；如需携带登录态请开启「携带 Cookie」'
          : ''
      }`,
    );
  }

  for (const row of draft.headers) {
    if (!row.enabled) continue;
    const key = row.key.trim();
    if (!key || isForbiddenHeaderName(key)) continue;
    effectiveHeaders[key] = row.value;
  }

  const manualHasAuth = hasHeaderCaseInsensitive(
    effectiveHeaders,
    'Authorization',
  );
  if (draft.auth.type === 'bearer' && draft.auth.token.trim()) {
    if (manualHasAuth) {
      warnings.push(
        'Headers 中已手动启用 Authorization，本次以手动 Header 优先（忽略 Auth 页配置）',
      );
    } else {
      effectiveHeaders['Authorization'] = `Bearer ${draft.auth.token.trim()}`;
    }
  } else if (
    draft.auth.type === 'basic' &&
    (draft.auth.username || draft.auth.password)
  ) {
    if (manualHasAuth) {
      warnings.push(
        'Headers 中已手动启用 Authorization，本次以手动 Header 优先（忽略 Auth 页配置）',
      );
    } else {
      effectiveHeaders['Authorization'] = `Basic ${encodeBasicAuth(
        draft.auth.username,
        draft.auth.password,
      )}`;
    }
  }

  const method = draft.method;
  const forbidsBody = method === 'GET' || method === 'HEAD';
  let body: BodyInit | undefined;

  if (forbidsBody) {
    if (draft.bodyType !== 'none') {
      warnings.push(`${method} 请求不携带请求体，已忽略当前 Body 配置`);
    }
  } else if (draft.bodyType === 'json') {
    body = draft.bodyText;
    if (!hasHeaderCaseInsensitive(effectiveHeaders, 'Content-Type')) {
      effectiveHeaders['Content-Type'] = 'application/json';
    }
  } else if (draft.bodyType === 'urlencoded') {
    const usp = new URLSearchParams();
    for (const row of draft.bodyForm) {
      if (row.enabled && row.key.trim()) {
        usp.append(row.key, row.value);
      }
    }
    body = usp.toString();
    if (!hasHeaderCaseInsensitive(effectiveHeaders, 'Content-Type')) {
      effectiveHeaders['Content-Type'] = 'application/x-www-form-urlencoded';
    }
  } else if (draft.bodyType === 'formdata') {
    const fd = new FormData();
    const missingFileKeys: string[] = [];
    for (const row of draft.bodyForm) {
      if (!row.enabled || !row.key.trim()) continue;
      if (row.fieldType === 'file') {
        const files = runtimeFiles?.formFiles?.[row.id] ?? [];
        if (files.length === 0) {
          missingFileKeys.push(row.key.trim());
        } else {
          for (const file of files) {
            fd.append(row.key.trim(), file, file.name);
          }
        }
      } else {
        fd.append(row.key.trim(), row.value);
      }
    }
    if (missingFileKeys.length > 0) {
      warnings.push(
        `以下 form-data 文件字段尚未选择本地文件（本次未附带）：${missingFileKeys.join(', ')}`,
      );
    }
    body = fd;
    // Let browser set multipart/form-data boundary automatically
    for (const key of Object.keys(effectiveHeaders)) {
      if (key.toLowerCase() === 'content-type') {
        delete effectiveHeaders[key];
      }
    }
  } else if (draft.bodyType === 'binary') {
    const file = runtimeFiles?.binaryFile ?? null;
    if (file) {
      body = file;
      if (!hasHeaderCaseInsensitive(effectiveHeaders, 'Content-Type')) {
        effectiveHeaders['Content-Type'] =
          draft.binaryContentType?.trim() ||
          file.type ||
          'application/octet-stream';
      }
    } else {
      warnings.push('当前 Body 为 binary 模式但尚未选择文件，本次发送未携带请求体');
    }
  } else if (draft.bodyType === 'raw') {
    body = draft.bodyText;
    if (
      draft.rawContentType &&
      !hasHeaderCaseInsensitive(effectiveHeaders, 'Content-Type')
    ) {
      effectiveHeaders['Content-Type'] = draft.rawContentType;
    }
  }

  const finalUrl = normalizeRequestUrl(draft.url);
  const init: RequestInit = {
    method,
    headers: effectiveHeaders,
    credentials: draft.includeCredentials ? 'include' : 'omit',
    ...(body !== undefined ? { body } : {}),
  };

  return { url: finalUrl, init, warnings, effectiveHeaders };
}

function isBinaryContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  if (!lower) return false;
  if (
    lower.includes('json') ||
    lower.includes('xml') ||
    lower.includes('javascript') ||
    lower.includes('ecmascript') ||
    lower.includes('urlencoded') ||
    lower.startsWith('text/')
  ) {
    return false;
  }
  return (
    lower.startsWith('image/') ||
    lower.startsWith('audio/') ||
    lower.startsWith('video/') ||
    lower.startsWith('font/') ||
    lower.includes('octet-stream') ||
    lower.includes('application/pdf') ||
    lower.includes('application/zip') ||
    lower.includes('application/gzip')
  );
}

export async function executeApiRequest(
  draft: ApiRequestDraft,
  options?: {
    signal?: AbortSignal;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    runtimeFiles?: ApiRuntimeFiles;
  },
): Promise<ApiExecutionResult> {
  const { url, init, warnings } = buildFetchInit(draft, options?.runtimeFiles);
  if (!url) {
    return {
      ok: false,
      error: '请输入有效的请求 URL',
      aborted: false,
      timedOut: false,
      durationMs: 0,
    };
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        ok: false,
        error: '仅支持 http:// 或 https:// 协议的接口请求',
        aborted: false,
        timedOut: false,
        durationMs: 0,
      };
    }
  } catch {
    return {
      ok: false,
      error: '请求 URL 格式不正确，请检查后重试',
      aborted: false,
      timedOut: false,
      durationMs: 0,
    };
  }

  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options?.timeoutMs ?? 30_000;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      return {
        ok: false,
        error: '请求已取消',
        aborted: true,
        timedOut: false,
        durationMs: 0,
      };
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer =
    timeoutMs > 0
      ? globalThis.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  const startTime = performance.now();

  try {
    const response = await fetchFn(url, {
      ...init,
      signal: controller.signal,
    });

    const headers: Array<{ key: string; value: string }> = [];
    response.headers.forEach((value, key) => {
      headers.push({ key, value });
    });
    const contentType = response.headers.get('content-type') ?? '';
    const binary = isBinaryContentType(contentType);

    let bodyText = '';
    let sizeBytes = 0;
    let prettyJson: string | null = null;
    let binaryBlob: Blob | undefined;

    if (binary) {
      const buf = await response.arrayBuffer();
      sizeBytes = buf.byteLength;
      binaryBlob = new Blob([buf], {
        type: contentType || 'application/octet-stream',
      });
    } else {
      bodyText = await response.text();
      sizeBytes = new TextEncoder().encode(bodyText).length;
      if (bodyText.trim()) {
        try {
          const parsedJson = JSON.parse(bodyText);
          prettyJson = JSON.stringify(parsedJson, null, 2);
        } catch {
          prettyJson = null;
        }
      }
    }

    const durationMs = Math.max(0, Math.round(performance.now() - startTime));

    return {
      ok: true,
      warnings,
      response: {
        status: response.status,
        statusText: response.statusText || '',
        ok: response.ok,
        durationMs,
        sizeBytes,
        headers,
        contentType,
        bodyText,
        prettyJson,
        isBinary: binary,
        binaryBlob,
      },
    };
  } catch (err) {
    const durationMs = Math.max(0, Math.round(performance.now() - startTime));
    const isAbortError =
      (err instanceof DOMException && err.name === 'AbortError') ||
      (err instanceof Error && err.name === 'AbortError');

    if (timedOut) {
      return {
        ok: false,
        error: `请求超时（>${Math.round(timeoutMs / 1000)}s）`,
        aborted: false,
        timedOut: true,
        durationMs,
      };
    }

    if (isAbortError || options?.signal?.aborted) {
      return {
        ok: false,
        error: '请求已手动取消',
        aborted: true,
        timedOut: false,
        durationMs,
      };
    }

    return {
      ok: false,
      error:
        err instanceof Error
          ? `网络请求失败：${err.message}`
          : '网络请求失败，请检查接口地址或本地服务是否启动',
      aborted: false,
      timedOut: false,
      durationMs,
    };
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
    options?.signal?.removeEventListener('abort', onExternalAbort);
  }
}
