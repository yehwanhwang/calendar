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
  /** 두 사람 생일이 같은 날이라 하나로 합친 회차 */
  together?: boolean;
  /** 매년 돌아오는 기념일이 아닌 하트 일정(알림·제안 없음) */
  star?: boolean;
  /** 생리 예정일(일정이 아니라 표시하기의 생리 기록에서 짐작, 띠에만) */
  period?: boolean;
}

/** 알림: 2주 전(일정 제안)과 당일(축하) 두 번만 */
export const REMIND = [14, 0];

export function annKind(e: CalEvent): AnnKind {
  return e.annKind ?? 'other';
}

/** '100일', '200일 기념', '1000일' 처럼 날 세기를 챙긴 일정 제목 */
const DAYCOUNT = /(\d{3,4})\s*일(?!정)/;
export function isDayCountTitle(title: string): boolean {
  const m = DAYCOUNT.exec(title);
  return !!m && Number(m[1]) % 100 === 0;
}

/**
 * 두 사람이 날 세기(100일·200일…)를 챙기는 커플인지: 지난 일정에 '100일' 같은 제목이 있으면.
 * 결혼기념일이 있으면 사귄 날은 세지 않는다(결혼하면 결혼기념일을 챙기니까).
 */
export function dayCountContext(events: CalEvent[]): { celebrates: boolean; married: boolean } {
  return {
    celebrates: events.some((e) => isDayCountTitle(e.title)),
    married: events.some((e) => e.isAnniversary && e.annKind === 'wedding'),
  };
}

/** 날을 세는 기념일인가. 직접 켜고 끈 값이 먼저, 아니면 사귄 날이면서 두 사람이 날 세기를 챙겨 왔고 결혼 전일 때만 */
export function countsDays(e: CalEvent, ctx: { celebrates: boolean; married: boolean } = { celebrates: false, married: false }): boolean {
  if (e.countDays === true || e.countDays === false) return e.countDays;
  return annKind(e) === 'dating' && ctx.celebrates && !ctx.married;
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
  const ctx = dayCountContext(events);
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
    if (countsDays(e, ctx)) {
      for (const m of milestonesBetween(e, today, to)) {
        // 매년 회차와 같은 날이면 하나만 (1000일이 주년과 겹치는 일은 거의 없지만)
        if (out.some((x) => x.event.id === e.id && x.date === m.date)) continue;
        out.push({ event: e, date: m.date, dday: diffDays(m.date, today), years: 0, days: m.days, kind, label: `${e.title} ${m.days}일`, key: `${e.id}:${m.date}` });
      }
    }
  }
  return out.sort((a, b) => a.dday - b.dday || a.label.localeCompare(b.label));
}

/** 하트를 켠 일정인가 (제목 옆 하트 하나로 통일: 달력 위 띠에 D-day 로 보인다) */
export function isHearted(e: CalEvent): boolean {
  return e.isAnniversary || e.starred === true;
}

/** 제목으로 기념일 종류를 짐작한다(설정 칩을 없애서). 이미 정해 둔 종류가 있으면 그대로 */
export function guessAnnKind(e: CalEvent): AnnKind {
  if (e.annKind) return e.annKind;
  if (/결혼\s*기념/.test(e.title)) return 'wedding';
  if (/생일|생신/.test(e.title)) return 'birthday';
  return 'other';
}

/**
 * 하트를 켜고 끈 결과. 설정은 하트 하나뿐이고 나머지는 일정을 읽어 정한다:
 * 매년(음력 매년) 돌아오는 하트 일정 = 기념일(isAnniversary: N주년, 2주 전·당일 알림),
 * 그 밖의 하트 일정 = 기다리는 날(starred: D-day 만, 알림 없음).
 */
export function applyHeart<T extends CalEvent>(e: T, on: boolean): T {
  if (!on) return { ...e, isAnniversary: false, starred: false };
  const yearly = e.repeat === 'yearly' || e.repeat === 'lunar_yearly';
  if (yearly) return { ...e, isAnniversary: true, starred: false, annKind: guessAnnKind(e) };
  return { ...e, isAnniversary: false, starred: true };
}

