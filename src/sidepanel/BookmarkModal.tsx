import { AlertTriangle, LocateFixed, X } from 'lucide-react';
import type { BookmarkItem } from '../types/bookmark';
import { FolderTreePicker } from '../components/FolderTreePicker';
import type { ModalState } from './types';

interface BookmarkModalProps {
  modal: NonNullable<ModalState>;
  roots: chrome.bookmarks.BookmarkTreeNode[];
  duplicateMatches: BookmarkItem[];
  editFolderDisabledIds: ReadonlySet<string> | undefined;
  submitting: boolean;
  onChange: (next: NonNullable<ModalState>) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onCreateSubfolder: (parentId: string, title: string) => Promise<string | null>;
  onLocateDuplicate: (bookmarkId: string) => void;
}

const MODAL_TITLE_MAP: Record<NonNullable<ModalState>['mode'], string> = {
  add_bookmark: '收藏书签',
  edit_bookmark: '编辑书签',
  add_folder: '新建文件夹',
  edit_folder: '编辑文件夹',
  add_ai_site: '添加到 AI 侧栏',
};

export function BookmarkModal({
  modal,
  roots,
  duplicateMatches,
  editFolderDisabledIds,
  submitting,
  onChange,
  onClose,
  onSubmit,
  onCreateSubfolder,
  onLocateDuplicate,
}: BookmarkModalProps) {
  const hasUrlField =
    modal.mode === 'add_bookmark' ||
    modal.mode === 'edit_bookmark' ||
    modal.mode === 'add_ai_site';

  const hasFolderPicker =
    modal.mode === 'add_bookmark' ||
    modal.mode === 'edit_bookmark' ||
    modal.mode === 'edit_folder';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-xs rounded-2xl bg-white dark:bg-slate-900 p-4 shadow-xl border border-slate-200 dark:border-slate-700 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {MODAL_TITLE_MAP[modal.mode]}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            名称
          </label>
          <input
            type="text"
            autoFocus
            value={modal.title}
            onChange={(e) => onChange({ ...modal, title: e.target.value })}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
          />
        </div>

        {hasUrlField && (
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              链接地址
            </label>
            <input
              type="url"
              required
              value={modal.url}
              onChange={(e) => onChange({ ...modal, url: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>
        )}

        {hasFolderPicker && (
          <FolderTreePicker
            roots={roots}
            selectedFolderId={modal.parentId}
            label={modal.mode === 'add_bookmark' ? '保存到目录' : '所属目录'}
            disabledFolderIds={
              modal.mode === 'edit_folder' ? editFolderDisabledIds : undefined
            }
            disabledReason={
              modal.mode === 'edit_folder' ? '不能移入自身或子文件夹' : undefined
            }
            onCreateSubfolder={onCreateSubfolder}
            onSelect={(folderId) => onChange({ ...modal, parentId: folderId })}
          />
        )}

        {modal.mode === 'add_bookmark' && duplicateMatches.length > 0 && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/40 p-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span>该网页已收藏过（{duplicateMatches.length} 处）</span>
            </div>
            <div className="max-h-24 overflow-y-auto space-y-1">
              {duplicateMatches.map((match) => (
                <div
                  key={match.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white/80 dark:bg-slate-900/70 px-2 py-1 text-[11px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-700 dark:text-slate-200">
                      {match.title}
                    </div>
                    <div className="truncate text-[10px] text-slate-400 dark:text-slate-500">
                      {match.folderPath.join(' / ') || '根目录'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLocateDuplicate(match.id)}
                    className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-200 dark:hover:bg-amber-800/80 cursor-pointer transition-colors"
                    title="定位到已收藏书签"
                  >
                    <LocateFixed className="h-3 w-3" />
                    <span>定位</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting
              ? '保存中...'
              : modal.mode === 'add_bookmark' && duplicateMatches.length > 0
                ? '仍要保存'
                : '确定'}
          </button>
        </div>
      </form>
    </div>
  );
}
