import type { AiSite, DockTarget } from '../types/ai';
import type {
  RecycleBinEntry,
  ScanSettings,
  ScanSnapshot,
  VisitStatsMap,
  WhitelistEntry,
} from '../types/bookmark';
import type {
  ApiHistoryEntry,
  SavedApiRequest,
  TotpAccount,
} from '../types/toolbox';
import { mergeStoredAiSites } from './aiSites';
import { DEFAULT_SCAN_SETTINGS } from './checker';

export const TOOLBOX_STORAGE_KEYS = {
  activeTool: 'bcp_toolbox_active_tool',
  totpAccounts: 'bcp_toolbox_totp_accounts',
  apiSaved: 'bcp_toolbox_api_saved',
  apiHistory: 'bcp_toolbox_api_history',
} as const;

const KEYS = {
  settings: 'bcp_settings',
  whitelist: 'bcp_whitelist',
  recycleBin: 'bcp_recycle_bin',
  snapshot: 'bcp_last_scan_snapshot',
  pinnedIds: 'bcp_pinned_ids',
  expandedFolders: 'bcp_expanded_folders',
  sidebarFontSize: 'bcp_sidebar_font_size',
  sidebarTheme: 'bcp_sidebar_theme',
  pendingLocateFolder: 'bcp_pending_locate_folder',
  visitStats: 'bcp_visit_stats',
  aiSites: 'bcp_ai_sites',
  dockCollapsed: 'bcp_dock_collapsed',
  activeDockId: 'bcp_active_dock_id',
  lastAiId: 'bcp_last_ai_id',
  dockPosition: 'bcp_dock_position',
  ...TOOLBOX_STORAGE_KEYS,
} as const;

const MAX_API_SAVED_REQUESTS = 200;
const MAX_API_HISTORY_ENTRIES = 50;
const MAX_API_HISTORY_BODY_BYTES = 64 * 1024;

export type SidebarTheme = 'system' | 'light' | 'dark';
export type DockPosition = 'auto' | 'left' | 'right';
export type EffectiveDockPosition = 'left' | 'right';

export function resolveEffectiveDockPosition(
  pref: DockPosition,
  browserSide?: 'left' | 'right' | null,
): EffectiveDockPosition {
  if (pref === 'left' || pref === 'right') {
    return pref;
  }
  return browserSide === 'left' ? 'left' : 'right';
}

export async function storageGet<T>(key: string, fallback: T): Promise<T> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    const res = await chrome.storage.local.get(key);
    return (res[key] as T | undefined) ?? fallback;
  }
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function storageSet<T>(key: string, value: T): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [key]: value });
    return;
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota fallback errors
  }
}

export async function loadSettings(): Promise<ScanSettings> {
  const stored = await storageGet<Partial<ScanSettings>>(KEYS.settings, {});
  return { ...DEFAULT_SCAN_SETTINGS, ...stored };
}

export async function saveSettings(settings: ScanSettings): Promise<void> {
  await storageSet(KEYS.settings, settings);
}

export async function loadWhitelist(): Promise<WhitelistEntry[]> {
  return await storageGet<WhitelistEntry[]>(KEYS.whitelist, []);
}

export async function saveWhitelist(list: WhitelistEntry[]): Promise<void> {
  await storageSet(KEYS.whitelist, list);
}

export async function loadRecycleBin(): Promise<RecycleBinEntry[]> {
  return await storageGet<RecycleBinEntry[]>(KEYS.recycleBin, []);
}

export async function saveRecycleBin(items: RecycleBinEntry[]): Promise<void> {
  await storageSet(KEYS.recycleBin, items);
}

export async function loadScanSnapshot(): Promise<ScanSnapshot | null> {
  return await storageGet<ScanSnapshot | null>(KEYS.snapshot, null);
}

export async function saveScanSnapshot(snapshot: ScanSnapshot | null): Promise<void> {
  await storageSet(KEYS.snapshot, snapshot);
}

