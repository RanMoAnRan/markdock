import { describe, expect, it } from 'vitest';
import { buildFetchInit, createEmptyApiDraft, syncParamsToUrl } from '../apiClient';
import { createApiEnvironments, prepareApiEnvironments, resolveApiEnvironment } from '../apiEnvironment';
import { generateCurlCommand } from '../curlParser';

const variables = [
  { name: 'baseUrl', value: 'https://example.test', secret: false },
  { name: 'token', value: 'fixture-sensitive-token', secret: true },
  { name: 'value', value: '中 &"\n', secret: false },
  { name: 'limit', value: '12', secret: false },
];

describe('API environment templates', () => {
  it('switches destinations and resolves query, headers, auth and JSON only for sending', () => {
    const draft = {
      ...createEmptyApiDraft(), method: 'POST', bodyType: 'json',
      url: syncParamsToUrl('{{baseUrl}}/items', [{ id: 'q', key: 'q', value: '{{value}}', enabled: true }]),
      headers: [{ id: 'lang', key: 'X-Limit', value: '{{limit}}', enabled: true }],
      auth: { type: 'bearer', token: '{{token}}' },
      bodyText: '{"name":"{{value}}","limit":{{limit}}}',
    } as const;
    const { request } = resolveApiEnvironment({ ...draft, headers: [...draft.headers] }, variables, 'send');
    const built = buildFetchInit(request);
    expect(new URL(built.url).searchParams.get('q')).toBe(variables[2].value);
    expect(built.effectiveHeaders).toMatchObject({ 'X-Limit': '12', Authorization: `Bearer ${variables[1].value}` });
    expect(JSON.parse(String(built.init.body))).toEqual({ name: variables[2].value, limit: 12 });
    expect(draft.auth.token).toBe('{{token}}');
    expect(resolveApiEnvironment({ ...draft, headers: [...draft.headers] }, [
      { ...variables[0], value: 'http://localhost:8080' }, ...variables.slice(1),
    ], 'send').request.url).toMatch(/^http:\/\/localhost:8080\/items/);
  });

  it('leaves every sensitive reference in cURL without embedding its value', () => {
    const draft = createEmptyApiDraft();
    draft.method = 'POST';
    draft.url = '{{baseUrl}}/items?q={{token}}';
    draft.headers = [{ id: '1', key: 'X-Token', value: '{{token}}', enabled: true }];
    draft.auth = { type: 'basic', username: 'tester', password: '{{token}}' };
    draft.bodyType = 'json';
    draft.bodyText = '{"key":"{{token}}"}';
    const { request, unresolved } = resolveApiEnvironment(draft, variables, 'export');
    const curl = generateCurlCommand(request);
    expect(unresolved).toEqual(['token']);
    expect(curl).toContain('https://example.test/items?q={{token}}');
    expect(curl).toContain("--header 'X-Token: {{token}}'");
    expect(curl).toContain("--user 'tester:{{token}}'");
    expect(curl).toContain('{"key":"{{token}}"}');
    expect(curl).not.toContain(variables[1].value);
    const noEnv = resolveApiEnvironment(draft, [], 'export');
    expect(generateCurlCommand(noEnv.request)).toContain("--url '{{baseUrl}}/items?q={{token}}'");
  });

  it('blocks missing or invalid runtime values, but ignores inactive request fields', () => {
    const draft = createEmptyApiDraft();
    draft.url = '{{baseUrl}}/items';
    draft.headers = [{ id: 'off', key: '{{ignored}}', value: '{{ignored}}', enabled: false }];
    draft.bodyType = 'json';
    draft.bodyText = '{"age":{{value}}}';
    expect(() => resolveApiEnvironment(draft, [], 'send')).toThrow('baseUrl');
    expect(() => resolveApiEnvironment(draft, variables, 'send')).not.toThrow();
    expect(() => resolveApiEnvironment({ ...draft, method: 'POST' }, variables, 'send')).toThrow('JSON 请求体');
    expect(() => resolveApiEnvironment(draft, [{ ...variables[0], value: '' }], 'send')).toThrow('baseUrl');
  });

  it('validates environment names and base URLs before accepting them', () => {
    const config = createApiEnvironments();
    config.local[0].value = ' http://localhost:3000/// ';
    expect(prepareApiEnvironments(config).local[0].value).toBe('http://localhost:3000');
    config.test[0].value = 'https://user:password@example.test';
    expect(() => prepareApiEnvironments(config)).toThrow('不含凭据');
    config.test[0].value = '';
    config.production.push({ name: ' baseUrl ', value: '', secret: false });
    expect(() => prepareApiEnvironments(config)).toThrow('重复变量');
  });
});
