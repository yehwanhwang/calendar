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
/** 배란은 다음 시작일 14일 전, 가임기는 배란 5일 전부터 다음 날까지로 본다 */
const OVULATION = 14;
const FERTILE_BEFORE = 5;
const FERTILE_AFTER = 1;
/** 예정일이 지났는데 기록이 없을 때 '늦어지고 있다'고 보는 날 수. 더 지나면 기록을 빠뜨린 것으로 본다 */
const LATE_MAX = 20;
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

/** 하루이틀 빈 날은 같은 생리로 본다(두 번 눌러 가운데 하루를 빼도 예정일이 흔들리지 않게) */
const HOLE = 2;

/** 이어진 기간을 생리 한 번씩으로 묶은 것: 사이가 HOLE 일 안이면 하나. 평균·예정일·지난 기록은 이것으로 센다(그리기는 periodRuns) */
export function periodTerms(dates: readonly string[] | undefined | null): PeriodRun[] {
  const out: PeriodRun[] = [];
  for (const r of periodRuns(dates)) {
    const last = out[out.length - 1];
    if (last && diffDays(r.start, last.end) <= HOLE + 1) last.end = r.end;
    else out.push({ ...r });
  }
  return out;
}

const avg = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);

/** 지난 기록 평균 기간(일)·주기(일). 기록이 모자라면 기본값 */
export function periodStats(dates: readonly string[] | undefined | null): { length: number; cycle: number } {
  const runs = periodTerms(dates).slice(-LOOK - 1);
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
  const runs = periodTerms(dates);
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
    const has = new Set(dates ?? []);
    for (const r of periodTerms(dates)) for (let d = r.start, n = 1; d <= r.end; d = addDays(d, 1), n++) if (has.has(d)) rec.set(d, n);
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
    const runs = periodTerms(dates);
    if (runs.some((r) => r.start <= today && today <= r.end)) continue;
    const next = predictPeriods(dates, today, 1)[0];
    if (!next) continue;
    const dday = Math.max(0, diffDays(next.start, today));
    if (dday > PERIOD_BAND_DAYS) continue;
    if (!best || dday < best.dday) best = { date: next.start, dday };
  }
  return best;
}

/** 달력에 막대로 그릴 한 토막. rec 생리 · pred 생리 예정 · fertile 가임기 · ovul 배란일 */
export interface PeriodSeg {
  kind: 'rec' | 'pred' | 'fertile' | 'ovul';
  start: string;
  end: string;
}
export const PERIOD_SEG_LABEL: Record<PeriodSeg['kind'], string> = { rec: '생리', pred: '생리 예정', fertile: '가임기', ovul: '배란일' };

/**
 * 생리 달력에 그릴 막대들(날짜순, 서로 겹치지 않는다).
 * 배란·가임기는 이어진 두 시작일 사이에서 다음 시작일을 거꾸로 세어 짐작한다. 간격이 이상한 기록(빠뜨린 달)은 건너뛰고,
 * 가임기가 생리 기간과 겹치면 겹친 만큼 뺀다. 가임기는 배란일 앞뒤 두 토막으로 나온다.
 */
export function periodSegs(dates: readonly string[] | undefined | null, today: string, count = 3): PeriodSeg[] {
  const runs = periodRuns(dates);
  // 마지막 예정 주기의 배란까지 그리지 않게 예정은 count 번만
  const pred = predictPeriods(dates, today, count);
  const all = [...runs.map((r) => ({ ...r, kind: 'rec' as const })), ...pred.map((r) => ({ ...r, kind: 'pred' as const }))];
  const out: PeriodSeg[] = [];
  all.forEach((r, i) => {
    out.push({ kind: r.kind, start: r.start, end: r.end });
    const next = all[i + 1];
    if (!next) return;
    const gap = diffDays(next.start, r.start);
    if (next.kind === 'rec' && (gap < GAP_MIN || gap > GAP_MAX)) return;
    const ovul = addDays(next.start, -OVULATION);
    if (ovul <= r.end) return;
    const from = addDays(ovul, -FERTILE_BEFORE);
    const start = from > r.end ? from : addDays(r.end, 1);
    if (start < ovul) out.push({ kind: 'fertile', start, end: addDays(ovul, -1) });
    out.push({ kind: 'ovul', start: ovul, end: ovul });
    out.push({ kind: 'fertile', start: addDays(ovul, 1), end: addDays(ovul, FERTILE_AFTER) });
  });
  return out;
}

export interface PeriodDay {
  /** 생리 n일째(기록한 날만) */
  nth: number;
  /** 주기 n일째(그 주기 시작일이 1). 첫 기록 전이면 0 */
  cycleDay: number;
  kind: PeriodSeg['kind'] | null;
}

/** 고른 날이 주기의 어디쯤인지 */
export function periodDay(dates: readonly string[] | undefined | null, date: string, today: string): PeriodDay {
  const segs = periodSegs(dates, today);
  const seg = segs.find((s) => s.start <= date && date <= s.end);
  const starts = [...periodTerms(dates).map((r) => r.start), ...segs.filter((s) => s.kind === 'pred').map((s) => s.start)];
  const last = starts.filter((d) => d <= date).pop();
  return { nth: seg?.kind === 'rec' && last ? diffDays(date, last) + 1 : 0, cycleDay: last ? diffDays(date, last) + 1 : 0, kind: seg?.kind ?? null };
}

/** 아래 한 줄: '생리 2일째' / '배란 예정일' / '가임기' / '생리 예정'. 아무 날도 아니면 '' */
export function periodDayText(p: PeriodDay): string {
  return p.nth ? `생리 ${p.nth}일째` : p.kind === 'ovul' ? '배란 예정일' : p.kind === 'fertile' ? '가임기' : p.kind === 'pred' ? '생리 예정' : '';
}