export function reconcileSnapshot(
  snapshot: ScanSnapshot,
  liveBookmarks: Map<string, string> | Set<string>,
): ScanSnapshot {
  if (liveBookmarks instanceof Map) {
    return {
      ...snapshot,
      results: snapshot.results.filter(
        (r) => liveBookmarks.get(r.bookmark.id) === r.bookmark.url,
      ),
    };
  }
  return {
    ...snapshot,
    results: snapshot.results.filter((r) => liveBookmarks.has(r.bookmark.id)),
  };
}

export async function loadPinnedIds(): Promise<string[]> {
  return await storageGet<string[]>(KEYS.pinnedIds, []);
}

export async function savePinnedIds(ids: string[]): Promise<void> {
  await storageSet(KEYS.pinnedIds, ids);
}

export async function loadExpandedFolders(): Promise<string[]> {
  return await storageGet<string[]>(KEYS.expandedFolders, ['1']);
}

export async function saveExpandedFolders(ids: string[]): Promise<void> {
  await storageSet(KEYS.expandedFolders, ids);
}

export async function loadSidebarFontSize(): Promise<number> {
  const size = await storageGet<number>(KEYS.sidebarFontSize, 13);
  return Math.max(11, Math.min(20, Number(size) || 13));
}

export async function saveSidebarFontSize(size: number): Promise<void> {
  await storageSet(KEYS.sidebarFontSize, Math.max(11, Math.min(20, size)));
}

export async function loadSidebarTheme(): Promise<SidebarTheme> {
  const value = await storageGet<string>(KEYS.sidebarTheme, 'system');
  if (value === 'light' || value === 'dark' || value === 'system') {
    return value;
  }
  return 'system';
}

export async function saveSidebarTheme(theme: SidebarTheme): Promise<void> {
  await storageSet(KEYS.sidebarTheme, theme);
}

interface PendingLocatePayload {
  folderId: string;
  requestedAt: number;
  windowId?: number;
}

export async function savePendingLocateFolder(
  folderId: string | null,
  windowId?: number,
): Promise<void> {
  await storageSet<PendingLocatePayload | null>(
    KEYS.pendingLocateFolder,
    folderId ? { folderId, requestedAt: Date.now(), windowId } : null,
  );
}

export async function consumePendingLocateFolder(
  maxAgeMs = 15_000,
  currentWindowId?: number,
): Promise<string | null> {
  const payload = await storageGet<PendingLocatePayload | null>(
    KEYS.pendingLocateFolder,
    null,
  );
  if (!payload) return null;
  if (
    typeof payload.windowId === 'number' &&
    typeof currentWindowId === 'number' &&
    payload.windowId !== currentWindowId
  ) {
    return null;
  }
  await storageSet<PendingLocatePayload | null>(KEYS.pendingLocateFolder, null);
  if (Date.now() - payload.requestedAt > maxAgeMs) return null;
  return payload.folderId;
}

export async function loadVisitStats(): Promise<VisitStatsMap> {
  const raw = await storageGet<VisitStatsMap>(KEYS.visitStats, {});
  return raw && typeof raw === 'object' ? raw : {};
}

export async function saveVisitStats(stats: VisitStatsMap): Promise<void> {
  await storageSet(KEYS.visitStats, stats);
}

export async function loadAiSites(): Promise<AiSite[]> {
  const raw = await storageGet<AiSite[] | null>(KEYS.aiSites, null);
  return mergeStoredAiSites(raw);
}

export async function saveAiSites(sites: AiSite[]): Promise<void> {
  await storageSet(KEYS.aiSites, sites);
}

export async function loadDockCollapsed(): Promise<boolean> {
  const raw = await storageGet<boolean>(KEYS.dockCollapsed, false);
  return Boolean(raw);
}

