// 기념일: 날 세기, 미리 알림 cron, 아이디어(Claude 는 가짜)
import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { memoryService } from '../memory-service.js';
import { dueReminders, isMilestone, upcomingAnniversaries } from '../../src/lib/anniversary.ts';
import { nearOffDays, ideasPrompt } from '../features/anniversary.js';

const aiCalls = [];

const SITE = 'https://calendar.example/';
const base = {
  id: 'x',
  title: '사귄 날',
  categoryId: null,
  startDate: '2026-12-12',
  endDate: '2026-12-12',
  startTime: null,
  endTime: null,
  repeat: 'yearly',
  repeatDays: [],
  lunarMonth: null,
  lunarDay: null,
  lunarLeap: false,
  isAnniversary: true,
  annKind: 'dating',
  memo: '',
  checklist: [],
  sourceUid: null,
};

describe('기념일 규칙', () => {
  it('사귄 날은 1일부터 세고 100일 단위(1000일까지)와 1000일 단위를 챙긴다', () => {
    expect([100, 900, 1000, 2000].every(isMilestone)).toBe(true);
    expect([0, 50, 1100, 1500].some(isMilestone)).toBe(false);
    const list = upcomingAnniversaries([base], '2026-12-13', 400);
    // 100일 = 시작일 + 99일
    expect(upcomingAnniversaries([base], '2026-12-12', 0)[0]).toMatchObject({ date: '2026-12-12', label: '사귄 날', dday: 0 });
    expect(list.find((x) => x.days === 100)).toMatchObject({ date: '2027-03-21', label: '사귄 날 100일', dday: 98 });
    expect(list.find((x) => x.years === 1)).toMatchObject({ date: '2027-12-12', label: '사귄 날 1주년' });
  });

  it('생일은 주년을 붙이지 않고, 날 세기는 끌 수 있다', () => {
    const bd = { ...base, id: 'b', title: '예빵 생일', annKind: 'birthday', startDate: '1990-05-01', endDate: '1990-05-01' };
    const [a] = upcomingAnniversaries([bd], '2026-12-12');
    expect(a).toMatchObject({ label: '예빵 생일', date: '2027-05-01', years: 37 });
    const off = { ...base, countDays: false };
    expect(upcomingAnniversaries([off], '2026-12-13', 400).some((x) => x.days)).toBe(false);
  });

  it('미리 알림: 정한 D-n 에만 걸린다', () => {
    expect(dueReminders([base], '2027-03-07').map((x) => x.dday)).toEqual([14]);
    expect(dueReminders([base], '2027-03-08')).toEqual([]);
    expect(dueReminders([base], '2027-03-21', [0]).map((x) => x.label)).toEqual(['사귄 날 100일']);
  });

  it('둘 다 쉬는 요일을 기념일 가까운 순으로 고른다', () => {
    const mon = (role) => ({ role, prefs: { offPattern: { weekdays: [1], holidays: false } } });
    // 2027-03-21 은 일요일 → 하루 뒤 월요일이 가장 가깝다
    expect(nearOffDays([mon('a'), mon('b')], '2027-03-21')).toEqual(['2027-03-22', '2027-03-15', '2027-03-29']);
    expect(nearOffDays([mon('a'), { role: 'b', prefs: {} }], '2027-03-21')).toEqual([]);
    // 둘이 이미 함께 일정을 잡은 월요일은 뺀다
    const busy = { id: 'p1', title: '부모님 댁', categoryId: null, startDate: '2027-03-22', endDate: '2027-03-22', startTime: null, repeat: 'none', repeatDays: [], isAnniversary: false };
    expect(nearOffDays([mon('a'), mon('b')], '2027-03-21', { events: [busy] })[0]).toBe('2027-03-15');
  });

  it('AI 에는 이름·메모를 보내지 않는다', () => {
    const [item] = upcomingAnniversaries([{ ...base, title: '예빵♥자기 사귄 날', memo: '비밀' }], '2027-03-01', 30);
    const t = ideasPrompt({ item, viewerIsFor: null, offDays: ['2027-03-22'], area: '성수동', budget: '5~10만원', avoid: [] });
    expect(t).toContain('사귄 날 100일');
    expect(t).toContain('3월 22일(월)');
    expect(t).not.toMatch(/예빵|자기|비밀/);
  });
});

