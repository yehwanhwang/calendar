// 둘의 쉬는 날 찾기: 계산(server/freetime.js)과 서버 함수(server/features/freetime.js)
import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { memoryService } from '../memory-service.js';
import {
  applyMarks,
  askRange,
  cleanAiAnswer,
  cleanOffPattern,
  commonOffDays,
  guessWeekdays,
  holidaysBetween,
  isOffDay,
  plainAnswer,
  weeklyNudge,
  withMarks,
} from '../freetime.js';

const MON = { weekdays: [1], cycle: null, holidays: false, extraOff: [], extraWork: [] };
const cats = [
  { id: 'cat-both', owner: 'both', kind: 'event' },
  { id: 'cat-aaaa', owner: 'a', kind: 'event' },
  { id: 'cat-bbbb', owner: 'b', kind: 'event' },
  { id: 'cat-todo', owner: 'both', kind: 'todo' },
];
const ev = (over = {}) => ({
  id: crypto.randomUUID(),
  title: '일정',
  categoryId: 'cat-both',
  startDate: '2026-12-14',
  endDate: '2026-12-14',
  startTime: null,
  endTime: null,
  repeat: 'none',
  repeatDays: [],
  lunarMonth: null,
  lunarDay: null,
  lunarLeap: false,
  isAnniversary: false,
  memo: '',
  checklist: [],
  ...over,
});

