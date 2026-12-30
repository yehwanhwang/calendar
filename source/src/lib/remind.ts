// 일정 미리 알림(서버·웹 공용, 앱은 domain/Remind.kt 와 같게).
// 시각이 있는 일정은 시작 n분 전, 하루 종일 일정은 그날 오전 9시를 기준으로 n분 전에 알린다.
import type { CalEvent } from './types';
import { addDays } from './dates';
import { expandEvent } from './recurrence';

export const ALL_DAY_AT = '09:00';
export const REMIND_MAX = 7 * 1440;
/** 고를 수 있는 것(값, 이름) */
export const REMIND_TIMED: Array<[number, string]> = [[0, '시작할 때'], [10, '10분 전'], [30, '30분 전'], [60, '1시간 전'], [1440, '하루 전']];
export const REMIND_ALL_DAY: Array<[number, string]> = [[0, '당일 오전 9시'], [1440, '하루 전 오전 9시']];

export function remindLabel(e: Pick<CalEvent, 'remind' | 'startTime'>): string {
  if (e.remind == null) return '';
  const hit = (e.startTime ? REMIND_TIMED : REMIND_ALL_DAY).find(([v]) => v === e.remind);
  if (hit) return hit[1];
  return e.remind % 1440 === 0 ? `${e.remind / 1440}일 전` : e.remind % 60 === 0 ? `${e.remind / 60}시간 전` : `${e.remind}분 전`;
}

/** 하루 종일 ↔ 시간 있는 일정으로 바꿀 때: 고를 수 없는 값은 가장 가까운 것으로 */
export function fitRemind(remind: number | null | undefined, allDay: boolean): number | null {
  if (remind == null) return null;
  return allDay && remind % 1440 !== 0 ? 0 : remind;
}

const at = (date: string, time: string | null) => Date.parse(`${date}T${time ?? ALL_DAY_AT}:00+09:00`);

export interface DueRemind {
  event: CalEvent;
  date: string;
  /** 알릴 때(ms) */
  at: number;
}

/** (after, before] 사이에 알릴 것들(이른 것부터). 날짜는 한국 시간 기준 */
export function reminds(events: CalEvent[], after: number, before: number): DueRemind[] {
  const day = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
  const out: DueRemind[] = [];
  for (const e of events) {
    if (e.remind == null) continue;
    const lead = e.remind * 60_000;
    for (const o of expandEvent(e, addDays(day(after + lead), -1), addDays(day(before + lead), 1))) {
      const t = at(o.date, e.startTime) - lead;
      if (t > after && t <= before) out.push({ event: e, date: o.date, at: t });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** 알림 글: '1시간 뒤 · 14:00 · 강남역' */
export function remindText(r: DueRemind): string {
  const { event: e } = r;
  const m = e.remind ?? 0;
  const when = m === 0 ? (e.startTime ? '지금 시작해요' : '오늘이에요') : m === 1440 ? '내일이에요' : m % 1440 === 0 ? `${m / 1440}일 뒤예요` : m % 60 === 0 ? `${m / 60}시간 뒤예요` : `${m}분 뒤예요`;
  return [when, e.startTime ?? '', e.place?.trim() ?? ''].filter(Boolean).join(' · ');
}
