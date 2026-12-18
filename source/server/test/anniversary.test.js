// 기념일: 날 세기, 미리 알림 cron, 아이디어(Claude 는 가짜)
import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { memoryService } from '../memory-service.js';
import { dueReminders, isDayCountTitle, isMilestone, reminderText, upcomingAnniversaries } from '../../src/lib/anniversary.ts';
import { addDays } from '../../src/lib/dates.ts';
import { activitiesOf, ideasPrompt, inferPatterns, nearOffDays, readPattern } from '../features/anniversary.js';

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

const both = { id: 'cat-both', name: '함께', owner: 'both', kind: 'event' };
const mine = { id: 'cat-a', name: '나', owner: 'a', kind: 'event' };
const evAt = (id, title, date, over = {}) => ({ ...base, id, title, startDate: date, endDate: date, repeat: 'none', isAnniversary: false, annKind: null, categoryId: 'cat-both', ...over });
/** 2026년 월요일마다 둘이 산에 간 기록(12번) + 각자 헬스 */
const hikes = Array.from({ length: 12 }, (_, i) => evAt(`h${i}`, i % 3 ? '북한산 등산' : '관악산 등산 (2차)', addDays('2026-09-07', 7 * i)));
const gym = Array.from({ length: 5 }, (_, i) => evAt(`g${i}`, '헬스', addDays('2026-10-01', 2 * i), { categoryId: 'cat-a', startTime: '19:00' }));

