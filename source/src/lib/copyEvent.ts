import type { CalEvent } from './types';
import { addDays, diffDays, newId } from './dates';
import { withLunar } from './lunar';

/** 일정을 다른 날로 복사한 것(앱 Repo.copyEventTo 와 같은 규칙): 내용 그대로, 준비물 체크는 풀고 새 id */
export function copyEvent(src: CalEvent, date: string): CalEvent {
  const now = new Date().toISOString();
  return withLunar({
    ...src,
    id: newId(),
    startDate: date,
    endDate: addDays(date, Math.max(0, diffDays(src.endDate, src.startDate))),
    checklist: src.checklist.map((c) => ({ ...c, id: newId(), done: false, doneBy: null })),
    lunarMonth: null,
    lunarDay: null,
    lunarLeap: false,
    skipDates: [],
    repeatUntil: src.repeatUntil && src.repeatUntil >= date ? src.repeatUntil : null,
    sourceUid: null,
    createdBy: null,
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
  });
}