export interface PeriodSummary {
  length: number;
  cycle: number;
  /** 다음 예정일. 늦어지는 중이면 지난 예정일 */
  next: string;
  /** 예정일이 지난 날 수(아니면 0) */
  late: number;
}

/** 오늘 기준 한눈에: 다음 생리와 평균. 기록이 없으면 null */
export function periodSummary(dates: readonly string[] | undefined | null, today: string): PeriodSummary | null {
  const runs = periodTerms(dates);
  const last = runs[runs.length - 1];
  if (!last) return null;
  const { length, cycle } = periodStats(dates);
  const due = addDays(last.start, cycle);
  const over = diffDays(today, due);
  const late = due > last.end && over > 0 && over <= LATE_MAX ? over : 0;
  return { length, cycle, next: late ? due : predictPeriods(dates, today, 1)[0].start, late };
}

const runAt = (dates: readonly string[], date: string) => periodRuns(dates).find((r) => r.start <= date && date <= r.end);

/** 이 날 시작: 평균 기간만큼 채운다(다른 기록에 닿으면 거기까지). 이미 기록한 날이면 그대로 */
export function startPeriod(dates: readonly string[], date: string): string[] {
  const set = new Set(dates);
  const { length } = periodStats(dates);
  for (let i = 0, d = date; i < length && !set.has(d); i++, d = addDays(d, 1)) set.add(d);
  return [...set].sort();
}

/** 이 날 끝남: 기록 안이면 뒤를 빼고, 기록 뒤면(시작한 지 MAX 안) 그날까지 늘린다. 이을 기록이 없으면 그대로 */
export function endPeriod(dates: readonly string[], date: string): string[] {
  const run = runAt(dates, date);
  const set = new Set(dates);
  if (run) for (let d = addDays(date, 1); d <= run.end; d = addDays(d, 1)) set.delete(d);
  else {
    const before = extendable(dates, date);
    if (before) for (let d = addDays(before.end, 1); d <= date; d = addDays(d, 1)) set.add(d);
  }
  return [...set].sort();
}

/** 이 날까지 늘릴 수 있는 바로 앞 기록(시작한 지 14일 안) */
export function extendable(dates: readonly string[], date: string): PeriodRun | null {
  const before = periodRuns(dates).filter((r) => r.end < date).pop();
  return before && diffDays(date, before.start) < 14 ? before : null;
}

/** 이 날이 든 기록을 통째로 뺀다 */
export function clearPeriod(dates: readonly string[], date: string): string[] {
  const run = periodTerms(dates).find((r) => r.start <= date && date <= r.end);
  return run ? dates.filter((d) => d < run.start || d > run.end) : [...dates];
}

/**
 * 같은 날을 두 번 눌렀을 때(2026-12-23 사용자: 삼성 헬스처럼 하루씩 더하고 빼기).
 * 기록한 날이면 그 하루만 빼고, 바로 앞 기록 옆이면(사이가 HOLE 일 안) 그날까지 잇고, 아니면 이 날 시작(평균 기간만큼 채움).
 * 아직 오지 않은 날에는 새로 시작하지 않는다(기록 옆을 하루씩 늘리는 것은 된다).
 */
export function togglePeriod(dates: readonly string[], date: string, today: string): string[] {
  const set = new Set(dates);
  if (set.has(date)) return dates.filter((d) => d !== date);
  const before = periodRuns(dates).filter((r) => r.end < date).pop();
  if (before && diffDays(date, before.end) <= HOLE + 1) {
    for (let d = addDays(before.end, 1); d <= date; d = addDays(d, 1)) set.add(d);
    return [...set].sort();
  }
  if (date > today && !set.has(addDays(date, 1))) return [...dates];
  return startPeriod(dates, date);
}

/**
 * 아래 한 줄의 단추 하나(2026-12-24 사용자 "생리 달력 입력방식도 불편하다"). 고른 날에 따라 할 일이 하나로 정해진다.
 * start 생리 시작(평균 기간만큼 채움) · until 여기까지(뒤를 빼거나 이 날까지 이음) · clear 기록 지우기(첫날이면 통째로) ·
 * remove 이 날 빼기(마지막 날) · fill 이 날 넣기(가운데 빠진 날) · null 넣을 것이 없는 날(아직 안 온 날)
 */
export type PeriodAct = 'start' | 'until' | 'clear' | 'remove' | 'fill';
export const PERIOD_ACT_LABEL: Record<PeriodAct, string> = { start: '생리 시작', until: '여기까지', clear: '기록 지우기', remove: '이 날 빼기', fill: '이 날 넣기' };

export function periodAct(dates: readonly string[], date: string, today: string): PeriodAct | null {
  const term = periodTerms(dates).find((r) => r.start <= date && date <= r.end);
  if (term) return !dates.includes(date) ? 'fill' : date === term.start ? 'clear' : date === term.end ? 'remove' : 'until';
  const next = togglePeriod(dates, date, today);
  if (next.length === dates.length) return null;
  return next.includes(addDays(date, -1)) ? 'until' : 'start';
}

export function applyPeriodAct(dates: readonly string[], date: string, today: string): string[] {
  const act = periodAct(dates, date, today);
  if (act === 'clear') return clearPeriod(dates, date);
  const term = act === 'until' && periodTerms(dates).find((r) => r.start <= date && date <= r.end);
  return term ? dates.filter((d) => d <= date || d > term.end) : togglePeriod(dates, date, today);
}
