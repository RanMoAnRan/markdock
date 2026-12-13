import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Search,
  X,
} from 'lucide-react';
import { getAncestorFolderIds } from '../core/bookmarks';
import { matchesQueryText } from '../core/search';

interface FolderTreePickerProps {
  roots: chrome.bookmarks.BookmarkTreeNode[];
  selectedFolderId: string;
  onSelect: (folderId: string) => void;
  label?: string;
  disabledFolderIds?: ReadonlySet<string>;
  disabledReason?: string;
  onCreateSubfolder?: (parentId: string, title: string) => Promise<string | null>;
}

function getSubfolders(
  node: chrome.bookmarks.BookmarkTreeNode,
): chrome.bookmarks.BookmarkTreeNode[] {
  return (node.children ?? []).filter((child) => typeof child.url !== 'string');
}

export function FolderTreePicker({
  roots,
  selectedFolderId,
  onSelect,
  label = '保存到目录',
  disabledFolderIds,
  disabledReason,
  onCreateSubfolder,
}: FolderTreePickerProps) {
  const selectedRowRef = useRef<HTMLDivElement | null>(null);
  const [folderQuery, setFolderQuery] = useState('');
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingBusy, setCreatingBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>(['1']);
    for (const id of getAncestorFolderIds(roots, selectedFolderId)) {
      initial.add(id);
    }
    return initial;
  });

  useEffect(() => {
    const ancestors = getAncestorFolderIds(roots, selectedFolderId);
    if (ancestors.length > 0) {
      setExpandedIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const id of ancestors) {
          if (!next.has(id)) {
            next.add(id);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
  }, [roots, selectedFolderId]);

  useEffect(() => {
    selectedRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedFolderId]);

  const selectedPathLabel = useMemo(() => {
    const walk = (
      nodes: chrome.bookmarks.BookmarkTreeNode[],
      path: string[],
    ): string | null => {
      for (const node of nodes) {
        if (typeof node.url === 'string') continue;
        if (node.id === '0' && node.children) {
          const found = walk(node.children, path);
          if (found) return found;
          continue;
        }
        const nextPath = [...path, node.title || '未命名文件夹'];
        if (node.id === selectedFolderId) {
          return nextPath.join(' / ');
        }
        if (node.children) {
          const found = walk(node.children, nextPath);
          if (found) return found;
        }
      }
      return null;
    };
    return walk(roots, []) ?? '书签栏';
  }, [roots, selectedFolderId]);

  const filterResult = useMemo(() => {
    const trimmed = folderQuery.trim();
    if (!trimmed) return null;

    const visibleIds = new Set<string>();
    const autoExpandIds = new Set<string>();

    const walk = (nodes: chrome.bookmarks.BookmarkTreeNode[]): boolean => {
      let anyVisible = false;
      for (const node of nodes) {
        if (typeof node.url === 'string') continue;
        if (node.id === '0' && node.children) {
          if (walk(node.children)) anyVisible = true;
          continue;
        }
        const title = node.title || '未命名文件夹';
        const selfMatches = matchesQueryText(title, trimmed);
        const childMatches = node.children ? walk(node.children) : false;
        if (selfMatches || childMatches) {
          visibleIds.add(node.id);
          anyVisible = true;
        }
        if (childMatches) {
          autoExpandIds.add(node.id);
        }
      }
      return anyVisible;
    };

    walk(roots);
    return { visibleIds, autoExpandIds };
  }, [roots, folderQuery]);

  const toggleExpand = (folderId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  };

  const closeCreateSubfolder = () => {
    setCreatingOpen(false);
    setNewFolderName('');
    setCreateError(null);
  };

  const handleCreateSubfolder = async () => {
    if (!onCreateSubfolder || creatingBusy) return;
    const title = newFolderName.trim();
    if (!title) {
      setCreateError('请输入文件夹名称');
      return;
    }
    setCreatingBusy(true);
    setCreateError(null);
    try {
      const createdId = await onCreateSubfolder(selectedFolderId, title);
      if (!createdId) {
        setCreateError('新建文件夹失败');
        return;
      }
      setExpandedIds((prev) => {
        const next = new Set(prev);
        next.add(selectedFolderId);
        return next;
      });
      setFolderQuery('');
      closeCreateSubfolder();
      onSelect(createdId);
    } catch {
      setCreateError('新建文件夹失败');
    } finally {
      setCreatingBusy(false);
    }
  };

  const canCreateUnderSelected =
    Boolean(onCreateSubfolder) &&
    Boolean(selectedFolderId) &&
    !disabledFolderIds?.has(selectedFolderId);

  const renderFolders = (
    nodes: chrome.bookmarks.BookmarkTreeNode[],
    depth: number,
  ): React.ReactNode => {
    return nodes.map((node) => {
      if (typeof node.url === 'string') return null;
      if (node.id === '0' && node.children) {
        return renderFolders(node.children, depth);
      }
      if (filterResult && !filterResult.visibleIds.has(node.id)) {
        return null;
      }

      const subfolders = getSubfolders(node);
      const visibleSubfolders = filterResult
        ? subfolders.filter((child) => filterResult.visibleIds.has(child.id))
        : subfolders;
      const hasChildren = visibleSubfolders.length > 0;
      const isExpanded =
        hasChildren &&
        (filterResult
          ? filterResult.autoExpandIds.has(node.id) || expandedIds.has(node.id)
          : expandedIds.has(node.id));
      const isDisabled = Boolean(disabledFolderIds?.has(node.id));
      const isSelected = !isDisabled && node.id === selectedFolderId;

      return (
        <div key={node.id}>
          <div
            ref={isSelected ? selectedRowRef : undefined}
            role="treeitem"
            aria-selected={isSelected}
            aria-disabled={isDisabled || undefined}
            aria-expanded={hasChildren ? isExpanded : undefined}
            title={
              isDisabled
                ? (disabledReason ?? '当前目录不可选')
                : node.title || '未命名文件夹'
            }
            onClick={() => {
              if (!isDisabled) onSelect(node.id);
            }}
            onDoubleClick={() => {
              if (hasChildren) toggleExpand(node.id);
            }}
            style={{ paddingLeft: `${depth * 14 + 6}px` }}
            className={`flex items-center gap-1.5 rounded-md pr-2 py-1 text-xs transition-colors select-none ${
              isDisabled
                ? 'opacity-45 cursor-not-allowed text-slate-400 dark:text-slate-500'
                : isSelected
                  ? 'cursor-pointer bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-semibold ring-1 ring-blue-300/80 dark:ring-blue-700/80'
                  : 'cursor-pointer text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
            }`}
          >
            {hasChildren ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleExpand(node.id);
                }}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200/80 dark:hover:bg-slate-700 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label={isExpanded ? '收起子目录' : '展开子目录'}
              >
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            ) : (
              <span className="h-4 w-4 shrink-0" />
            )}

            {isExpanded ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            ) : (
              <Folder className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            )}

            <span className="min-w-0 flex-1 truncate">
              {node.title || '未命名文件夹'}
            </span>

            {isSelected && (
              <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            )}
          </div>

          {isExpanded && <div>{renderFolders(visibleSubfolders, depth + 1)}</div>}
        </div>
      );
    });
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-slate-600 dark:text-slate-400 shrink-0">
          {label}
        </label>
        <span
          className="min-w-0 flex-1 truncate text-right text-[11px] text-slate-400 dark:text-slate-500"
          title={selectedPathLabel}
        >
          {selectedPathLabel}
        </span>
        {onCreateSubfolder && (
          <button
            type="button"
            disabled={!canCreateUnderSelected || creatingBusy}
            onClick={() => {
              setCreatingOpen((v) => !v);
              setCreateError(null);
            }}
            aria-label="在当前选中目录下新建子文件夹"
            title="在当前选中目录下新建子文件夹"
            className="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <FolderPlus className="h-3 w-3" />
            <span>新建</span>
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          aria-label="筛选目录"
          value={folderQuery}
          onChange={(e) => setFolderQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && folderQuery) {
              e.preventDefault();
              e.stopPropagation();
              setFolderQuery('');
            }
          }}
          placeholder="筛选目录（支持拼音）..."
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 py-1 pl-6 pr-6 text-[11px] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
        />
        {folderQuery && (
          <button
            type="button"
            onClick={() => setFolderQuery('')}
            aria-label="清空目录筛选"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {creatingOpen && (
        <div className="rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50/50 dark:bg-blue-950/30 p-1.5 space-y-1">
          <div className="flex items-center gap-1">
            <input
              type="text"
              autoFocus
              aria-label="新子文件夹名称"
              value={newFolderName}
              disabled={creatingBusy}
              onChange={(e) => {
                setNewFolderName(e.target.value);
                if (createError) setCreateError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  void handleCreateSubfolder();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  closeCreateSubfolder();
                }
              }}
              placeholder={`在「${selectedPathLabel.split(' / ').pop() || '当前目录'}」下新建...`}
              className="min-w-0 flex-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={creatingBusy}
              onClick={() => void handleCreateSubfolder()}
              aria-label="确认新建子文件夹"
              className="rounded-md bg-blue-600 p-1 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={creatingBusy}
              onClick={closeCreateSubfolder}
              aria-label="取消新建子文件夹"
              className="rounded-md border border-slate-200 dark:border-slate-700 p-1 text-slate-500 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {createError && (
            <div className="text-[10px] text-rose-600 dark:text-rose-400">
              {createError}
            </div>
          )}
        </div>
      )}

      <div
        role="tree"
        aria-label="书签目录树"
        className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 p-1 space-y-0.5"
      >
        {filterResult && filterResult.visibleIds.size === 0 ? (
          <div className="py-4 text-center text-[11px] text-slate-400 dark:text-slate-500">
            没有匹配的目录
          </div>
        ) : (
          renderFolders(roots, 0)
        )}
      </div>
    </div>
  );
}
