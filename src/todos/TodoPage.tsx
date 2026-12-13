import { useEffect, useState, type FormEvent } from 'react';
import { Bell, CalendarCheck, Check, ChevronRight, Plus } from 'lucide-react';
import {
  getDueTodos,
  loadTodos,
  localDateKey,
  MAX_TODO_TITLE,
  TODO_PAGE,
  TODOS_KEY,
  type Todo,
  type TodoAction,
  type TodoMessage,
  type TodoResponse,
} from '../core/todos';

const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50';
const quiet = 'inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 disabled:opacity-50';
const field = 'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-2 focus:outline-blue-500 dark:border-slate-700 dark:bg-slate-950';
const muted = 'text-sm text-slate-600 dark:text-slate-400';

export default function TodoPage({ reminderMode }: { reminderMode: boolean }) {
  const [todos, setTodos] = useState<Todo[] | null>(null);
  const [today, setToday] = useState(localDateKey);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(localDateKey);
  const [editingId, setEditingId] = useState<string>();
  const [deletingId, setDeletingId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let updated = false;
    const onStorageChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[TODOS_KEY]) {
        updated = true;
        setTodos(changes[TODOS_KEY].newValue ?? []);
      }
    };
    const storageChanges = globalThis.chrome?.storage?.onChanged;
    storageChanges?.addListener(onStorageChange);
    void loadTodos().then(
      (items) => { if (active && !updated) setTodos(items); },
      () => { if (active && !updated) setError('无法读取待办，请刷新页面重试。'); },
    );
    return () => {
      active = false;
      storageChanges?.removeListener(onStorageChange);
    };
  }, []);

  useEffect(() => {
    let timer: number;
    function syncDate() {
      const now = new Date();
      setToday(localDateKey(now));
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      window.clearTimeout(timer);
      timer = window.setTimeout(syncDate, midnight.getTime() - now.getTime());
    }
    syncDate();
    document.addEventListener('visibilitychange', syncDate);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', syncDate);
    };
  }, []);

  const run = async (action: TodoAction, onSuccess?: () => void) => {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const message: TodoMessage = { type: 'UPDATE_TODOS', action };
      const response: TodoResponse = await chrome.runtime.sendMessage(message);
      if (response.ok) onSuccess?.();
      else setError(response.message);
    } catch {
      setError('操作失败，请重试。');
    } finally {
      setBusy(false);
    }
  };

  const resetForm = () => {
    setEditingId(undefined);
    setTitle('');
    setDueDate(localDateKey());
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!todos || !title.trim() || !dueDate) return;
    void run({ kind: 'save', id: editingId, title, dueDate }, () => {
      setNotice(editingId ? '待办已更新。' : '待办已添加。');
      resetForm();
    });
  };

  const sorted = [...(todos ?? [])].sort((a, b) => Number(a.completed) - Number(b.completed) || a.dueDate.localeCompare(b.dueDate));
  const due = getDueTodos(sorted, today);
  const items = reminderMode ? due : sorted;
  const HeaderIcon = reminderMode ? Bell : CalendarCheck;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900 antialiased sm:py-16 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-2xl">
        <header className="border-b border-slate-200 pb-6 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-widest text-slate-600 dark:text-slate-400">
            <HeaderIcon className={`h-5 w-5 ${reminderMode ? 'text-amber-700 dark:text-amber-400' : 'text-blue-600 dark:text-blue-400'}`} aria-hidden="true" />
            MARKDOCK
          </div>
          <h1 className="mt-3 text-3xl font-bold tracking-tight">{reminderMode ? '待办到期提醒' : '待办'}</h1>
          <p className={`mt-2 ${muted}`}>
            {reminderMode ? '确认前，这个标签页不会自动消失。确认提醒不会将待办标为完成。' : '给待办选一个日期。到期时，MarkDock 会打开提醒页；如果浏览器已关闭，下次打开时补提醒。'}
          </p>
        </header>

        {!reminderMode && (
          <form onSubmit={save} className="mt-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">{editingId ? '编辑待办' : '新建待办'}</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,auto)]">
              <label className="text-sm font-medium">
                待办事项
                <input className={field} required maxLength={MAX_TODO_TITLE} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：提交本周周报" />
              </label>
              <label className="text-sm font-medium">
                提醒日期
                <input className={field} type="date" required min="0001-01-01" max="9999-12-31" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
              </label>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button type="submit" className={primary} disabled={busy || !todos || !title.trim() || !dueDate}>
                {editingId ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {editingId ? '保存修改' : '添加待办'}
              </button>
              {editingId && <button type="button" className={quiet} disabled={busy} onClick={resetForm}>取消编辑</button>}
            </div>
          </form>
        )}

        {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">{error}</p>}
        <p role="status" className={notice ? `mt-3 ${muted}` : 'sr-only'}>{notice}</p>

        <section className="mt-6" aria-label={reminderMode ? '待确认的到期事项' : '全部待办'}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="font-semibold">{reminderMode ? '待确认' : '全部待办'}</h2>
            {todos && <span className={`tabular-nums ${muted}`}>{items.length} 项</span>}
          </div>
          {!todos && !error && <p className={muted}>正在读取…</p>}
          {todos && items.length === 0 && (
            <p className={`rounded-xl border border-dashed border-slate-300 px-4 py-6 dark:border-slate-700 ${muted}`}>
              {reminderMode ? '没有待确认的到期提醒。' : '还没有待办，可以从上方添加一项。'}
            </p>
          )}
          {items.length > 0 && (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
              {items.map((todo) => {
                const overdue = !todo.completed && todo.dueDate < today;
                const dueToday = !todo.completed && todo.dueDate === today;
                return (
                  <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3" key={todo.id}>
                    {!reminderMode && (
                      <input type="checkbox" className="h-4 w-4 shrink-0 accent-blue-600" aria-label={`完成：${todo.title}`} checked={todo.completed} disabled={busy}
                        onChange={(event) => void run({ kind: 'complete', id: todo.id, completed: event.target.checked })} />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={`break-words font-medium ${todo.completed ? 'text-slate-500 line-through dark:text-slate-400' : ''}`}>{todo.title}</p>
                      <p className={`mt-0.5 ${muted}`}>
                        <time dateTime={todo.dueDate}>{todo.dueDate}</time>
                        {overdue || dueToday ? <span className="ml-2 font-medium text-amber-700 dark:text-amber-400">{overdue ? '已逾期' : '今天到期'}</span> : null}
                        {!todo.completed && todo.acknowledged && <span className="ml-2">已确认提醒</span>}
                      </p>
                    </div>
                    {!reminderMode && (deletingId === todo.id ? (
                      <div className="flex shrink-0 gap-1">
                        <button type="button" className={`${quiet} font-semibold text-red-700 dark:text-red-300`} disabled={busy}
                          onClick={() => void run({ kind: 'delete', id: todo.id }, () => {
                            if (editingId === todo.id) resetForm();
                            setDeletingId(undefined);
                            setNotice('待办已删除。');
                          })}>确认删除</button>
                        <button type="button" className={quiet} disabled={busy} onClick={() => setDeletingId(undefined)}>取消</button>
                      </div>
                    ) : (
                      <div className="flex shrink-0 gap-1">
                        <button type="button" className={quiet} disabled={busy} aria-label={`编辑：${todo.title}`} onClick={() => {
                          setEditingId(todo.id);
                          setTitle(todo.title);
                          setDueDate(todo.dueDate);
                        }}>编辑</button>
                        <button type="button" className={quiet} disabled={busy} aria-label={`删除：${todo.title}`} onClick={() => setDeletingId(todo.id)}>删除</button>
                      </div>
                    ))}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {reminderMode && (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {due.length > 0 && (
              <button type="button" className={primary} disabled={busy} onClick={() => void run({
                kind: 'acknowledge',
                reminders: due.map(({ id, dueDate }) => ({ id, dueDate })),
              })}>
                <Check className="h-4 w-4" />知道了，关闭提醒
              </button>
            )}
            <a className={quiet} href={TODO_PAGE} target="_blank" rel="noopener">管理待办<ChevronRight className="h-4 w-4" /></a>
          </div>
        )}
      </div>
    </main>
  );
}
