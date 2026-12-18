// 미리 챙겨요: 매일 아침 판단 → 알맞은 날 대화에 한 마디, 대화 물음 아래 조용한 한 줄 답, 준비물에 넣기. Claude 는 가짜.
import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { memoryService } from '../memory-service.js';
import { splitItems, worthReading } from '../features/prep.js';
import { botProfile } from '../../src/lib/bot.ts';

const SITE = 'https://calendar.example/';
const ev = (over) => ({
  id: crypto.randomUUID(),
  title: '일정',
  categoryId: null,
  startDate: '2026-12-19',
  endDate: '2026-12-19',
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
  sourceUid: null,
  ...over,
});

function setup(start = '2026-12-16T00:00:00Z') {
  let clock = Date.parse(start);
  const pushes = [];
  const ai = [];
  /** 차례대로 돌려줄 가짜 답(없으면 기본 답) */
  const queue = [];
  const fetch = (req) => {
    if (req.url === 'https://kauth.kakao.com/oauth/token') return { code: 200, text: JSON.stringify({ access_token: `at-${req.payload.code}` }) };
    if (req.url === 'https://kapi.kakao.com/v2/user/me') {
      const n = req.headers.Authorization.replace(/^Bearer (at|app)-u/, '');
      return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: `사용자${n}` } } }) };
    }
    if (req.url.startsWith('https://api.anthropic.com/v1/messages')) {
      const body = JSON.parse(req.payload);
      ai.push(body);
      const next = queue.shift();
      const msg = (content, stop = 'end_turn') => ({ code: 200, text: JSON.stringify({ id: `msg_${ai.length}`, type: 'message', role: 'assistant', model: body.model, stop_reason: stop, content, usage: { input_tokens: 1, output_tokens: 1 } }) });
      if (next) return msg(next.content, next.stop);
      if (body.output_config?.format) return msg([{ type: 'text', text: JSON.stringify({ checks: [] }) }]);
      return msg([{ type: 'text', text: 'SKIP' }]);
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
  return { ...m, call, login, pushes, ai, queue, setClock: (iso) => (clock = Date.parse(iso)) };
}

async function couple(s) {
  const a = await s.login(1);
  const b = await s.login(2);
  const made = await s.call('createCouple', a, { name: '예' });
  await s.call('joinCouple', b, { code: made.data.couple.inviteCode, name: '빵' });
  for (const [t, n] of [[a, 'A'], [b, 'B']]) await s.call('savePush', t, { subscription: { fcmToken: `fcm-token-${n}-${'x'.repeat(30)}` } });
  const cats = (await s.call('sync', a)).data.changes.categories;
  const together = cats.find((c) => c.owner === 'both' && c.kind !== 'todo');
  return { a, b, app: s.coupleApp(made.data.couple.id), cat: together.id };
}

const text = (t) => ({ content: [{ type: 'text', text: t }] });
const comments = async (s, t, eventId) => (await s.call('sync', t)).data.changes.comments.filter((c) => c.eventId === eventId);

describe('AI 글 다루기', () => {
  it('마지막 줄의 준비물을 떼어 낸다', () => {
    expect(splitItems('정상은 영하 7도예요.\n준비물: 아이젠, 장갑 · 핫팩')).toEqual({ text: '정상은 영하 7도예요.', items: ['아이젠', '장갑', '핫팩'] });
    expect(splitItems('챙길 건 없어요.\n준비물: 없음')).toEqual({ text: '챙길 건 없어요.', items: [] });
    expect(splitItems('그냥 답')).toEqual({ text: '그냥 답', items: [] });
    expect(worthReading('정상에 눈 쌓였을까?')).toBe(true);
    expect(worthReading('ㅋㅋㅋ')).toBe(false);
    expect(worthReading('👍👍👍👍')).toBe(false);
  });
});

