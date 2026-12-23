import { describe, expect, it } from 'vitest';
import { clearPeriod, endPeriod, extendable, periodBand, periodDay, periodDayText, periodHistory, periodLabel, periodRuns, periodSegs, periodStats, periodSummary, periodView, predictPeriods, startPeriod } from './period';

const span = (from: string, n: number) => Array.from({ length: n }, (_, i) => {
  const d = new Date(`${from}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + i);
  return d.toISOString().slice(0, 10);
});

describe('생리 기록(period)', () => {
  it('이어진 날끼리 묶는다', () => {
    expect(periodRuns(['2026-12-05', '2026-12-03', '2026-12-04', '2026-11-05'])).toEqual([
      { start: '2026-11-05', end: '2026-11-05' },
      { start: '2026-12-03', end: '2026-12-05' },
    ]);
    expect(periodRuns(undefined)).toEqual([]);
  });

  it('기록이 없거나 한 번이면 기본 5일·28일, 여러 번이면 평균(빠뜨린 달은 빼고)', () => {
    expect(periodStats([])).toEqual({ length: 5, cycle: 28 });
    expect(periodStats(span('2026-12-03', 4))).toEqual({ length: 4, cycle: 28 });
    // 9/10(6일) → 10/9(29일) → 11/7(29일, 5일) → 12/3 은 26일 … 평균 28, 기간 평균 5
    const dates = [...span('2026-09-10', 6), ...span('2026-10-09', 5), ...span('2026-11-07', 5), ...span('2026-12-03', 4)];
    expect(periodStats(dates)).toEqual({ length: 5, cycle: 28 });
    // 두 달 넘게 빈 간격(빠뜨린 기록)은 주기에서 뺀다
    expect(periodStats([...span('2026-06-01', 5), ...span('2026-09-10', 5), ...span('2026-10-10', 5)]).cycle).toBe(30);
  });

  it('다음 예정일: 마지막 시작일 + 주기, 다 지났는데 기록이 없으면 다음 주기로', () => {
    const dates = span('2026-12-03', 5);
    expect(predictPeriods(dates, '2026-12-21', 2)).toEqual([
      { start: '2026-12-31', end: '2027-01-04' },
      { start: '2027-01-28', end: '2027-02-01' },
    ]);
    // 예정 기간 안(늦어지는 중)이면 그대로
    expect(predictPeriods(dates, '2027-01-02', 1)[0].start).toBe('2026-12-31');
    // 예정 기간이 다 지났으면 다음으로
    expect(predictPeriods(dates, '2027-01-05', 1)[0].start).toBe('2027-01-28');
    expect(predictPeriods([], '2026-12-21')).toEqual([]);
  });

  it('달력: 기록한 날은 며칠째, 예정일은 따로', () => {
    const v = periodView([span('2026-12-03', 5), undefined], '2026-12-21');
    expect(v.rec.get('2026-12-04')).toBe(2);
    expect(v.pred.has('2026-12-31')).toBe(true);
    expect(v.pred.has('2026-12-30')).toBe(false);
    expect(periodLabel(v, '2026-12-04')).toBe('생리 2일째');
    expect(periodLabel(v, '2027-01-01')).toBe('생리 예정');
    expect(periodLabel(v, '2026-12-20')).toBe('');
  });

  it('띠: 예정일 7일 안에만, 기간 중에는 없음', () => {
    const dates = span('2026-12-03', 5);
    expect(periodBand([dates], '2026-12-21')).toBeNull();
    expect(periodBand([dates], '2026-12-24')).toEqual({ date: '2026-12-31', dday: 7 });
    expect(periodBand([dates], '2027-01-01')).toEqual({ date: '2026-12-31', dday: 0 });
    expect(periodBand([[...dates, ...span('2026-12-31', 3)]], '2027-01-01')).toBeNull();
    expect(periodBand([[]], '2026-12-21')).toBeNull();
  });

  it('시작·끝·이어 붙이기·지우기', () => {
    let d = startPeriod([], '2026-12-03');
    expect(d).toEqual(span('2026-12-03', 5));
    // 끝난 날: 기록 안이면 뒤를 빼고, 뒤면 그날까지 늘린다
    d = endPeriod(d, '2026-12-05');
    expect(d).toEqual(span('2026-12-03', 3));
    expect(endPeriod(d, '2026-12-08')).toEqual(span('2026-12-03', 6));
    // 시작한 지 2주가 넘은 날까지는 늘리지 않는다
    expect(extendable(d, '2026-12-17')).toBeNull();
    expect(endPeriod(d, '2026-12-17')).toEqual(d);
    // 새 시작일은 지난 평균(3일)만큼, 다른 기록에 닿으면 거기까지
    expect(startPeriod(d, '2026-12-30')).toEqual([...span('2026-12-03', 3), ...span('2026-12-30', 3)]);
    expect(startPeriod(d, '2026-12-01')).toEqual(span('2026-12-01', 5));
    expect(clearPeriod([...d, ...span('2026-12-30', 3)], '2026-12-04')).toEqual(span('2026-12-30', 3));
    expect(clearPeriod(d, '2026-12-20')).toEqual(d);
  });

  it('막대: 생리 · 가임기 · 배란일(다음 시작 14일 전) · 생리 예정', () => {
    const segs = periodSegs(span('2026-12-03', 5), '2026-12-21', 2);
    expect(segs).toEqual([
      { kind: 'rec', start: '2026-12-03', end: '2026-12-07' },
      { kind: 'fertile', start: '2026-12-12', end: '2026-12-16' },
      { kind: 'ovul', start: '2026-12-17', end: '2026-12-17' },
      { kind: 'fertile', start: '2026-12-18', end: '2026-12-18' },
      { kind: 'pred', start: '2026-12-31', end: '2027-01-04' },
      { kind: 'fertile', start: '2027-01-09', end: '2027-01-13' },
      { kind: 'ovul', start: '2027-01-14', end: '2027-01-14' },
      { kind: 'fertile', start: '2027-01-15', end: '2027-01-15' },
      { kind: 'pred', start: '2027-01-28', end: '2027-02-01' },
    ]);
    // 짧은 주기(18일)는 가임기가 생리와 겹친 만큼 빠지고, 빠뜨린 달(90일 간격) 사이에는 짐작하지 않는다
    const short = periodSegs([...span('2026-11-10', 3), ...span('2026-11-28', 3)], '2026-11-28', 0);
    expect(short.filter((s) => s.kind !== 'rec')).toEqual([
      { kind: 'fertile', start: '2026-11-13', end: '2026-11-13' },
      { kind: 'ovul', start: '2026-11-14', end: '2026-11-14' },
      { kind: 'fertile', start: '2026-11-15', end: '2026-11-15' },
    ]);
    expect(periodSegs([...span('2026-08-01', 5), ...span('2026-10-30', 5)], '2026-10-30', 0).every((s) => s.kind === 'rec')).toBe(true);
    expect(periodSegs([], '2026-12-21')).toEqual([]);
  });

  it('고른 날 한 마디와 오늘 기준 요약, 지난 기록', () => {
    const dates = [...span('2026-11-05', 5), ...span('2026-12-03', 5)];
    const say = (d: string) => periodDayText(periodDay(dates, d, '2026-12-21'));
    expect(say('2026-12-04')).toBe('생리 2일째');
    expect(say('2026-12-10')).toBe('주기 8일째');
    expect(say('2026-12-17')).toBe('배란 예정일 · 주기 15일째');
    expect(say('2026-12-31')).toBe('생리 예정');
    expect(say('2026-11-01')).toBe('');
    expect(periodSummary(dates, '2026-12-14')).toEqual({ length: 5, cycle: 28, next: '2026-12-31', late: 0, ovulation: '2026-12-17', fertile: { start: '2026-12-12', end: '2026-12-18' } });
    expect(periodSummary(dates, '2026-12-21')).toMatchObject({ next: '2026-12-31', ovulation: '2027-01-14', fertile: { start: '2027-01-09', end: '2027-01-15' } });
    // 늦어지는 중: 지난 예정일과 며칠 지났는지
    expect(periodSummary(dates, '2027-01-08')).toMatchObject({ next: '2026-12-31', late: 8 });
    expect(periodSummary(dates, '2027-01-25')).toMatchObject({ late: 0 });
    expect(periodSummary([], '2026-12-21')).toBeNull();
    expect(periodHistory(dates)).toEqual([
      { start: '2026-12-03', end: '2026-12-07', days: 5, cycle: null },
      { start: '2026-11-05', end: '2026-11-09', days: 5, cycle: 28 },
    ]);
  });
});
