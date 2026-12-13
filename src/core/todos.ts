import { storageGet } from './storage';

export const TODOS_KEY = 'bcp_todos';
export const TODO_PAGE = 'todos.html';
export const TODO_REMINDER_PAGE = `${TODO_PAGE}?reminder=1`;
export const MAX_TODO_TITLE = 120;

export interface Todo {
  id: string;
  title: string;
  dueDate: string;
  completed: boolean;
  acknowledged: boolean;
}

export type TodoAction =
  | { kind: 'save'; id?: string; title: string; dueDate: string }
  | { kind: 'complete'; id: string; completed: boolean }
  | { kind: 'delete'; id: string }
  | { kind: 'acknowledge'; reminders: Pick<Todo, 'id' | 'dueDate'>[] };

export interface TodoMessage {
  type: 'UPDATE_TODOS';
  action: TodoAction;
}

export type TodoResponse = { ok: true } | { ok: false; message: string };

export function loadTodos(): Promise<Todo[]> {
  return storageGet(TODOS_KEY, []);
}

export function localDateKey(date = new Date()): string {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function localStartOfDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setHours(0, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return localDateKey(date) === value ? date : null;
}

function needsReminder(todo: Todo): boolean {
  return !todo.completed && !todo.acknowledged;
}

export function getDueTodos(todos: Todo[], today: string): Todo[] {
  return todos.filter((todo) => needsReminder(todo) && todo.dueDate <= today);
}

export function getNextReminderAt(todos: Todo[], today: string): number | undefined {
  const next = todos
    .filter((todo) => needsReminder(todo) && todo.dueDate > today)
    .map((todo) => todo.dueDate)
    .sort()[0];
  return next ? localStartOfDate(next)?.getTime() : undefined;
}

export function applyTodoAction(todos: Todo[], action: TodoAction, today: string): Todo[] {
  switch (action.kind) {
    case 'save': {
      const title = action.title.trim();
      if (!title || title.length > MAX_TODO_TITLE) throw new Error('请输入 1 至 120 字的待办事项。');
      if (!localStartOfDate(action.dueDate)) throw new Error('请选择有效的提醒日期。');

      if (action.id === undefined) {
        return [...todos, { id: crypto.randomUUID(), title, dueDate: action.dueDate, completed: false, acknowledged: false }];
      }
      if (!todos.some((todo) => todo.id === action.id)) throw new Error('这条待办已被删除。');
      return todos.map((todo) => todo.id === action.id ? {
        ...todo,
        title,
        dueDate: action.dueDate,
        acknowledged: todo.dueDate === action.dueDate && todo.acknowledged,
      } : todo);
    }
    case 'complete':
      return todos.map((todo) => todo.id === action.id && todo.completed !== action.completed
        ? { ...todo, completed: action.completed, acknowledged: false }
        : todo);
    case 'delete':
      return todos.filter((todo) => todo.id !== action.id);
    case 'acknowledge': {
      const dates = new Map(action.reminders.map(({ id, dueDate }) => [id, dueDate]));
      return todos.map((todo) => needsReminder(todo) && todo.dueDate <= today && dates.get(todo.id) === todo.dueDate
        ? { ...todo, acknowledged: true }
        : todo);
    }
  }
}
