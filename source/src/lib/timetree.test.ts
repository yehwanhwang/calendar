import { describe, expect, it } from 'vitest';
import { buildTimeTreeImport, isExercise, parseTimeTree, planTimeTree, type TimeTreeDump, type TimeTreeRawEvent } from './timetree';
import type { CalEvent, Category } from './types';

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

  describe('지금 달력에 맞춰 넣기', () => {
    const cat = (id: string, name: string, owner: string, kind = 'event') => ({ id, name, owner, kind, color: 'gray', notify: true, sort: 0 }) as unknown as Category;
    const categories = [cat('c-both', '함께', 'both'), cat('c-a', '나', 'a'), cat('c-b', '짝', 'b'), cat('c-todo', '할 일', 'both', 'todo'), cat('c-ex', '운동', 'both'), cat('c-work', '출근', 'a')];
    const mine = (title: string, startDate: string, sourceUid: string | null = null) => ({ id: `e-${title}-${startDate}`, title, startDate, endDate: startDate, sourceUid }) as unknown as CalEvent;
    const more: TimeTreeRawEvent[] = [
      ...events,
      ev('보관만 한 메모', kst('2026-12-05T10:00'), { category: 2 }),
      ev('To do', day('2026-11-16'), { all_day: true, end_at: day('2026-11-16'), note: '세탁소\n은행' }),
      ev('5월 혜선', day('2026-05-31'), { all_day: true, end_at: day('2026-05-31') }),
      ev('☎️', kst('2026-03-08T10:00')),
      ev('아쉬탕가', kst('2026-12-10T07:00')),
      ev('예환출근', kst('2026-12-10T07:00'), { attendees: [ME] }),
      ev('까치산 임장', kst('2026-06-01T10:00')),
      ev('부산 여행', kst('2026-06-02T10:00')),
    ];
    const calendar = { categories, events: [mine('아쉬탕가', '2026-12-10'), mine('출근', '2026-12-10'), mine('관악산 등산', '2026-11-01', 'timetree:old')] };
    const p2 = planTimeTree({ ...dump, events: more }, { ...me, role: 'a' }, { ...partner, role: 'b' }, calendar);
    const catOf2 = (w: string) => ({ both: 'c-both', me: 'c-a', partner: 'c-b' })[w] ?? null;
    const owners = { 1: 'both', 9: 'me', 3: 'partner' } as const;
    const byTitle = (list: CalEvent[]) => Object.fromEntries(list.map((e) => [e.title, e.categoryId]));

    it("운동 일정은 '운동' 카테고리로, 출근 일정은 '출근' 카테고리로", () => {
      const out = buildTimeTreeImport(p2, { owners, categoryOf: catOf2, useStamps: true, today: '2026-12-12' });
      expect(byTitle(out.events)).toMatchObject({
        '관악산 등산': 'c-ex',
        '양재 클라이밍': 'c-ex',
        '복사골 수영': 'c-ex',
        '지리산 종주': 'c-ex',
        예환클라이밍: 'c-ex',
        클라이밍크루: 'c-ex',
        캠핑: 'c-both',
        영화: 'c-both',
        미용실: 'c-a',
        '혜선 면접': 'c-b',
        // 내 이름이 든 출근은 내 '출근' 카테고리로, 짝 출근은 짝 카테고리로
        '예환출근 나마스떼': 'c-work',
        '혜선 출근': 'c-b',
        '까치산 임장': 'c-both',
        '부산 여행': 'c-both',
      });
      // 1년 넘게 지나 찍지 못하는 출근도 '출근' 카테고리의 일정으로
      expect(out.events.find((e) => e.startDate === '2025-06-02')?.categoryId).toBe('c-work');
      expect(p2.routes.map((r) => [r.name, r.count])).toEqual([
        ['운동', 6],
        ['출근', 1],
      ]);
      // 화면에서 끄면 누구 일정인지에 따라
      const off = buildTimeTreeImport(p2, { owners, categoryOf: catOf2, useStamps: true, today: '2026-12-12', routesOff: { 'c-ex': true } });
      expect(byTitle(off.events)).toMatchObject({ '관악산 등산': 'c-both', 예환클라이밍: 'c-a' });
      // 출근을 일정으로 넣으면 '출근' 카테고리로 가고, 전에 찍어 둔 날은 지운다
      const plain = buildTimeTreeImport(p2, { owners, categoryOf: catOf2, useStamps: false, today: '2026-12-12' });
      expect(plain.events.filter((e) => e.title === '예환출근' || e.title === '출근').map((e) => e.categoryId)).toEqual(['c-work', 'c-work', 'c-work', 'c-work']);
      expect(plain.unstampDates).toEqual(['2026-12-02', '2026-12-04', '2026-12-09', '2026-12-10']);
    });

    it('보관 메모·할 일용 빈 일정·달력에 이미 있는 일정은 넣지 않고, 전에 넣었으면 지우게 알려 준다', () => {
      const out = buildTimeTreeImport(p2, { owners, categoryOf: catOf2, useStamps: true, today: '2026-12-12' });
      const titles = out.events.map((e) => e.title);
      for (const t of ['보관만 한 메모', 'To do', '5월 혜선', '☎️', '혜선할일', '아쉬탕가', '지운 일정']) expect(titles).not.toContain(t);
      expect(p2.memos.map((m) => m.title)).toEqual(['보관만 한 메모']);
      expect(p2.junk).toEqual({ count: 4, samples: ['☎️', '5월 혜선', 'To do', '혜선할일'] });
      expect(p2.dupes).toBe(1);
      // 타임트리에서 온 일정은 겹침으로 보지 않는다(다시 가져올 때 카테고리를 고쳐야 하니)
      expect(titles).toContain('관악산 등산');
      // 달력에 '출근' 일정이 이미 있는 날도 찍기는 한다
      expect(out.stampDates).toContain('2026-12-10');
      // 넣지 않는 것은 모두 drop 에(찍은 출근 포함). 지운 일정은 원본에 없는 것으로 친다
      const going = new Set(out.events.map((e) => e.sourceUid));
      expect(out.drop.length + out.events.length).toBe(more.length - 1);
      expect(out.drop.some((u) => going.has(u))).toBe(false);
      // 할 일용 일정도 넣겠다고 하면 넣는다
      const keep = buildTimeTreeImport(p2, { owners, categoryOf: catOf2, useStamps: true, today: '2026-12-12', keepJunk: true });
      expect(keep.events.map((e) => e.title)).toEqual(expect.arrayContaining(['To do', '혜선할일']));
    });

    it('타임트리 메모는 메모로, 일정 안 대화는 쓴 사람 그대로 일정 대화로 옮긴다', () => {
      const memo = ev('여행 준비물', kst('2026-10-17T10:00'), { category: 2, author_id: PARTNER, note: '여권\n충전기', id: 'memo-1', uuid: 'memo-1' });
      const climb = ev('양재 클라이밍', kst('2026-11-02T10:00'), { id: 'ev-1', uuid: 'ev-1' });
      const todo = ev('To do', kst('2026-11-03T10:00'), { id: 'ev-2', uuid: 'ev-2' });
      const comments = [
        { id: 'c2', event_id: 'ev-1', author_id: ME, content: '7시 어때', created_at: kst('2026-11-01T09:05') },
        { id: 'c1', event_id: 'ev-1', author_id: PARTNER, content: '몇 시에 가?', created_at: kst('2026-11-01T09:00') },
        { id: 'c3', event_id: 'ev-2', author_id: ME, content: '빼는 일정의 대화', created_at: kst('2026-11-01T09:00') },
        { id: 'c4', event_id: 'memo-1', author_id: ME, content: '선크림도', created_at: kst('2026-10-17T14:03') },
        { id: 'c5', event_id: 'ev-1', author_id: ME, content: '  ', created_at: kst('2026-11-01T09:10') },
      ];
      const p = planTimeTree({ ...dump, version: 2, events: [memo, climb, todo], comments, photos: 3 }, me, partner);
      expect(p.photos).toBe(3);
      expect(p.memos).toEqual([
        { id: 'tt_memo-1', title: '여행 준비물', body: '여권\n충전기\n\n— 대화 —\n황예환 · 2026-10-17 14:03\n선크림도', createdBy: 'k2', createdAt: expect.any(String) },
      ]);
      const out = buildTimeTreeImport(p, { owners: {}, categoryOf: catOf, useStamps: true, today: '2026-12-12' });
      expect(out.memos).toHaveLength(1);
      // 빈 대화는 빼고, 시간 순으로. 넣지 않는 일정(To do)의 대화는 보내지 않는다
      expect(out.comments.map((c) => [c.id, c.eventSourceUid, c.authorId, c.authorName, c.body])).toEqual([
        ['tt_c1', 'timetree:ev-1', 'k2', '혜선', '몇 시에 가?'],
        ['tt_c2', 'timetree:ev-1', 'k1', '황예환', '7시 어때'],
      ]);
      expect(out.comments[0].createdAt).toBe('2026-11-01T00:00:00.000Z');
    });

    it('운동으로 보는 제목', () => {
      for (const t of ['북한산비봉가기', '계양산+복사골수영장 자유수영', '아몰랑보고팡계양산🙃', '강서리드', '빈야사', '싱잉볼이완명상', '충주탄금호 철인3종', '한강 오픈워터+ 자전거+달리기', '예환하프마라톤']) expect(isExercise(t), t).toBe(true);
      for (const t of ['부동산 임장', '까치산 임장', '우리사위랑 축구시청&옻닭', '가리산자연휴양림 가족여행', '감악산 캠핑 🏕', '부산 여행', '더현대 일산', '커플 수영복 구매', '브래드 월스 사진전', '재산명세서 공개']) expect(isExercise(t), t).toBe(false);
    });
  });
});
