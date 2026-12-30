// 날짜는 'YYYY-MM-DD' 문자열, 계산은 UTC 기준 일(day) 번호로 해서 시간대 영향을 없앤다.
const DAY = 86_400_000;
const KST = 9 * 3_600_000;

export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function ymd(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function parts(date: string): { y: number; m: number; d: number } {
  return { y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)), d: Number(date.slice(8, 10)) };
}

export function toDayNum(date: string): number {
  const { y, m, d } = parts(date);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
}

export function fromDayNum(n: number): string {
  return new Date(n * DAY).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return fromDayNum(toDayNum(date) + days);
}

export function diffDays(a: string, b: string): number {
  return toDayNum(a) - toDayNum(b);
}

export function weekday(date: string): number {
  return new Date(toDayNum(date) * DAY).getUTCDay();
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isValidDate(y: number, m: number, d: number): boolean {
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

/** 한국 시간 기준 오늘 */
export function todayKST(now: number = Date.now()): string {
  return new Date(now + KST).toISOString().slice(0, 10);
}

/** 한국 시간 기준 지금 시각 HH:MM */
export function nowTimeKST(now: number = Date.now()): string {
  return new Date(now + KST).toISOString().slice(11, 16);
}

/** 이 기기 시간대의 시각을 'UTC 인 것처럼' 옮긴 값. 화면의 오늘·시각은 여행지에서도 폰 시계를 따른다(서버는 늘 한국 시간) */
const localIso = (now: number) => new Date(now - new Date(now).getTimezoneOffset() * 60_000).toISOString();

/** 이 기기 시계 기준 오늘(화면용) */
export function todayLocal(now: number = Date.now()): string {
  return localIso(now).slice(0, 10);
}

/** 이 기기 시계 기준 지금 시각 HH:MM(화면용) */
export function nowTimeLocal(now: number = Date.now()): string {
  return localIso(now).slice(11, 16);
}

export function addMonths(y: number, m: number, delta: number): { y: number; m: number } {
  const idx = y * 12 + (m - 1) + delta;
  return { y: Math.floor(idx / 12), m: (idx % 12) + 1 };
}

/** 12월 5일 (토) */
export function formatDay(date: string, withYear = false): string {
  const { y, m, d } = parts(date);
  const head = withYear ? `${y}년 ` : '';
  return `${head}${m}월 ${d}일 (${WEEKDAYS[weekday(date)]})`;
}

/** 오후 2:30 같은 표기 대신 14:30 그대로 — 둘만 보는 앱이라 짧게 */
export function formatTime(t: string | null): string {
  return t ? t.slice(0, 5) : '';
}

/** 회차의 날짜·시간 한 줄 */
export function formatSpan(date: string, endDate: string, startTime: string | null, endTime: string | null): string {
  const sameDay = date === endDate;
  if (!startTime) {
    return sameDay ? `${formatDay(date)} · 하루 종일` : `${formatDay(date)} – ${formatDay(endDate)}`;
  }
  if (sameDay) return `${formatDay(date)} ${formatTime(startTime)}–${formatTime(endTime)}`;
  return `${formatDay(date)} ${formatTime(startTime)} – ${formatDay(endDate)} ${formatTime(endTime)}`;
}

/** ISO 시각 → 12.5 14:30 같은 짧은 표기 (이 기기 시계) */
export function formatStamp(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const k = localIso(t);
  return `${Number(k.slice(5, 7))}.${Number(k.slice(8, 10))} ${k.slice(11, 16)}`;
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}