describe('미리 챙겨요(cron)', () => {
  it('일정을 읽어 알릴 날을 정하고, 그날 지난 교훈까지 담아 대화에 한 마디 남긴다', async () => {
    const s = setup();
    const { a, b, app, cat } = await couple(s);
    // 지난 산행에서 남긴 말
    const past = ev({ title: '명지산 등산', startDate: '2026-01-10', endDate: '2026-01-10', categoryId: cat });
    await s.call('saveEvent', a, { event: past });
    await s.call('addComment', b, { id: crypto.randomUUID(), eventId: past.id, body: '아이젠 없어서 너무 위험했어' });
    const hike = ev({ title: '중미산 등산', categoryId: cat, memo: '중미산 자연휴양림 1박', startTime: '08:00', endTime: '14:00' });
    const work = ev({ title: '출근', startDate: '2026-12-17', endDate: '2026-12-17' });
    await s.call('saveEvent', a, { event: hike });
    await s.call('saveEvent', a, { event: work });
    await s.settle();

    // AI 에 아무도 동의하지 않았으면 부르지 않는다
    expect(await app.internal.prepTips({ today: '2026-12-16' })).toEqual({ planned: 0, said: 0 });
    expect(s.ai).toHaveLength(0);

    await s.call('setAiConsent', a, { on: true });
    s.queue.push(
      text(
        JSON.stringify({
          checks: [
            { key: `${hike.id}:2026-12-19`, worth: true, notifyOn: '2026-12-18', focus: '중미산 정상 기온·적설', lesson: '명지산 때 아이젠 없어서 위험했음' },
            { key: `${work.id}:2026-12-17`, worth: false, notifyOn: '', focus: '', lesson: '' },
          ],
        }),
      ),
    );
    expect(await app.internal.prepTips({ today: '2026-12-16' })).toEqual({ planned: 1, said: 0 });
    expect(s.ai).toHaveLength(1);
    const plan = s.ai[0];
    expect(plan.tools).toBeUndefined();
    expect(plan.output_config.format.type).toBe('json_schema');
    const prompt = plan.messages[0].content[0].text;
    expect(prompt).toContain('제목: 중미산 등산');
    expect(prompt).toContain('메모: 중미산 자연휴양림 1박');
    expect(prompt).toContain('2026-01-10 명지산 등산: 대화 B: 아이젠 없어서 너무 위험했어');
    // 이름은 보내지 않는다
    expect(prompt).not.toContain('사용자');

    // 다음 날 아침: 바뀐 일정이 없으면 판단을 다시 부르지 않고, 알릴 날이 아니면 조용
    expect(await app.internal.prepTips({ today: '2026-12-17' })).toEqual({ planned: 0, said: 0 });
    expect(s.ai).toHaveLength(1);

    // 알릴 날: 웹 검색으로 찾아보고 대화에 남긴다. 검색이 길어 한 번 멈추면 이어서 받는다
    s.queue.push({ content: [{ type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: '중미산 날씨' } }], stop: 'pause_turn' });
    s.queue.push(text('아래는 영상 3도인데 정상(834m)은 영하 7도예요. 지난 화요일 눈이 와서 정상 길에 눈이 남아 있대요. 지난번 명지산처럼 미끄러울 수 있어요.\n준비물: 아이젠, 장갑, 핫팩'));
    s.pushes.length = 0;
    expect(await app.internal.prepTips({ today: '2026-12-18' })).toEqual({ planned: 0, said: 1 });
    expect(s.ai).toHaveLength(3);
    const say = s.ai[1];
    expect(say.tools[0]).toMatchObject({ type: 'web_search_20260318', name: 'web_search', user_location: { country: 'KR' } });
    expect(say.output_config.format).toBeUndefined();
    expect(say.messages[0].content[0].text).toContain('[지난 기록] 명지산 때 아이젠 없어서 위험했음');
    // 이어 받기: 멈춘 답을 그대로 붙여 보낸다
    expect(s.ai[2].messages).toHaveLength(2);
    expect(s.ai[2].messages[1]).toMatchObject({ role: 'assistant' });

    const said = (await comments(s, a, hike.id)).find((c) => c.bot);
    expect(said).toMatchObject({ authorId: null, authorName: '미리 챙겨요', bot: true, items: ['아이젠', '장갑', '핫팩'], prepFor: '2026-12-19' });
    expect(said.body).toContain('영하 7도');
    expect(said.body).not.toContain('준비물:');
    // 둘 다 알림을 받는다
    expect(s.pushes).toHaveLength(2);
    expect(s.pushes[0].notification.title).toBe('내일 중미산 등산, 미리 챙겨요');
    expect(s.pushes[0].data.url).toBe(`./#/event/${hike.id}`);

    // 같은 회차는 한 번만
    expect(await app.internal.prepTips({ today: '2026-12-18' })).toEqual({ planned: 0, said: 0 });
    expect(s.ai).toHaveLength(3);

    // 준비물에 넣기: 이미 있는 이름은 건너뛰고 한 번만
    await s.call('saveEvent', a, { event: { ...hike, checklist: [{ id: 'c1xxxx', text: '장갑', done: false, doneBy: null }] } });
    const r = await s.call('addPrepItems', b, { commentId: said.id });
    expect(r.data.event.checklist.map((c) => c.text)).toEqual(['장갑', '아이젠', '핫팩']);
    expect(r.data.comment.itemsAdded).toBe(true);
    const again = await s.call('addPrepItems', a, { commentId: said.id });
    expect(again.data.event.checklist).toHaveLength(3);
    // AI 말도 지울 수 있다
    expect((await s.call('deleteComment', a, { id: said.id })).ok).toBe(true);
  });

  it('하트 켠 여행은 3주 앞부터 보고, 기념일(하트+매년)은 기념일 알림에 맡긴다', async () => {
    const s = setup();
    const { a, app, cat } = await couple(s);
    const trip = ev({ title: '고딩가족여행 무주!!!', categoryId: cat, startDate: '2027-01-02', endDate: '2027-01-04', starred: true });
    const plain = ev({ title: '스키', categoryId: cat, startDate: '2027-01-02', endDate: '2027-01-02' });
    const wed = ev({ title: '결혼기념일', categoryId: cat, startDate: '2024-12-20', endDate: '2024-12-20', repeat: 'yearly', isAnniversary: true });
    for (const e of [trip, plain, wed]) await s.call('saveEvent', a, { event: e });
    await s.call('setAiConsent', a, { on: true });
    await app.internal.prepTips({ today: '2026-12-16' });
    const prompt = s.ai[0].messages[0].content[0].text;
    expect(prompt).toContain('제목: 고딩가족여행 무주!!!');
    expect(prompt).toContain('하트: 둘이 기다리는 일정');
    expect(prompt).not.toContain('제목: 스키');
    expect(prompt).not.toContain('제목: 결혼기념일');
  });

  it('찾아보니 챙길 게 없으면(SKIP) 말을 남기지 않는다', async () => {
    const s = setup();
    const { a, app, cat } = await couple(s);
    const swim = ev({ title: '수영', categoryId: cat, startDate: '2026-12-16', endDate: '2026-12-16' });
    await s.call('saveEvent', a, { event: swim });
    await s.call('setAiConsent', a, { on: true });
    s.queue.push(text(JSON.stringify({ checks: [{ key: `${swim.id}:2026-12-16`, worth: true, notifyOn: '2026-12-10', focus: '수영장 휴관', lesson: '' }] })));
    s.queue.push(text('SKIP'));
    expect(await app.internal.prepTips({ today: '2026-12-16' })).toEqual({ planned: 1, said: 0 });
    expect((await comments(s, a, swim.id)).length).toBe(0);
  });
});

