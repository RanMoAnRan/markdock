import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TODO_PAGE, TODO_REMINDER_PAGE, TODOS_KEY, type Todo } from '../core/todos';
import { handleTodoMessage, refreshTodoReminders, TODO_ALARM } from './todoReminders';

const extensionUrl = (path: string) => `chrome-extension://markdock/${path}`;
const todo: Todo = { id: 'task', title: '交报告', dueDate: '2026-12-01', completed: false, acknowledged: false };

function mockBrowser(initial: Todo[] = [todo]) {
  let items = initial;
  let windows = [{ id: 1, focused: true, incognito: false }];
  let tabs: { id: number; url?: string; pendingUrl?: string; active?: boolean; incognito?: boolean }[] = [
    { id: 1, url: extensionUrl(TODO_PAGE) },
  ];
  const api = {
    runtime: { getURL: extensionUrl },
    alarms: { create: vi.fn().mockResolvedValue(undefined), clear: vi.fn().mockResolvedValue(true) },
    windows: { getAll: vi.fn(async () => windows) },
    tabs: {
      query: vi.fn(async () => tabs),
      create: vi.fn(async ({ url }) => { tabs.push({ id: 2, pendingUrl: url }); }),
      update: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn(async (id: number) => { tabs = tabs.filter((tab) => tab.id !== id); }),
    },
    storage: {
      local: {
        get: vi.fn(async () => ({ [TODOS_KEY]: items })),
        set: vi.fn(async (data) => { items = data[TODOS_KEY]; }),
      },
    },
  };
  vi.stubGlobal('chrome', api);
  return { api, getItems: () => items, setWindows: (next: typeof windows) => { windows = next; } };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 2, 9));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('persistent todo reminders', () => {
  it('opens one active tab for overdue todos, including overlapping startup and window events', async () => {
    const { api } = mockBrowser();
    await Promise.all([refreshTodoReminders(true), refreshTodoReminders()]);

    expect(api.tabs.create).toHaveBeenCalledExactlyOnceWith({
      windowId: 1, url: extensionUrl(TODO_REMINDER_PAGE), active: true,
    });
    expect(api.tabs.remove).not.toHaveBeenCalled();
    await refreshTodoReminders(true);
    expect(api.tabs.update).toHaveBeenCalledWith(2, { active: true });
  });

  it('waits for a regular non-incognito window when startup happens before it opens', async () => {
    const { api, setWindows } = mockBrowser();
    setWindows([{ id: 3, focused: true, incognito: true }]);
    await refreshTodoReminders(true);
    expect(api.tabs.create).not.toHaveBeenCalled();
    setWindows([{ id: 4, focused: true, incognito: false }]);
    await refreshTodoReminders();
    expect(api.tabs.create).toHaveBeenCalledWith(expect.objectContaining({ windowId: 4 }));
  });

  it('clears the dedicated tab on explicit acknowledgement and does not remind again', async () => {
    const { api, getItems } = mockBrowser();
    await refreshTodoReminders();
    expect(await handleTodoMessage({
      type: 'UPDATE_TODOS',
      action: { kind: 'acknowledge', reminders: [{ id: todo.id, dueDate: todo.dueDate }] },
    })).toEqual({ ok: true });
    await refreshTodoReminders(true);

    expect(getItems()[0]).toMatchObject({ acknowledged: true, completed: false });
    expect(api.tabs.create).toHaveBeenCalledTimes(1);
    expect(api.tabs.remove).toHaveBeenCalledExactlyOnceWith(2);
  });

  it('schedules a future task for local midnight and reminds when it becomes due', async () => {
    const { api } = mockBrowser([{ ...todo, dueDate: '2026-12-03' }]);
    await refreshTodoReminders(true);
    expect(api.alarms.create).toHaveBeenCalledWith(TODO_ALARM, { when: new Date(2026, 11, 3).getTime() });
    expect(api.tabs.create).not.toHaveBeenCalled();

    vi.setSystemTime(new Date(2026, 11, 3));
    await refreshTodoReminders();
    expect(api.tabs.create).toHaveBeenCalledOnce();
    expect(api.alarms.clear).toHaveBeenCalledWith(TODO_ALARM);
  });
});
