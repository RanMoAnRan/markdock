import {
  applyTodoAction,
  getDueTodos,
  getNextReminderAt,
  loadTodos,
  localDateKey,
  TODOS_KEY,
  TODO_REMINDER_PAGE,
  type Todo,
  type TodoMessage,
  type TodoResponse,
} from '../core/todos';

export const TODO_ALARM = 'markdock-todo-reminder';

// Serialize startup, alarm and page mutations so they can't open duplicate tabs
// or overwrite a change made from another MarkDock page.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run);
  queue = next.catch(() => {});
  return next;
}

async function scheduleAndShow(todos: Todo[], today: string, activateExisting = false): Promise<void> {
  const nextReminder = getNextReminderAt(todos, today);
  if (nextReminder === undefined) {
    await chrome.alarms.clear(TODO_ALARM);
  } else {
    await chrome.alarms.create(TODO_ALARM, { when: nextReminder });
  }

  const url = chrome.runtime.getURL(TODO_REMINDER_PAGE);
  const due = getDueTodos(todos, today);
  const tabs = await chrome.tabs.query({ windowType: 'normal' });
  const reminders = tabs.filter((tab) => !tab.incognito && (tab.pendingUrl ?? tab.url) === url);
  if (!due.length) {
    // Close only the dedicated reminder pages, never the user's management tab.
    await Promise.all(reminders.map((tab) => tab.id === undefined ? undefined : chrome.tabs.remove(tab.id).catch(() => {})));
    return;
  }

  const existing = reminders.find((tab) => tab.active) ?? reminders[0];
  if (existing) {
    if (activateExisting && !existing.active && existing.id !== undefined) {
      await chrome.tabs.update(existing.id, { active: true });
    }
    return;
  }

  // On startup there may not be a normal window yet; onCreated retries then.
  const windows = (await chrome.windows.getAll({ windowTypes: ['normal'] })).filter((win) => !win.incognito);
  const target = windows.find((win) => win.focused) ?? windows[0];
  if (target?.id !== undefined) {
    await chrome.tabs.create({ windowId: target.id, url, active: true });
  }
}

export function refreshTodoReminders(activateExisting = false): Promise<void> {
  return enqueue(async () => {
    await scheduleAndShow(await loadTodos(), localDateKey(), activateExisting);
  });
}

export function handleTodoMessage(message: TodoMessage): Promise<TodoResponse> {
  return enqueue(async () => {
    try {
      const existing = await loadTodos();
      const updated = applyTodoAction(existing, message.action, localDateKey());
      await chrome.storage.local.set({ [TODOS_KEY]: updated });
      // The saved edit is not a failure if a window closed during reconciliation.
      await scheduleAndShow(updated, localDateKey()).catch(logReminderError);
      return { ok: true as const };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : '待办操作失败。' };
    }
  });
}

function logReminderError(error: unknown): void {
  console.warn('MarkDock: 无法更新待办提醒', error);
}

export function registerTodoReminders(): void {
  chrome.runtime.onStartup.addListener(() => void refreshTodoReminders(true).catch(logReminderError));
  chrome.runtime.onInstalled.addListener(() => void refreshTodoReminders().catch(logReminderError));
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === TODO_ALARM) void refreshTodoReminders(true).catch(logReminderError);
  });
  chrome.windows.onCreated.addListener((win) => {
    if (win.type === 'normal' && !win.incognito) void refreshTodoReminders().catch(logReminderError);
  });
}