describe('쉬는 날 계산', () => {
  it('패턴 검사: 요일·교대·예외', () => {
    expect(cleanOffPattern({ weekdays: [1, 1, 0] })).toEqual({ weekdays: [0, 1], cycle: null, holidays: true, extraOff: [], extraWork: [] });
    expect(cleanOffPattern(null)).toBeNull();
    expect(() => cleanOffPattern({ weekdays: [7] })).toThrow('bad_input:weekdays');
    expect(() => cleanOffPattern({ cycle: { start: '2026-12-01', work: 0, off: 2 } })).toThrow('bad_input:cycle');
    expect(() => cleanOffPattern({ extraOff: ['12/14'] })).toThrow('bad_input:extraOff');
  });

  it('고정 요일, 공휴일, 교대 근무, 예외 날짜', () => {
    expect(isOffDay(MON, '2026-12-14')).toBe(true); // 월
    expect(isOffDay(MON, '2026-12-15')).toBe(false);
    expect(isOffDay(null, '2026-12-14')).toBeNull();
    const hol = holidaysBetween('2026-12-01', '2027-01-31');
    expect(hol['2026-12-25']).toEqual(['크리스마스']);
    expect(hol['2027-01-01']).toEqual(['신정']);
    expect(isOffDay({ ...MON, holidays: true }, '2026-12-25', hol)).toBe(true);
    expect(isOffDay(MON, '2026-12-25', hol)).toBe(false);
    // 12/1 부터 4일 일하고 2일 쉼 → 12/5·6 쉼, 12/11·12 쉼, 11/29·30 쉼(앞쪽도)
    const shift = cleanOffPattern({ cycle: { start: '2026-12-01', work: 4, off: 2 } });
    expect(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-11'].map((d) => isOffDay(shift, d))).toEqual([
      true, true, false, false, true, true, false, true,
    ]);
    expect(isOffDay({ ...MON, extraWork: ['2026-12-14'] }, '2026-12-14')).toBe(false);
    expect(isOffDay({ ...MON, extraOff: ['2026-12-16'] }, '2026-12-16')).toBe(true);
  });

  it('둘 다 월요일 휴무 → 12월 월요일들, 휴가·출근 일정과 이미 잡힌 일정 반영', () => {
    const events = [
      ev({ title: '연차', categoryId: 'cat-aaaa', startDate: '2026-12-16', endDate: '2026-12-16' }), // a 수요일 연차
      ev({ title: '여름 휴가', categoryId: 'cat-bbbb', startDate: '2026-12-16', endDate: '2026-12-17' }), // b 수·목 휴가
      ev({ title: '대체 근무', categoryId: 'cat-bbbb', startDate: '2026-12-21', endDate: '2026-12-21' }), // b 월요일 출근
      ev({ title: '영화', categoryId: 'cat-both', startDate: '2026-12-28', endDate: '2026-12-28', startTime: '19:00' }),
      ev({ title: '치과', categoryId: 'cat-aaaa', startDate: '2026-12-14', endDate: '2026-12-14', startTime: '10:00', endTime: '11:00' }),
      ev({ title: '장보기', categoryId: 'cat-todo', startDate: '2026-12-07', endDate: '2026-12-07' }),
      ev({ title: '반차', categoryId: 'cat-aaaa', startDate: '2026-12-18', endDate: '2026-12-18' }),
      ev({ title: '반차', categoryId: 'cat-bbbb', startDate: '2026-12-18', endDate: '2026-12-18' }),
    ];
    const r = commonOffDays({ a: MON, b: MON }, '2026-12-01', '2026-12-31', { events, categories: cats });
    expect(r.missing).toEqual([]);
    expect(r.days.map((d) => [d.date, d.free])).toEqual([
      ['2026-12-07', 'all'],
      ['2026-12-14', 'partial'],
      ['2026-12-16', 'all'],
      ['2026-12-28', 'planned'],
    ]);
    expect(r.days[1].busy).toEqual([{ who: 'a', title: '치과', startTime: '10:00', endTime: '11:00' }]);
    expect(r.days[2].reasons).toEqual({ a: '연차', b: '여름 휴가' });
    expect(r.days[0].reasons).toEqual({ a: '월요일 휴무', b: '월요일 휴무' });
  });

  it('반복 일정 "휴무"(매주 월)도 쉬는 날로 읽고, 패턴 없는 사람은 missing', () => {
    const events = [ev({ title: '휴무', categoryId: 'cat-bbbb', startDate: '2026-11-02', endDate: '2026-11-02', repeat: 'weekly', repeatDays: [1] })];
    const r = commonOffDays({ a: MON, b: null }, '2026-12-01', '2026-12-15', { events, categories: cats });
    expect(r.days.map((d) => d.date)).toEqual(['2026-12-07', '2026-12-14']);
    expect(r.missing).toEqual([]);
    const r2 = commonOffDays({ a: MON, b: null }, '2026-12-01', '2026-12-15', { events: [], categories: cats });
    expect(r2.missing).toEqual(['b']);
    expect(plainAnswer(r2, { a: '예빵', b: '지수' })).toContain('지수님의 쉬는 날을 아직 몰라요');
  });

  it('지난 일정에서 월요일 휴무를 알아챈다', () => {
    const mondays = ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'];
    const events = mondays.map((d) => ev({ title: '휴무', categoryId: 'cat-aaaa', startDate: d, endDate: d }));
    events.push(ev({ title: '연차', categoryId: 'cat-aaaa', startDate: '2026-11-19', endDate: '2026-11-19' })); // 목 한 번
    expect(guessWeekdays(events, cats, 'a', '2026-12-12')).toMatchObject({ weekdays: [1] });
    expect(guessWeekdays(events, cats, 'b', '2026-12-12')).toBeNull();
    // 함께 카테고리의 '휴가'는 개인 패턴 짐작에 쓰지 않는다
    const shared = mondays.map((d) => ev({ title: '휴가', categoryId: 'cat-both', startDate: d, endDate: d }));
    expect(guessWeekdays(shared, cats, 'a', '2026-12-12')).toBeNull();
  });

  it('주간 알림 문구: 다음 주 월~일만, 이미 함께 잡은 날 빼기', () => {
    const r = commonOffDays({ a: MON, b: MON }, '2026-12-10', '2026-12-31', { events: [], categories: cats });
    // 12/10(목) 기준 다음 주 = 12/14~20
    expect(weeklyNudge(r, '2026-12-10')).toEqual({
      title: '다음 주 둘 다 쉬는 날',
      body: '12/14(월)에 둘 다 쉬어요. 데이트 계획 세워 볼까요?',
      date: '2026-12-14',
      url: '/free?d=2026-12-14',
    });
    const none = commonOffDays({ a: MON, b: { ...MON, weekdays: [2] } }, '2026-12-10', '2026-12-31', { events: [], categories: cats });
    expect(weeklyNudge(none, '2026-12-10')).toBeNull();
  });

  it('질문 범위·AI 답 검사', () => {
    expect(askRange('2026-12-12')).toEqual({ from: '2026-12-12', to: '2027-01-31' });
    expect(askRange('2026-11-05')).toEqual({ from: '2026-11-05', to: '2026-12-31' });
    const r = { days: [{ date: '2026-12-14' }] };
    expect(cleanAiAnswer({ answer: '좋아요', picks: [{ date: '2026-12-14', idea: '전시' }, { date: '2026-12-15', idea: '지어낸 날' }] }, r)).toEqual({
      answer: '좋아요',
      picks: [{ date: '2026-12-14', idea: '전시' }],
    });
  });
});

