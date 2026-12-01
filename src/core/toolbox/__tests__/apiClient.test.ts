import { describe, expect, it, vi } from 'vitest';
import {
  buildFetchInit,
  createEmptyApiDraft,
  encodeBasicAuth,
  executeApiRequest,
  findForbiddenHeaders,
  syncParamsToUrl,
  syncUrlToParams,
} from '../apiClient';

describe('apiClient core', () => {
  it('syncs URL and Query Params bidirectionally while preserving duplicates, encoding, disabled rows, and hash', () => {
    const initial = syncUrlToParams(
      'https://api.example.com/search?tag=a&tag=b&q=%E4%B8%AD%E6%96%87&empty=#sec-1',
    );
    expect(initial.map((r) => [r.key, r.value, r.enabled])).toEqual([
      ['tag', 'a', true],
      ['tag', 'b', true],
      ['q', '中文', true],
      ['empty', '', true],
    ]);

    const withDisabled = [
      ...initial,
      { id: 'disabled-1', key: 'debug', value: '1', enabled: false },
    ];
    const rebuilt = syncParamsToUrl(
      'https://api.example.com/search?old=0#sec-1',
      withDisabled,
    );
    expect(rebuilt).toBe(
      'https://api.example.com/search?tag=a&tag=b&q=%E4%B8%AD%E6%96%87&empty=#sec-1',
    );

    // Preserves disabled rows when URL is edited
    const resynced = syncUrlToParams(rebuilt, withDisabled);
    expect(resynced.some((r) => r.key === 'debug' && !r.enabled)).toBe(true);

    // Does not throw on bare/incomplete URL
    expect(() => syncUrlToParams('localhost:3000/api?a=1')).not.toThrow();
    expect(syncParamsToUrl('localhost:3000/api', [{ id: '1', key: 'k', value: 'v', enabled: true }])).toBe(
      'localhost:3000/api?k=v',
    );
  });

  it('encodes UTF-8 Basic Auth credentials without throwing on non-ASCII characters', () => {
    const encoded = encodeBasicAuth('用户', '密码:123');
    const binary = atob(encoded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    expect(new TextDecoder().decode(bytes)).toBe('用户:密码:123');
  });

  it('builds RequestInit with Auth precedence, credentials mode, forbidden header warnings, and body types', () => {
    const draft = createEmptyApiDraft();
    draft.method = 'POST';
    draft.url = 'https://api.example.com/items';
    draft.auth = { type: 'bearer', token: 'secret-token' };
    draft.bodyType = 'json';
    draft.bodyText = '{"ok":true}';
    draft.includeCredentials = true;
    draft.headers = [
      { id: '1', key: 'Cookie', value: 'sid=1', enabled: true },
      { id: '2', key: 'X-Custom', value: 'abc', enabled: true },
    ];

    expect(findForbiddenHeaders(draft.headers)).toEqual(['Cookie']);

    const built = buildFetchInit(draft);
    expect(built.init.credentials).toBe('include');
    expect(built.effectiveHeaders['Authorization']).toBe('Bearer secret-token');
    expect(built.effectiveHeaders['Content-Type']).toBe('application/json');
    expect(built.effectiveHeaders['X-Custom']).toBe('abc');
    expect(built.warnings.some((w) => w.includes('Cookie'))).toBe(true);

    // Manual Authorization header takes precedence over Auth tab
    draft.headers.push({
      id: '3',
      key: 'Authorization',
      value: 'Custom manual',
      enabled: true,
    });
    const builtOverride = buildFetchInit(draft);
    expect(builtOverride.effectiveHeaders['Authorization']).toBe('Custom manual');
    expect(
      builtOverride.warnings.some((w) => w.includes('Authorization')),
    ).toBe(true);

    // GET with body omits body and warns; includeCredentials=false -> 'omit'
    const getDraft = createEmptyApiDraft();
    getDraft.method = 'GET';
    getDraft.url = 'https://api.example.com/list';
    getDraft.bodyType = 'json';
    getDraft.bodyText = '{"ignored":1}';
    const builtGet = buildFetchInit(getDraft);
    expect(builtGet.init.credentials).toBe('omit');
    expect(builtGet.init.body).toBeUndefined();
    expect(builtGet.warnings.length).toBeGreaterThan(0);

    // form-data does not hardcode Content-Type and supports mixed text + file fields
    const formDraft = createEmptyApiDraft();
    formDraft.method = 'POST';
    formDraft.url = 'https://api.example.com/upload';
    formDraft.bodyType = 'formdata';
    formDraft.bodyForm = [
      { id: 'f1', key: 'name', value: 'markdock', enabled: true, fieldType: 'text' },
      { id: 'f2', key: 'avatar', value: 'pic.png', enabled: true, fieldType: 'file' },
      { id: 'f3', key: 'missingFile', value: '', enabled: true, fieldType: 'file' },
    ];
    const mockFile = new File(['hello-bytes'], 'pic.png', { type: 'image/png' });
    const builtForm = buildFetchInit(formDraft, {
      formFiles: { f2: [mockFile] },
    });
    expect(builtForm.init.body).toBeInstanceOf(FormData);
    expect(builtForm.effectiveHeaders['Content-Type']).toBeUndefined();
    const fd = builtForm.init.body as FormData;
    expect(fd.get('name')).toBe('markdock');
    const uploaded = fd.get('avatar');
    expect(uploaded).toBeInstanceOf(File);
    expect((uploaded as File).name).toBe('pic.png');
    expect(builtForm.warnings.some((w) => w.includes('missingFile'))).toBe(true);

    // binary body sends File directly and auto-sets Content-Type
    const binDraft = createEmptyApiDraft();
    binDraft.method = 'PUT';
    binDraft.url = 'https://api.example.com/blob';
    binDraft.bodyType = 'binary';
    const binFile = new File(['abc'], 'demo.pdf', { type: 'application/pdf' });
    const builtBin = buildFetchInit(binDraft, { binaryFile: binFile });
    expect(builtBin.init.body).toBe(binFile);
    expect(builtBin.effectiveHeaders['Content-Type']).toBe('application/pdf');

    // binary body without file warns
    const builtEmptyBin = buildFetchInit(binDraft, { binaryFile: null });
    expect(builtEmptyBin.init.body).toBeUndefined();
    expect(builtEmptyBin.warnings.length).toBeGreaterThan(0);
  });

  it('executes requests, parses JSON, detects binary responses, and handles abort/timeout', async () => {
    const jsonPayload = '{"message":"你好"}';
    const mockJsonFetch = vi.fn(async () =>
      new Response(jsonPayload, {
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }),
    ) as unknown as typeof fetch;

    const draft = createEmptyApiDraft();
    draft.url = 'https://api.example.com/hello';

    const okRes = await executeApiRequest(draft, { fetchImpl: mockJsonFetch });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.response.status).toBe(200);
      expect(okRes.response.isBinary).toBe(false);
      expect(okRes.response.prettyJson).toContain('"message": "你好"');
      expect(okRes.response.sizeBytes).toBe(
        new TextEncoder().encode(jsonPayload).length,
      );
    }

    // Binary response
    const mockBinFetch = vi.fn(async () =>
      new Response(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: { 'content-type': 'image/png' },
      }),
    ) as unknown as typeof fetch;
    const binRes = await executeApiRequest(draft, { fetchImpl: mockBinFetch });
    expect(binRes.ok).toBe(true);
    if (binRes.ok) {
      expect(binRes.response.isBinary).toBe(true);
      expect(binRes.response.sizeBytes).toBe(4);
      expect(binRes.response.prettyJson).toBeNull();
    }

    // Manual abort
    const controller = new AbortController();
    const mockSlowFetch = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    ) as unknown as typeof fetch;

    const pending = executeApiRequest(draft, {
      signal: controller.signal,
      fetchImpl: mockSlowFetch,
    });
    controller.abort();
    const abortedRes = await pending;
    expect(abortedRes.ok).toBe(false);
    if (!abortedRes.ok) {
      expect(abortedRes.aborted).toBe(true);
    }
  });
});
