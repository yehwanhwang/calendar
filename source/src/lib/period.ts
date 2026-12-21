// 생리 기록(member.prefs.marks.period = 피가 있던 날 목록)으로 기간·주기를 읽고 다음 예정일을 짐작한다.
// 앱 domain/Period.kt 와 같은 규칙. 설정은 없다: 지난 기록 평균, 기록이 없으면 기본값.
import { addDays, diffDays } from './dates';

/** 기록이 없을 때 기간·주기 */
export const PERIOD_LEN = 5;
export const PERIOD_CYCLE = 28;
/** 평균에 쓰는 최근 기록 수 */
const LOOK = 6;
/** 이보다 짧거나 긴 간격은 빠뜨린 기록으로 보고 주기 평균에서 뺀다 */
const GAP_MIN = 15;
const GAP_MAX = 60;
/**
 * 달력 숫자의 생리 원은 켤 때만 보인다(2026-12-21 사용자 '항상 원으로 보이면 지저분, 원할 때만').
 * 카테고리 보기에서 켜면 prefs.hidden 에 이 값을 둔다(사람마다, 기본 꺼짐). 띠의 D-day 는 늘 보인다
 */
export const PERIOD_SHOW = '~period';
/** 달력 위 띠에는 예정일이 이만큼 남았을 때부터 보인다 */
export const PERIOD_BAND_DAYS = 7;

export interface PeriodRun {
  start: string;
  end: string;
}

/** 날짜 목록 → 이어진 날끼리 묶은 기간(오래된 것부터) */
export function periodRuns(dates: readonly string[] | undefined | null): PeriodRun[] {
  const list = [...new Set(dates ?? [])].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const out: PeriodRun[] = [];
  for (const d of list) {
    const last = out[out.length - 1];
    if (last && addDays(last.end, 1) === d) last.end = d;
    else out.push({ start: d, end: d });
  }
  return out;
}

const avg = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);

/** 지난 기록 평균 기간(일)·주기(일). 기록이 모자라면 기본값 */
export function periodStats(dates: readonly string[] | undefined | null): { length: number; cycle: number } {
  const runs = periodRuns(dates).slice(-LOOK - 1);
  const lens = runs.slice(-LOOK).map((r) => diffDays(r.end, r.start) + 1);
  const gaps: number[] = [];
  for (let i = 1; i < runs.length; i++) {
    const g = diffDays(runs[i].start, runs[i - 1].start);
    if (g >= GAP_MIN && g <= GAP_MAX) gaps.push(g);
  }
  return {
    length: lens.length ? Math.min(10, Math.max(2, avg(lens))) : PERIOD_LEN,
    cycle: gaps.length ? avg(gaps) : PERIOD_CYCLE,
  };
}

/**
 * 다음 예정 기간 count 개. 마지막 기록 시작일 + 주기. 예정 기간이 다 지났는데 기록이 없으면 다음 주기로 넘긴다.
 */
export function predictPeriods(dates: readonly string[] | undefined | null, today: string, count = 3): PeriodRun[] {
  const runs = periodRuns(dates);
  const last = runs[runs.length - 1];
  if (!last) return [];
  const { length, cycle } = periodStats(dates);
  let start = addDays(last.start, cycle);
  while (start <= last.end) start = addDays(start, cycle);
  while (addDays(start, length - 1) < today) start = addDays(start, cycle);
  const out: PeriodRun[] = [];
  for (let i = 0; i < count; i++, start = addDays(start, cycle)) out.push({ start, end: addDays(start, length - 1) });
  return out;
}

export interface PeriodView {
  /** 기록한 날 → 그 기간의 며칠째 */
  rec: Map<string, number>;
  /** 예정일 */
  pred: Set<string>;
}

/** 달력에 그릴 것: 기록한 날과 예정일(기록과 겹치는 예정일은 뺀다). 여러 사람 기록을 합친다 */
export function periodView(lists: (readonly string[] | undefined | null)[], today: string): PeriodView {
  const rec = new Map<string, number>();
  const pred = new Set<string>();
  for (const dates of lists) {
    for (const r of periodRuns(dates)) for (let d = r.start, n = 1; d <= r.end; d = addDays(d, 1), n++) rec.set(d, n);
    for (const r of predictPeriods(dates, today)) for (let d = r.start; d <= r.end; d = addDays(d, 1)) pred.add(d);
  }
  for (const d of rec.keys()) pred.delete(d);
  return { rec, pred };
}

/** 하루 목록·읽어 주는 말에 쓰는 한 마디: '생리 2일째' / '생리 예정' */
export function periodLabel(v: PeriodView, date: string): string {
  const n = v.rec.get(date);
  if (n) return `생리 ${n}일째`;
  return v.pred.has(date) ? '생리 예정' : '';
}

/**
 * 달력 위 띠: 다음 예정일이 PERIOD_BAND_DAYS 안이면 { date, dday }. 지금 기록한 기간 안이면 없음.
 * 예정일이 지났는데 아직 기록이 없으면(예정 기간 안) dday 0.
 */
export function periodBand(lists: (readonly string[] | undefined | null)[], today: string): { date: string; dday: number } | null {
  let best: { date: string; dday: number } | null = null;
  for (const dates of lists) {
    const runs = periodRuns(dates);
    if (runs.some((r) => r.start <= today && today <= r.end)) continue;
    const next = predictPeriods(dates, today, 1)[0];
    if (!next) continue;
    const dday = Math.max(0, diffDays(next.start, today));
    if (dday > PERIOD_BAND_DAYS) continue;
    if (!best || dday < best.dday) best = { date: next.start, dday };
  }
  return best;
}

/**
 * 표시하기에서 날짜를 눌렀을 때 바뀐 기록.
 * 빈 날: 전날이 기록한 날이면 그날만 이어 붙이고, 아니면 시작일로 보고 평균 기간만큼 채운다(다른 기록에 닿으면 거기까지).
 * 기록한 날: 시작일이면 그 기간을 통째로 빼고, 마지막 날이면 그날만 빼고, 가운데면 그날을 마지막 날로(뒤를 뺀다).
 */
export function togglePeriod(dates: readonly string[], date: string): string[] {
  const set = new Set(dates);
  const run = periodRuns(dates).find((r) => r.start <= date && date <= r.end);
  if (run) {
    if (date === run.start) for (let d = run.start; d <= run.end; d = addDays(d, 1)) set.delete(d);
    else if (date === run.end) set.delete(date);
    else for (let d = addDays(date, 1); d <= run.end; d = addDays(d, 1)) set.delete(d);
  } else if (set.has(addDays(date, -1))) {
    set.add(date);
  } else {
    const { length } = periodStats(dates);
    for (let i = 0, d = date; i < length && !set.has(d); i++, d = addDays(d, 1)) set.add(d);
  }
  return [...set].sort();
}
