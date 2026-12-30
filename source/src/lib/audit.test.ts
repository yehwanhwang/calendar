// 전체 점검(2026-12-30): 겹친 저장 합치기·미리 알림 때·반복의 격주·끝·뺀 날
import { describe, expect, it } from 'vitest';
import { mergeChecklist, mergeEvent } from './eventMerge';
import { fitRemind, remindLabel, reminds } from './remind';
import { endBefore, expandEvent, withoutDate } from './recurrence';
import type { CalEvent } from './types';

const ev = (o: Partial<CalEvent> = {}): CalEvent =>
  ({ id: 'e1', title: '운동', categoryId: null, startDate: '2027-01-04', endDate: '2027-01-04', startTime: null, endTime: null, repeat: 'none', repeatDays: [], memo: '', checklist: [], starred: false, isAnniversary: false, ...o }) as CalEvent;
const dates = (e: CalEvent, to = '2027-02-28') => expandEvent(e, '2027-01-01', to).map((o) => o.date);
const c = (id: string, text: string, done = false) => ({ id, text, done, doneBy: null });

describe('겹친 저장 합치기', () => {
  it('줄마다: 넣은 줄·체크·고친 글·지운 줄이 서로 살아남는다', () => {
    const base = [c('1', '물'), c('2', '김밥'), c('3', '돗자리')];
    const theirs = [c('1', '물', true), c('2', '김밥'), c('4', '장갑')];
    const mine = [c('1', '물 2병'), c('2', '김밥', true), c('3', '돗자리'), c('5', '모자')];
    expect(mergeChecklist(theirs, base, mine).map((x) => [x.text, x.done])).toEqual([['물 2병', true], ['김밥', true], ['모자', false], ['장갑', false]]);
  });
  it('날짜·시간은 묶음으로, 뺀 날은 합친다', () => {
    const base = ev({ repeat: 'weekly' });
    const theirs = ev({ repeat: 'weekly', startTime: '09:00', endTime: '10:00', skipDates: ['2027-01-11'] });
    const mine = ev({ repeat: 'weekly', title: '수영', skipDates: ['2027-01-18'] });
    expect(mergeEvent(theirs, base, mine)).toMatchObject({ title: '수영', startTime: '09:00', endTime: '10:00', skipDates: ['2027-01-11', '2027-01-18'] });
  });
});

describe('반복: 격주·끝나는 날·한 번만 빼기', () => {
  it('격주는 시작한 주부터 두 주마다', () => {
    expect(dates(ev({ repeat: 'weekly', repeatDays: [1, 5], repeatEvery: 2 } as Partial<CalEvent>), '2027-02-05')).toEqual(['2027-01-04', '2027-01-08', '2027-01-18', '2027-01-22', '2027-02-01', '2027-02-05']);
  });
  it('이번만 빼기와 이후 모두', () => {
    const e = ev({ repeat: 'weekly' });
    expect(dates(withoutDate(e, '2027-01-11'), '2027-01-31')).toEqual(['2027-01-04', '2027-01-18', '2027-01-25']);
    expect(dates(endBefore(e, '2027-01-18')!)).toEqual(['2027-01-04', '2027-01-11']);
    expect(endBefore(e, '2027-01-04')).toBeNull();
  });
});

describe('미리 알림', () => {
  it('시각이 있으면 시작 전, 하루 종일이면 오전 9시 기준', () => {
    const now = Date.parse('2027-01-03T00:00:00+09:00');
    const at = (e: CalEvent) => new Date(reminds([e], now, now + 7 * 86400000)[0]?.at ?? 0).toISOString();
    expect(at(ev({ startTime: '00:30', remind: 60 }))).toBe('2027-01-03T14:30:00.000Z');
    expect(at(ev({ remind: 1440 }))).toBe('2027-01-03T00:00:00.000Z');
    expect(remindLabel(ev({ remind: 0 }))).toBe('당일 오전 9시');
    expect(fitRemind(30, true)).toBe(0);
  });
});
