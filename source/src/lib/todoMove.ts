import { addDays, formatDay } from './dates';
import type { CalEvent } from './types';

/** 방금 미룬 할 일: 안내의 '되돌리기'가 쓴다 */
export interface TodoMoved {
  itemId: string;
  from: string;
  to: string;
  /** 원래 목록에서의 자리 */
  index: number;
}

/** 미룰 날: 오늘·앞날의 할 일은 다음 날, 지난 날에 남은 할 일은 오늘 */
export const postponeTo = (date: string, today: string): string => (date < today ? today : addDays(date, 1));

/** 첫 단추 이름. 오늘 할 일이면 '내일', 지난 날에 남은 것이면 '오늘', 앞날의 것이면 '다음 날' */
export const nextLabel = (date: string, today: string): string => (date < today ? '오늘' : date === today ? '내일' : '다음 날');

/** '다음 주': 그날(지난 날이면 오늘)에서 이레 뒤 */
export const nextWeek = (date: string, today: string): string => addDays(date < today ? today : date, 7);

/** '내일로' · '오늘로' · '12월 29일로' */
export function toLabel(to: string, today: string): string {
  if (to === today) return '오늘로';
  if (to === addDays(today, 1)) return '내일로';
  return `${formatDay(to).replace(/ \(.*/, '')}로`;
}

export const movedText = (m: TodoMoved, today: string): string => `${toLabel(m.to, today)} ${m.to > m.from ? '미뤘어요' : '옮겼어요'}`;

/**
 * 할 일 하나를 다른 날 목록으로 옮길 때 저장할 것 (앱 domain/TodoMove.kt 와 같은 규칙).
 * 받는 날에 먼저 넣고 나서 원래 날에서 뺀다(중간에 끊겨도 할 일이 사라지지 않게).
 * 혼자 있던 할 일이고 그날 목록이 없으면 목록째 날짜만 바꾼다. 옮길 것이 없으면 null.
 */
export function planTodoMove(events: CalEvent[], src: CalEvent, itemId: string, to: string, newId: string, index?: number): { saves: CalEvent[]; remove: CalEvent | null } | null {
  const item = src.checklist.find((c) => c.id === itemId);
  if (!item || src.startDate === to) return null;
  const rest = src.checklist.filter((c) => c.id !== itemId);
  const dst = events.find((e) => e.id !== src.id && e.categoryId === src.categoryId && e.startDate === to && e.createdBy === src.createdBy);
  if (!dst && !rest.length) return { saves: [{ ...src, startDate: to, endDate: to }], remove: null };
  const list = dst ? dst.checklist.slice() : [];
  list.splice(Math.min(index ?? list.length, list.length), 0, item);
  const put: CalEvent = dst ? { ...dst, checklist: list } : { ...src, id: newId, startDate: to, endDate: to, memo: '', sourceUid: null, checklist: list };
  return rest.length ? { saves: [put, { ...src, checklist: rest }], remove: null } : { saves: [put], remove: src };
}
