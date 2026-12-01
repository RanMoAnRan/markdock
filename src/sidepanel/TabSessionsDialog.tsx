import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ChevronRight, Layers, X } from 'lucide-react';
import {
  deleteTabSession,
  loadTabSessions,
  MAX_SESSION_NAME,
  MAX_SESSION_TABS,
  MAX_TAB_SESSIONS,
  restoreTabSession,
  saveCurrentTabSession,
  TabSessionError,
  type TabSession,
} from '../core/tabSessions';

const DEFAULT_RESTORE_COUNT = 8;
const primaryButton = 'shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700 disabled:opacity-50';
const textButton = 'rounded px-1.5 py-1 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800';

interface Props {
  windowId?: number;
  onClose: () => void;
}

export default function TabSessionsDialog({ windowId, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const nameId = useId();
  const [sessions, setSessions] = useState<TabSession[] | null>(null);
  const [name, setName] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    nameInput.current?.focus();
    let active = true;
    loadTabSessions().then(
      (items) => { if (active) setSessions(items); },
      () => { if (active) setNotice({ text: '无法读取本地会话，请关闭后重试。', error: true }); },
    );
    return () => {
      active = false;
      element?.close();
    };
  }, []);

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
    } catch (error) {
      setNotice({ text: error instanceof TabSessionError ? error.message : fallback, error: true });
    } finally {
      setBusy(false);
    }
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !sessions || !name.trim()) return;
    void run(async () => {
      const result = await saveCurrentTabSession(name, windowId);
      setSessions(result.sessions);
      setName('');
      const skipped = result.skippedCount > 0 ? `，跳过 ${result.skippedCount} 个不支持的标签页` : '';
      setNotice({ text: `已保存 ${result.savedCount} 个网页${skipped}。` });
    }, '保存会话失败，请重试。');
  };

  const toggleSession = (session: TabSession) => {
    setConfirmDelete(false);
    if (expandedId === session.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(session.id);
    setSelected(new Set(session.tabs.slice(0, DEFAULT_RESTORE_COUNT).map((_, index) => index)));
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto max-h-[85vh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl backdrop:bg-slate-900/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="p-3.5 text-xs">
        <header className="flex items-start gap-2.5">
          <span className="rounded-lg bg-blue-50 p-2 text-blue-600 dark:bg-blue-950 dark:text-blue-300">
            <Layers className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-sm font-semibold">标签页会话</h2>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">手动保存当前窗口，下次接着看。</p>
          </div>
          <button type="button" className={textButton} onClick={onClose} disabled={busy} aria-label="关闭标签页会话">
            <X className="h-4 w-4" />
          </button>
        </header>

        <form className="mt-4" onSubmit={save}>
          <label htmlFor={nameId} className="font-medium">会话名称</label>
          <div className="mt-1.5 flex gap-2">
            <input
              ref={nameInput}
              id={nameId}
              type="text"
              placeholder="例如：周一接口排查"
              maxLength={MAX_SESSION_NAME}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
            />
            <button type="submit" className={primaryButton} disabled={busy || !sessions || !name.trim()}>保存当前窗口</button>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">只在本机保存网页标题和链接，每组最多 {MAX_SESSION_TABS} 页，不关闭现有标签页。</p>
        </form>

        <p
          role="status"
          className={notice ? `mt-2 ${notice.error ? 'text-rose-700 dark:text-rose-300' : 'text-blue-700 dark:text-blue-300'}` : 'sr-only'}
        >
          {notice?.text}
        </p>

        <section className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800" aria-label="已保存的会话">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">已保存</h3>
            {sessions && <span className="tabular-nums text-slate-500 dark:text-slate-400">{sessions.length} / {MAX_TAB_SESSIONS}</span>}
          </div>
          {sessions === null && !notice && <p className="mt-2 text-slate-500 dark:text-slate-400">正在读取…</p>}
          {sessions?.length === 0 && <p className="mt-2 text-slate-500 dark:text-slate-400">还没有会话。给当前窗口起个名字即可保存。</p>}
          <ul className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">
            {sessions?.map((session) => {
              const expanded = expandedId === session.id;
              return (
                <li key={session.id}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    title={session.name}
                    disabled={busy}
                    onClick={() => toggleSession(session)}
                    className="flex w-full items-center gap-2 rounded-lg px-1 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-slate-500 ${expanded ? 'rotate-90' : ''}`} />
                    <span className="min-w-0 flex-1 truncate font-medium">{session.name}</span>
                    <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">{session.tabs.length} 页</span>
                  </button>
                  {expanded && (
                    <div className="mb-2 rounded-lg bg-slate-50 p-2 dark:bg-slate-950">
                      {session.tabs.length > DEFAULT_RESTORE_COUNT && (
                        <div className="mb-1.5 flex items-center justify-between gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>默认选中前 {DEFAULT_RESTORE_COUNT} 页，可按需调整。</span>
                          <button type="button" className={textButton} disabled={busy} onClick={() => setSelected(new Set(session.tabs.map((_, index) => index)))}>全选</button>
                        </div>
                      )}
                      <div className="max-h-40 space-y-0.5 overflow-y-auto" role="group" aria-label="选择要恢复的网页">
                        {session.tabs.map((tab, index) => (
                          <label key={index} title={tab.url} className="flex items-center gap-2 rounded px-1 py-1 hover:bg-slate-100 dark:hover:bg-slate-800">
                            <input
                              type="checkbox"
                              checked={selected.has(index)}
                              disabled={busy}
                              onChange={(event) => {
                                const next = new Set(selected);
                                if (event.target.checked) next.add(index);
                                else next.delete(index);
                                setSelected(next);
                              }}
                              className="accent-blue-600"
                            />
                            <span className="truncate">{tab.title}</span>
                          </label>
                        ))}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
                        {confirmDelete ? (
                          <div className="flex items-center gap-1">
                            <button type="button" className={`${textButton} !text-rose-700 dark:!text-rose-300`} disabled={busy} onClick={() => void run(async () => {
                              setSessions(await deleteTabSession(session.id));
                              setExpandedId(null);
                              setSelected(new Set());
                              setConfirmDelete(false);
                              setNotice({ text: '已删除会话记录。' });
                            }, '删除会话失败，请重试。')}>确认删除</button>
                            <button type="button" className={textButton} disabled={busy} onClick={() => setConfirmDelete(false)}>取消</button>
                          </div>
                        ) : (
                          <button type="button" className={textButton} disabled={busy} onClick={() => setConfirmDelete(true)}>删除记录</button>
                        )}
                        <button type="button" className={primaryButton} disabled={busy || selected.size === 0} onClick={() => void run(async () => {
                          await restoreTabSession(session, selected);
                          onClose();
                        }, '无法打开新窗口，请重试。')}>在新窗口打开 {selected.size} 页</button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </dialog>
  );
}
