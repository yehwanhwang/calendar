// 기념일 규칙: 화면(웹)과 서버(미리 알림·아이디어)가 같이 쓴다. 네이티브 앱은 domain/Anniversaries.kt 가 같은 규칙.
import type { AnnKind, CalEvent } from './types';
import { addDays, diffDays, parts } from './dates';
import { solarToLunar } from './lunar';
import { nextOccurrence } from './recurrence';

export interface AnniversaryInfo {
  event: CalEvent;
  date: string; // 다가오는 회차
  dday: number; // 0 = 오늘
  years: number; // N주년 (0이면 표시 안 함)
  /** 날 세기 기념일이면 그날이 며칠째인지 (100일 등). 아니면 0 */
  days: number;
  kind: AnnKind;
  /** 화면·알림에 쓰는 이름: '사귄 날 100일', '결혼기념일 3주년', '예빵 생일' */
  label: string;
  /** 회차를 가리키는 키 (아이디어 캐시·알림 중복 막기) */
  key: string;
}

export const DEFAULT_REMIND = [14, 7, 1, 0];
export const REMIND_CHOICES = [30, 14, 7, 3, 1, 0];

export function annKind(e: CalEvent): AnnKind {
  return e.annKind ?? 'other';
}

/** 날을 세는 기념일인가 (사귄 날은 따로 끄지 않으면 센다) */
export function countsDays(e: CalEvent): boolean {
  return e.countDays ?? annKind(e) === 'dating';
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

/** 사귄 날을 1일로 센다 (한국식) */
export function dayNumber(event: CalEvent, date: string): number {
  return diffDays(date, event.startDate) + 1;
}

/** 챙길 만한 날: 100일 단위는 1000일까지, 그 뒤는 1000일 단위 */
export function isMilestone(n: number): boolean {
  return n > 0 && ((n % 100 === 0 && n <= 1000) || n % 1000 === 0);
}

export function ddayLabel(dday: number): string {
  if (dday === 0) return 'D-day';
  return dday > 0 ? `D-${dday}` : `D+${-dday}`;
}

function yearlyLabel(e: CalEvent, years: number): string {
  const kind = annKind(e);
  if (kind === 'birthday' || years <= 0) return e.title;
  return `${e.title} ${years}주년`;
}

/** [from, to] 안의 날 세기 회차 (100일, 200일 …) */
export function milestonesBetween(e: CalEvent, from: string, to: string): Array<{ date: string; days: number }> {
  const out: Array<{ date: string; days: number }> = [];
  const first = Math.max(1, dayNumber(e, from));
  const last = dayNumber(e, to);
  let n = Math.ceil(first / 100) * 100;
  while (n <= last) {
    if (isMilestone(n)) out.push({ date: addDays(e.startDate, n - 1), days: n });
    n += 100;
  }
  return out;
}

/** 다가오는 기념일(매년 회차 + 100일 단위), 가까운 순 */
export function upcomingAnniversaries(events: CalEvent[], today: string, withinDays = 366): AnniversaryInfo[] {
  const out: AnniversaryInfo[] = [];
  const to = addDays(today, withinDays);
  for (const e of events) {
    if (!e.isAnniversary) continue;
    const kind = annKind(e);
    const o = nextOccurrence(e, today, withinDays);
    if (o) {
      const dday = diffDays(o.date, today);
      if (dday <= withinDays) {
        const years = yearsAt(e, o.date);
        out.push({ event: e, date: o.date, dday: Math.max(0, dday), years, days: 0, kind, label: yearlyLabel(e, years), key: `${e.id}:${o.date}` });
      }
    }
    if (countsDays(e)) {
      for (const m of milestonesBetween(e, today, to)) {
        // 매년 회차와 같은 날이면 하나만 (1000일이 주년과 겹치는 일은 거의 없지만)
        if (out.some((x) => x.event.id === e.id && x.date === m.date)) continue;
        out.push({ event: e, date: m.date, dday: diffDays(m.date, today), years: 0, days: m.days, kind, label: `${e.title} ${m.days}일`, key: `${e.id}:${m.date}` });
      }
    }
  }
  return out.sort((a, b) => a.dday - b.dday || a.label.localeCompare(b.label));
}

/** 오늘 알려야 할 기념일: dday 가 remind 안에 있는 것 */
export function dueReminders(events: CalEvent[], today: string, remind: number[] = DEFAULT_REMIND): AnniversaryInfo[] {
  const max = Math.max(0, ...remind);
  return upcomingAnniversaries(events, today, max).filter((a) => remind.includes(a.dday));
}

export function reminderText(a: AnniversaryInfo, ideas?: { gifts?: Array<{ name: string }> } | null): { title: string; body: string } {
  const when = a.dday === 0 ? '오늘이에요' : a.dday === 1 ? '내일이에요' : `${a.dday}일 남았어요`;
  const [, m, d] = a.date.split('-').map(Number);
  const gift = ideas?.gifts?.[0]?.name;
  const head = a.dday === 0 ? '오늘 하루 둘이 즐겁게 보내요.' : `${m}월 ${d}일이에요.`;
  const body = gift ? `${head} 선물 아이디어: ${gift} 외 더 보기` : `${head} 선물·장소 아이디어를 앱에서 볼 수 있어요.`;
  return { title: `${a.label} ${when}`, body };
}