function setup(start = '2027-03-07T00:00:00Z') {
  let clock = Date.parse(start);
  const pushes = [];
  const fetch = (req) => {
    if (req.url === 'https://kauth.kakao.com/oauth/token') return { code: 200, text: JSON.stringify({ access_token: `at-${req.payload.code}` }) };
    if (req.url === 'https://kapi.kakao.com/v2/user/me') {
      const n = req.headers.Authorization.replace(/^Bearer (at|app)-u/, '');
      return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: `사용자${n}` } } }) };
    }
    if (req.url.startsWith('https://api.anthropic.com/v1/messages')) {
      const body = JSON.parse(req.payload);
      aiCalls.push(body);
      const n = aiCalls.length;
      const answer = {
        gifts: [1, 2, 3, 4].map((i) => ({ name: `선물${n}-${i}`, price: '3만원대', why: '좋아요' })),
        places: [1, 2, 3].map((i) => ({ name: `장소${n}-${i}`, kind: '카페', why: '조용해요' })),
        plan: { date: '2027-03-22', title: '평일 데이트', steps: ['브런치', '산책', '저녁'] },
        message: '축하해요',
      };
      return { code: 200, text: JSON.stringify({ id: `msg_${n}`, type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answer) }], usage: { input_tokens: 1, output_tokens: 1 } }) };
    }
    if (req.url.startsWith('https://fcm.googleapis.com/')) {
      pushes.push(JSON.parse(req.payload).message);
      return { code: 200, text: '{}' };
    }
    return { code: 404, text: '' };
  };
  const m = memoryService({ fetch, now: () => clock, props: { KAKAO_REST_KEY: 'REST', SITE_URL: SITE, ANTHROPIC_API_KEY: 'sk-test' }, fcmAccess: async () => ({ accessToken: 'ya29', projectId: 'p' }) });
  const call = (fn, token, p = {}) => m.call({ fn, token, p });
  const login = async (n) => (await call('login', undefined, { code: `u${n}`, redirect_uri: SITE })).data.token;
  return { ...m, call, login, pushes, setClock: (iso) => (clock = Date.parse(iso)) };
}

async function couple(s) {
  const a = await s.login(1);
  const b = await s.login(2);
  const made = await s.call('createCouple', a, { name: '예' });
  await s.call('joinCouple', b, { code: made.data.couple.inviteCode, name: '빵' });
  for (const [t, n] of [[a, 'A'], [b, 'B']]) await s.call('savePush', t, { subscription: { fcmToken: `fcm-token-${n}-${'x'.repeat(30)}` } });
  return { a, b, app: s.coupleApp(made.data.couple.id) };
}