// ---- 서버 함수 ----
const SITE = 'https://calendar.example/';
function setup(ai, props = {}) {
  let clock = Date.parse('2026-12-10T11:00:00Z'); // 목 20시 KST
  const fetch = (req) => {
    if (req.url === 'https://kauth.kakao.com/oauth/token') return { code: 200, text: JSON.stringify({ access_token: `at-${req.payload.code}` }) };
    if (req.url === 'https://kapi.kakao.com/v2/user/me') {
      const n = req.headers.Authorization.replace(/^Bearer (at|app)-u/, '');
      return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: `사용자${n}` } } }) };
    }
    if (ai && req.url.startsWith('https://api.anthropic.com/v1/messages')) {
      const body = JSON.parse(req.payload);
      const answer = ai(body);
      return {
        code: 200,
        text: JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answer) }], usage: { input_tokens: 1, output_tokens: 1 } }),
      };
    }
    return { code: 404, text: '' };
  };
  const m = memoryService({ fetch, now: () => clock, props: { KAKAO_REST_KEY: 'REST', SITE_URL: SITE, ...(ai ? { ANTHROPIC_API_KEY: 'sk-test' } : {}), ...props } });
  const call = async (fn, token, p = {}) => m.call({ fn, token, p });
  const login = async (n) => (await call('login', undefined, { code: `u${n}`, redirect_uri: SITE })).data.token;
  return { ...m, call, login, tick: (ms) => (clock += ms) };
}
async function couple(s) {
  const a = await s.login(1);
  const b = await s.login(2);
  const made = await s.call('createCouple', a, { name: '예빵' });
  await s.call('joinCouple', b, { code: made.data.couple.inviteCode, name: '지수' });
  return { a, b, coupleId: made.data.couple.id };
}