describe('기념일 규칙', () => {
  it('100일 단위는 날 세기를 챙겨 온 커플만, 결혼기념일이 있으면 세지 않는다', () => {
    expect([100, 900, 1000, 2000].every(isMilestone)).toBe(true);
    expect([0, 50, 1100, 1500].some(isMilestone)).toBe(false);
    // 기록이 없으면 사귄 날도 100일 단위를 세지 않는다
    expect(upcomingAnniversaries([base], '2026-12-13', 400).some((x) => x.days)).toBe(false);
    // '100일' 같은 일정을 챙긴 적이 있으면 센다
    const past = evAt('p100', '우리 100일 🎉', '2026-03-01');
    const list = upcomingAnniversaries([base, past], '2026-12-13', 400);
    expect(list.find((x) => x.days === 100)).toMatchObject({ date: '2027-03-21', label: '사귄 날 100일', dday: 98 });
    expect(list.find((x) => x.years === 1)).toMatchObject({ date: '2027-12-12', label: '사귄 날 1주년' });
    // 결혼기념일이 있으면 사귄 날은 세지 않는다(직접 켠 것은 예외)
    const wed = { ...base, id: 'w', title: '결혼기념일', annKind: 'wedding', startDate: '2024-05-04', endDate: '2024-05-04' };
    expect(upcomingAnniversaries([base, past, wed], '2026-12-13', 400).some((x) => x.days)).toBe(false);
    expect(upcomingAnniversaries([{ ...base, countDays: true }, wed], '2026-12-13', 400).some((x) => x.days === 100)).toBe(true);
    expect(isDayCountTitle('일정 100개')).toBe(false);
  });

  it('두 사람 생일이 같은 날이면 알림은 하나로', () => {
    const b1 = { ...base, id: 'b1', title: '예환 생일', annKind: 'birthday', startDate: '1987-08-23', endDate: '1987-08-23' };
    const b2 = { ...b1, id: 'b2', title: '혜선 생일', startDate: '1988-08-23', endDate: '1988-08-23' };
    const due = dueReminders([b1, b2], '2027-08-09');
    expect(due).toHaveLength(1);
    expect(reminderText(due[0]).title).toBe('둘의 생일까지 2주 남았어요');
    expect(reminderText(dueReminders([b1, b2], '2027-08-23')[0]).body).toBe('두 분 생일 축하해요! 함께 즐거운 하루 보내요.');
  });

  it('생일은 주년을 붙이지 않는다', () => {
    const bd = { ...base, id: 'b', title: '예빵 생일', annKind: 'birthday', startDate: '1990-05-01', endDate: '1990-05-01' };
    const [a] = upcomingAnniversaries([bd], '2026-12-12');
    expect(a).toMatchObject({ label: '예빵 생일', date: '2027-05-01', years: 37 });
  });

  it('알림은 2주 전(일정 제안)과 당일(축하) 두 번만', () => {
    const wed = { ...base, id: 'w', title: '결혼기념일', annKind: 'wedding', startDate: '2024-05-04', endDate: '2024-05-04' };
    expect(dueReminders([wed], '2027-04-20').map((x) => x.dday)).toEqual([14]);
    expect(dueReminders([wed], '2027-04-27')).toEqual([]);
    expect(dueReminders([wed], '2027-05-03')).toEqual([]);
    const [d14] = dueReminders([wed], '2027-04-20');
    expect(reminderText(d14, { date: '2027-05-03', title: '일출 산행' })).toEqual({ title: '결혼기념일 3주년까지 2주 남았어요', body: '이런 일정은 어때요? 5월 3일(월) 일출 산행' });
    expect(reminderText(dueReminders([wed], '2027-05-04')[0])).toEqual({ title: '오늘은 결혼기념일 3주년이에요', body: '축하해요! 둘이 좋은 하루 보내요.' });
  });

  it('지난 일정에서 자주 하는 일과 함께 시간을 보내는 요일을 읽는다', () => {
    const p = readPattern([...hikes, ...gym], [both, mine], '2026-12-12');
    // 제목이 달라도('북한산 등산', '관악산 등산 (2차)') 같은 활동으로 센다
    expect(p.likes[0]).toMatchObject({ what: '등산', count: 12, who: '함께', weekdays: ['월'], examples: ['북한산 등산', '관악산 등산 2차'] });
    expect(p.likes.map((l) => l.what)).toEqual(['등산', '헬스']);
    expect(p.likes[1]).toMatchObject({ who: '각자', slot: '저녁' });
    expect(p.togetherWeekdays).toEqual([1]);
  });

  it('쉬는 요일을 설정 없이: 함께 일정이 몰린 요일 → 기념일 가까운 월요일', () => {
    const p = readPattern(hikes, [both], '2026-12-12');
    const pats = inferPatterns([{ role: 'a', prefs: {} }, { role: 'b', prefs: {} }], hikes, [both], '2026-12-12', p);
    expect(pats.a.weekdays).toEqual([1]);
    // 2027-03-21 은 일요일 → 하루 뒤 월요일이 가장 가깝다
    expect(nearOffDays(pats, '2027-03-21')).toEqual(['2027-03-22', '2027-03-15', '2027-03-29']);
    // 둘이 이미 함께 일정을 잡은 월요일은 뺀다
    expect(nearOffDays(pats, '2027-03-21', { events: [evAt('x', '부모님 댁', '2027-03-22')], categories: [both] })[0]).toBe('2027-03-15');
    // 사람이 직접 고친 값이 먼저
    const set = inferPatterns([{ role: 'a', prefs: { offPattern: { weekdays: [3] } } }, { role: 'b', prefs: {} }], hikes, [both], '2026-12-12', p);
    expect(set.a.weekdays).toEqual([3]);
  });

  it('AI 에는 활동 패턴은 보내고 사람 이름·메모는 보내지 않는다', () => {
    const wed = { ...base, id: 'w', title: '예빵♥자기 결혼기념일', annKind: 'wedding', memo: '비밀', startDate: '2024-05-04', endDate: '2024-05-04' };
    const [item] = upcomingAnniversaries([wed], '2027-04-20', 30);
    const t = ideasPrompt({ item, viewerIsFor: null, offDays: ['2027-05-03'], region: '', pattern: readPattern(hikes, [both], '2026-12-12'), avoid: [] });
    expect(t).toContain('결혼기념일 3주년');
    expect(t).toContain('5월 3일(월)');
    expect(t).toContain('등산: 12번, 함께, 주로 월요일 종일 (예: 북한산 등산, 관악산 등산 2차)');
    expect(t).not.toMatch(/예빵|자기|비밀/);
  });

  it('활동 묶음: 여러 날 일정은 한 번, 생활 일정·부동산은 빼고, 제목 속 이름은 AI 에 안 보낸다', () => {
    expect(activitiesOf('계양산+복사골수영장 자유수영')).toEqual(['등산', '수영']);
    expect(activitiesOf('언니랑도봉산데이뚜')).toEqual(['등산']);
    expect(activitiesOf('문래 볼더링')).toEqual(['클라이밍']);
    expect(activitiesOf('신도림부동산 & 자전거구경')).toEqual(['자전거']);
    expect(activitiesOf('교보문고 산책')).toEqual(['교보문고 산책']);
    expect(activitiesOf('예환이네집 일박')).toEqual([]);
    expect(activitiesOf('미용실')).toEqual([]);
    const trip = { ...evAt('t', '지리산 종주', '2026-10-25'), endDate: '2026-10-27' };
    const trip2 = { ...evAt('t2', '설악산 1박', '2026-11-08'), endDate: '2026-11-09' };
    const climbs = ['예환클라이밍', '양재 클라이밍', '문래 볼더링'].map((t, i) => evAt(`c${i}`, t, addDays('2026-11-01', i)));
    const p = readPattern([trip, trip2, ...climbs], [both], '2026-12-12');
    expect(p.likes.find((l) => l.what === '등산').count).toBe(2);
    expect(p.likes.find((l) => l.what === '클라이밍').count).toBe(3);
    // 기념일 즈음 이미 잡아 둔 함께 일정은 따로 알려 준다(새로 짜지 말고 거기에 맞추게)
    const ahead = { ...evAt('o', '생일맞이 오키나와여행', '2027-08-23'), endDate: '2027-08-26' };
    expect(readPattern([ahead], [both], '2027-08-09', '2027-08-23').planned).toEqual(['생일맞이 오키나와여행']);
    const wed = { ...base, id: 'w', title: '결혼기념일', annKind: 'wedding', startDate: '2024-05-04', endDate: '2024-05-04' };
    const [item] = upcomingAnniversaries([wed], '2027-04-20', 30);
    const t = ideasPrompt({ item, viewerIsFor: null, offDays: [], region: '', pattern: p, avoid: [], names: ['황예환', '혜선'] });
    expect(t).toContain('클라이밍: 3번');
    expect(t).not.toContain('예환');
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
        plans: [1, 2, 3, 4].map((i) => ({ date: '2027-05-03', title: `일출 산행 ${n === 1 ? i : `${n}-${i}`}`, why: '평소 월요일마다 산에 가서', steps: ['새벽 출발', '정상 사진', '온천'] })),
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

const wedding = { ...base, title: '결혼기념일', annKind: 'wedding', startDate: '2024-05-04', endDate: '2024-05-04' };

/** 커플 + '함께' 카테고리로 월요일 산행 기록 */
async function withHikes(s, a) {
  const cats = (await s.call('sync', a)).data.changes.categories;
  const together = cats.find((c) => c.owner === 'both' && c.kind !== 'todo');
  for (let i = 0; i < 10; i++) await s.call('saveEvent', a, { event: { ...base, id: crypto.randomUUID(), title: '북한산 등산', repeat: 'none', isAnniversary: false, annKind: null, categoryId: together.id, startDate: addDays('2027-01-04', 7 * i), endDate: addDays('2027-01-04', 7 * i) } });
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

  it('cron: 2주 전과 당일에만, 두 사람에게 한 번씩. AI 동의가 없으면 Claude 를 안 부른다', async () => {
    const s = setup();
    const { a, app } = await couple(s);
    await s.call('saveEvent', a, { event: { ...wedding, id: crypto.randomUUID() } });
    aiCalls.length = 0;
    s.pushes.length = 0;
    expect((await app.internal.annReminders({ today: '2027-04-20' })).queued).toBe(2);
    expect(s.pushes.map((p) => p.token.slice(10, 11)).sort()).toEqual(['A', 'B']);
    expect(s.pushes[0].notification).toEqual({ title: '결혼기념일 3주년까지 2주 남았어요', body: '5월 4일(화)이에요. 미리 일정을 잡아 둬요.' });
    expect(s.pushes[0].data.url).toMatch(/^\.\/#\/anniversary\?e=.+&d=2027-05-04$/);
    // 같은 날 다시 돌아도, 1주 전·전날에도 보내지 않는다
    expect((await app.internal.annReminders({ today: '2027-04-20' })).queued).toBe(0);
    for (const d of ['2027-04-27', '2027-05-03']) expect((await app.internal.annReminders({ today: d })).queued).toBe(0);
    s.pushes.length = 0;
    await app.internal.annReminders({ today: '2027-05-04' });
    expect(s.pushes[0].notification).toEqual({ title: '오늘은 결혼기념일 3주년이에요', body: '축하해요! 둘이 좋은 하루 보내요.' });
    expect(aiCalls).toHaveLength(0);
  });

  it('cron: AI 에 동의했으면 2주 전 알림에 둘의 패턴에 맞춘 일정 하나를 붙인다', async () => {
    const s = setup('2027-04-20T00:00:00Z');
    const { a, app } = await couple(s);
    await withHikes(s, a);
    await s.call('saveEvent', a, { event: { ...wedding, id: crypto.randomUUID() } });
    await s.call('setAiConsent', a, { on: true });
    aiCalls.length = 0;
    s.pushes.length = 0;
    await app.internal.annReminders({ today: '2027-04-20' });
    expect(aiCalls).toHaveLength(1);
    expect(aiCalls[0].model).toBe('claude-opus-5-5');
    const prompt = aiCalls[0].messages[0].content[0].text;
    expect(prompt).toContain('등산: 10번, 함께, 주로 월요일');
    // 설정 없이 월요일을 쉬는 날로 읽어 5/3(월)을 먼저 준다
    expect(prompt).toContain('둘 다 쉬는 날(가까운 순): 5월 3일(월), 5월 10일(월)');
    expect(aiCalls[0].system).not.toMatch(/선물 3개/);
    expect(s.pushes[0].notification.body).toBe('이런 일정은 어때요? 5월 3일(월) 일출 산행 1');
    await app.internal.annReminders({ today: '2027-05-04' });
    expect(aiCalls).toHaveLength(1);
  });

  it('제안: 회차마다 한 번 만들어 둘이 같이 보고, 다시 만들기는 3번까지', async () => {
    const s = setup('2027-04-20T00:00:00Z');
    const { a, b } = await couple(s);
    await withHikes(s, a);
    const id = crypto.randomUUID();
    await s.call('saveEvent', a, { event: { ...wedding, id } });
    aiCalls.length = 0;
    expect((await s.call('anniversaryIdeas', a, { eventId: id, date: '2027-05-04' })).error).toBe('ai_consent_required');
    await s.call('setAiConsent', a, { on: true });
    await s.call('setAiConsent', b, { on: true });
    const r = await s.call('anniversaryIdeas', a, { eventId: id, date: '2027-05-04' });
    expect(r.ok).toBe(true);
    expect(r.data).toMatchObject({ label: '결혼기념일 3주년', refreshLeft: 3, offDays: ['2027-05-03', '2027-05-10', '2027-04-26'], basis: ['등산 10번'] });
    expect(r.data.ideas.plans).toHaveLength(3);
    expect(r.data.ideas.gifts).toBeUndefined();
    expect((await s.call('anniversaryIdeas', b, { eventId: id, date: '2027-05-04' })).data.ideas).toEqual(r.data.ideas);
    expect(aiCalls).toHaveLength(1);
    for (let i = 0; i < 3; i++) expect((await s.call('anniversaryIdeas', b, { eventId: id, date: '2027-05-04', refresh: true })).ok).toBe(true);
    expect(aiCalls[1].messages[0].content[0].text).toContain('이미 보여 준 제안(겹치지 않게): 일출 산행 1');
    expect((await s.call('anniversaryIdeas', b, { eventId: id, date: '2027-05-04', refresh: true })).error).toBe('ai_limit');
    expect((await s.call('anniversaryIdeas', b, { eventId: id, date: '2027-05-05' })).error).toBe('bad_input:date');
  });

  it('둘이 함께한 기록이 없으면 흔한 제안을 지어내지 않고 알림만 준다', async () => {
    const s = setup('2027-04-20T00:00:00Z');
    const { a, app } = await couple(s);
    const id = crypto.randomUUID();
    await s.call('saveEvent', a, { event: { ...wedding, id } });
    await s.call('setAiConsent', a, { on: true });
    aiCalls.length = 0;
    s.pushes.length = 0;
    await app.internal.annReminders({ today: '2027-04-20' });
    expect(s.pushes[0].notification.body).toBe('5월 4일(화)이에요. 미리 일정을 잡아 둬요.');
    const r = await s.call('anniversaryIdeas', a, { eventId: id, date: '2027-05-04' });
    expect(r.data.ideas.plans).toEqual([]);
    expect(r.data.ideas.message).toMatch(/일정이 쌓이면/);
    expect(aiCalls).toHaveLength(0);
  });
});

describe('혼자 쓰는 캘린더의 기념일', () => {
  it('cron: 혼자여도 2주 전과 당일에 그 한 사람에게 알린다(상대방을 전제하지 않는 말로)', async () => {
    const s = setup();
    const a = await s.login(1);
    const made = await s.call('createCouple', a, { name: '예' });
    await s.call('savePush', a, { subscription: { fcmToken: `fcm-token-A-${'x'.repeat(30)}` } });
    const app = s.coupleApp(made.data.couple.id);
    await s.call('saveEvent', a, { event: { ...base, id: crypto.randomUUID(), title: '엄마 생신', annKind: 'birthday', startDate: '1960-05-04', endDate: '1960-05-04' } });
    s.pushes.length = 0;
    expect((await app.internal.annReminders({ today: '2027-04-20' })).queued).toBe(1);
    expect(s.pushes).toHaveLength(1);
    expect(s.pushes[0].notification.title).toContain('2주 남았어요');
    s.pushes.length = 0;
    expect((await app.internal.annReminders({ today: '2027-05-04' })).queued).toBe(1);
    expect(s.pushes[0].notification.body).not.toMatch(/둘|상대방|함께/);
    // 알림 탭에도 AI 가 남긴 기록으로 쌓인다(2주 전 + 당일)
    const rows = (await s.call('sync', a)).data.changes.activity.filter((x) => x.kind === 'ai_ann');
    expect(rows).toHaveLength(2);
    expect(rows.every((x) => x.actorId === null && x.eventId)).toBe(true);
    expect(rows.map((x) => x.title).join(' ')).toContain('2주 남았어요');
  });
});
