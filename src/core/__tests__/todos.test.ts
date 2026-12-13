import { describe, expect, it } from 'vitest';
import { applyTodoAction, getDueTodos, getNextReminderAt, localDateKey, type Todo } from '../todos';

const today = '2026-12-02';
const todo: Todo = { id: 'task', title: '交报告', dueDate: today, completed: false, acknowledged: false };

describe('dated todos', () => {
  it('uses the local calendar and only schedules the earliest pending future date', () => {
    const localMidnight = new Date(2026, 11, 2, 0, 5);
    const overdue = { ...todo, id: 'overdue', dueDate: '2026-12-01' };
    const future = { ...todo, id: 'future', dueDate: '2026-12-04' };
    const completed = { ...todo, id: 'done', dueDate: '2026-12-03', completed: true };
    const acknowledged = { ...overdue, id: 'read', acknowledged: true };
    const items = [future, overdue, todo, completed, acknowledged];

    expect(localDateKey(localMidnight)).toBe(today);
    expect(getDueTodos(items, today)).toEqual([overdue, todo]);
    expect(getNextReminderAt(items, today)).toBe(new Date(2026, 11, 4).getTime());
  });

  it('acknowledges only the visible due dates without marking todos complete', () => {
    const newlyDue = { ...todo, id: 'new' };
    const rescheduled = { ...todo, id: 'changed', dueDate: '2026-12-01' };
    const items = applyTodoAction([todo, rescheduled, newlyDue], {
      kind: 'acknowledge',
      reminders: [{ id: todo.id, dueDate: today }, { id: rescheduled.id, dueDate: today }],
    }, today);

    expect(items[0]).toMatchObject({ acknowledged: true, completed: false });
    expect(getDueTodos(items, today)).toEqual([rescheduled, newlyDue]);
  });

  it('arms a new reminder when changing the date or reopening a completed todo', () => {
    const acknowledged = { ...todo, acknowledged: true };
    const sameDate = applyTodoAction([acknowledged], { kind: 'save', ...todo, title: '更新标题' }, today);
    const differentDate = applyTodoAction(sameDate, { kind: 'save', ...todo, dueDate: '2026-12-01' }, today);
    const completed = applyTodoAction(differentDate, { kind: 'complete', id: todo.id, completed: true }, today);
    const reopened = applyTodoAction(completed, { kind: 'complete', id: todo.id, completed: false }, today);

    expect(getDueTodos(sameDate, today)).toEqual([]);
    expect(getDueTodos(differentDate, today)).toHaveLength(1);
    expect(getDueTodos(completed, today)).toEqual([]);
    expect(getDueTodos(reopened, today)).toHaveLength(1);
  });

  it('rejects blank titles and invalid dates without preventing past dates', () => {
    const add = (title: string, dueDate: string) => applyTodoAction([], { kind: 'save', title, dueDate }, today);
    expect(() => add('  ', today)).toThrow();
    expect(() => add('交报告', '2026-02-30')).toThrow();
    expect(() => add('交报告', '2026-2-4')).toThrow();
    expect(add(' 交报告 ', '2024-02-29')).toEqual([
      expect.objectContaining({ title: '交报告', dueDate: '2024-02-29' }),
    ]);
  });
});