describe('둘의 쉬는 날 서버 함수', () => {
  it('패턴 저장 → 둘 다 쉬는 날, 다른 설정(savePrefs)이 패턴을 지우지 않는다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    const before = (await s.call('freeDays', a, { from: '2026-12-01', to: '2026-12-31' })).data;
    expect(before).toMatchObject({ days: [], missing: ['a', 'b'], guess: null });

    const saved = await s.call('setOffPattern', a, { pattern: { weekdays: [1] }, region: '서울 마포', weekly: true });
    expect(saved.data.prefs).toMatchObject({ offPattern: { weekdays: [1], holidays: true }, dateRegion: '서울 마포', weeklyNudge: true });
    await s.call('setOffPattern', b, { pattern: { weekdays: [1, 0] } });
    await s.call('savePrefs', a, { prefs: { hidden: ['x'] } });

    const r = (await s.call('freeDays', b, { from: '2026-12-01', to: '2026-12-31' })).data;
    expect(r.missing).toEqual([]);
    // 둘 다 월요일 + 공휴일(성탄절 금요일)
    expect(r.days.map((d) => d.date)).toEqual(['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-25', '2026-12-28']);
    expect(r.patterns.a.weekdays).toEqual([1]);

    expect((await s.call('setOffPattern', a, { pattern: { weekdays: [9] } })).error).toBe('bad_input:weekdays');
    expect((await s.call('freeDays', a, { from: '2026-12-31', to: '2026-12-01' })).error).toBe('bad_input:range');
  });

  it('패턴이 없으면 지난 "휴무" 일정으로 짐작해서 물어보고, 닫으면 다시 안 묻는다', async () => {
    const s = setup();
    const { a } = await couple(s);
    const cats = (await s.call('sync', a)).data.changes.categories;
    const mine = cats.find((c) => c.owner === 'a');
    for (const d of ['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']) {
      await s.call('saveEvent', a, { event: ev({ title: '휴무', categoryId: mine.id, startDate: d, endDate: d }) });
    }
    const r = (await s.call('freeDays', a, { from: '2026-12-01', to: '2026-12-31' })).data;
    expect(r.guess).toMatchObject({ weekdays: [1] });
    await s.call('dismissOffGuess', a);
    expect((await s.call('freeDays', a, { from: '2026-12-01', to: '2026-12-31' })).data.guess).toBeNull();
  });

  it('질문: 동의가 없으면 ai_consent_required, 키가 없으면 계산만으로 답', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('setOffPattern', a, { pattern: { weekdays: [1] } });
    await s.call('setOffPattern', b, { pattern: { weekdays: [1] } });
    expect((await s.call('askFreeTime', a, { q: '이번 달 둘 다 쉬는 날 언제야?' })).error).toBe('ai_consent_required');
    await s.call('setAiConsent', a, { on: true });
    const r = (await s.call('askFreeTime', a, { q: '이번 달 둘 다 쉬는 날 언제야?' })).data;
    expect(r).toMatchObject({ ai: false, reason: 'ai_not_configured', picks: [] });
    expect(r.answer).toBe('둘 다 쉬는 날은 12/14(월), 12/21(월), 12/25(금), 12/28(월)이에요.');
    expect(r.days).toHaveLength(9); // 화면에는 다음 달까지 다 준다
    const weekend = (await s.call('askFreeTime', a, { q: '다음 달 주말 중에 둘 다 쉬는 날?' })).data;
    expect(weekend.answer).toBe('이 기간에는 둘 다 쉬는 날이 없어요.');
  });

  it('질문: AI 에는 계산한 날만 넘기고, 목록에 없는 날 추천은 버린다', async () => {
    const seen = [];
    const ai = (body) => {
      seen.push(body);
      return { answer: '12월 14일(월)에 둘 다 쉬어요.', picks: [{ date: '2026-12-14', idea: '연남동 산책' }, { date: '2026-12-15', idea: '없는 날' }] };
    };
    const s = setup(ai);
    const { a, b } = await couple(s);
    await s.call('setOffPattern', a, { pattern: { weekdays: [1] }, region: '서울 마포' });
    await s.call('setOffPattern', b, { pattern: { weekdays: [1] } });
    await s.call('setAiConsent', a, { on: true });
    const r = (await s.call('askFreeTime', a, { q: '이번 달 데이트 언제 할까?' })).data;
    expect(r).toMatchObject({ ai: true, answer: '12월 14일(월)에 둘 다 쉬어요.', picks: [{ date: '2026-12-14', idea: '연남동 산책' }] });
    expect(seen[0].model).toBe('claude-opus-5-5');
    const text = seen[0].messages[0].content[0].text;
    expect(text).toContain('사는 곳: 서울 마포');
    expect(text).toContain('- 2026-12-14 월');
    expect(text).toContain('질문: 이번 달 데이트 언제 할까?');
  });

  it('주간 알림: 다음 주 둘 다 쉬는 날이 있으면 두 사람에게, 같은 주는 한 번만, 끈 사람은 빼기', async () => {
    const s = setup();
    const { a, b, coupleId } = await couple(s);
    const app = s.coupleApp(coupleId);
    expect(await app.internal.weeklyDateSuggest()).toEqual({ sent: 0 }); // 패턴 없음
    await s.call('setOffPattern', a, { pattern: { weekdays: [1] } });
    await s.call('setOffPattern', b, { pattern: { weekdays: [1] }, weekly: false });
    expect(await app.internal.weeklyDateSuggest()).toEqual({ sent: 1 });
    expect(await app.internal.weeklyDateSuggest()).toEqual({ sent: 0 });
  });
});

