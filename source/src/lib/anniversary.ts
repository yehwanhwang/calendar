import type { CalEvent } from './types';
import { diffDays, parts } from './dates';
import { solarToLunar } from './lunar';
import { nextOccurrence } from './recurrence';

export interface AnniversaryInfo {
  event: CalEvent;
  date: string; // 다가오는 회차
  dday: number; // 0 = 오늘
  years: number; // N주년 (0이면 표시 안 함)
}

export function yearsAt(event: CalEvent, date: string): number {
  if (event.repeat === 'lunar_yearly') {
    const a = solarToLunar(event.startDate);
    const b = solarToLunar(date);
    if (a && b) return b.year - a.year;
  }
  if (event.repeat === 'yearly' || event.repeat === 'lunar_yearly') {
    return parts(date).y - parts(event.startDate).y;
  }
  return 0;
}

export function ddayLabel(dday: number): string {
  if (dday === 0) return 'D-day';
  return dday > 0 ? `D-${dday}` : `D+${-dday}`;
}

/** 다가오는 기념일, 가까운 순 */
export function upcomingAnniversaries(events: CalEvent[], today: string, withinDays = 366): AnniversaryInfo[] {
  const out: AnniversaryInfo[] = [];
  for (const e of events) {
    if (!e.isAnniversary) continue;
    const o = nextOccurrence(e, today, withinDays);
    if (!o) continue;
    const dday = diffDays(o.date, today);
    if (dday > withinDays) continue;
    out.push({ event: e, date: o.date, dday: Math.max(0, dday), years: yearsAt(e, o.date) });
  }
  return out.sort((a, b) => a.dday - b.dday);
}
