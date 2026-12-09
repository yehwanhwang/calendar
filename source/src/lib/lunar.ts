import KoreanLunarCalendar from 'korean-lunar-calendar';
import { parts, ymd } from './dates';
import type { CalEvent } from './types';

export interface LunarDate {
  year: number;
  month: number;
  day: number;
  leap: boolean;
}

const cal = new KoreanLunarCalendar();

/** 양력 → 음력. 범위를 벗어나면 null */
export function solarToLunar(date: string): LunarDate | null {
  const { y, m, d } = parts(date);
  if (!cal.setSolarDate(y, m, d)) return null;
  const l = cal.getLunarCalendar();
  return { year: l.year, month: l.month, day: l.day, leap: Boolean(l.intercalation) };
}

/**
 * 음력 → 양력.
 * 윤달이 없는 해는 평달로, 30일이 없는 작은달은 29일로 맞춘다 (생신·제사를 챙기는 일반적인 방식).
 */
export function lunarToSolar(year: number, month: number, day: number, leap = false): string | null {
  const tries: Array<[number, boolean]> = [
    [day, leap],
    [day, false],
    [day - 1, leap],
    [day - 1, false],
  ];
  for (const [dd, lp] of tries) {
    if (dd < 1) continue;
    if (cal.setLunarDate(year, month, dd, lp)) {
      const s = cal.getSolarCalendar();
      return ymd(s.year, s.month, s.day);
    }
  }
  return null;
}

export function formatLunar(month: number, day: number, leap: boolean): string {
  return `음력 ${leap ? '윤' : ''}${month}월 ${day}일`;
}

/** 음력 반복을 고를 때 시작일의 음력 날짜를 채워 둔다 */
export function withLunar(e: CalEvent): CalEvent {
  if (e.repeat !== 'lunar_yearly') return { ...e, lunarMonth: null, lunarDay: null, lunarLeap: false };
  if (e.lunarMonth && e.lunarDay) return e;
  const l = solarToLunar(e.startDate);
  return l ? { ...e, lunarMonth: l.month, lunarDay: l.day, lunarLeap: l.leap } : e;
}