/**
 * 하트 켠 일정 중 기념일(매년)이 아닌 것: 다가오는 회차 하나씩. 여러 날 일정은 끝날 때까지 D-day.
 * 알림은 없다(기념일 알림 dueReminders 와 따로).
 */
export function upcomingStarred(events: CalEvent[], today: string, withinDays = 366): AnniversaryInfo[] {
  const out: AnniversaryInfo[] = [];
  for (const e of events) {
    if (!e.starred || e.isAnniversary) continue;
    const o = nextOccurrence(e, today, withinDays);
    if (!o) continue;
    const dday = Math.max(0, diffDays(o.date, today));
    if (dday > withinDays) continue;
    out.push({ event: e, date: o.date, dday, years: 0, days: 0, kind: 'other', label: e.title, key: `${e.id}:${o.date}`, star: true });
  }
  return out;
}

/**
 * 달력 위 띠는 이만큼 남은 날부터 보인다(2026-12-18 사용자: 너무 많이 남은 D-day 는 벌써 봐도 의미 없다).
 * 띠를 눌러 여는 '다가오는 날' 목록은 그대로 1년 넘게 보인다.
 */
export const BAND_DAYS = 30;

/** 달력 위 띠·목록: 하트 켠 일정(기념일 + 기다리는 날)을 가까운 순으로 */
export function upcomingDays(events: CalEvent[], today: string, withinDays = 366): AnniversaryInfo[] {
  return [...upcomingAnniversaries(events, today, withinDays), ...upcomingStarred(events, today, withinDays)].sort(
    (a, b) => a.dday - b.dday || a.label.localeCompare(b.label),
  );
}

/** 오늘 알려야 할 기념일: 2주 전과 당일 */
export function dueReminders(events: CalEvent[], today: string): AnniversaryInfo[] {
  return mergeSameDayBirthdays(upcomingAnniversaries(events, today, Math.max(...REMIND)).filter((a) => REMIND.includes(a.dday)));
}

/** 같은 날 생일 둘은 하나로: '둘의 생일' (알림이 두 번 오지 않게) */
export function mergeSameDayBirthdays(list: AnniversaryInfo[]): AnniversaryInfo[] {
  const out: AnniversaryInfo[] = [];
  for (const a of list) {
    const twin = a.kind === 'birthday' ? out.find((x) => x.kind === 'birthday' && x.date === a.date) : undefined;
    if (twin) {
      twin.together = true;
      twin.label = '둘의 생일';
    } else out.push({ ...a });
  }
  return out;
}

const dayText = (d: string) => {
  const { m, d: dd } = parts(d);
  return `${m}월 ${dd}일(${'일월화수목금토'[new Date(Date.UTC(parts(d).y, m - 1, dd)).getUTCDay()]})`;
};

/** 알림 문구. 2주 전에는 일정 제안 하나를, 당일에는 가벼운 축하만 */
export function reminderText(a: AnniversaryInfo, plan?: { date?: string; title?: string } | null, solo = false, mine = false): { title: string; body: string } {
  if (a.dday === 0) {
    // 혼자 쓰는 캘린더의 생일은 내 생일(mine)일 수도, 챙기는 사람 생일일 수도 있다
    const body = solo
      ? a.kind === 'birthday' ? (mine ? '생일 축하해요! 오늘 하루 즐겁게 보내요.' : '잊지 말고 축하해 줘요.') : '축하해요! 좋은 하루 보내요.'
      : a.together ? '두 분 생일 축하해요! 함께 즐거운 하루 보내요.' : a.kind === 'birthday' ? '생일 축하해요! 오늘 하루 즐겁게 보내요.' : '축하해요! 둘이 좋은 하루 보내요.';
    return { title: `오늘은 ${a.label}이에요`, body };
  }
  const head = `${a.label}까지 ${a.dday === 14 ? '2주' : `${a.dday}일`} 남았어요`;
  const body =
    plan?.title && plan.date && /^\d{4}-\d{2}-\d{2}$/.test(plan.date)
      ? `이런 일정은 어때요? ${dayText(plan.date)} ${plan.title}`
      : `${dayText(a.date)}이에요. 미리 일정을 잡아 둬요.`;
  return { title: head, body };
}
