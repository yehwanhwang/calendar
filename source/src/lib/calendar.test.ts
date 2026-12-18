import { describe, expect, it } from 'vitest';
import type { CalEvent } from './types';
import { expandEvent, nextOccurrence, onDay, expandAll } from './recurrence';
import { lunarToSolar, solarToLunar } from './lunar';
import { loadHolidays } from './holidays';
import { BAND_DAYS, applyHeart, isHearted, upcomingAnniversaries, upcomingDays, upcomingStarred } from './anniversary';
import { addDays, diffDays, formatSpan, todayKST, weekday } from './dates';
import { layoutWeek } from './layout';

function ev(p: Partial<CalEvent>): CalEvent {
  return {
    id: p.id ?? 'e1',
    title: p.title ?? '테스트',
    categoryId: p.categoryId ?? null,
    startDate: p.startDate ?? '2026-12-01',
    endDate: p.endDate ?? p.startDate ?? '2026-12-01',
    startTime: p.startTime ?? null,
    endTime: p.endTime ?? null,
    repeat: p.repeat ?? 'none',
    repeatDays: p.repeatDays ?? [],
    lunarMonth: p.lunarMonth ?? null,
    lunarDay: p.lunarDay ?? null,
    lunarLeap: p.lunarLeap ?? false,
    isAnniversary: p.isAnniversary ?? false,
    starred: p.starred,
    memo: '',
    checklist: [],
    sourceUid: null,
    createdBy: null,
    updatedBy: null,
    createdAt: '',
    updatedAt: '',
  };
}

describe('dates', () => {
  it('handles weekdays and spans', () => {
    expect(weekday('2026-12-05')).toBe(6); // 토
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(diffDays('2027-03-01', '2027-02-27')).toBe(2);
    expect(formatSpan('2026-12-05', '2026-12-05', '11:00', '13:00')).toBe('12월 5일 (토) 11:00–13:00');
    expect(todayKST(Date.UTC(2026, 11, 2, 16, 0))).toBe('2026-12-03'); // UTC 16시 = 한국 다음 날 1시
  });
});