describe('대화 물음에 AI 참여자가 답하기', () => {
  it('도울 수 있는 물음에만 대화 말로 답하고 두 사람에게 알린다', async () => {
    const s = setup();
    const { a, b, cat } = await couple(s);
    const hike = ev({ title: '중미산 등산', categoryId: cat });
    await s.call('saveEvent', a, { event: hike });
    // 말한 사람이 AI 에 동의하지 않았으면 읽지 않는다
    await s.call('addComment', b, { id: crypto.randomUUID(), eventId: hike.id, body: '토요일 날씨 괜찮으려나' });
    await s.settle();
    expect(s.ai).toHaveLength(0);

    await s.call('setAiConsent', a, { on: true });
    // 짝에게 하는 말: 판단만 하고 아무것도 남기지 않는다
    s.queue.push(text(JSON.stringify({ help: false, focus: '' })));
    await s.call('addComment', a, { id: crypto.randomUUID(), eventId: hike.id, body: '몇 시에 출발할까?' });
    await s.settle();
    expect(s.ai).toHaveLength(1);
    expect(s.ai[0].tools).toBeUndefined();
    expect((await comments(s, a, hike.id)).some((c) => c.bot)).toBe(false);

    // 짧은 대답은 읽지도 않는다
    await s.call('addComment', a, { id: crypto.randomUUID(), eventId: hike.id, body: 'ㅇㅋ' });
    await s.settle();
    expect(s.ai).toHaveLength(1);

    // 찾아볼 물음: 판단 → 웹 검색 답 → 로봇 참여자의 대화 말 + 두 사람에게 알림
    s.queue.push(text(JSON.stringify({ help: true, focus: '토요일 중미산 일몰 시각' })));
    s.queue.push(text('그날 해는 오후 5시 20분쯤 져요. 산속은 4시 반이면 어둑해져요.\n준비물: 헤드랜턴'));
    s.pushes.length = 0;
    const asked = await s.call('addComment', a, { id: crypto.randomUUID(), eventId: hike.id, body: '몇 시까지 내려와야 안 어두워?' });
    await s.settle();
    expect(s.ai).toHaveLength(3);
    expect(s.ai[2].tools[0].type).toBe('web_search_20260318');
    const prompt = s.ai[2].messages[0].content[0].text;
    expect(prompt).toContain('[방금 A 님이 한 말] 몇 시까지 내려와야 안 어두워?');
    expect(prompt).toContain('[찾아볼 것] 토요일 중미산 일몰 시각');
    expect(prompt).toContain('B: 토요일 날씨 괜찮으려나');
    const note = (await comments(s, b, hike.id)).find((c) => c.replyTo === asked.data.id);
    expect(note.note).toBeUndefined();
    expect(note).toMatchObject({ id: `bot-${asked.data.id}`, bot: true, body: '그날 해는 오후 5시 20분쯤 져요. 산속은 4시 반이면 어둑해져요.', items: ['헤드랜턴'] });
    expect(note.pending).toBeUndefined();
    // 짝에게 가는 보통 대화 알림 + AI 답 알림(두 사람 모두)
    expect(s.pushes).toHaveLength(3);
    expect(s.pushes.filter((p) => p.notification.title === '🤖 중미산 등산')).toHaveLength(2);

    // 다음 판단 때 AI 답도 대화 흐름에 들어간다
    s.queue.push(text(JSON.stringify({ help: false, focus: '' })));
    await s.call('addComment', a, { id: crypto.randomUUID(), eventId: hike.id, body: '헤드랜턴 내가 챙길게' });
    await s.settle();
    expect(s.ai[3].messages[0].content[0].text).toContain('AI: 그날 해는 오후 5시 20분쯤 져요.');

    // 찾아봐도 답이 없으면(SKIP) 남기지 않는다
    s.queue.push(text(JSON.stringify({ help: true, focus: '주차' })));
    s.queue.push(text('SKIP'));
    const q2 = await s.call('addComment', a, { id: crypto.randomUUID(), eventId: hike.id, body: '휴양림에 주차 되려나?' });
    await s.settle();
    expect((await comments(s, a, hike.id)).some((c) => c.replyTo === q2.data.id)).toBe(false);

    // SKIP 이면 '…' 자리도 남지 않는다
    expect((await comments(s, a, hike.id)).some((c) => c.pending)).toBe(false);

    // AI 프로필: 이름을 바꾸면 알림 제목에 이름이 붙고, 짝도 같은 프로필을 본다
    await s.call('setBotProfile', b, { name: '쿠키' });
    s.queue.push(text(JSON.stringify({ help: true, focus: '주차' })));
    s.queue.push(text('휴양림 주차장은 무료예요.'));
    s.pushes.length = 0;
    await s.call('addComment', a, { id: crypto.randomUUID(), eventId: hike.id, body: '휴양림 주차비 있으려나?' });
    await s.settle();
    expect(s.pushes.filter((p) => p.notification.title === '🤖 쿠키 · 중미산 등산')).toHaveLength(2);
    const ms = (await s.call('sync', a)).data.changes.members;
    expect(botProfile(ms)).toEqual({ name: '쿠키', avatar: null });
    // 프사: 올린 사진을 두 사람 다 받아 보고, 바꾸면 옛 파일은 지운다
    const JPEG = `/9j/${'A'.repeat(200)}`;
    const up1 = (await s.call('uploadPhoto', a, { full: JPEG, thumb: JPEG })).data;
    await s.call('setBotProfile', a, { avatar: up1 });
    expect(botProfile((await s.call('sync', b)).data.changes.members)).toEqual({ name: '쿠키', avatar: up1 });
    expect(Object.keys((await s.call('photos', b, { ids: [up1.t] })).data)).toEqual([up1.t]);
    await s.call('setBotProfile', b, { avatar: null });
    expect((await s.call('photos', a, { ids: [up1.t] })).data).toEqual({});
    expect((await s.call('setBotProfile', a, { name: '열두글자가넘는아주긴이름이에요' })).error).toBe('bad_input:name');

    // 물은 말을 지우면 AI 답도 같이 지운다
    await s.call('deleteComment', a, { id: asked.data.id });
    expect((await comments(s, a, hike.id)).some((c) => c.replyTo === asked.data.id)).toBe(false);
  });
});

