// 반복 일정을 지우거나 고칠 때 '이 날만 / 이후 모두 / 전체'(앱은 domain/RepeatEdit.kt 와 같게)
import type { CalEvent } from './types';
import { REPEAT_LABEL } from './types';
import { WEEKDAYS, addDays, diffDays, formatDay, newId } from './dates';
import { endBefore, expandEvent, withoutDate } from './recurrence';

export type RepeatScope = 'one' | 'after' | 'all';

/** 이 회차를 지운 뒤의 모습. null 이면 일정을 통째로 지운다(남는 회차가 없어도) */
export function removeScope(e: CalEvent, date: string, scope: RepeatScope): CalEvent | null {
  if (scope === 'all') return null;
  const next = scope === 'one' ? withoutDate(e, date) : endBefore(e, date);
  if (!next) return null;
  return next.repeatUntil && !expandEvent(next, next.startDate, next.repeatUntil).length ? null : next;
}

/** '이 날만 고치기': 이 회차를 반복 없는 따로 된 일정으로 떼어 낸 모습(저장할 때 원래 일정에서 그날을 뺀다) */
export function detach(e: CalEvent, date: string): CalEvent {
  const now = new Date().toISOString();
  const { repeatEvery: _e, repeatUntil: _u, skipDates: _s, ...rest } = e;
  return {
    ...rest,
    id: newId(),
    startDate: date,
    endDate: addDays(date, Math.max(0, diffDays(e.endDate, e.startDate))),
    repeat: 'none',
    repeatDays: [],
    lunarMonth: null,
    lunarDay: null,
    lunarLeap: false,
    isAnniversary: false,
    annKind: null,
    countDays: null,
    annFor: null,
    starred: false,
    checklist: e.checklist.map((c) => ({ ...c, id: newId() })),
    sourceUid: null,
    createdBy: null,
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** '매주 월·수', '2주마다 금 · 3월 31일까지' */
export function repeatText(e: CalEvent): string {
  if (e.repeat === 'none') return '';
  const days = e.repeatDays.length ? e.repeatDays : [];
  const every = e.repeat === 'weekly' && (e.repeatEvery ?? 1) > 1 ? `${e.repeatEvery}주마다` : REPEAT_LABEL[e.repeat];
  const head = e.repeat === 'weekly' && (days.length > 1 || (e.repeatEvery ?? 1) > 1) ? `${every}${days.length ? ` ${days.map((d) => WEEKDAYS[d]).join('·')}` : ''}` : every;
  return `${head} 반복${e.repeatUntil ? ` · ${formatDay(e.repeatUntil, e.repeatUntil.slice(0, 4) !== e.startDate.slice(0, 4)).replace(/ \(.\)$/, '')}까지` : ''}`;
}
