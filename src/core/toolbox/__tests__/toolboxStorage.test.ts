import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TOOLBOX_STORAGE_KEYS,
  loadApiHistory,
  loadApiSavedRequests,
  loadToolboxActiveTool,
  loadTotpAccounts,
  saveApiHistory,
  saveApiSavedRequests,
  saveToolboxActiveTool,
  saveTotpAccounts,
} from '../../storage';
import { API_ENVIRONMENTS_STORAGE_KEY, createApiEnvironments, loadApiEnvironments, saveApiEnvironments } from '../apiEnvironment';
import type {
  ApiHistoryEntry,
  ApiRequestDraft,
  SavedApiRequest,
  TotpAccount,
} from '../../../types/toolbox';

function makeDraft(bodyText = ''): ApiRequestDraft {
  return {
    method: 'POST',
    url: 'https://api.example.com/v1/test',
    params: [],
    headers: [],
    auth: { type: 'none' },
    bodyType: bodyText ? 'json' : 'none',
    bodyText,
    bodyForm: [],
    rawContentType: 'text/plain',
    includeCredentials: false,
  };
}

describe('Toolbox storage persistence', () => {
  const localStore = new Map<string, unknown>();

  beforeEach(() => {
    localStore.clear();
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn(async (key: string) => ({ [key]: localStore.get(key) })),
          set: vi.fn(async (items: Record<string, unknown>) => {
            for (const [k, v] of Object.entries(items)) {
              localStore.set(k, v);
            }
          }),
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults active tool to json and persists valid tool IDs', async () => {
    expect(await loadToolboxActiveTool()).toBe('json');
    await saveToolboxActiveTool('apipost');
    expect(await loadToolboxActiveTool()).toBe('apipost');
    localStore.set(TOOLBOX_STORAGE_KEYS.activeTool, '   ');
    expect(await loadToolboxActiveTool()).toBe('json');
  });

  it('round-trips TOTP accounts and ignores corrupted non-array values', async () => {
    const accounts: TotpAccount[] = [
      {
        id: 'acc-1',
        issuer: 'GitHub',
        account: 'dev@example.com',
        secret: 'JBSWY3DPEHPK3PXP',
        digits: 6,
        period: 30,
        algorithm: 'SHA-1',
        createdAt: 1_700_000_000_000,
      },
    ];

    await saveTotpAccounts(accounts);
    expect(await loadTotpAccounts()).toEqual(accounts);

    localStore.set(TOOLBOX_STORAGE_KEYS.totpAccounts, 'corrupted');
    expect(await loadTotpAccounts()).toEqual([]);
  });

  it('caps saved API requests at 200 items', async () => {
    const list: SavedApiRequest[] = Array.from({ length: 220 }, (_, i) => ({
      id: `req-${i}`,
      name: `Request ${i}`,
      request: makeDraft(),
      updatedAt: 1_700_000_000_000 + i,
    }));

    await saveApiSavedRequests(list);
    const loaded = await loadApiSavedRequests();
    expect(loaded).toHaveLength(200);
    expect(loaded[0].id).toBe('req-0');
    expect(loaded[199].id).toBe('req-199');
  });

  it('only writes public values and blank secret definitions to local storage', async () => {
    const config = createApiEnvironments();
    config.test[0].value = 'https://example.test';
    config.test.push({ name: 'token', value: 'only-in-memory', secret: true });
    await saveApiEnvironments(config);
    const stored = localStore.get(API_ENVIRONMENTS_STORAGE_KEY);
    expect(JSON.stringify(stored)).not.toContain('only-in-memory');
    expect((await loadApiEnvironments()).test).toEqual([
      config.test[0], { name: 'token', value: '', secret: true },
    ]);
    expect(config.test[1].value).toBe('only-in-memory');
  });

  it('rejects environment storage above 64 KiB without overwriting existing settings', async () => {
    const config = createApiEnvironments();
    await saveApiEnvironments(config);
    config.test = Array.from({ length: 8 }, (_, index) => ({ name: `var${index}`, value: '中'.repeat(3000), secret: false }));
    await expect(saveApiEnvironments(config)).rejects.toThrow('64 KiB');
    expect(await loadApiEnvironments()).toEqual(createApiEnvironments());
  });

  it('caps API history at 50 items and truncates request bodies exceeding 64KB UTF-8', async () => {
    const hugeBody = '中'.repeat(40_000); // 120KB UTF-8
    const history: ApiHistoryEntry[] = Array.from({ length: 65 }, (_, i) => ({
      id: `h-${i}`,
      timestamp: 1_700_000_000_000 + i,
      request: makeDraft(i === 0 ? hugeBody : 'ok'),
      status: 200,
      durationMs: 42,
    }));

    await saveApiHistory(history);
    const loaded = await loadApiHistory();
    expect(loaded).toHaveLength(50);
    expect(
      new TextEncoder().encode(loaded[0].request.bodyText).length,
    ).toBeLessThanOrEqual(64 * 1024);
    expect(loaded[1].request.bodyText).toBe('ok');
  });
});