describe('혼자 쓰는 캘린더', () => {
  async function solo(s) {
    const a = await s.login(1);
    const made = await s.call('createCouple', a, { name: '예' });
    await s.call('savePush', a, { subscription: { fcmToken: `fcm-token-A-${'x'.repeat(30)}` } });
    const cats = (await s.call('sync', a)).data.changes.categories;
    return { a, app: s.coupleApp(made.data.couple.id), cat: cats.find((c) => c.kind !== 'todo').id };
  }

  it('아침 미리 챙겨요가 혼자여도 돌고, 그 한 사람에게 알린다', async () => {
    const s = setup();
    const { a, app, cat } = await solo(s);
    const hike = ev({ title: '중미산 등산', categoryId: cat });
    await s.call('saveEvent', a, { event: hike });
    await s.settle();
    await s.call('setAiConsent', a, { on: true });
    s.queue.push(text(JSON.stringify({ checks: [{ key: `${hike.id}:${hike.startDate}`, worth: true, notifyOn: '2026-12-16', focus: '정상 기온', lesson: '' }] })));
    s.queue.push(text('정상은 영하 7도예요.\n준비물: 아이젠'));
    s.pushes.length = 0;
    expect(await app.internal.prepTips({ today: '2026-12-16' })).toEqual({ planned: 1, said: 1 });
    // 안내문에 혼자 쓴다는 말이 붙고, '두 분에게' 라고 하지 않는다
    expect(s.ai[0].system).toContain('한 사람이 혼자 써요');
    expect(s.ai[1].messages[0].content[0].text).not.toContain('두 분');
    expect(s.pushes).toHaveLength(1);
    expect(s.pushes[0].token).toContain('fcm-token-A');
    expect((await comments(s, a, hike.id)).filter((c) => c.bot)).toHaveLength(1);
  });

  it('혼자 남긴 물음에도 AI 가 답하고 알린다', async () => {
    const s = setup();
    const { a, cat } = await solo(s);
    const hike = ev({ title: '중미산 등산', categoryId: cat });
    await s.call('saveEvent', a, { event: hike });
    await s.call('setAiConsent', a, { on: true });
    s.queue.push(text(JSON.stringify({ help: true, focus: '중미산 일몰 시각' })));
    s.queue.push(text('그날 해는 오후 5시 20분쯤 져요.'));
    s.pushes.length = 0;
    await s.call('addComment', a, { id: crypto.randomUUID(), eventId: hike.id, body: '몇 시까지 내려와야 안 어두워?' });
    await s.settle();
    expect(s.ai[0].system).toContain('너에게 묻는 말');
    const bot = (await comments(s, a, hike.id)).find((c) => c.bot);
    expect(bot.body).toBe('그날 해는 오후 5시 20분쯤 져요.');
    expect(s.pushes).toHaveLength(1);
    expect(s.pushes[0].token).toContain('fcm-token-A');
  });
});

