// 알림 탭의 AI 대화: 답하거나 묻기, 앞으로도 지킬 말은 내 지침에 담기·되돌리기, 사람마다 따로. Claude 는 가짜.
import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { memoryService } from '../memory-service.js';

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

const json = (v) => ({ content: [{ type: 'text', text: JSON.stringify(v) }] });
const text = (t) => ({ content: [{ type: 'text', text: t }] });
const answer = (over) => json({ reply: '', needSearch: false, focus: '', saveGuide: false, newGuide: '', guideNote: '', adds: [], marks: [], ...over });
const add = (over) => ({ kind: 'event', title: '', date: '', endDate: '', startTime: '', endTime: '', repeat: 'none', category: '', memo: '', ...over });

async function solo(s) {
  const a = await s.login(1);
  const made = await s.call('createCouple', a, { name: '예' });
  const cats = (await s.call('sync', a)).data.changes.categories;
  return { a, app: s.coupleApp(made.data.couple.id), cat: cats.find((c) => c.kind !== 'todo').id };
}
const guideOf = async (s, t) => (await s.call('aiStatus', t)).data.guide;

describe('알림 탭의 AI 대화', () => {
  it('AI 를 켜야 쓸 수 있다', async () => {
    const s = setup();
    const { a } = await solo(s);
    const r = await s.call('askAi', a, { id: 'msg_000001', text: '안녕' });
    expect(r.error).toBe('ai_consent_required');
  });

  it('브리핑에 답하면: 일정·지난 브리핑을 읽고 답하고, 앞으로 지킬 말은 내 지침에 합쳐 담는다(되돌리기 가능)', async () => {
    const s = setup();
    const { a, app, cat } = await solo(s);
    await s.call('saveEvent', a, { event: ev({ title: '마곡 더클라임', categoryId: cat, startDate: '2026-12-16', endDate: '2026-12-16', startTime: '08:00', endTime: '11:00' }) });
    await s.settle();
    await s.call('setAiConsent', a, { on: true });
    await s.call('setAiGuide', a, { guide: '반말 말고 해요체로' });
    s.queue.push(text('오늘은 8시부터 11시까지 마곡 더클라임이 있어요.'));
    await app.internal.dailyBrief({ today: '2026-12-16' });
    s.ai.length = 0;
    s.queue.push(answer({ reply: '알겠어요. 다음 브리핑부터 챙길 것만 짧게 알려 드릴게요.', saveGuide: true, newGuide: '반말 말고 해요체로\n브리핑은 일정 나열 없이 챙길 것만 짧게', guideNote: '브리핑은 챙길 것만 짧게' }));
    const r = await s.call('askAi', a, { id: 'msg_000001', text: '일정 순서대로 읊지 말고 챙길 것만 짧게 해 줘' });
    expect(r.error).toBeUndefined();
    expect(r.data.mine).toMatchObject({ id: 'msg_000001', role: 'me', body: '일정 순서대로 읊지 말고 챙길 것만 짧게 해 줘' });
    expect(r.data.reply).toMatchObject({ role: 'ai', guide: { note: '브리핑은 챙길 것만 짧게', undone: false } });
    // AI 에 보낸 것: 일정, 알림 탭의 브리핑, 지금 지침, 방금 한 말. 지침은 시스템 프롬프트 끝에 두 번 붙이지 않는다
    const asked = s.ai[0].messages[0].content[0].text;
    expect(asked).toContain('08:00–11:00 마곡 더클라임');
    expect(asked).toContain('아침 브리핑: 오늘은 8시부터');
    expect(asked).toContain('[지금 지침]\n반말 말고 해요체로');
    expect(asked).toContain('[방금 한 말]\n일정 순서대로');
    expect(s.ai[0].system).not.toContain('사용자가 적어 둔 지침');
    expect(s.ai[0].system).toContain('한 사람이 혼자 써요');
    expect(await guideOf(s, a)).toBe('반말 말고 해요체로\n브리핑은 일정 나열 없이 챙길 것만 짧게');
    // 다음 아침 브리핑에 담긴 지침이 붙는다
    await s.call('saveEvent', a, { event: ev({ title: '요가', categoryId: cat, startDate: '2026-12-17', endDate: '2026-12-17' }) });
    await s.settle();
    s.ai.length = 0;
    s.queue.push(text('오늘 요가가 있어요.'));
    await app.internal.dailyBrief({ today: '2026-12-17' });
    expect(s.ai[0].system).toContain('챙길 것만 짧게');
    // 되돌리기 → 담기 전 지침
    const u = await s.call('undoAiGuide', a, { id: r.data.reply.id });
    expect(u.data.reply.guide.undone).toBe(true);
    expect(await guideOf(s, a)).toBe('반말 말고 해요체로');
    // 대화 목록(오래된 것부터)
    const list = (await s.call('aiChat', a)).data.list;
    expect(list.map((x) => x.role)).toEqual(['me', 'ai']);
    expect(list[1].guide).toEqual({ note: '브리핑은 챙길 것만 짧게', undone: true });
  });

  it('한 번 묻는 말은 지침에 담지 않고, 같은 id 로 다시 보내면 받은 답을 그대로 준다', async () => {
    const s = setup();
    const { a } = await solo(s);
    await s.call('setAiConsent', a, { on: true });
    s.ai.length = 0;
    s.queue.push(answer({ reply: '내일은 일정이 없어요.' }));
    const r = await s.call('askAi', a, { id: 'msg_000002', text: '내일 뭐 있어?' });
    expect(r.data.reply.body).toBe('내일은 일정이 없어요.');
    expect(r.data.reply.guide).toBeUndefined();
    expect(await guideOf(s, a)).toBe('');
    const again = await s.call('askAi', a, { id: 'msg_000002', text: '내일 뭐 있어?' });
    expect(again.data.reply.id).toBe(r.data.reply.id);
    expect(s.ai).toHaveLength(1);
  });

  it('찾아봐야 하는 물음이면 웹 검색으로 한 번 더 찾아 답한다', async () => {
    const s = setup();
    const { a } = await solo(s);
    await s.call('setAiConsent', a, { on: true });
    s.ai.length = 0;
    s.queue.push(answer({ needSearch: true, focus: '12월 21일 소백산 일출 시각' }));
    s.queue.push(text('12월 21일 소백산 일출은 7시 38분쯤이에요.'));
    const r = await s.call('askAi', a, { id: 'msg_000003', text: '소백산 일출 몇 시야?' });
    expect(r.data.reply.body).toContain('7시 38분');
    expect(s.ai).toHaveLength(2);
    expect(JSON.stringify(s.ai[1].tools)).toContain('web_search');
    expect(s.ai[1].messages[0].content[0].text).toContain('소백산 일출 시각');
  });

  it('둘이 쓰면 대화는 둘이 같이 보고(지침 줄은 말한 사람만), 동기화에는 나오지 않는다', async () => {
    const s = setup();
    const a = await s.login(1);
    const b = await s.login(2);
    const made = await s.call('createCouple', a, { name: '예' });
    // 혼자일 때 한 말은 나중에 들어온 사람에게 보이지 않는다
    await s.call('setAiConsent', a, { on: true });
    s.queue.push(answer({ reply: '네.' }));
    await s.call('askAi', a, { id: 'msg_000003', text: '혼자 한 말' });
    await s.call('joinCouple', b, { code: made.data.couple.inviteCode, name: '빵' });
    s.ai.length = 0;
    s.queue.push(answer({ reply: '네, 짧게 할게요.', saveGuide: true, newGuide: '짧게', guideNote: '짧게' }));
    const r = await s.call('askAi', a, { id: 'msg_000004', text: '더 짧게 해 줘' });
    expect(s.ai[0].system).toContain('두 사람이 같이 본다');
    expect(s.ai[0].system).toContain('지금 말하는 사람은 A');
    expect((await s.call('aiChat', a, { shared: true })).data.list).toHaveLength(4);
    // 옛 화면(shared 를 안 보냄)에는 내 말만
    expect((await s.call('aiChat', b)).data.list).toEqual([]);
    const seen = (await s.call('aiChat', b, { shared: true })).data.list;
    expect(seen.map((m) => m.body)).toEqual(['더 짧게 해 줘', '네, 짧게 할게요.']);
    expect(seen[0]).toMatchObject({ role: 'me', shared: true, userId: r.data.mine.userId });
    expect(seen[1].guide).toBeUndefined();
    expect(r.data.reply.guide).toBeDefined();
    expect(JSON.stringify((await s.call('sync', b)).data.changes)).not.toContain('더 짧게');
    // 상대가 이어 물으면 AI 는 앞 대화를 누가 했는지와 함께 읽는다
    await s.call('setAiConsent', b, { on: true });
    s.ai.length = 0;
    s.queue.push(answer({ reply: '좋아요.' }));
    await s.call('askAi', b, { id: 'msg_000005', text: '나도 짧게' });
    const sent = s.ai[0].messages[0].content[0].text;
    expect(sent).toContain('A: 더 짧게 해 줘');
    expect(sent).not.toContain('혼자 한 말');
    expect(s.ai[0].system).toContain('지금 말하는 사람은 B');
    // 남의 말 id 로 되돌리기·다시 보내기 안 됨
    expect((await s.call('undoAiGuide', b, { id: r.data.reply.id })).error).toBe('not_found');
    expect((await s.call('askAi', b, { id: 'msg_000004', text: 'x' })).error).toBeDefined();
  });

  it('상대가 한 일이 둘 이상 쌓이면 대화 탭을 열 때 AI 가 정리하고, 하나뿐이거나 AI 를 껐으면 정리하지 않는다', async () => {
    const s = setup();
    const { a, b, cat } = await couple(s);
    const dentist = ev({ title: '치과', categoryId: cat, startDate: '2026-12-23', endDate: '2026-12-23', startTime: '10:00' });
    await s.call('saveEvent', b, { event: dentist });
    // AI 를 안 켰으면 그대로
    expect((await s.call('aiNews', a, {})).data.list).toEqual([]);
    await s.call('setAiConsent', a, { on: true });
    // 하나뿐이면 정리하지 않는다
    s.ai.length = 0;
    expect((await s.call('aiNews', a, {})).data.list).toEqual([]);
    expect(s.ai).toHaveLength(0);
    s.setClock('2026-12-16T00:05:00Z');
    await s.call('saveEvent', b, { event: { ...dentist, startTime: '14:00' } });
    await s.call('saveEvent', b, { event: ev({ title: '중미산 등산', categoryId: cat, startDate: '2026-12-26', endDate: '2026-12-26' }) });
    await s.call('addComment', b, { id: 'cmt_000001', eventId: dentist.id, body: '같이 갈래?' });
    s.ai.length = 0;
    s.queue.push(json({ text: '토요일 중미산 등산을 넣었고, 치과는 23일 오후 2시로 옮기며 "같이 갈래?"라고 물었어요.', targets: [3, 1, 2, 9] }));
    const r = await s.call('aiNews', a, {});
    expect(s.ai).toHaveLength(1);
    const sent = s.ai[0].messages[0].content[0].text;
    expect(sent).toContain('중미산 등산');
    expect(sent).toContain('[지금] 12월 23일(수) 14:00');
    // 상대가 AI 를 켜지 않았으면 상대가 남긴 말은 AI 에 보내지 않는다
    expect(sent).not.toContain('같이 갈래');
    const [news] = r.data.list;
    expect(news.body).toContain('중미산');
    expect(news.ids.length).toBeGreaterThanOrEqual(3);
    // 같은 일정은 단추 하나
    expect(news.targets).toHaveLength(2);
    // 상대에게는 보이지 않고, 다시 열어도 또 정리하지 않는다
    expect((await s.call('aiNews', b, {})).data.list).toEqual([]);
    expect((await s.call('aiChat', b, { shared: true })).data.list).toEqual([]);
    s.ai.length = 0;
    expect((await s.call('aiNews', a, {})).data.list).toHaveLength(1);
    expect(s.ai).toHaveLength(0);
  });

  it('상대 소식 정리는 받는 범위와 이미 본 시각을 따르고, 실패하면 남기지 않는다', async () => {
    const s = setup();
    const { a, b, cat } = await couple(s);
    await s.call('setAiConsent', a, { on: true });
    await s.call('saveEvent', b, { event: ev({ title: '요가', categoryId: cat }) });
    await s.call('saveEvent', b, { event: ev({ title: '수영', categoryId: cat }) });
    // 이미 본 뒤라면 정리하지 않는다
    s.ai.length = 0;
    expect((await s.call('aiNews', a, { since: '2026-12-16T00:00:01Z' })).data.list).toEqual([]);
    expect(s.ai).toHaveLength(0);
    // 일정 묶음을 꺼 두었으면 정리하지 않는다
    await s.call('savePrefs', a, { prefs: { notify: { event: false } } });
    expect((await s.call('aiNews', a, {})).data.list).toEqual([]);
    expect(s.ai).toHaveLength(0);
    await s.call('savePrefs', a, { prefs: { notify: { event: true } } });
    // AI 답이 비면 남기지 않고 다음에 다시 해 본다
    s.queue.push(json({ text: '', targets: [] }));
    expect((await s.call('aiNews', a, {})).data.list).toEqual([]);
    s.queue.push(json({ text: '요가와 수영을 넣었어요.', targets: [1] }));
    expect((await s.call('aiNews', a, {})).data.list).toHaveLength(1);
  });

  it('정리하는 사이 다시 열면 또 정리하지 않고 그 정리를 같이 기다린다', async () => {
    const s = setup();
    const { a, b, cat } = await couple(s);
    await s.call('setAiConsent', a, { on: true });
    await s.call('saveEvent', b, { event: ev({ title: '요가', categoryId: cat }) });
    await s.call('saveEvent', b, { event: ev({ title: '수영', categoryId: cat }) });
    s.ai.length = 0;
    s.queue.push(json({ text: '요가와 수영을 넣었어요.', targets: [1] }));
    const [first, second] = await Promise.all([s.call('aiNews', a, {}), s.call('aiNews', a, { since: '2026-12-16T00:00:01Z' })]);
    expect(first.data.list).toHaveLength(1);
    expect(second.data.list).toEqual(first.data.list);
    expect(s.ai).toHaveLength(1);
  });

  it('지침이 그 뒤에 또 바뀌었으면 되돌리지 않는다', async () => {
    const s = setup();
    const { a } = await solo(s);
    await s.call('setAiConsent', a, { on: true });
    s.queue.push(answer({ reply: '네, 짧게 할게요.', saveGuide: true, newGuide: '짧게', guideNote: '짧게' }));
    const r = await s.call('askAi', a, { id: 'msg_000005', text: '앞으로 짧게' });
    await s.call('setAiGuide', a, { guide: '짧게, 반말로' });
    expect((await s.call('undoAiGuide', a, { id: r.data.reply.id })).error).toBe('guide_changed');
    expect(await guideOf(s, a)).toBe('짧게, 반말로');
  });

  it('말 속 날짜가 정해진 할 일·일정은 알아서 넣고(할 일/일정 구분), 되돌리면 뺀다', async () => {
    const s = setup();
    const { a, cat } = await solo(s);
    await s.call('setAiConsent', a, { on: true });
    s.queue.push(
      answer({
        reply: '3월 21일 할 일에 수영 재등록을 넣어 뒀어요.',
        adds: [add({ kind: 'todo', title: '수영 재등록', date: '2027-03-21' })],
      }),
    );
    const r = await s.call('askAi', a, { id: 'msg_000001', text: '수영 3개월치 했으니까 3월 21일에 재등록하라고 알려줘' });
    expect(r.error).toBeUndefined();
    expect(r.data.reply.guide).toBeUndefined();
    expect(r.data.reply.added).toMatchObject({ items: [{ kind: 'todo', title: '수영 재등록', date: '2027-03-21' }], undone: false });
    // AI 에 보낸 것: 카테고리와 기본 카테고리, 할 일/일정 넣는 규칙
    expect(s.ai[0].messages[0].content[0].text).toContain('[카테고리] 일정 (기본: 일정)');
    expect(s.ai[0].system).toContain("= 'todo'");
    let synced = (await s.call('sync', a)).data.changes;
    const todoCat = synced.categories.find((c) => c.kind === 'todo');
    const list = synced.events.find((e) => e.categoryId === todoCat.id && e.startDate === '2027-03-21');
    expect(list.checklist.map((c) => c.text)).toEqual(['수영 재등록']);

    // 같은 날 같은 할 일은 다시 넣지 않고, 일정은 시간·카테고리와 함께 넣는다
    s.queue.push(
      answer({
        reply: '넣어 뒀어요.',
        adds: [add({ kind: 'todo', title: '수영  재등록', date: '2027-03-21' }), add({ title: '치과', date: '2026-12-23', startTime: '14:00', endTime: '13:00', memo: '스케일링' })],
      }),
    );
    const r2 = await s.call('askAi', a, { id: 'msg_000002', text: '모레 2시 치과 예약했어' });
    expect(r2.data.reply.added.items).toEqual([{ kind: 'event', eventId: expect.any(String), title: '치과', date: '2026-12-23', startTime: '14:00' }]);
    synced = (await s.call('sync', a)).data.changes;
    const dentist = synced.events.find((e) => e.title === '치과');
    expect(dentist).toMatchObject({ categoryId: cat, startDate: '2026-12-23', endDate: '2026-12-23', startTime: '14:00', endTime: null, memo: '스케일링', repeat: 'none' });
    expect(synced.events.find((e) => e.id === list.id).checklist).toHaveLength(1);

    // 넣은 할 일을 다른 날로 미뤄(다른 목록으로 옮김) 두어도 되돌리면 그 줄을 찾아 뺀다
    const moved = synced.events.find((e) => e.id === list.id);
    await s.call('saveEvent', a, { event: { ...moved, id: 'evt-moved1', startDate: '2027-03-22', endDate: '2027-03-22' } });
    await s.call('deleteEvent', a, { id: list.id });

    // 되돌리기: 일정은 지우고, 할 일은 그 줄만 빼고 비면 목록째 지운다
    expect((await s.call('undoAiAdd', a, { id: r2.data.reply.id })).data.reply.added.undone).toBe(true);
    expect((await s.call('undoAiAdd', a, { id: r.data.reply.id })).data.reply.added.undone).toBe(true);
    const after = (await s.call('sync', a)).data.changes.events;
    expect(after.find((e) => e.title === '치과')).toBeUndefined();
    expect(after.find((e) => e.id === list.id || e.id === 'evt-moved1')).toBeUndefined();
    expect((await s.call('aiChat', a)).data.list.find((m) => m.id === r.data.reply.id).added.undone).toBe(true);
  });

  it('날짜가 이상하거나 이름이 없으면 넣지 않고, 둘이 쓰면 내 카테고리에 넣고 상대에게 알린다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('setAiConsent', a, { on: true });
    s.queue.push(
      answer({
        reply: '넣었어요.',
        adds: [add({ title: '', date: '2026-12-20' }), add({ title: '여행', date: '2026-02-30' }), add({ title: '요가', date: '2026-12-22', startTime: '19:00', repeat: 'weekly' })],
      }),
    );
    s.pushes.length = 0;
    const r = await s.call('askAi', a, { id: 'msg_000001', text: '화요일마다 저녁 7시 요가 시작해' });
    expect(r.data.reply.added.items.map((x) => x.title)).toEqual(['요가']);
    const { categories, events } = (await s.call('sync', b)).data.changes;
    const yoga = events.find((e) => e.title === '요가');
    expect(categories.find((c) => c.id === yoga.categoryId).owner).toBe('a');
    expect(yoga).toMatchObject({ repeat: 'weekly', repeatDays: [2], createdBy: expect.any(String) });
    expect(s.pushes.some((m) => m.data?.title?.includes('일정을 추가했어요') || m.notification?.title?.includes('일정을 추가했어요'))).toBe(true);
    // 상대도 이 대화를 보지만, 넣은 것을 되돌리는 건 말한 사람만
    expect((await s.call('aiChat', b, { shared: true })).data.list.at(-1).added.items).toHaveLength(1);
    expect((await s.call('undoAiAdd', b, { id: r.data.reply.id })).error).toBe('not_found');
  });
});