describe('recurrence', () => {
  it('expands weekly events into a month', () => {
    const e = ev({ startDate: '2026-11-03', repeat: 'weekly' }); // 화요일
    const dates = expandEvent(e, '2026-12-01', '2026-12-31').map((o) => o.date);
    expect(dates).toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29']);
  });

  it('repeats on chosen weekdays and every day', () => {
    const work = ev({ startDate: '2026-11-30', repeat: 'weekly', repeatDays: [1, 2, 3, 4, 5] }); // 월~금
    const dates = expandEvent(work, '2026-12-01', '2026-12-07').map((o) => o.date);
    expect(dates).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07']);
    const daily = ev({ startDate: '2026-12-30', repeat: 'daily' });
    expect(expandEvent(daily, '2026-12-28', '2027-01-02').map((o) => o.date)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('skips months without the day for monthly repeats', () => {
    const e = ev({ startDate: '2026-01-31', repeat: 'monthly' });
    const dates = expandEvent(e, '2026-02-01', '2026-04-30').map((o) => o.date);
    expect(dates).toEqual(['2026-03-31']);
  });

  it('keeps multi-day spans and shows them on every day', () => {
    const e = ev({ startDate: '2026-12-24', endDate: '2026-12-27' });
    const list = expandAll([e], '2026-12-01', '2026-12-31');
    expect(onDay(list, '2026-12-26')).toHaveLength(1);
    expect(onDay(list, '2026-12-28')).toHaveLength(0);
  });

  it('includes a multi-day event that started in the previous month', () => {
    const e = ev({ startDate: '2026-11-29', endDate: '2026-12-02', repeat: 'yearly' });
    expect(expandEvent(e, '2026-12-01', '2026-12-31').map((o) => o.date)).toEqual(['2026-11-29']);
  });

  it('never shows occurrences before the first date', () => {
    const e = ev({ startDate: '2026-12-15', repeat: 'weekly' });
    expect(expandEvent(e, '2026-12-01', '2026-12-14')).toHaveLength(0);
  });
});

describe('lunar', () => {
  it('converts with the KASI table', () => {
    expect(lunarToSolar(2027, 1, 1)).toBe('2027-02-07'); // 2027 설날
    expect(lunarToSolar(2026, 8, 15)).toBe('2026-09-25'); // 2026 추석
    expect(solarToLunar('2026-09-25')).toEqual({ year: 2026, month: 8, day: 15, leap: false });
  });

  it('repeats on the lunar date each year', () => {
    const e = ev({ startDate: '2025-10-06', repeat: 'lunar_yearly', lunarMonth: 8, lunarDay: 15 });
    const dates = expandEvent(e, '2026-01-01', '2027-12-31').map((o) => o.date);
    expect(dates).toContain('2026-09-25');
    expect(dates).toHaveLength(2);
  });
});

describe('holidays', () => {
  it('knows Christmas and substitute holidays', async () => {
    const y2026 = await loadHolidays(2026);
    expect(y2026['2026-12-25']).toEqual(['크리스마스']);
    expect(y2026['2026-01-01']).toEqual(['신정']);
    expect(y2026['2026-03-01']).toEqual(['삼일절']);
    const unknown = await loadHolidays(1990);
    expect(unknown).toEqual({});
  });
});

describe('anniversary', () => {
  it('counts years and D-day', () => {
    const e = ev({ title: '처음 만난 날', startDate: '2025-12-20', repeat: 'yearly', isAnniversary: true });
    const [a] = upcomingAnniversaries([e], '2026-12-03');
    expect(a.date).toBe('2026-12-20');
    expect(a.dday).toBe(17);
    expect(a.years).toBe(1);
    expect(nextOccurrence(e, '2026-12-21')?.date).toBe('2027-12-20');
  });

  it('shows starred events with anniversaries, D-day while a trip lasts, gone after', () => {
    const bday = ev({ id: 'bday', title: '둘의 생일', startDate: '1990-08-23', repeat: 'yearly', isAnniversary: true });
    const trip = ev({ id: 'trip', title: '가족여행 무주', startDate: '2027-01-24', endDate: '2027-01-26', starred: true });
    const plain = ev({ id: 'plain', title: '그냥 일정', startDate: '2027-01-02' });
    const list = upcomingDays([bday, trip, plain], '2026-12-16');
    expect(list.map((a) => [a.label, a.dday, !!a.star])).toEqual([
      ['가족여행 무주', 39, true],
      ['둘의 생일 37주년', 250, false],
    ]);
    // 별표는 기념일 알림에 섞이지 않는다
    expect(upcomingAnniversaries([bday, trip], '2026-12-16').map((a) => a.event.id)).toEqual(['bday']);
    expect(upcomingStarred([trip], '2027-01-25')[0]).toMatchObject({ dday: 0, date: '2027-01-24' });
    expect(upcomingStarred([trip], '2027-01-27')).toEqual([]);
    // 기념일에 별표를 같이 켜도 한 번만
    expect(upcomingDays([{ ...bday, starred: true }], '2026-12-16')).toHaveLength(1);
  });

  it('band shows only days within a month (far D-days wait until then)', () => {
    const trip = ev({ id: 'trip', title: '가족여행 무주', startDate: '2027-01-24', endDate: '2027-01-26', starred: true });
    expect(upcomingDays([trip], '2026-12-18', BAND_DAYS)).toEqual([]);
    expect(upcomingDays([trip], '2026-12-25', BAND_DAYS)[0]).toMatchObject({ dday: 30 });
  });

  it('one heart: yearly hearted = anniversary (kind from title), others = D-day only', () => {
    const trip = applyHeart(ev({ id: 'trip', title: '가족여행 무주', startDate: '2027-01-24' }), true);
    expect(trip).toMatchObject({ isAnniversary: false, starred: true });
    const wed = applyHeart(ev({ id: 'wed', title: '결혼 기념일', startDate: '2022-09-20', repeat: 'yearly' }), true);
    expect(wed).toMatchObject({ isAnniversary: true, starred: false, annKind: 'wedding' });
    expect(applyHeart(ev({ title: '엄마 생신', repeat: 'lunar_yearly' }), true).annKind).toBe('birthday');
    expect(applyHeart(ev({ title: '처음 만난 날', repeat: 'yearly' }), true).annKind).toBe('other');
    // 정해 둔 종류는 그대로, 반복을 빼면 기다리는 날로, 끄면 둘 다 꺼진다
    expect(applyHeart({ ...wed, title: '우리 날', annKind: 'dating' }, true).annKind).toBe('dating');
    expect(applyHeart({ ...wed, repeat: 'none' }, true)).toMatchObject({ isAnniversary: false, starred: true });
    expect(isHearted(applyHeart(wed, false))).toBe(false);
    expect(isHearted(trip) && isHearted(wed)).toBe(true);
  });
});

describe('month bars', () => {
  const week = '2026-11-29'; // 일요일
  it('puts multi-day events on top and keeps them on one lane', () => {
    const trip = ev({ id: 'trip', startDate: '2026-11-30', endDate: '2026-12-02' }); // 월~수
    const lunch = ev({ id: 'lunch', startDate: '2026-12-01', startTime: '12:00' });
    const { bars } = layoutWeek(expandAll([lunch, trip], week, addDays(week, 6)), week, 2);
    const t = bars.find((b) => b.occ.event.id === 'trip')!;
    const l = bars.find((b) => b.occ.event.id === 'lunch')!;
    expect([t.col, t.span, t.lane]).toEqual([1, 3, 0]);
    expect([l.col, l.lane]).toEqual([2, 1]);
  });

  it('counts what does not fit', () => {
    const list = ['a', 'b', 'c'].map((id) => ev({ id, title: id, startDate: '2026-12-03' }));
    const { bars, more } = layoutWeek(expandAll(list, week, addDays(week, 6)), week, 2);
    expect(bars).toHaveLength(2);
    expect(more[4]).toBe(1);
  });

  it('clips to the month and marks continuation', () => {
    const e = ev({ startDate: '2026-11-29', endDate: '2026-12-02' });
    const { bars } = layoutWeek(expandAll([e], week, addDays(week, 6)), week, 2, '2026-12-01', '2026-12-31');
    expect(bars[0]).toMatchObject({ col: 2, span: 2, contLeft: true, contRight: false });
  });
});

describe('날짜 스티커(stickersOf·dayStickers)', () => {
  it('내 것 먼저, 겹치는 것은 한 번만, 셋까지', async () => {
    const { stickersOf, dayStickers } = await import('./marks');
    const mine = stickersOf({ dates: ['2026-12-15'], days: { '2026-12-15': ['🍞', '❤️'], '2026-12-16': [] } });
    const theirs = stickersOf({ days: { '2026-12-15': ['🍞', '🏃', '📚'] } });
    expect(mine).toEqual({ '2026-12-15': ['🍞', '❤️'] });
    expect(dayStickers(mine, theirs, '2026-12-15')).toEqual(['🍞', '❤️', '🏃']);
    expect(dayStickers(mine, theirs, '2026-12-16')).toEqual([]);
    expect(stickersOf(undefined)).toEqual({});
  });
});