describe('아침 브리핑 · 알림 탭의 AI 기록', () => {
  async function solo(s) {
    const a = await s.login(1);
    const made = await s.call('createCouple', a, { name: '예' });
    await s.call('savePush', a, { subscription: { fcmToken: `fcm-token-A-${'x'.repeat(30)}` } });
    const cats = (await s.call('sync', a)).data.changes.categories;
    return { a, app: s.coupleApp(made.data.couple.id), cat: cats.find((c) => c.kind !== 'todo').id, todo: cats.find((c) => c.kind === 'todo').id };
  }
  const activity = async (s, t) => (await s.call('sync', t)).data.changes.activity;
  const todoList = (categoryId, date, items) => ev({ title: '할 일', categoryId, startDate: date, endDate: date, checklist: items.map(([text, done]) => ({ id: crypto.randomUUID(), text, done, doneBy: null })) });

  it('혼자: 오늘 일정·남은 할 일·내일 일정을 읽고 브리핑을 알림 탭에 남기고 알린다(하루 한 번)', async () => {
    const s = setup();
    const { a, app, cat, todo } = await solo(s);
    await s.call('saveEvent', a, { event: ev({ title: '치과', categoryId: cat, startDate: '2026-12-16', endDate: '2026-12-16', startTime: '15:00', endTime: '16:00', checklist: [{ id: crypto.randomUUID(), text: '보험 서류', done: false, doneBy: null }] }) });
    await s.call('saveEvent', a, { event: ev({ title: '요가', categoryId: cat, startDate: '2026-12-17', endDate: '2026-12-17', startTime: '07:00' }) });
    await s.call('saveEvent', a, { event: ev({ title: '제주 여행', categoryId: cat, startDate: '2026-12-20', endDate: '2026-12-22', starred: true }) });
    await s.call('saveEvent', a, { event: todoList(todo, '2026-12-16', [['세탁소 맡기기', false], ['장보기', true]]) });
    await s.settle();
    await s.call('setAiConsent', a, { on: true });
    s.ai.length = 0;
    s.pushes.length = 0;
    s.queue.push(text('오늘은 오후 3시에 치과가 있어요. 보험 서류를 아직 안 챙겼어요. 내일 아침 7시에는 요가가 있어요.'));
    expect(await app.internal.dailyBrief({ today: '2026-12-16' })).toEqual({ said: 1 });
    // 읽은 것: 오늘 일정(안 챙긴 준비물), 남은 할 일(혼자면 내용까지), 내일 일정, 며칠 안 남은 기다리는 날. 검색은 쓰지 않는다
    const asked = s.ai[0].messages[0].content[0].text;
    expect(asked).toContain('15:00–16:00 치과');
    expect(asked).toContain('아직 안 챙긴 준비물: 보험 서류');
    expect(asked).toContain('- 세탁소 맡기기');
    expect(asked).not.toContain('장보기');
    expect(asked).toContain('07:00 요가');
    expect(asked).toContain('4일 뒤');
    expect(asked).not.toContain('카테고리');
    expect(s.ai[0].system).toContain('한 사람이 혼자 써요');
    expect(s.ai[0].tools ?? []).toEqual([]);
    // 알림 탭: 사람이 아니라 AI 가 남긴 기록
    const brief = (await activity(s, a)).filter((x) => x.kind === 'ai_brief');
    expect(brief).toHaveLength(1);
    expect(brief[0]).toMatchObject({ actorId: null, title: '오늘 브리핑', eventDate: '2026-12-16' });
    expect(brief[0].detail).toContain('치과');
    expect(s.pushes).toHaveLength(1);
    expect(s.pushes[0].token).toContain('fcm-token-A');
    expect(JSON.stringify(s.pushes[0])).toContain('오늘 브리핑');
    expect(JSON.stringify(s.pushes[0])).toContain('#/activity');
    // 같은 날 다시 돌아도 한 번뿐
    expect(await app.internal.dailyBrief({ today: '2026-12-16' })).toEqual({ said: 0 });
    expect(s.ai).toHaveLength(1);
  });

  it('오늘도 내일도 아무것도 없으면 AI 를 부르지 않고, AI 가 SKIP 하면 남기지 않는다', async () => {
    const s = setup();
    const { a, app, cat } = await solo(s);
    await s.call('saveEvent', a, { event: ev({ title: '먼 일정', categoryId: cat, startDate: '2026-12-25', endDate: '2026-12-25' }) });
    await s.settle();
    await s.call('setAiConsent', a, { on: true });
    s.ai.length = 0;
    expect(await app.internal.dailyBrief({ today: '2026-12-16' })).toEqual({ said: 0 });
    expect(s.ai).toHaveLength(0);
    // 다음 날: 내일(12-18) 일정이 생겼지만 AI 가 알릴 게 없다고 하면 남기지 않는다
    await s.call('saveEvent', a, { event: ev({ title: '산책', categoryId: cat, startDate: '2026-12-18', endDate: '2026-12-18' }) });
    await s.settle();
    s.ai.length = 0;
    s.pushes.length = 0;
    expect(await app.internal.dailyBrief({ today: '2026-12-17' })).toEqual({ said: 0 });
    expect(s.ai).toHaveLength(1);
    expect((await activity(s, a)).filter((x) => x.kind === 'ai_brief')).toHaveLength(0);
    expect(s.pushes).toHaveLength(0);
  });

  it('AI 를 켜지 않았으면 브리핑을 만들지 않는다', async () => {
    const s = setup();
    const { a, app, cat } = await solo(s);
    await s.call('saveEvent', a, { event: ev({ title: '치과', categoryId: cat, startDate: '2026-12-16', endDate: '2026-12-16' }) });
    await s.settle();
    s.ai.length = 0;
    expect(await app.internal.dailyBrief({ today: '2026-12-16' })).toEqual({ said: 0 });
    expect(s.ai).toHaveLength(0);
  });

  it('둘이 쓰면: 두 사람에게 알리고, 할 일은 수만 말하고, 묶음을 끈 사람에게는 보내지 않는다', async () => {
    const s = setup();
    const { a, b, app, cat } = await couple(s);
    const cats = (await s.call('sync', a)).data.changes.categories;
    const todo = cats.find((c) => c.kind === 'todo').id;
    await s.call('saveEvent', a, { event: ev({ title: '저녁 약속', categoryId: cat, startDate: '2026-12-16', endDate: '2026-12-16', startTime: '19:00' }) });
    await s.call('saveEvent', a, { event: todoList(todo, '2026-12-16', [['비밀 선물 사기', false]]) });
    await s.settle();
    await s.call('setAiConsent', a, { on: true });
    await s.call('savePrefs', b, { prefs: { notify: { suggest: false } } });
    s.ai.length = 0;
    s.pushes.length = 0;
    s.queue.push(text('오늘 저녁 7시에 저녁 약속이 있어요.'));
    expect(await app.internal.dailyBrief({ today: '2026-12-16' })).toEqual({ said: 1 });
    const asked = s.ai[0].messages[0].content[0].text;
    expect(asked).toContain('19:00 저녁 약속');
    expect(asked).toContain('1개(각자 목록)');
    expect(asked).not.toContain('비밀 선물');
    expect(s.ai[0].system).not.toContain('한 사람이 혼자 써요');
    expect(s.pushes).toHaveLength(1);
    expect(s.pushes[0].token).toContain('fcm-token-A');
    expect((await activity(s, b)).filter((x) => x.kind === 'ai_brief')).toHaveLength(1);
  });

  it('AI 가 일정 대화에 남긴 말(미리 챙겨요·물음 답)도 알림 탭에 남는다', async () => {
    const s = setup();
    const { a, app, cat } = await solo(s);
    const hike = ev({ title: '중미산 등산', categoryId: cat });
    await s.call('saveEvent', a, { event: hike });
    await s.settle();
    await s.call('setAiConsent', a, { on: true });
    s.queue.push(text(JSON.stringify({ checks: [{ key: `${hike.id}:${hike.startDate}`, worth: true, notifyOn: '2026-12-16', focus: '정상 기온', lesson: '' }] })));
    s.queue.push(text('정상은 영하 7도예요.\n준비물: 아이젠'));
    await app.internal.prepTips({ today: '2026-12-16' });
    s.queue.push(text(JSON.stringify({ help: true, focus: '중미산 일몰 시각' })));
    s.queue.push(text('그날 해는 오후 5시 20분쯤 져요.'));
    await s.call('addComment', a, { id: crypto.randomUUID(), eventId: hike.id, body: '몇 시까지 내려와야 안 어두워?' });
    await s.settle();
    const rows = (await activity(s, a)).filter((x) => x.kind.startsWith('ai_'));
    expect(rows.map((x) => x.kind).sort()).toEqual(['ai_answer', 'ai_prep']);
    expect(rows.find((x) => x.kind === 'ai_prep')).toMatchObject({ actorId: null, eventId: hike.id, title: '중미산 등산', detail: '정상은 영하 7도예요.', eventDate: hike.startDate });
    expect(rows.find((x) => x.kind === 'ai_answer').detail).toBe('그날 해는 오후 5시 20분쯤 져요.');
  });
});
