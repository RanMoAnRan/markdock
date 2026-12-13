import type { RefObject } from 'react';
import {
  Flame,
  LocateFixed,
  Pencil,
  Pin,
  PinOff,
  Trash2,
} from 'lucide-react';
import type { BookmarkItem } from '../types/bookmark';
import { highlightSegments } from '../core/search';
import { SiteFavicon } from './SiteFavicon';

function formatRelativeTime(timestamp?: number): string {
  if (!timestamp) return '';
  const diffMs = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes}分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}天前`;
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function HighlightText({ text, query }: { text: string; query: string }) {
  const segments = highlightSegments(text, query);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.match ? (
          <mark
            key={idx}
            className="rounded-xs bg-amber-200/80 dark:bg-amber-500/35 px-0.5 text-slate-900 dark:text-amber-100 font-semibold"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={idx}>{seg.text}</span>
        ),
      )}
    </>
  );
}

interface QuickItemActionsProps {
  item: BookmarkItem;
  isPinned: boolean;
  onLocate: (id: string) => void;
  onTogglePin: (id: string) => void;
  onEdit: (item: BookmarkItem) => void;
  onDelete: (item: BookmarkItem) => void;
}

function QuickItemActions({
  item,
  isPinned,
  onLocate,
  onTogglePin,
  onEdit,
  onDelete,
}: QuickItemActionsProps) {
  return (
    <div
      className="hidden group-hover:flex items-center gap-0.5 shrink-0"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => onLocate(item.id)}
        className="rounded p-1 text-slate-400 hover:bg-white dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400"
        title="在目录中定位"
      >
        <LocateFixed className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onTogglePin(item.id)}
        className={`rounded p-1 hover:bg-white dark:hover:bg-slate-700 ${
          isPinned
            ? 'text-amber-500'
            : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
        }`}
        title={isPinned ? '取消置顶' : '置顶'}
      >
        {isPinned ? (
          <PinOff className="h-3.5 w-3.5" />
        ) : (
          <Pin className="h-3.5 w-3.5" />
        )}
      </button>
      <button
        type="button"
        onClick={() => onEdit(item)}
        className="rounded p-1 text-slate-400 hover:bg-white dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
        title="编辑"
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onDelete(item)}
        className="rounded p-1 text-slate-400 hover:bg-white dark:hover:bg-slate-700 hover:text-rose-600 dark:hover:text-rose-400"
        title="删除到回收站"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

interface SearchResultsViewProps {
  query: string;
  deferredQuery: string;
  isSearchPending: boolean;
  searchResults: BookmarkItem[];
  activeIndex: number;
  activeItemRef: RefObject<HTMLDivElement | null>;
  pinnedIdSet: ReadonlySet<string>;
  fontSize: number;
  subFontSize: number;
  iconSize: number;
  onActiveIndexChange: (idx: number) => void;
  onMiddleMouseDown: (e: React.MouseEvent) => void;
  onBookmarkAuxClick: (e: React.MouseEvent, url: string, id: string) => void;
  onBookmarkContextMenu: (e: React.MouseEvent, bookmark: BookmarkItem) => void;
  onOpenUrl: (
    url: string,
    target: 'current' | 'new_tab_bg',
    id: string,
  ) => void;
  onLocate: (id: string) => void;
  onTogglePin: (id: string) => void;
  onEdit: (item: BookmarkItem) => void;
  onDelete: (item: BookmarkItem) => void;
}

export function SearchResultsView({
  query,
  deferredQuery,
  isSearchPending,
  searchResults,
  activeIndex,
  activeItemRef,
  pinnedIdSet,
  fontSize,
  subFontSize,
  iconSize,
  onActiveIndexChange,
  onMiddleMouseDown,
  onBookmarkAuxClick,
  onBookmarkContextMenu,
  onOpenUrl,
  onLocate,
  onTogglePin,
  onEdit,
  onDelete,
}: SearchResultsViewProps) {
  return (
    <div className="space-y-1">
      {searchResults.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400">
          {isSearchPending ? '正在搜索…' : `未找到匹配 “${query}” 的书签`}
        </div>
      ) : (
        searchResults.map((item, idx) => {
          const isActive = idx === activeIndex;
          const isPinned = pinnedIdSet.has(item.id);
          return (
            <div
              key={item.id}
              ref={isActive ? activeItemRef : null}
              onMouseEnter={() => onActiveIndexChange(idx)}
              onMouseDown={onMiddleMouseDown}
              onAuxClick={(e) => onBookmarkAuxClick(e, item.url, item.id)}
              onContextMenu={(e) => onBookmarkContextMenu(e, item)}
              onClick={(e) =>
                onOpenUrl(
                  item.url,
                  e.metaKey || e.ctrlKey ? 'new_tab_bg' : 'current',
                  item.id,
                )
              }
              className={`group flex items-start gap-2 rounded-xl px-2.5 py-2 cursor-pointer transition-colors ${
                isActive
                  ? 'bg-blue-50 dark:bg-blue-950/60 ring-1 ring-blue-200 dark:ring-blue-800'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
              }`}
            >
              <div className="mt-0.5">
                <SiteFavicon url={item.url} sizePx={iconSize} />
              </div>
              <div className="min-w-0 flex-1">
                <div
                  style={{ fontSize: `${fontSize}px` }}
                  className="font-medium text-slate-900 dark:text-slate-100 truncate"
                >
                  <HighlightText text={item.title} query={deferredQuery} />
                </div>
                <div
                  style={{ fontSize: `${subFontSize}px` }}
                  className="mt-0.5 text-slate-500 dark:text-slate-400 truncate"
                >
                  <HighlightText text={item.url} query={deferredQuery} />
                </div>
                <div
                  style={{ fontSize: `${Math.max(10, subFontSize - 1)}px` }}
                  className="mt-0.5 text-slate-400 dark:text-slate-500 truncate"
                >
                  <HighlightText
                    text={item.folderPath.join(' / ') || '根目录'}
                    query={deferredQuery}
                  />
                </div>
              </div>
              <QuickItemActions
                item={item}
                isPinned={isPinned}
                onLocate={onLocate}
                onTogglePin={onTogglePin}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            </div>
          );
        })
      )}
    </div>
  );
}

interface RecentBookmarksViewProps {
  recentBookmarks: BookmarkItem[];
  pinnedIdSet: ReadonlySet<string>;
  fontSize: number;
  subFontSize: number;
  iconSize: number;
  onMiddleMouseDown: (e: React.MouseEvent) => void;
  onBookmarkAuxClick: (e: React.MouseEvent, url: string, id: string) => void;
  onBookmarkContextMenu: (e: React.MouseEvent, bookmark: BookmarkItem) => void;
  onOpenUrl: (
    url: string,
    target: 'current' | 'new_tab_bg',
    id: string,
  ) => void;
  onLocate: (id: string) => void;
  onTogglePin: (id: string) => void;
  onEdit: (item: BookmarkItem) => void;
  onDelete: (item: BookmarkItem) => void;
}

export function RecentBookmarksView({
  recentBookmarks,
  pinnedIdSet,
  fontSize,
  subFontSize,
  iconSize,
  onMiddleMouseDown,
  onBookmarkAuxClick,
  onBookmarkContextMenu,
  onOpenUrl,
  onLocate,
  onTogglePin,
  onEdit,
  onDelete,
}: RecentBookmarksViewProps) {
  return (
    <div className="space-y-1">
      <div className="mb-1 flex items-center justify-between px-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
        <span>最近添加（最新 {recentBookmarks.length} 条）</span>
      </div>
      {recentBookmarks.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400">
          暂无书签记录
        </div>
      ) : (
        recentBookmarks.map((item) => {
          const isPinned = pinnedIdSet.has(item.id);
          return (
            <div
              key={item.id}
              onMouseDown={onMiddleMouseDown}
              onAuxClick={(e) => onBookmarkAuxClick(e, item.url, item.id)}
              onContextMenu={(e) => onBookmarkContextMenu(e, item)}
              onClick={(e) =>
                onOpenUrl(
                  item.url,
                  e.metaKey || e.ctrlKey ? 'new_tab_bg' : 'current',
                  item.id,
                )
              }
              title={`${item.title}\n${item.url}`}
              className="group flex items-start gap-2 rounded-xl px-2.5 py-2 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 cursor-pointer transition-colors"
            >
              <div className="mt-0.5">
                <SiteFavicon url={item.url} sizePx={iconSize} />
              </div>
              <div className="min-w-0 flex-1">
                <div
                  style={{ fontSize: `${fontSize}px` }}
                  className="font-medium text-slate-800 dark:text-slate-100 truncate"
                >
                  {item.title}
                </div>
                <div
                  style={{ fontSize: `${Math.max(10, subFontSize - 1)}px` }}
                  className="mt-0.5 flex items-center gap-1.5 text-slate-400 dark:text-slate-500"
                >
                  <span className="truncate">
                    {item.folderPath.join(' / ') || '根目录'}
                  </span>
                  {item.dateAdded && (
                    <span className="shrink-0 tabular-nums">
                      · {formatRelativeTime(item.dateAdded)}
                    </span>
                  )}
                </div>
              </div>
              <QuickItemActions
                item={item}
                isPinned={isPinned}
                onLocate={onLocate}
                onTogglePin={onTogglePin}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            </div>
          );
        })
      )}
    </div>
  );
}

interface FrequentBookmarksViewProps {
  frequentBookmarks: Array<{
    bookmark: BookmarkItem;
    count: number;
    lastVisitedAt: number;
  }>;
  pinnedIdSet: ReadonlySet<string>;
  fontSize: number;
  subFontSize: number;
  iconSize: number;
  onMiddleMouseDown: (e: React.MouseEvent) => void;
  onBookmarkAuxClick: (e: React.MouseEvent, url: string, id: string) => void;
  onBookmarkContextMenu: (e: React.MouseEvent, bookmark: BookmarkItem) => void;
  onOpenUrl: (
    url: string,
    target: 'current' | 'new_tab_bg',
    id: string,
  ) => void;
  onLocate: (id: string) => void;
  onTogglePin: (id: string) => void;
  onEdit: (item: BookmarkItem) => void;
  onDelete: (item: BookmarkItem) => void;
}

export function FrequentBookmarksView({
  frequentBookmarks,
  pinnedIdSet,
  fontSize,
  subFontSize,
  iconSize,
  onMiddleMouseDown,
  onBookmarkAuxClick,
  onBookmarkContextMenu,
  onOpenUrl,
  onLocate,
  onTogglePin,
  onEdit,
  onDelete,
}: FrequentBookmarksViewProps) {
  return (
    <div className="space-y-1">
      <div className="mb-1 flex items-center justify-between px-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
        <span>常用书签（本地统计 {frequentBookmarks.length} 条）</span>
      </div>
      {frequentBookmarks.length === 0 ? (
        <div className="py-12 px-4 text-center space-y-1.5">
          <Flame className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-700" />
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            还没有访问记录
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500">
            在侧边栏点击或回车打开书签后，这里会自动按频次排序呈现
          </div>
        </div>
      ) : (
        frequentBookmarks.map(({ bookmark: item, count, lastVisitedAt }) => {
          const isPinned = pinnedIdSet.has(item.id);
          return (
            <div
              key={item.id}
              onMouseDown={onMiddleMouseDown}
              onAuxClick={(e) => onBookmarkAuxClick(e, item.url, item.id)}
              onContextMenu={(e) => onBookmarkContextMenu(e, item)}
              onClick={(e) =>
                onOpenUrl(
                  item.url,
                  e.metaKey || e.ctrlKey ? 'new_tab_bg' : 'current',
                  item.id,
                )
              }
              title={`${item.title}\n${item.url}`}
              className="group flex items-start gap-2 rounded-xl px-2.5 py-2 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 cursor-pointer transition-colors"
            >
              <div className="mt-0.5">
                <SiteFavicon url={item.url} sizePx={iconSize} />
              </div>
              <div className="min-w-0 flex-1">
                <div
                  style={{ fontSize: `${fontSize}px` }}
                  className="font-medium text-slate-800 dark:text-slate-100 truncate"
                >
                  {item.title}
                </div>
                <div
                  style={{ fontSize: `${Math.max(10, subFontSize - 1)}px` }}
                  className="mt-0.5 flex items-center gap-1.5 text-slate-400 dark:text-slate-500"
                >
                  <span className="truncate">
                    {item.folderPath.join(' / ') || '根目录'}
                  </span>
                  {lastVisitedAt > 0 && (
                    <span className="shrink-0 tabular-nums">
                      · {formatRelativeTime(lastVisitedAt)}
                    </span>
                  )}
                </div>
              </div>
              <span className="mt-0.5 shrink-0 rounded-full bg-orange-50 dark:bg-orange-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-orange-600 dark:text-orange-400 tabular-nums group-hover:hidden">
                {count}次
              </span>
              <QuickItemActions
                item={item}
                isPinned={isPinned}
                onLocate={onLocate}
                onTogglePin={onTogglePin}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            </div>
          );
        })
      )}
    </div>
  );
}