describe('달력에서 찍은 날(프리랜서 출근일)', () => {
  it('applyMarks: 넣고 빼기·중복·1년 지난 날짜 정리·이름 검사', () => {
    let m = applyMarks(null, { add: ['2026-12-15', '2026-12-17', '2026-12-15'] }, '2026-12-12');
    expect(m).toEqual({ name: '출근', work: true, dates: ['2026-12-15', '2026-12-17'] });
    m = applyMarks({ ...m, dates: ['2025-11-01', ...m.dates] }, { remove: ['2026-12-17'], add: ['2026-12-18'], name: ' 학원 ', work: false }, '2026-12-12');
    expect(m).toEqual({ name: '학원', work: false, dates: ['2026-12-15', '2026-12-18'] });
    expect(() => applyMarks(m, { name: '  ' }, '2026-12-12')).toThrow('bad_input:name');
    expect(() => applyMarks(m, { add: ['12/15'] }, '2026-12-12')).toThrow('bad_input:add');
  });

  it('withMarks: 패턴 없이 찍기만 하면 찍은 달의 안 찍은 날이 쉬는 날, 다른 달은 모름', () => {
    const p = withMarks(null, { name: '출근', work: true, dates: ['2026-12-15', '2026-12-17'] });
    expect(isOffDay(p, '2026-12-15')).toBe(false);
    expect(isOffDay(p, '2026-12-16')).toBe(true);
    expect(isOffDay(p, '2027-01-05')).toBe(null);
    // 일하는 날이 아닌 표시(학원 등)는 계산에 안 쓴다
    expect(withMarks(null, { name: '학원', work: false, dates: ['2026-12-15'] })).toBe(null);
    // 요일 패턴이 있으면 찍은 날만 일하는 날로 덮는다(월요일 휴무인데 월요일 출근)
    expect(isOffDay(withMarks(MON, { work: true, dates: ['2026-12-14'] }), '2026-12-14')).toBe(false);
    expect(isOffDay(withMarks(MON, { work: true, dates: ['2026-12-14'] }), '2026-12-21')).toBe(true);
  });

  it('setMarks → freeDays: 프리랜서(찍은 날만 출근)와 월요일 휴무 짝', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('setOffPattern', b, { pattern: { weekdays: [1] } });
    const saved = await s.call('setMarks', a, { add: ['2026-12-14', '2026-12-16', '2026-12-17'] });
    expect(saved.data.prefs.marks).toEqual({ name: '출근', work: true, dates: ['2026-12-14', '2026-12-16', '2026-12-17'] });
    // 다른 설정 저장이 표시를 지우지 않는다
    await s.call('savePrefs', a, { prefs: { hidden: [] } });
    const r = (await s.call('freeDays', a, { from: '2026-12-01', to: '2026-12-31' })).data;
    // 짝이 쉬는 월요일 중 14일은 a 가 출근이라 빠지고, 성탄절은 둘 다 쉼
    expect(r.days.map((d) => d.date)).toEqual(['2026-12-07', '2026-12-21', '2026-12-25', '2026-12-28']);
    expect(r.days[0].reasons.a).toBe('일 없는 날');
    await s.call('setMarks', a, { remove: ['2026-12-14'] });
    const r2 = (await s.call('freeDays', a, { from: '2026-12-14', to: '2026-12-14' })).data;
    expect(r2.days.map((d) => d.date)).toEqual(['2026-12-14']);
    expect((await s.call('setMarks', a, { name: '' })).error).toBe('bad_input:name');
  });
});
