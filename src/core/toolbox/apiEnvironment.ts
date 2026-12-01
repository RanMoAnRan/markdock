import type { ApiEnvironments, ApiEnvironmentVariable, ApiRequestDraft, KeyValueRow } from '../../types/toolbox';
import { storageGet, storageSet } from '../storage';

export const API_ENVIRONMENTS = [
  { id: 'local', label: '本地' },
  { id: 'test', label: '测试' },
  { id: 'production', label: '生产' },
] as const;

export const MAX_ENV_VARIABLES = 20;
export const MAX_ENV_VALUE_LENGTH = 4096;
export const API_ENVIRONMENTS_STORAGE_KEY = 'bcp_toolbox_api_environments';
const MAX_ENV_STORAGE_BYTES = 64 * 1024;
const MAX_EXPANSION_LENGTH = 1024 * 1024;

const variableName = '[A-Za-z_][A-Za-z0-9_.-]{0,63}';
const validName = new RegExp(`^${variableName}$`);
const placeholder = new RegExp(`{{\\s*(${variableName})\\s*}}`, 'g');
const queryPlaceholder = new RegExp(`${placeholder.source}|%7[Bb]%7[Bb](?:%20)*(${variableName})(?:%20)*%7[Dd]%7[Dd]`, 'g');
const jsonTokens = new RegExp(String.raw`"(?:[^"\\]|\\[\s\S])*"|${placeholder.source}`, 'g');

export function createApiEnvironments(): ApiEnvironments {
  const baseUrl = { name: 'baseUrl', value: '', secret: false };
  return { local: [{ ...baseUrl }], test: [{ ...baseUrl }], production: [{ ...baseUrl }] };
}

export function prepareApiEnvironments(environments: ApiEnvironments): ApiEnvironments {
  const result = createApiEnvironments();
  for (const { id, label } of API_ENVIRONMENTS) {
    const rows = environments[id];
    if (rows.length > MAX_ENV_VARIABLES) {
      throw new Error(`${label}环境最多保留 ${MAX_ENV_VARIABLES} 个变量`);
    }
    const names = new Set<string>();
    result[id] = rows.map(({ name, value, secret }) => {
      name = name.trim();
      if (!validName.test(name)) throw new Error(`${label}环境的变量名须以英文字母或下划线开头，仅可包含字母、数字、下划线、点或连字符`);
      if (names.has(name)) throw new Error(`${label}环境存在重复变量：${name}`);
      names.add(name);
      if (value.length > MAX_ENV_VALUE_LENGTH) throw new Error(`${label}环境的 ${name} 超过 ${MAX_ENV_VALUE_LENGTH} 个字符`);
      if (name === 'baseUrl' && value.trim()) {
        let url: URL | undefined;
        try { url = new URL(value.trim()); } catch { /* Report one consistent validation message. */ }
        if (!url || !/^https?:\/\//i.test(value.trim()) || url.username || url.password || /[?#]/.test(value)) {
          throw new Error(`${label}环境的 baseUrl 必须是完整的 HTTP(S) 地址，不含凭据、查询参数或片段`);
        }
        value = value.trim().replace(/\/+$/, '');
      }
      return { name, value, secret };
    });
  }
  return result;
}

function stripEnvironmentSecrets(environments: ApiEnvironments): ApiEnvironments {
  const result = createApiEnvironments();
  for (const { id } of API_ENVIRONMENTS) {
    if (Array.isArray(environments[id])) {
      result[id] = environments[id].map(({ name, value, secret }) => ({ name, value: secret ? '' : value, secret }));
    }
  }
  return result;
}

export async function loadApiEnvironments(): Promise<ApiEnvironments> {
  const stored = await storageGet<ApiEnvironments | null>(API_ENVIRONMENTS_STORAGE_KEY, null);
  return stored ? stripEnvironmentSecrets(stored) : createApiEnvironments();
}

export async function saveApiEnvironments(environments: ApiEnvironments): Promise<ApiEnvironments> {
  const valid = prepareApiEnvironments(environments);
  const payload = stripEnvironmentSecrets(valid);
  if (new TextEncoder().encode(API_ENVIRONMENTS_STORAGE_KEY + JSON.stringify(payload)).length > MAX_ENV_STORAGE_BYTES) {
    throw new Error(`环境配置超过 ${MAX_ENV_STORAGE_BYTES / 1024} KiB，请缩短非敏感变量值`);
  }
  await storageSet(API_ENVIRONMENTS_STORAGE_KEY, payload);
  return valid;
}