export async function saveDockCollapsed(collapsed: boolean): Promise<void> {
  await storageSet(KEYS.dockCollapsed, collapsed);
}

export async function loadActiveDockId(): Promise<DockTarget> {
  const raw = await storageGet<string>(KEYS.activeDockId, 'bookmarks');
  return typeof raw === 'string' && raw.trim() ? raw : 'bookmarks';
}

export async function saveActiveDockId(target: DockTarget): Promise<void> {
  await storageSet(KEYS.activeDockId, target);
}

export async function loadLastAiId(): Promise<string | null> {
  const raw = await storageGet<string | null>(KEYS.lastAiId, null);
  return typeof raw === 'string' && raw.trim() ? raw : null;
}

export async function saveLastAiId(id: string | null): Promise<void> {
  await storageSet<string | null>(KEYS.lastAiId, id);
}

export async function loadDockPosition(): Promise<DockPosition> {
  const value = await storageGet<string>(KEYS.dockPosition, 'auto');
  if (value === 'auto' || value === 'left' || value === 'right') {
    return value;
  }
  return 'auto';
}

export async function saveDockPosition(position: DockPosition): Promise<void> {
  await storageSet<DockPosition>(KEYS.dockPosition, position);
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function stripTrailingLoneSurrogate(text: string): string {
  if (text.length === 0) return text;
  const lastCode = text.charCodeAt(text.length - 1);
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
    return text.slice(0, -1);
  }
  return text;
}

function truncateToUtf8Bytes(text: string, maxBytes: number): string {
  if (maxBytes <= 0) return '';
  if (utf8ByteLength(text) <= maxBytes) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = stripTrailingLoneSurrogate(text.slice(0, mid));
    if (utf8ByteLength(candidate) <= maxBytes) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return stripTrailingLoneSurrogate(text.slice(0, low));
}

export async function loadToolboxActiveTool(): Promise<string> {
  const raw = await storageGet<string>(KEYS.activeTool, 'json');
  return typeof raw === 'string' && raw.trim() ? raw.trim() : 'json';
}

export async function saveToolboxActiveTool(toolId: string): Promise<void> {
  const trimmed = toolId.trim();
  await storageSet(KEYS.activeTool, trimmed || 'json');
}

export async function loadTotpAccounts(): Promise<TotpAccount[]> {
  const raw = await storageGet<unknown>(KEYS.totpAccounts, []);
  return Array.isArray(raw) ? (raw as TotpAccount[]) : [];
}

export async function saveTotpAccounts(accounts: TotpAccount[]): Promise<void> {
  await storageSet(KEYS.totpAccounts, accounts);
}

export async function loadApiSavedRequests(): Promise<SavedApiRequest[]> {
  const raw = await storageGet<unknown>(KEYS.apiSaved, []);
  return Array.isArray(raw) ? (raw as SavedApiRequest[]) : [];
}

export async function saveApiSavedRequests(
  items: SavedApiRequest[],
): Promise<void> {
  await storageSet(KEYS.apiSaved, items.slice(0, MAX_API_SAVED_REQUESTS));
}

export async function loadApiHistory(): Promise<ApiHistoryEntry[]> {
  const raw = await storageGet<unknown>(KEYS.apiHistory, []);
  return Array.isArray(raw) ? (raw as ApiHistoryEntry[]) : [];
}

export async function saveApiHistory(items: ApiHistoryEntry[]): Promise<void> {
  const sanitized = items.slice(0, MAX_API_HISTORY_ENTRIES).map((entry) => {
    if (utf8ByteLength(entry.request.bodyText) <= MAX_API_HISTORY_BODY_BYTES) {
      return entry;
    }
    return {
      ...entry,
      request: {
        ...entry.request,
        bodyText: truncateToUtf8Bytes(
          entry.request.bodyText,
          MAX_API_HISTORY_BODY_BYTES,
        ),
      },
    };
  });
  await storageSet(KEYS.apiHistory, sanitized);
}
