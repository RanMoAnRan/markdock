const KEY = 'bcp_tab_sessions';
export const MAX_TAB_SESSIONS = 20;
export const MAX_SESSION_TABS = 30;
export const MAX_SESSION_NAME = 80;
export const MAX_TAB_SESSION_BYTES = 256 * 1024;
const MAX_URL_LENGTH = 8192;
const MAX_TITLE_LENGTH = 160;

interface SavedTab {
  title: string;
  url: string;
}

export interface TabSession {
  id: string;
  name: string;
  tabs: SavedTab[];
}

export class TabSessionError extends Error {}

function parseWebUrl(url: string | undefined): URL | null {
  if (!url || url.length > MAX_URL_LENGTH) return null;
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username && !parsed.password
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export async function loadTabSessions(): Promise<TabSession[]> {
  const stored = (await chrome.storage.local.get(KEY))[KEY];
  return Array.isArray(stored) ? stored : [];
}

export async function saveCurrentTabSession(name: string, windowId?: number) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > MAX_SESSION_NAME) {
    throw new TabSessionError(`请输入 1–${MAX_SESSION_NAME} 字的会话名称`);
  }
  if (chrome.extension?.inIncognitoContext) {
    throw new TabSessionError('不会保存无痕窗口的标签页');
  }

  const source = await chrome.tabs.query(
    windowId === undefined ? { currentWindow: true } : { windowId },
  );
  const tabs: SavedTab[] = [];
  for (const tab of source.sort((a, b) => a.index - b.index)) {
    if (tab.incognito) continue;
    const url = tab.pendingUrl ?? tab.url;
    const parsed = parseWebUrl(url);
    if (!url || !parsed) continue;
    if (tabs.length === MAX_SESSION_TABS) {
      throw new TabSessionError(`每组最多保存 ${MAX_SESSION_TABS} 个网页；请先拆分窗口`);
    }
    const title = (url === tab.url ? tab.title?.trim() : '') || parsed.hostname;
    tabs.push({ title: title.slice(0, MAX_TITLE_LENGTH), url });
  }
  if (tabs.length === 0) throw new TabSessionError('当前窗口没有可保存的普通网页');

  const session = { id: crypto.randomUUID(), name: trimmed, tabs };
  // Serialize read/modify/write across side panels in different windows.
  return navigator.locks.request(KEY, async () => {
    const existing = await loadTabSessions();
    if (existing.length >= MAX_TAB_SESSIONS) {
      throw new TabSessionError(`已保存 ${MAX_TAB_SESSIONS} 组会话，请先删除不需要的记录`);
    }
    const sessions = [session, ...existing];
    const bytes = KEY.length + new TextEncoder().encode(JSON.stringify(sessions)).byteLength;
    if (bytes > MAX_TAB_SESSION_BYTES) {
      throw new TabSessionError(`会话存储已达 ${MAX_TAB_SESSION_BYTES / 1024} KiB 上限，请先删除不需要的记录`);
    }
    await chrome.storage.local.set({ [KEY]: sessions });
    return { sessions, savedCount: tabs.length, skippedCount: source.length - tabs.length };
  });
}

export async function deleteTabSession(id: string) {
  return navigator.locks.request(KEY, async () => {
    const sessions = (await loadTabSessions()).filter((session) => session.id !== id);
    if (sessions.length > 0) await chrome.storage.local.set({ [KEY]: sessions });
    else await chrome.storage.local.remove(KEY);
    return sessions;
  });
}

export async function restoreTabSession(session: TabSession, selected: ReadonlySet<number>) {
  const urls = session.tabs
    .filter((tab, index) => selected.has(index) && parseWebUrl(tab.url))
    .map((tab) => tab.url);
  if (urls.length === 0 || urls.length > MAX_SESSION_TABS) {
    throw new TabSessionError('请选择有效的网页再恢复');
  }
  await chrome.windows.create({ url: urls, focused: true, incognito: false });
}
