import { describe, expect, it } from 'vitest';
import type { CalEvent, Category } from './types';
import { prepEvents, prepTodos } from './prepTodos';

const today = '2026-12-22';
const cats: Record<string, Pick<Category, 'kind' | 'owner'>> = {
  both: { kind: 'event', owner: 'both' },
  mine: { kind: 'event', owner: 'a' },
  theirs: { kind: 'event', owner: 'b' },
  todo: { kind: 'todo', owner: 'both' },
};
const ev = (id: string, startDate: string, p: Partial<CalEvent> = {}, items = ['난로']): CalEvent =>
  ({
    id, title: id, categoryId: 'both', startDate, endDate: startDate, startTime: null, endTime: null, repeat: 'none', repeatDays: [],
    checklist: items.map((text) => ({ id: `${id}-${text}`, text, done: false, doneBy: null })), ...p,
  }) as CalEvent;
const view = (events: CalEvent[], partner = false) =>
  Object.fromEntries([...prepTodos(events, (e) => cats[e.categoryId!], 'a', partner, today)].map(([d, l]) => [d, l.map((x) => x.c.id)]));

describe('할 일에 같이 보이는 일정 준비물', () => {
  it('일정이 시작하는 날에 보인다', () => {
    expect(view([ev('송년회', '2026-12-28', {}, ['등유난로', '캠핑용품']), ev('빈일정', '2026-12-28', {}, [])])).toEqual({ '2026-12-28': ['송년회-등유난로', '송년회-캠핑용품'] });
    expect(Object.keys(view([ev('캠핑', '2026-12-21', { endDate: '2026-12-23' })]))).toEqual(['2026-12-21']);
  });
  it('끝난 일정과 할 일 목록은 뺀다', () => {
    expect(view([ev('지난', '2026-12-21'), ev('할일', '2026-12-28', { categoryId: 'todo' })])).toEqual({});
  });
  it('반복 일정은 다가오는 한 번만', () => {
    expect(Object.keys(view([ev('수영', '2026-12-03', { repeat: 'weekly' })]))).toEqual(['2026-12-24']);
  });
  it('상대만의 일정은 상대 할 일을 켰을 때만', () => {
    const list = [ev('내것', '2026-12-28', { categoryId: 'mine' }), ev('상대것', '2026-12-28', { categoryId: 'theirs' })];
    expect(view(list)).toEqual({ '2026-12-28': ['내것-난로'] });
    expect(view(list, true)['2026-12-28']).toHaveLength(2);
  });
  it('준비물이 없는 일정도 할 일 추가 칸에서 고를 수 있다(지난 일정·할 일 목록은 빼고)', () => {
    const list = [ev('저녁', '2026-12-28', { startTime: '18:00' }, []), ev('아침', '2026-12-28', { startTime: '08:00' }), ev('지난', '2026-12-21', {}, []), ev('할일', '2026-12-28', { categoryId: 'todo' })];
    const out = prepEvents(list, (e) => cats[e.categoryId!], 'a', false, today);
    expect([...out].map(([d, l]) => [d, l.map((o) => o.event.id)])).toEqual([['2026-12-28', ['아침', '저녁']]]);
  });
});
