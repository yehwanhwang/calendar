import { describe, expect, it } from 'vitest';
import { movedText, nextLabel, nextWeek, planTodoMove, postponeTo, toLabel } from './todoMove';
import type { CalEvent } from './types';

const list = (id: string, startDate: string, items: string[], createdBy = 'u1') =>
  ({ id, title: '할 일', categoryId: 'todo', startDate, endDate: startDate, createdBy, checklist: items.map((t) => ({ id: t, text: t, done: false, doneBy: null })) }) as unknown as CalEvent;
const plan = (events: CalEvent[], item: string, to: string, index?: number) => {
  const r = planTodoMove(events, events[0], item, to, 'new', index);
  return r && { saves: r.saves.map((e) => `${e.id} ${e.startDate} ${e.checklist.map((c) => c.id).join()}`), remove: r.remove?.id ?? null };
};

describe('할 일 미루기', () => {
  it('다음 날로, 지난 할 일은 오늘로', () => {
    expect(postponeTo('2026-12-26', '2026-12-26')).toBe('2026-12-27');
    expect(postponeTo('2026-12-31', '2026-12-26')).toBe('2027-01-01');
    expect(postponeTo('2026-12-20', '2026-12-26')).toBe('2026-12-26');
    expect(['2026-12-20', '2026-12-26', '2026-12-30'].map((d) => nextLabel(d, '2026-12-26'))).toEqual(['오늘', '내일', '다음 날']);
    expect(['2026-12-20', '2026-12-30'].map((d) => nextWeek(d, '2026-12-26'))).toEqual(['2027-01-02', '2027-01-06']);
    expect(['2026-12-26', '2026-12-27', '2026-12-29'].map((d) => toLabel(d, '2026-12-26'))).toEqual(['오늘로', '내일로', '12월 29일로']);
    expect(movedText({ itemId: 'a', from: '2026-12-26', to: '2026-12-27', index: 0 }, '2026-12-26')).toBe('내일로 미뤘어요');
    expect(movedText({ itemId: 'a', from: '2026-12-29', to: '2026-12-26', index: 0 }, '2026-12-26')).toBe('오늘로 옮겼어요');
  });
  it('받는 날에 먼저 넣고 원래 날에서 뺀다', () => {
    expect(plan([list('A', '2026-12-26', ['a', 'b'])], 'a', '2026-12-27')).toEqual({ saves: ['new 2026-12-27 a', 'A 2026-12-26 b'], remove: null });
    expect(plan([list('A', '2026-12-26', ['a', 'b']), list('B', '2026-12-27', ['c'])], 'a', '2026-12-27')).toEqual({ saves: ['B 2026-12-27 c,a', 'A 2026-12-26 b'], remove: null });
    expect(plan([list('A', '2026-12-26', ['a']), list('B', '2026-12-27', ['c'])], 'a', '2026-12-27')).toEqual({ saves: ['B 2026-12-27 c,a'], remove: 'A' });
  });
  it('하나뿐이고 그날 목록이 없으면 목록째 옮긴다', () => {
    expect(plan([list('A', '2026-12-26', ['a'])], 'a', '2026-12-27')).toEqual({ saves: ['A 2026-12-27 a'], remove: null });
  });
  it('되돌리면 원래 자리로, 상대 목록에는 넣지 않는다', () => {
    expect(plan([list('B', '2026-12-27', ['c', 'a']), list('A', '2026-12-26', ['b', 'd'])], 'a', '2026-12-26', 1)?.saves[0]).toBe('A 2026-12-26 b,a,d');
    expect(plan([list('A', '2026-12-26', ['a', 'b']), list('P', '2026-12-27', ['x'], 'u2')], 'a', '2026-12-27')?.saves[0]).toBe('new 2026-12-27 a');
  });
  it('같은 날이거나 없는 할 일이면 아무것도 안 한다', () => {
    expect(plan([list('A', '2026-12-26', ['a'])], 'a', '2026-12-26')).toBeNull();
    expect(plan([list('A', '2026-12-26', ['a'])], 'z', '2026-12-27')).toBeNull();
  });
});
