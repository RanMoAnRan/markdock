import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteTabSession,
  loadTabSessions,
  MAX_SESSION_TABS,
  MAX_TAB_SESSIONS,
  restoreTabSession,
  saveCurrentTabSession,
  type TabSession,
} from '../tabSessions';

const url = 'https://example.org/';
const query = vi.fn();
const create = vi.fn();
const set = vi.fn();
const remove = vi.fn();
let storage: Record<string, unknown>;

beforeEach(() => {
  vi.resetAllMocks();
  storage = {};
  query.mockResolvedValue([{ index: 0, url, title: '首页' }]);
  set.mockImplementation(async (entries) => Object.assign(storage, entries));
  remove.mockImplementation(async (key) => { delete storage[key]; });
  vi.stubGlobal('chrome', {
    tabs: { query },
    windows: { create },
    storage: { local: { get: async () => ({ ...storage }), set, remove } },
  });
  let queue = Promise.resolve();
  vi.stubGlobal('navigator', {
    locks: {
      request: (_name: string, callback: () => Promise<unknown>) => {
        const run = queue.then(callback);
        queue = run.then(() => {}, () => {});
        return run;
      },
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('tab sessions', () => {
  it('saves only regular webpages in the supplied window and preserves browser order', async () => {
    query.mockResolvedValue([
      { index: 5, url, title: ' 第二个网页 ', favIconUrl: 'data:image/png;base64,abc' },
      { index: 0, url: 'chrome://settings/' },
      { index: 1, url: 'https://someone:secret@example.org/' },
      { index: 2, url: 'https://private.example.org/', incognito: true },
      { index: 3, url: 'chrome://newtab/', pendingUrl: 'https://loading.example.org/path', title: '新标签页' },
    ]);

    const result = await saveCurrentTabSession(' 排查接口 ', 12);

    expect(query).toHaveBeenCalledWith({ windowId: 12 });
    expect(result.savedCount).toBe(2);
    expect(result.skippedCount).toBe(3);
    expect(await loadTabSessions()).toEqual([{
      id: expect.any(String),
      name: '排查接口',
      tabs: [
        { title: 'loading.example.org', url: 'https://loading.example.org/path' },
        { title: '第二个网页', url },
      ],
    }]);
  });

  it('rejects an empty snapshot without writing anything', async () => {
    query.mockResolvedValue([{ index: 0, url, incognito: true }]);
    await expect(saveCurrentTabSession('无痕')).rejects.toThrow('没有可保存');
    expect(query).toHaveBeenCalledWith({ currentWindow: true });
    expect(set).not.toHaveBeenCalled();
  });

  it('rejects oversized windows without saving partial sessions', async () => {
    query.mockResolvedValue(Array.from({ length: MAX_SESSION_TABS + 1 }, (_, index) => ({ index, url })));
    await expect(saveCurrentTabSession('太多页面')).rejects.toThrow(`最多保存 ${MAX_SESSION_TABS}`);
    expect(await loadTabSessions()).toEqual([]);
    expect(set).not.toHaveBeenCalled();
  });

  it('retains every session when saved concurrently, then refuses to evict at the count limit', async () => {
    await Promise.all(Array.from({ length: MAX_TAB_SESSIONS }, (_, index) => saveCurrentTabSession(`会话 ${index}`)));
    const full = await loadTabSessions();
    expect(full).toHaveLength(MAX_TAB_SESSIONS);
    expect(new Set(full.map((session) => session.name)).size).toBe(MAX_TAB_SESSIONS);
    await expect(saveCurrentTabSession('满了')).rejects.toThrow('请先删除');
    expect(await loadTabSessions()).toEqual(full);
  });

  it('enforces the total UTF-8 payload limit without changing existing sessions', async () => {
    const longTab = { url: `${url}${'x'.repeat(8100)}`, title: '页'.repeat(160) };
    query.mockResolvedValue(Array.from({ length: MAX_SESSION_TABS }, (_, index) => ({ index, ...longTab })));
    const { sessions } = await saveCurrentTabSession('第一组');
    query.mockResolvedValue([{ index: 0, ...longTab }]);
    await expect(saveCurrentTabSession('第二组')).rejects.toThrow('256 KiB');
    expect(set).toHaveBeenCalledTimes(1);
    expect(await loadTabSessions()).toEqual(sessions);
  });

  it('restores only selected and valid URLs, in the original order, to a normal new window', async () => {
    const session: TabSession = {
      id: 'abc', name: '测试', tabs: [url, 'javascript:void(0)', `${url}last`, `${url}skip`].map(
        (link) => ({ url: link, title: '示例' }),
      ),
    };
    await restoreTabSession(session, new Set([2, 1, 0]));
    expect(create).toHaveBeenCalledWith({ url: [url, `${url}last`], focused: true, incognito: false });
    await expect(restoreTabSession(session, new Set([1]))).rejects.toThrow('请选择有效');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('deletes an individual session and removes the storage key when empty', async () => {
    const first = (await saveCurrentTabSession('第一组')).sessions[0];
    const second = (await saveCurrentTabSession('第二组')).sessions[0];
    expect(await deleteTabSession(first.id)).toEqual([second]);
    expect(await deleteTabSession(second.id)).toEqual([]);
    expect(storage).toEqual({});
  });
});
