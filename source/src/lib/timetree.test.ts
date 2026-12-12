import { describe, expect, it } from 'vitest';
import { buildTimeTreeImport, parseTimeTree, planTimeTree, type TimeTreeDump, type TimeTreeRawEvent } from './timetree';

const ME = 11;
const PARTNER = 22;
const kst = (s: string) => Date.parse(`${s}:00+09:00`);
const day = (s: string) => Date.parse(`${s}T00:00:00Z`);
let n = 0;
const ev = (title: string, start: number, extra: Partial<TimeTreeRawEvent> = {}): TimeTreeRawEvent => ({
  uuid: `uuid-${n++}`,
  title,
  all_day: false,
  start_at: start,
  end_at: start + 3_600_000,
  label_id: 1,
  category: 1,
  type: 0,
  author_id: ME,
  attendees: [ME, PARTNER],
  recurrences: [],
  ...extra,
});

const events: TimeTreeRawEvent[] = [
  // 기본 라벨(함께)
  ...['관악산 등산', '양재 클라이밍', '복사골 수영', '캠핑', '영화'].map((t, i) => ev(t, kst(`2026-11-0${i + 1}T10:00`))),
  ev('지리산 종주', day('2026-10-25'), { all_day: true, end_at: day('2026-10-27'), location: '중산리', note: '대피소 예약' }),
  // 내 라벨(혼자 참석)
  ...['예환클라이밍', '미용실', '클라이밍크루', '건강검진'].map((t, i) => ev(t, kst(`2026-11-1${i}T08:00`), { label_id: 9, attendees: [ME] })),
  // 짝 라벨(제목에 짝 이름)
  ...['혜선문토', '혜선 면접', '혜선할일'].map((t, i) => ev(t, kst(`2026-11-2${i}T13:00`), { label_id: 3, author_id: PARTNER, attendees: [PARTNER] })),
  // 출근: 내 것은 날짜 찍기, 짝 것은 일정
  ev('예환출근', kst('2026-12-02T07:00'), { end_at: kst('2026-12-02T16:00'), attendees: [ME] }),
  ev('예환출근', kst('2026-12-04T07:00'), { end_at: kst('2026-12-04T16:00'), label_id: 5, author_id: PARTNER }),
  ev('출근', kst('2026-12-09T07:00'), { attendees: [ME] }),
  ev('혜선 출근', kst('2026-12-03T09:00'), { author_id: ME }),
  ev('예환출근 나마스떼', kst('2026-01-22T12:00')),
  ev('예환출근', kst('2025-06-02T07:00'), { attendees: [ME] }), // 1년 넘게 지난 출근
  // 기념일
  ev('', day('1988-08-23'), { all_day: true, end_at: day('1988-08-23'), type: 1, author_id: ME, attendees: [], recurrences: ['RRULE:FREQ=YEARLY'] }),
  ev('', day('1987-08-23'), { all_day: true, end_at: day('1987-08-23'), type: 1, author_id: PARTNER, attendees: [], recurrences: ['RRULE:FREQ=YEARLY'] }),
  ev('결혼기념일', day('2026-09-20'), { all_day: true, end_at: day('2026-09-20'), label_id: 10, recurrences: ['RRULE:FREQ=YEARLY'] }),
  ev('우리1일😍', kst('2025-12-24T20:00')),
  ev('분리수거', kst('2026-12-01T21:00'), { recurrences: ['RRULE:FREQ=WEEKLY;BYDAY=TU,FR'] }),
  ev('지운 일정', kst('2026-12-01T21:00'), { deactivated_at: 1 }),
];
const dump: TimeTreeDump = { source: 'timetree', version: 1, calendar: { name: '부부' }, me: ME, users: [{ id: ME, name: '예환' }, { id: PARTNER, name: '혜선' }], labels: [{ id: 1, color: 0x2ecc87 }, { id: 9, color: 0xfdc02d }, { id: 3, color: 0x47b2f7 }], events };
const me = { userId: 'k1', name: '황예환' };
const partner = { userId: 'k2', name: '혜선' };
const catOf = (w: string) => `cat-${w}`;