export class ApiEnvironmentError extends Error {}

export function resolveApiEnvironment(
  template: ApiRequestDraft,
  variables: readonly ApiEnvironmentVariable[],
  mode: 'send' | 'export',
): { request: ApiRequestDraft; unresolved: string[] } {
  const lookup = new Map(variables.map((variable) => [variable.name, variable]));
  const unresolved = new Set<string>();
  let expansionLength = 0;
  const replace = (text: string, encode?: (value: string) => string, query = false) =>
    text.replace(query ? queryPlaceholder : placeholder, (original, name: string | undefined, encodedName?: string) => {
      const key = name ?? encodedName;
      if (!key) return original;
      const variable = lookup.get(key);
      if (!variable || variable.value === '' || (mode === 'export' && variable.secret)) {
        unresolved.add(key);
        return `{{${key}}}`;
      }
      let value: string;
      try {
        value = encode ? encode(variable.value) : variable.value;
      } catch {
        if (mode === 'export') {
          unresolved.add(key);
          return original;
        }
        throw new ApiEnvironmentError(`变量 ${key} 无法编码到该字段`);
      }
      expansionLength += value.length;
      if (expansionLength > MAX_EXPANSION_LENGTH) {
        throw new ApiEnvironmentError('环境变量展开后内容过大，请缩短或减少变量引用');
      }
      return value;
    });

  const [, endpoint = '', query, hash = ''] = /^([^?#]*)(\?[^#]*)?(#[\s\S]*)?$/.exec(template.url) ?? [];
  const url = replace(endpoint) + (query ? replace(query, encodeURIComponent, true) : '') + replace(hash);
  const rewriteRows = (rows: KeyValueRow[], includeFileValues = false) => rows.map((row) => !row.enabled ? row : {
    ...row,
    key: replace(row.key),
    value: row.fieldType === 'file' && !includeFileValues ? row.value : replace(row.value),
  });
  const request = { ...template, url, headers: rewriteRows(template.headers) };
  if (!request.headers.some((row) => row.enabled && row.key.trim().toLowerCase() === 'authorization')) {
    const auth = template.auth;
    if (auth.type === 'bearer') request.auth = { ...auth, token: replace(auth.token) };
    if (auth.type === 'basic') request.auth = { ...auth, username: replace(auth.username), password: replace(auth.password) };
  }
  if (template.method !== 'GET' && template.method !== 'HEAD') {
    switch (template.bodyType) {
      case 'json':
        // Escape substitutions inside JSON strings; validate the final body before sending.
        if (!template.bodyText.includes('{{')) break;
        request.bodyText = template.bodyText.replace(
          jsonTokens,
          (part) => part.startsWith('"')
            ? replace(part, (value) => JSON.stringify(value).slice(1, -1))
            : replace(part),
        );
        break;
      case 'raw':
        request.bodyText = replace(template.bodyText);
        request.rawContentType = replace(template.rawContentType);
        break;
      case 'formdata':
      case 'urlencoded':
        request.bodyForm = rewriteRows(template.bodyForm, mode === 'export');
        break;
      case 'binary':
        if (mode === 'export' && template.binaryFileName) request.binaryFileName = replace(template.binaryFileName);
        if (template.binaryContentType) request.binaryContentType = replace(template.binaryContentType);
        break;
    }
  }
  if (mode === 'send') {
    if (unresolved.size) {
      const names = Array.from(unresolved).slice(0, 8).join('、');
      throw new ApiEnvironmentError(`当前环境缺少变量值：${names}${unresolved.size > 8 ? '等' : ''}`);
    }
    if (template.bodyType === 'json' && request.bodyText !== template.bodyText) {
      try { JSON.parse(request.bodyText); } catch { throw new ApiEnvironmentError('替换环境变量后，JSON 请求体格式无效'); }
    }
  }
  return { request, unresolved: Array.from(unresolved) };
}
