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
  inferOffPattern,
  attributeOwner,
  effectivePatterns,
  plainProfile,
  cleanProfile,
  profileIdea,
  profilePrompt,
  holidaysBetween,
  isOffDay,
  plainAnswer,
  weeklyNudge,
  withMarks,
} from '../freetime.js';

const addD = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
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
    expect(plainAnswer(r2, { a: '예빵', b: '지수' })).toContain('아직 일정이 적어서 지수님이 쉬는 날을 모르겠어요');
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

  it('설정 없이 일정으로 쉬는 요일 짐작: 낮 일정·휴무가 몰린 요일, 출근이 많은 요일은 빼기', () => {
    const evs = [];
    // a: 지난 8주 월요일마다 낮 운동(본인), 수요일엔 저녁만
    for (let w = 1; w <= 8; w++) {
      const mon = addD('2026-12-07', -7 * (w - 1));
      evs.push(ev({ title: '클라이밍', categoryId: 'cat-aaaa', startDate: mon, endDate: mon, startTime: '11:00' }));
      const wed = addD(mon, 2);
      evs.push(ev({ title: '저녁 약속', categoryId: 'cat-aaaa', startDate: wed, endDate: wed, startTime: '19:30' }));
    }
    // 함께 등산 월요일 3번(둘 다에게 쉬는 표시)
    for (const d of ['2026-11-16', '2026-11-30', '2026-12-07']) evs.push(ev({ title: '북한산 등산', categoryId: 'cat-both', startDate: d, endDate: d, startTime: '08:00' }));
    // b: 화요일 출근 표시가 많고, 월요일엔 함께 등산 + 휴무 표시 몇 번
    for (let w = 1; w <= 6; w++) {
      const tue = addD('2026-12-08', -7 * (w - 1));
      evs.push(ev({ title: '출근', categoryId: 'cat-bbbb', startDate: tue, endDate: tue, startTime: '09:00' }));
    }
    for (const d of ['2026-11-09', '2026-11-23']) evs.push(ev({ title: '휴무', categoryId: 'cat-bbbb', startDate: d, endDate: d }));
    const today = '2026-12-12';
    expect(inferOffPattern(evs, cats, 'a', today)).toMatchObject({ weekdays: [1], holidays: true, source: 'events' });
    // b 는 출근을 날짜마다 적는 사람 → 출근 일정이 있는 달은 출근 없는 날이 쉬는 날, 없는 달은 모름
    const pb = inferOffPattern(evs, cats, 'b', today);
    expect(pb).toMatchObject({ markedOnly: true, workMonths: ['2026-11', '2026-12'], source: 'events' });
    expect([isOffDay(pb, '2026-12-08'), isOffDay(pb, '2026-12-09'), isOffDay(pb, '2026-12-14'), isOffDay(pb, '2027-03-02')]).toEqual([false, true, true, null]);
    expect(inferOffPattern([], cats, 'a', today)).toBeNull();

    // 고친 값 > AI 프로필 > 일정 짐작
    const members = { a: { prefs: {} }, b: { prefs: { offPattern: { ...MON, weekdays: [3] } } } };
    const p1 = effectivePatterns({ members, events: evs, categories: cats, today, profile: null });
    expect([p1.a.weekdays, p1.a.source, p1.b.weekdays, p1.b.source]).toEqual([[1], 'events', [3], 'set']);
    const profile = { people: { a: { offWeekdays: [1, 2], confidence: 'high', holidays: false } } };
    const p2 = effectivePatterns({ members, events: evs, categories: cats, today, profile });
    expect(p2.a).toMatchObject({ weekdays: [1, 2], holidays: false, source: 'ai' });
    const low = { people: { a: { offWeekdays: [5], confidence: 'low' } } };
    expect(effectivePatterns({ members, events: evs, categories: cats, today, profile: low }).a.source).toBe('events');
  });

  it("'함께' 카테고리의 '예환출근'은 제목의 이름으로 그 사람 일정으로 본다", () => {
    const evs = ['2026-12-01', '2026-12-04', '2026-12-08', '2026-12-10', '2026-12-15'].map((d) => ev({ title: '예환출근', categoryId: 'cat-both', startDate: d, endDate: d, startTime: '07:00' }));
    const names = { a: '황예환', b: '혜선' };
    expect(attributeOwner('both', '예환출근', names)).toBe('a');
    expect(attributeOwner('both', '예환 혜선 저녁', names)).toBe('both');
    expect(attributeOwner('a', '혜선 생일', names)).toBe('a');
    expect(inferOffPattern(evs, cats, 'a', '2026-12-12', { names })).toMatchObject({ markedOnly: true, workMonths: ['2026-12'] });
    expect(inferOffPattern(evs, cats, 'a', '2026-12-12')).toBeNull(); // 이름을 모르면 '함께' 일정이라 못 가린다
    // 혜선 님은 예환 님 출근 날에도 쉰다
    const r = commonOffDays({ a: inferOffPattern(evs, cats, 'a', '2026-12-12', { names }), b: { ...MON, weekdays: [1, 2] } }, '2026-12-14', '2026-12-16', { events: evs, categories: cats, names });
    expect(r.days.map((d) => d.date)).toEqual(['2026-12-14']); // 15일(화)은 예환 출근, 16일(수)은 혜선 출근
  });

  it('둘의 활동 프로필: AI 없이 함께 일정 반복 횟수, AI 요청에는 메모 본문을 안 보낸다', () => {
    const evs = [
      ev({ title: '북한산 등산', startDate: '2026-11-02', endDate: '2026-11-02' }),
      ev({ title: '관악산 등산', startDate: '2026-11-16', endDate: '2026-11-16' }),
      ev({ title: '도봉산 등산', startDate: '2026-12-07', endDate: '2026-12-07', memo: '장소: 도봉산역\n비밀 메모' }),
      ev({ title: '러닝', startDate: '2026-11-03', endDate: '2026-11-03' }),
      ev({ title: '러닝', startDate: '2026-11-10', endDate: '2026-11-10' }),
      ev({ title: '혼자 영화', categoryId: 'cat-aaaa', startDate: '2026-11-11', endDate: '2026-11-11' }),
      ev({ title: '휴무', startDate: '2026-11-09', endDate: '2026-11-09' }),
    ];
    const prof = plainProfile(evs, cats, '2026-12-12');
    expect(prof.likes).toEqual([
      { what: '등산', count: 3, last: '2026-12-07', where: '도봉산역' },
      { what: '달리기', count: 2, last: '2026-11-10', where: null },
    ]);
    expect(profileIdea(prof)).toBe('도봉산역 등산');
    expect(profileIdea({ ideas: ['설악산 단풍 코스', '한강 야간 러닝'] }, 1)).toBe('한강 야간 러닝');
    expect(profileIdea({ likes: [] })).toBeNull();

    const req = profilePrompt({ events: evs, categories: cats, today: '2026-12-12', names: { a: '예빵', b: '지수' } });
    const text = req.content[0].text;
    expect(text).toContain('2026-12-07 월 종일 [함께] 도봉산 등산 @도봉산역');
    expect(text).toContain('[예빵] 혼자 영화');
    expect(text).toContain('[함께] 쉼: 휴무');
    expect(text).not.toContain('비밀 메모');
    expect(req.system).toContain('선물 제안도 하지 마');

    expect(cleanProfile({ people: { a: { offWeekdays: [1, 9, 1], confidence: 'high', holidays: true } }, likes: [{ what: '등산', count: 3, where: '' }], ideas: ['a', 'b', 'c', 'd'], summary: '둘 다 월요일에 쉬어요' })).toEqual({
      people: { a: { offWeekdays: [1], confidence: 'high', holidays: true }, b: { offWeekdays: [], confidence: 'low', holidays: true } },
      likes: [{ what: '등산', count: 3, where: null }],
      ideas: ['a', 'b', 'c'],
      summary: '둘 다 월요일에 쉬어요',
      source: 'ai',
    });
  });

  it('주간 알림 문구: 다음 주 월~일만, 이미 함께 잡은 날 빼기', () => {
    const r = commonOffDays({ a: MON, b: MON }, '2026-12-10', '2026-12-31', { events: [], categories: cats });
    // 12/10(목) 기준 다음 주 = 12/14~20
    expect(weeklyNudge(r, '2026-12-10')).toEqual({
      title: '다음 주 둘 다 쉬는 날',
      body: '12/14(월)에 둘 다 쉬어요. 함께 할 계획 세워 볼까요?',
      date: '2026-12-14',
      url: '/free?d=2026-12-14',
    });
    expect(weeklyNudge(r, '2026-12-10', '도봉산 등산').body).toBe('12/14(월)에 둘 다 쉬어요. 도봉산 등산 어때요?');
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
    expect(before).toMatchObject({ days: [], missing: ['a', 'b'], patterns: { a: null, b: null }, profile: { likes: [], source: 'events' } });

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

  it('설정 없이: 일정으로 둘 다 월요일 쉬는 걸 알아채고, 둘 다 AI 에 동의하면 AI 가 프로필을 만든다', async () => {
    const calls = [];
    const ai = (body) => {
      calls.push(body);
      if (body.system.includes('생활 패턴')) {
        return {
          people: { a: { offWeekdays: [1], confidence: 'high', holidays: true }, b: { offWeekdays: [1], confidence: 'high', holidays: true } },
          likes: [{ what: '등산', count: 4, where: '북한산' }],
          ideas: ['도봉산 새 코스'],
          summary: '둘 다 월요일에 쉬고 산에 자주 가요.',
        };
      }
      return { answer: '', picks: [] };
    };
    const s = setup(ai);
    const { a, b } = await couple(s);
    const cats = (await s.call('sync', a)).data.changes.categories;
    const both = cats.find((c) => c.owner === 'both' && c.kind === 'event');
    const mine = cats.find((c) => c.owner === 'a');
    for (let w = 0; w < 6; w++) {
      const mon = addD('2026-12-07', -7 * w);
      await s.call('saveEvent', a, { event: ev({ title: w % 2 ? '북한산 등산' : '관악산 등산', categoryId: both.id, startDate: mon, endDate: mon, startTime: '08:00' }) });
      const tue = addD(mon, 1);
      await s.call('saveEvent', a, { event: ev({ title: '출근', categoryId: mine.id, startDate: tue, endDate: tue, startTime: '09:00' }) });
    }
    // 동의 전: 일정 짐작 + 제목 횟수
    const r = (await s.call('freeDays', a, { from: '2026-12-13', to: '2026-12-31' })).data;
    expect(r.missing).toEqual([]);
    expect(r.patterns.a).toMatchObject({ markedOnly: true, source: 'events' }); // 출근을 날짜마다 적는 사람
    expect(r.patterns.b).toMatchObject({ weekdays: [1], source: 'events' });
    expect(r.days.map((d) => d.date)).toEqual(['2026-12-14', '2026-12-21', '2026-12-25', '2026-12-28']);
    expect(r.profile).toMatchObject({ source: 'events', likes: [{ what: '등산', count: 6 }] });
    expect(calls).toHaveLength(0);

    // 한 사람만 동의: 아직 AI 로 프로필을 만들지 않는다
    await s.call('setAiConsent', a, { on: true });
    const app = s.coupleApp((await s.call('me', a)).data.couple.id);
    expect(await app.internal.weeklyDateSuggest()).toEqual({ sent: 2 });
    expect(calls).toHaveLength(0);
    // 둘 다 동의: 다음 주 알림 때 AI 프로필, 알림에 둘에게 맞춘 제안
    await s.call('setAiConsent', b, { on: true });
    s.tick(7 * 86400000);
    expect(await app.internal.weeklyDateSuggest()).toEqual({ sent: 2 });
    expect(calls).toHaveLength(1);
    expect(calls[0].messages[0].content[0].text).toContain('[함께] 북한산 등산');
    const r2 = (await s.call('freeDays', b, { from: '2026-12-20', to: '2026-12-31' })).data;
    expect(r2.patterns.a.source).toBe('events'); // 날짜로 적은 출근이 AI 짐작보다 앞선다
    expect(r2.patterns.b.source).toBe('ai');
    expect(r2.profile).toMatchObject({ source: 'ai', ideas: ['도봉산 새 코스'], summary: '둘 다 월요일에 쉬고 산에 자주 가요.' });
    expect(calls).toHaveLength(1); // 7일 안에는 다시 안 만든다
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
    expect(text).toContain('둘이 해 온 것: (모름)');
    expect(seen[0].system).toContain('쇼핑·카페 같은 흔한 제안이나 선물 제안은 하지 마');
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
  it('applyMarks: 밑줄 넣고 빼기·중복·1년 지난 날짜 정리·이름 검사', () => {
    let m = applyMarks(null, { add: ['2026-12-15', '2026-12-17', '2026-12-15'] }, '2026-12-12');
    expect(m).toEqual({ name: '출근', work: true, dates: ['2026-12-15', '2026-12-17'], days: {} });
    m = applyMarks({ ...m, dates: ['2025-11-01', ...m.dates] }, { remove: ['2026-12-17'], add: ['2026-12-18'], name: ' 학원 ', work: false }, '2026-12-12');
    expect(m).toEqual({ name: '학원', work: false, dates: ['2026-12-15', '2026-12-18'], days: {} });
    expect(() => applyMarks(m, { name: '  ' }, '2026-12-12')).toThrow('bad_input:name');
    expect(() => applyMarks(m, { add: ['12/15'] }, '2026-12-12')).toThrow('bad_input:add');
  });

  it('applyMarks: 생리 기록은 밑줄·스티커와 따로, 2년 남김', () => {
    let m = applyMarks({ name: '출근', work: true, dates: ['2026-12-15'], days: { '2026-12-15': ['🍞'] } }, { periodAdd: ['2026-12-03', '2026-12-04', '2024-11-01', '2025-01-10'] }, '2026-12-12');
    expect(m.period).toEqual(['2025-01-10', '2026-12-03', '2026-12-04']);
    expect(m).toMatchObject({ dates: ['2026-12-15'], days: { '2026-12-15': ['🍞'] } });
    // 밑줄·스티커만 바꿔도 생리 기록은 그대로
    expect(applyMarks(m, { add: ['2026-12-16'] }, '2026-12-12').period).toEqual(m.period);
    m = applyMarks(m, { periodRemove: ['2026-12-04', '2025-01-10'] }, '2026-12-12');
    expect(m.period).toEqual(['2026-12-03']);
    expect('period' in applyMarks(m, { periodRemove: ['2026-12-03'] }, '2026-12-12')).toBe(false);
    expect(() => applyMarks(m, { periodAdd: ['12/03'] }, '2026-12-12')).toThrow('bad_input:periodAdd');
  });

  it('applyMarks: 날짜 스티커는 하루 세 개까지, 밑줄과 따로', () => {
    let m = applyMarks({ name: '출근', work: true, dates: ['2026-12-15'] }, { set: { '2026-12-15': ['🍞'], '2026-12-16': ['🏃', '👨‍👩‍👧', '🏃'], '2025-11-01': ['🍞'] } }, '2026-12-12');
    expect(m.days).toEqual({ '2026-12-15': ['🍞'], '2026-12-16': ['🏃', '👨‍👩‍👧'] });
    expect(m.dates).toEqual(['2026-12-15']);
    // 그날 스티커를 통째로 바꾸거나 뗀다. 밑줄은 그대로
    m = applyMarks(m, { set: { '2026-12-15': ['🍞', '❤️'], '2026-12-16': null } }, '2026-12-12');
    expect(m.days).toEqual({ '2026-12-15': ['🍞', '❤️'] });
    expect(applyMarks(m, { set: { '2026-12-15': [] } }, '2026-12-12').days).toEqual({});
    expect(applyMarks(m, { remove: ['2026-12-15'] }, '2026-12-12')).toMatchObject({ dates: [], days: { '2026-12-15': ['🍞', '❤️'] } });
    expect(() => applyMarks(m, { set: { '2026-12-15': ['출근'] } }, '2026-12-12')).toThrow('bad_input:emoji');
    expect(() => applyMarks(m, { set: { '2026-12-15': ['💼🏃'] } }, '2026-12-12')).toThrow('bad_input:emoji');
    expect(() => applyMarks(m, { set: { '2026-12-15': ['🍞', '❤️', '🏃', '📚'] } }, '2026-12-12')).toThrow('bad_input:too_many');
    expect(() => applyMarks(m, { set: ['2026-12-15'] }, '2026-12-12')).toThrow('bad_input:set');
    // 글자 하나도 된다
    expect(applyMarks(m, { set: { '2026-12-19': '빵' } }, '2026-12-12').days['2026-12-19']).toEqual(['빵']);
  });

  it('withMarks: 패턴 없이 찍기만 하면 찍은 달의 안 찍은 날이 쉬는 날, 다른 달은 모름', () => {
    const p = withMarks(null, { name: '출근', work: true, dates: ['2026-12-15', '2026-12-17'] });
    expect(isOffDay(p, '2026-12-15')).toBe(false);
    expect(isOffDay(p, '2026-12-16')).toBe(true);
    expect(isOffDay(p, '2027-01-05')).toBe(null);
    // 일하는 날이 아닌 표시(학원 등)는 계산에 안 쓴다
    expect(withMarks(null, { name: '학원', work: false, dates: ['2026-12-15'] })).toBe(null);
    // 스티커만 붙인 날은 계산에 안 쓴다
    expect(withMarks(null, { work: true, dates: [], days: { '2026-12-16': ['🏃'] } })).toBe(null);
    // 요일 패턴이 있으면 찍은 날만 일하는 날로 덮는다(월요일 휴무인데 월요일 출근)
    expect(isOffDay(withMarks(MON, { work: true, dates: ['2026-12-14'] }), '2026-12-14')).toBe(false);
    expect(isOffDay(withMarks(MON, { work: true, dates: ['2026-12-14'] }), '2026-12-21')).toBe(true);
    // 일정에서 짐작한 '출근 없는 날 쉼'에는 찍은 날을 합친다
    const guessed = { weekdays: [], cycle: null, holidays: true, extraOff: [], extraWork: [], workDates: ['2026-12-15'], workMonths: ['2026-12'], markedOnly: true, source: 'events' };
    const merged = withMarks(guessed, { work: true, dates: ['2026-12-18', '2027-01-04'] });
    expect(merged).toMatchObject({ markedOnly: true, source: 'events', workDates: ['2026-12-15', '2026-12-18', '2027-01-04'], workMonths: ['2026-12', '2027-01'] });
    expect(isOffDay(merged, '2027-01-05')).toBe(true);
  });

  it('setMarks → freeDays: 프리랜서(찍은 날만 출근)와 월요일 휴무 짝', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('setOffPattern', b, { pattern: { weekdays: [1] } });
    const saved = await s.call('setMarks', a, { add: ['2026-12-14', '2026-12-16', '2026-12-17'] });
    expect(saved.data.prefs.marks).toEqual({ name: '출근', work: true, dates: ['2026-12-14', '2026-12-16', '2026-12-17'], days: {} });
    // 스티커는 쉬는 날 계산에 안 들어간다
    expect((await s.call('setMarks', a, { set: { '2026-12-21': ['🍞'] } })).data.prefs.marks.days).toEqual({ '2026-12-21': ['🍞'] });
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
