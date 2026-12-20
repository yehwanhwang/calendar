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
const answer = (over) => json({ reply: '', needSearch: false, focus: '', saveGuide: false, newGuide: '', guideNote: '', ...over });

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

  it('둘이 쓰면 대화는 사람마다 따로이고, 동기화에도 나오지 않는다', async () => {
    const s = setup();
    const a = await s.login(1);
    const b = await s.login(2);
    const made = await s.call('createCouple', a, { name: '예' });
    await s.call('joinCouple', b, { code: made.data.couple.inviteCode, name: '빵' });
    await s.call('setAiConsent', a, { on: true });
    s.ai.length = 0;
    s.queue.push(answer({ reply: '네.' }));
    const r = await s.call('askAi', a, { id: 'msg_000004', text: '더 짧게 해 줘' });
    expect(s.ai[0].system).toContain('지금 말하는 사람에게만 보인다');
    expect((await s.call('aiChat', a)).data.list).toHaveLength(2);
    expect((await s.call('aiChat', b)).data.list).toHaveLength(0);
    expect(JSON.stringify((await s.call('sync', b)).data.changes)).not.toContain('더 짧게');
    // 남의 말 id 로 되돌리기·다시 보내기 안 됨
    expect((await s.call('undoAiGuide', b, { id: r.data.reply.id })).error).toBe('not_found');
    expect((await s.call('askAi', b, { id: 'msg_000004', text: 'x' })).error).toBeDefined();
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
});
