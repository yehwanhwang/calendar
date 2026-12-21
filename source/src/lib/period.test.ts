import { describe, expect, it } from 'vitest';
import { periodBand, periodLabel, periodRuns, periodStats, periodView, predictPeriods, togglePeriod } from './period';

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

  it('표시하기에서 누르기: 시작일은 평균 기간만큼, 이어 붙이기, 끊기, 통째로 빼기', () => {
    // 처음: 5일 채움
    let d = togglePeriod([], '2026-12-03');
    expect(d).toEqual(span('2026-12-03', 5));
    // 가운데(5일)를 누르면 거기서 끝
    d = togglePeriod(d, '2026-12-05');
    expect(d).toEqual(span('2026-12-03', 3));
    // 마지막 날을 누르면 그날만 빠짐
    expect(togglePeriod(d, '2026-12-05')).toEqual(span('2026-12-03', 2));
    // 다음 날을 누르면 이어 붙임
    expect(togglePeriod(d, '2026-12-06')).toEqual(span('2026-12-03', 4));
    // 시작일을 누르면 통째로 빠짐
    expect(togglePeriod(d, '2026-12-03')).toEqual([]);
    // 새 시작일은 지난 평균(3일)만큼, 다른 기록에 닿으면 거기까지
    expect(togglePeriod(d, '2026-12-30')).toEqual([...span('2026-12-03', 3), ...span('2026-12-30', 3)]);
    expect(togglePeriod(d, '2026-11-30')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', ...span('2026-12-03', 3)]);
  });
});