describe('타임트리 원본 가져오기', () => {
  const plan = planTimeTree(parseTimeTree(JSON.stringify(dump)), me, partner);

  it('라벨마다 누구 일정인지 짐작한다: 기본 라벨은 함께, 혼자 참석·이름이 든 라벨은 그 사람', () => {
    expect(plan.labels.map((l) => [l.id, l.who])).toEqual([
      [1, 'both'],
      [9, 'me'],
      [3, 'partner'],
    ]);
    expect(plan.labels[0]).toMatchObject({ color: '#2ecc87', samples: ['우리1일😍', '예환출근 나마스떼', '지리산 종주'] });
  });

  it('내 출근은 날짜 찍기로, 짝 출근·이름이 더 붙은 출근은 일정으로', () => {
    expect(plan.stampDates).toEqual(['2025-06-02', '2026-12-02', '2026-12-04', '2026-12-09']);
    const out = buildTimeTreeImport(plan, { owners: { 1: 'both', 9: 'me', 3: 'partner' }, categoryOf: catOf, useStamps: true, today: '2026-12-12' });
    // 1년 넘게 지난 출근은 찍지 못하니 내 카테고리의 일정으로 남는다
    expect(out.stampDates).toEqual(['2026-12-02', '2026-12-04', '2026-12-09']);
    const work = out.events.filter((e) => e.title.includes('출근')).map((e) => [e.startDate, e.title, e.categoryId]);
    expect(work).toEqual([
      ['2025-06-02', '예환출근', 'cat-me'],
      ['2026-01-22', '예환출근 나마스떼', 'cat-both'],
      ['2026-12-03', '혜선 출근', 'cat-partner'],
    ]);
    // 날짜 찍기를 끄면 출근도 내 카테고리의 일정으로
    const plain = buildTimeTreeImport(plan, { owners: {}, categoryOf: catOf, useStamps: false, today: '2026-12-12' });
    expect(plain.stampDates).toEqual([]);
    expect(plain.events.filter((e) => e.title === '예환출근').map((e) => e.categoryId)).toEqual(['cat-me', 'cat-me', 'cat-me']);
  });

  it('생일·결혼기념일은 기념일로, 사귄 날은 결혼기념일이 없을 때만', () => {
    const out = buildTimeTreeImport(plan, { owners: {}, categoryOf: catOf, useStamps: true, today: '2026-12-12' });
    const anns = out.events.filter((e) => e.isAnniversary).map((e) => [e.title, e.startDate, e.annKind, e.annFor, e.repeat, e.startTime]);
    expect(anns).toEqual([
      ['혜선 생일', '1987-08-23', 'birthday', 'k2', 'yearly', null],
      ['황예환 생일', '1988-08-23', 'birthday', 'k1', 'yearly', null],
      ['결혼기념일', '2026-09-20', 'wedding', null, 'yearly', null],
    ]);
    expect(plan.anniversaries).toBe(3);
    expect(out.events.find((e) => e.title === '우리1일😍')).toMatchObject({ isAnniversary: false, startDate: '2025-12-24', startTime: '20:00' });
    // 결혼기념일이 없는 커플이면 사귄 날이 기념일이 된다
    const dating = planTimeTree({ ...dump, events: events.filter((e) => e.title !== '결혼기념일') }, me, partner);
    expect(dating.items.find((p) => p.event.title === '우리1일😍')?.event).toMatchObject({ isAnniversary: true, annKind: 'dating', repeat: 'yearly' });
  });

  it('날짜·반복·메모를 옮기고, 지운 일정은 빼고, 다시 가져와도 겹치지 않게 표시한다', () => {
    const out = buildTimeTreeImport(plan, { owners: { 9: 'me', 3: 'partner' }, categoryOf: catOf, useStamps: true, today: '2026-12-12' });
    expect(out.events.find((e) => e.title === '지리산 종주')).toMatchObject({ startDate: '2026-10-25', endDate: '2026-10-27', startTime: null, endTime: null, memo: '장소: 중산리\n대피소 예약', categoryId: 'cat-both' });
    expect(out.events.find((e) => e.title === '분리수거')).toMatchObject({ repeat: 'weekly', repeatDays: [2, 5], startTime: '21:00', endTime: '22:00' });
    expect(out.events.find((e) => e.title === '예환클라이밍')).toMatchObject({ categoryId: 'cat-me', startDate: '2026-11-10', startTime: '08:00' });
    expect(out.events.find((e) => e.title === '혜선 면접')?.categoryId).toBe('cat-partner');
    expect(out.events.some((e) => e.title === '지운 일정')).toBe(false);
    expect(out.events.every((e) => /^timetree:uuid-\d+$/.test(e.sourceUid ?? ''))).toBe(true);
    expect(() => parseTimeTree('{"events":[]}')).toThrow();
  });
});