describe('기념일 서버', () => {
  it('기념일 종류·날 세기를 저장하고, 기념일이 아니면 지운다', async () => {
    const s = setup();
    const { a } = await couple(s);
    const id = crypto.randomUUID();
    await s.call('saveEvent', a, { event: { ...base, id, annKind: 'birthday', annFor: 'k1002', countDays: false } });
    const e = (await s.call('sync', a)).data.changes.events.find((x) => x.id === id);
    expect(e).toMatchObject({ annKind: 'birthday', annFor: 'k1002', countDays: false });
    const id2 = crypto.randomUUID();
    await s.call('saveEvent', a, { event: { ...base, id: id2, isAnniversary: false, annKind: 'dating' } });
    expect((await s.call('sync', a)).data.changes.events.find((x) => x.id === id2)).toMatchObject({ annKind: null, countDays: null, annFor: null });
  });

  it('cron: 각자 정한 날짜에 한 번씩 알린다', async () => {
    const s = setup();
    const { a, b, app } = await couple(s);
    await s.call('saveEvent', a, { event: { ...base, id: crypto.randomUUID() } });
    expect((await s.call('saveAnnPrefs', b, { annRemind: [7, 0] })).data.prefs.annRemind).toEqual([7, 0]);
    expect((await s.call('saveAnnPrefs', b, { annRemind: [5] })).error).toBe('bad_input:annRemind');
    s.pushes.length = 0;

    // 3/7 = 100일 D-14: 기본값(14·7·1·0)인 a 만
    const r1 = await app.internal.annReminders({ today: '2027-03-07' });
    expect(r1.queued).toBe(1);
    expect(s.pushes.map((p) => [p.token.slice(10, 11), p.notification.title])).toEqual([['A', '사귄 날 100일 14일 남았어요']]);
    // 같은 날 다시 돌아도 또 보내지 않는다
    expect((await app.internal.annReminders({ today: '2027-03-07' })).queued).toBe(0);
    // D-7: 둘 다
    s.pushes.length = 0;
    await app.internal.annReminders({ today: '2027-03-14' });
    expect(s.pushes.map((p) => p.token.slice(10, 11)).sort()).toEqual(['A', 'B']);
    expect(s.pushes[0].data.url).toMatch(/^\.\/#\/anniversary\?e=.+&d=2027-03-21$/);
    // AI 에 아무도 동의하지 않았으면 Claude 를 부르지 않는다
    expect(aiCalls).toHaveLength(0);
  });

  it('cron: AI 에 동의했으면 첫 알림 때 아이디어를 만들어 하나를 알림에 붙인다', async () => {
    const s = setup();
    const { a, app } = await couple(s);
    await s.call('saveEvent', a, { event: { ...base, id: crypto.randomUUID() } });
    await s.call('setAiConsent', a, { on: true });
    aiCalls.length = 0;
    s.pushes.length = 0;
    await app.internal.annReminders({ today: '2027-03-07' });
    expect(aiCalls).toHaveLength(1);
    expect(aiCalls[0].model).toBe('claude-opus-5-5');
    expect(s.pushes[0].notification.body).toBe('3월 21일이에요. 선물 아이디어: 선물1-1 외 더 보기');
    await app.internal.annReminders({ today: '2027-03-14' });
    expect(aiCalls).toHaveLength(1);
  });

  it('아이디어: 회차마다 한 번 만들어 둘이 같이 보고, 다시 만들기는 3번까지', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    const id = crypto.randomUUID();
    await s.call('saveEvent', a, { event: { ...base, id } });
    await s.call('saveAnnPrefs', a, { area: '성수동', giftBudget: '5~10만원' });
    aiCalls.length = 0;
    expect((await s.call('anniversaryIdeas', a, { eventId: id, date: '2027-03-21' })).error).toBe('ai_consent_required');
    await s.call('setAiConsent', a, { on: true });
    await s.call('setAiConsent', b, { on: true });
    const r = await s.call('anniversaryIdeas', a, { eventId: id, date: '2027-03-21' });
    expect(r.ok).toBe(true);
    expect(r.data).toMatchObject({ label: '사귄 날 100일', refreshLeft: 3 });
    expect(r.data.ideas.gifts).toHaveLength(3);
    expect(aiCalls[0].messages[0].content[0].text).toContain('성수동');
    expect((await s.call('anniversaryIdeas', b, { eventId: id, date: '2027-03-21' })).data.ideas).toEqual(r.data.ideas);
    expect(aiCalls).toHaveLength(1);
    for (let i = 0; i < 3; i++) expect((await s.call('anniversaryIdeas', b, { eventId: id, date: '2027-03-21', refresh: true })).ok).toBe(true);
    expect(aiCalls[1].messages[0].content[0].text).toContain('이미 보여 준 것');
    expect((await s.call('anniversaryIdeas', b, { eventId: id, date: '2027-03-21', refresh: true })).error).toBe('ai_limit');
    expect((await s.call('anniversaryIdeas', b, { eventId: id, date: '2027-03-22' })).error).toBe('bad_input:date');
  });
});