describe('탭 달력에 날짜 맡기기', () => {
  const mark = (over) => ({ calendar: '', item: '', action: 'add', dates: [], partner: false, ...over });
  const marksOf = async (s, t) => Object.fromEntries((await s.call('sync', t)).data.changes.members.map((m) => [m.role, m.prefs.marks ?? {}]));

  it('출근일을 넣고 빼고 되돌린다. 생리 날짜는 AI 에 보내지 않는다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('setAiConsent', a, { on: true });
    await s.call('setMarks', a, { add: ['2026-12-14'], periodAdd: ['2026-11-20', '2026-11-21'] });
    await s.call('setMarks', b, { add: ['2026-12-18'] });
    s.queue.push(
      answer({ reply: '1월 출근을 넣었어요.', marks: [mark({ calendar: '출근', dates: ['2027-01-04', '2027-01-06', '이상함'] }), mark({ calendar: '출근', action: 'remove', dates: ['2026-12-18'], partner: true }), mark({ calendar: '없는 달력', dates: ['2027-01-04'] })] }),
    );
    const r = await s.call('askAi', a, { id: 'msg_000001', text: '1월 출근은 4일, 6일이고 상대 18일은 빼 줘' });
    const sent = s.ai.at(-1).messages[0].content[0].text;
    expect(sent).toContain('- 출근: 말하는 사람 2026-12-14 / 상대 2026-12-18');
    expect(sent).toContain('- 생리 (생리 달력, 날짜는 보내지 않음)');
    expect(sent).not.toContain('2026-11-20');
    expect(r.data.reply.added.items).toEqual([
      { kind: 'mark', eventId: '', title: '출근', date: '2027-01-04', calId: 'work', action: 'add', dates: ['2027-01-04', '2027-01-06'] },
      { kind: 'mark', eventId: '', title: '출근', date: '2026-12-18', calId: 'work', action: 'remove', dates: ['2026-12-18'] },
    ]);
    let m = await marksOf(s, a);
    expect(m.a.dates).toEqual(['2026-12-14', '2027-01-04', '2027-01-06']);
    expect(m.b.dates).toEqual([]);
    await s.call('undoAiAdd', a, { id: r.data.reply.id });
    m = await marksOf(s, a);
    expect(m.a.dates).toEqual(['2026-12-14']);
    expect(m.b.dates).toEqual(['2026-12-18']);
  });

  it('찍을 것이 여럿인 달력: 말한 것으로 넣고(다른 것이 찍힌 날은 바뀜) 되돌리면 원래대로', async () => {
    const s = setup();
    const { a } = await couple(s);
    await s.call('setAiConsent', a, { on: true });
    const tab = { id: 'tab-000002', name: '근무', kind: 'mark', items: [{ id: '0', name: '주간' }, { id: '1', name: '야간' }] };
    await s.call('saveCalTab', a, { tab });
    await s.call('setCalDays', a, { id: tab.id, add: ['2026-12-28', '2026-12-29'] });
    s.queue.push(
      answer({ reply: '야간으로 넣었어요.', marks: [mark({ calendar: '근무', item: '야간', dates: ['2026-12-29', '2026-12-30'] }), mark({ calendar: '근무', dates: ['2026-12-31'] })] }),
    );
    const r = await s.call('askAi', a, { id: 'msg_000001', text: '29일, 30일은 야간이야' });
    expect(s.ai.at(-1).messages[0].content[0].text).toContain('- 근무 [찍을 것: 주간, 야간]: 말하는 사람 주간 2026-12-28, 2026-12-29');
    // 무엇을 찍을지 모르는 줄은 넣지 않는다
    expect(r.data.reply.added.items).toEqual([{ kind: 'mark', eventId: '', title: '근무 야간', date: '2026-12-29', calId: tab.id, action: 'add', dates: ['2026-12-29', '2026-12-30'] }]);
    expect((await marksOf(s, a)).a.cals).toEqual({ 'tab-000002': ['2026-12-28'], 'tab-000002.1': ['2026-12-29', '2026-12-30'] });
    await s.call('undoAiAdd', a, { id: r.data.reply.id });
    expect((await marksOf(s, a)).a.cals).toEqual({ 'tab-000002': ['2026-12-28', '2026-12-29'] });
  });

  it('기본 달력(따로 보는 일정 달력)은 날짜를 찍지 않고 그 달력의 일정으로 넣는다', async () => {
    const s = setup();
    const { a } = await couple(s);
    await s.call('setAiConsent', a, { on: true });
    const cat = { id: 'cat-000001', name: '근무', color: 'indigo', owner: 'both', kind: 'event', notify: false, sort: 9, tab: true };
    await s.call('saveCategory', a, { category: cat });
    await s.call('saveEvent', a, { event: { id: 'evt-000001', title: '출근', categoryId: cat.id, startDate: '2026-12-24', endDate: '2026-12-24', startTime: null, endTime: null, repeat: 'none', repeatDays: [], memo: '', checklist: [] } });
    const add = (over) => ({ kind: 'event', title: '', date: '', endDate: '', startTime: '', endTime: '', repeat: 'none', category: '', memo: '', ...over });
    s.queue.push(answer({ reply: '넣었어요.', adds: [add({ title: '출근', date: '2026-12-29', category: '근무' }), add({ title: '치과', date: '2026-12-30' })], marks: [mark({ calendar: '근무', dates: ['2026-12-31'] })] }));
    const r = await s.call('askAi', a, { id: 'msg_000001', text: '29일 출근이고 30일은 치과야' });
    const sent = s.ai.at(-1).messages[0].content[0].text;
    // 카테고리 목록·기본 카테고리에는 없고 따로 적힌다. 받은 일정에는 어느 달력 것인지 붙는다
    expect(sent).toContain('[따로 보는 일정 달력] 근무');
    expect(sent).not.toMatch(/\[카테고리\][^\n]*근무/);
    expect(sent).toContain('출근 · 근무 달력');
    expect(sent).not.toContain('- 근무');
    const events = (await s.call('sync', a)).data.changes.events;
    expect(events.find((e) => e.title === '출근' && e.startDate === '2026-12-29').categoryId).toBe(cat.id);
    expect(events.find((e) => e.title === '치과').categoryId).not.toBe(cat.id);
    // 날짜 찍기(marks)로는 들어가지 않는다
    expect(r.data.reply.added.items.map((x) => x.kind)).toEqual(['event', 'event']);
  });

  it('생리는 시작한 날만 말해도 평균만큼 채우고, 끝난 날을 말하면 거기까지', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('setAiConsent', a, { on: true });
    // 상대가 넣어 둔 지난 기록(4일)이 평균이 된다
    await s.call('setMarks', b, { periodAdd: ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21'] });
    s.queue.push(answer({ reply: '넣었어요.', marks: [mark({ calendar: '생리', dates: ['2026-12-15'] })] }));
    await s.call('askAi', a, { id: 'msg_000001', text: '어제 생리 시작했어' });
    expect((await marksOf(s, a)).a.period).toEqual(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
    s.queue.push(answer({ reply: '넣었어요.', marks: [mark({ calendar: '생리', action: 'end', dates: ['2026-12-16'] })] }));
    const r = await s.call('askAi', a, { id: 'msg_000002', text: '오늘 끝났어' });
    expect(r.data.reply.added.items[0]).toMatchObject({ action: 'remove', dates: ['2026-12-17', '2026-12-18'] });
    expect((await marksOf(s, a)).a.period).toEqual(['2026-12-15', '2026-12-16']);
  });
});

describe('대화 탭에서 사진·PDF·동영상 보내기', () => {
  const jpg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, n)]);
  const pdf = Buffer.from('%PDF-1.4 가짜');
  async function photo(s, t, n) {
    const f = (await s.upload(`Bearer ${t}`, jpg(n))).data.id;
    const th = (await s.upload(`Bearer ${t}`, jpg(n + 1))).data.id;
    return { f, t: th, w: 1080, h: 2400 };
  }
  const b64 = (b) => b.toString('base64');

  it('예약 달력과 시간표 두 장: AI 에게 그대로 보이고, 찾은 여덟 개를 넣고, 상대에게는 알림 하나만', async () => {
    const s = setup('2027-01-01T01:00:00Z');
    const { a, b } = await couple(s);
    await s.call('setAiConsent', a, { on: true });
    s.ai.length = 0;
    const photos = [await photo(s, a, 1), await photo(s, a, 11)];
    const yoga = [['05', '12:00', '인요가'], ['07', '07:00', '아쉬탕가 L1'], ['12', '12:00', '인요가'], ['14', '12:00', '싱잉볼 이완명상'], ['19', '12:00', '인요가'], ['21', '07:00', '아쉬탕가 L1'], ['26', '12:00', '인요가'], ['28', '12:00', '싱잉볼 이완명상']];
    s.queue.push(answer({ seen: '요가명상세련 1월 예약 8개와 시간표', reply: '요가 예약 8개를 넣었어요.', adds: yoga.map(([d, at, title]) => add({ title, date: `2027-01-${d}`, startTime: at, endTime: at.replace(/^(..)/, (h) => String(Number(h) + 1).padStart(2, '0')), place: '요가명상세련 마곡나루점' })) }));
    s.pushes.length = 0;
    const r = await s.call('askAi', a, { id: 'msg_pic_01', text: '예약한 수업 일정에 넣어 줘', photos });
    expect(r.error).toBeUndefined();
    const sent = s.ai[0].messages[0].content;
    expect(sent.filter((c) => c.type === 'image').map((c) => c.source.data)).toEqual([b64(jpg(1)), b64(jpg(11))]);
    expect(sent.at(-1).text).toContain('[방금 한 말]\n예약한 수업 일정에 넣어 줘');
    expect(sent.at(-1).text).toContain('사진 2장');
    expect(r.data.mine).toMatchObject({ body: '예약한 수업 일정에 넣어 줘', photos });
    expect(r.data.mine.bare).toBeUndefined();
    expect(r.data.mine.seen).toBeUndefined();
    expect(r.data.reply.added.items).toHaveLength(8);
    const events = (await s.call('sync', b)).data.changes.events;
    expect(events.find((e) => e.startDate === '2027-01-21')).toMatchObject({ title: '아쉬탕가 L1', startTime: '07:00', endTime: '08:00', place: '요가명상세련 마곡나루점' });
    await s.settle();
    expect(s.pushes).toHaveLength(1);
    expect(JSON.stringify(s.pushes[0])).toContain('일정 8개를 추가했어요');

    // 이어서 말하면 그때 읽은 내용을 글로 알고, 사진은 다시 보내지 않는다
    s.queue.push(answer({ reply: '8개예요.' }));
    await s.call('askAi', a, { id: 'msg_pic_02', text: '아까 몇 개였어?' });
    expect(s.ai[1].messages[0].content).toHaveLength(1);
    expect(s.ai[1].messages[0].content[0].text).toContain('읽은 내용: 요가명상세련 1월 예약 8개와 시간표');

    // 상대도 사진을 볼 수 있고, 떨어진 사진으로 치워지지 않는다
    await s.call('dropPhotos', a, { ids: [photos[0].f] });
    expect((await s.download(`Bearer ${b}`, photos[0].f, 'photoInfo')).ok).toBe(true);

    // 되돌리면 모두 빠지고 알림은 역시 하나
    s.pushes.length = 0;
    await s.call('undoAiAdd', a, { id: r.data.reply.id });
    await s.settle();
    expect(s.pushes).toHaveLength(1);
    expect(JSON.stringify(s.pushes[0])).toContain('일정 8개를 지웠어요');
  });

  it('PDF 와 동영상 장면: 글 없이도 보낼 수 있고, 첨부를 모르는 앱에도 글이 보인다', async () => {
    const s = setup();
    const { a } = await solo(s);
    await s.call('setAiConsent', a, { on: true });
    s.ai.length = 0;
    const id = (await s.upload(`Bearer ${a}`, pdf, 'application/pdf')).data.id;
    const clip = { ms: 42000, photos: [await photo(s, a, 1), await photo(s, a, 11)] };
    const files = [{ id, name: '항공권.pdf', size: pdf.length }];
    s.queue.push(answer({ seen: 'x', reply: '항공권이네요. 일정에 넣을까요?' }));
    const r = await s.call('askAi', a, { id: 'msg_pdf_01', text: '', files, clip });
    expect(r.data.mine).toMatchObject({ body: '동영상 0:42 · PDF: 항공권.pdf', bare: true, files, clip });
    const sent = s.ai[0].messages[0].content;
    expect(sent.find((c) => c.type === 'document')).toEqual({ type: 'document', title: '항공권.pdf', source: { type: 'base64', media_type: 'application/pdf', data: b64(pdf) } });
    // 장면은 작은 것으로
    expect(sent.filter((c) => c.type === 'image').map((c) => c.source.data)).toEqual([b64(jpg(2)), b64(jpg(12))]);
    expect((await s.download(`Bearer ${a}`, id)).ok).toBe(true);
  });

  it('빈 말·너무 많은 첨부는 받지 않고, 사라진 파일은 알려 준다. 실패한 말은 첨부 그대로 다시 보낸다', async () => {
    const s = setup();
    const { a } = await solo(s);
    await s.call('setAiConsent', a, { on: true });
    s.ai.length = 0;
    expect((await s.call('askAi', a, { id: 'msg_bad_01', text: ' ' })).error).toBe('bad_input:text');
    const p = await photo(s, a, 1);
    expect((await s.call('askAi', a, { id: 'msg_bad_02', text: 'x', photos: Array(11).fill(p) })).error).toMatch(/^bad_input/);
    expect((await s.call('askAi', a, { id: 'msg_bad_03', text: 'x', files: [1, 2].map((n) => ({ id: p.f, name: `${n}.pdf`, size: 6 * 1024 * 1024 })) })).error).toBe('bad_input:file');
    const gone = { f: 'nofile_0000000001', t: 'nofile_0000000002', w: 1, h: 1 };
    expect((await s.call('askAi', a, { id: 'msg_bad_04', text: 'x', photos: [gone] })).error).toBe('ai_bad_file');
    expect(s.ai).toHaveLength(0);
    s.queue.push({ content: [], stop: 'refusal' });
    expect((await s.call('askAi', a, { id: 'msg_retry_1', text: '넣어 줘', photos: [p] })).error).toBe('ai_refused');
    s.queue.push(answer({ reply: '네.' }));
    const r = await s.call('askAi', a, { id: 'msg_retry_1', text: '넣어 줘' });
    expect(r.data.mine.photos).toEqual([p]);
    expect(s.ai[1].messages[0].content.some((c) => c.type === 'image')).toBe(true);
  });
});
