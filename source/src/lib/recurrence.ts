import type { CalEvent, Occurrence } from './types';
import { addDays, addMonths, diffDays, isValidDate, parts, toDayNum, weekday, ymd } from './dates';
import { lunarToSolar, solarToLunar } from './lunar';

function overlaps(start: string, end: string, rangeStart: string, rangeEnd: string): boolean {
  return start <= rangeEnd && end >= rangeStart;
}

function occ(event: CalEvent, date: string, span: number): Occurrence {
  return { event, date, endDate: addDays(date, span), key: `${event.id}:${date}` };
}

/** 한 일정의 회차를 [rangeStart, rangeEnd] 안에서 펼친다 */
export function expandEvent(event: CalEvent, rangeStart: string, rangeEnd: string): Occurrence[] {
  const span = Math.max(0, diffDays(event.endDate, event.startDate));
  const out: Occurrence[] = [];
  const skip = event.skipDates?.length ? new Set(event.skipDates) : null;
  const until = event.repeat !== 'none' ? (event.repeatUntil ?? null) : null;
  if (until && addDays(until, span) < rangeStart) return out;
  const push = (date: string) => {
    if (date < event.startDate || (until && date > until) || skip?.has(date)) return;
    const end = addDays(date, span);
    if (overlaps(date, end, rangeStart, rangeEnd)) out.push(occ(event, date, span));
  };

  switch (event.repeat) {
    case 'none':
      push(event.startDate);
      break;
    case 'daily':
    case 'weekly': {
      const days = event.repeat === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : event.repeatDays.length ? event.repeatDays : [weekday(event.startDate)];
      const from = addDays(rangeStart, -span) > event.startDate ? addDays(rangeStart, -span) : event.startDate;
      // 격주: 시작한 주(일요일부터)를 첫 주로 세어 every 주마다
      const every = event.repeat === 'weekly' ? Math.max(1, event.repeatEvery ?? 1) : 1;
      const week0 = toDayNum(event.startDate) - weekday(event.startDate);
      let wd = weekday(from);
      for (let d = from; d <= rangeEnd; d = addDays(d, 1), wd = (wd + 1) % 7) {
        if (days.includes(wd) && (every === 1 || Math.floor((toDayNum(d) - week0) / 7) % every === 0)) push(d);
      }
      break;
    }
    case 'monthly': {
      const s = parts(event.startDate);
      const rs = parts(addDays(rangeStart, -span));
      const re = parts(rangeEnd);
      let cur = { y: rs.y, m: rs.m };
      while (cur.y * 12 + cur.m <= re.y * 12 + re.m) {
        if (isValidDate(cur.y, cur.m, s.d)) push(ymd(cur.y, cur.m, s.d));
        cur = addMonths(cur.y, cur.m, 1);
      }
      break;
    }
    case 'yearly': {
      const s = parts(event.startDate);
      const fromY = parts(addDays(rangeStart, -span)).y;
      const toY = parts(rangeEnd).y;
      for (let y = fromY; y <= toY; y++) {
        if (isValidDate(y, s.m, s.d)) push(ymd(y, s.m, s.d));
      }
      break;
    }
    case 'lunar_yearly': {
      const lm = event.lunarMonth ?? solarToLunar(event.startDate)?.month;
      const ld = event.lunarDay ?? solarToLunar(event.startDate)?.day;
      if (!lm || !ld) {
        push(event.startDate);
        break;
      }
      // 음력 연도는 양력 연도보다 한 해 늦게 끝날 수 있어 앞뒤로 한 해씩 더 본다
      const fromY = parts(addDays(rangeStart, -span)).y - 1;
      const toY = parts(rangeEnd).y;
      for (let y = fromY; y <= toY; y++) {
        const solar = lunarToSolar(y, lm, ld, event.lunarLeap);
        if (solar) push(solar);
      }
      break;
    }
  }
  return out;
}

export function expandAll(events: CalEvent[], rangeStart: string, rangeEnd: string): Occurrence[] {
  const out: Occurrence[] = [];
  for (const e of events) out.push(...expandEvent(e, rangeStart, rangeEnd));
  return out.sort(compareOcc);
}

/** 여러 날·하루 종일 먼저, 그다음 시작 시각 순 */
export function compareOcc(a: Occurrence, b: Occurrence): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const aAll = a.event.startTime ? 1 : 0;
  const bAll = b.event.startTime ? 1 : 0;
  if (aAll !== bAll) return aAll - bAll;
  const at = a.event.startTime ?? '';
  const bt = b.event.startTime ?? '';
  if (at !== bt) return at < bt ? -1 : 1;
  return a.event.title.localeCompare(b.event.title, 'ko');
}

export function onDay(list: Occurrence[], date: string): Occurrence[] {
  return list.filter((o) => o.date <= date && o.endDate >= date).sort(compareOcc);
}

/** 오늘 이후 가장 가까운 회차 (없으면 null) */
export function nextOccurrence(event: CalEvent, from: string, horizonDays = 800): Occurrence | null {
  const list = expandEvent(event, from, addDays(from, horizonDays)).filter((o) => o.endDate >= from);
  list.sort(compareOcc);
  return list[0] ?? null;
}

/** 특정 날짜를 포함하는 회차 (일정 방을 회차 날짜로 열 때) */
export function occurrenceAt(event: CalEvent, date: string | null): Occurrence {
  if (date) {
    const hit = expandEvent(event, date, date).find((o) => o.date <= date && o.endDate >= date);
    if (hit) return hit;
  }
  const span = Math.max(0, diffDays(event.endDate, event.startDate));
  return occ(event, event.startDate, span);
}

/** 반복 일정에서 이 회차만 뺀 모습(되풀이는 그대로) */
export const withoutDate = (event: CalEvent, date: string): CalEvent => ({ ...event, skipDates: [...new Set([...(event.skipDates ?? []), date])].sort() });

/** 이 회차부터 뒤를 모두 끝낸 모습. 첫 회차면 null(통째로 지우면 된다) */
export const endBefore = (event: CalEvent, date: string): CalEvent | null => (date <= event.startDate ? null : { ...event, repeatUntil: addDays(date, -1) });
