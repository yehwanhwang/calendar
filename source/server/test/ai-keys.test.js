// 사람마다 AI 키(Claude 또는 ChatGPT): 키 고르기, ChatGPT 요청 모양, 동기화에 안 나감, 짝 해제 때 지움
import { describe, expect, it } from 'vitest';
import { memoryService } from '../memory-service.js';
import { AI_GUIDE_MAX, aiGuideFor, aiJson, aiText, providerOfKey, strictOk, stripLinks, withGuide, withSharedKey } from '../ai.js';

const SITE = 'https://calendar.example/';
const CLAUDE_KEY = `sk-ant-api03-${'a'.repeat(40)}`;
const GPT_KEY = `sk-proj-${'b'.repeat(40)}`;
const BAD_KEY = `sk-proj-${'x'.repeat(40)}`;

function setup(props = {}, extra = {}) {
  const calls = [];
  const draft = {
    note: '',
    events: [
      {
        title: '치과 예약',
        startDate: '2026-12-15',
        endDate: '2026-12-15',
        startTime: '14:00',
        endTime: '',
        location: '',
        categoryId: '',
        memo: '',
        checklist: [],
      },
    ],
  };
  const fetch = (req) => {
    if (req.url === 'https://kauth.kakao.com/oauth/token')
      return {
        code: 200,
        text: JSON.stringify({ access_token: `at-${req.payload.code}` }),
      };
    if (req.url === 'https://kapi.kakao.com/v2/user/me') {
      const n = req.headers.Authorization.replace(/^Bearer at-u/, '');
      return {
        code: 200,
        text: JSON.stringify({
          id: 1000 + Number(n),
          kakao_account: { profile: { nickname: `사용자${n}` } },
        }),
      };
    }
    if (req.url.endsWith('/v1/models') || req.url.includes('/v1/models?')) {
      calls.push({ kind: 'check', req });
      const auth = req.headers.Authorization ?? req.headers['x-api-key'];
      return { code: String(auth).includes(BAD_KEY) ? 401 : 200, text: '{}' };
    }
    if (req.url === 'https://api.openai.com/v1/responses') {
      const body = JSON.parse(req.payload);
      calls.push({ kind: 'openai', req, body });
      const text = body.text?.format ? JSON.stringify(draft) : '정상은 영하예요 ([날씨](https://weather.example/a)).';
      return {
        code: 200,
        text: JSON.stringify({
          id: 'resp_1',
          status: 'completed',
          model: body.model,
          output: [
            {
              type: 'message',
              content: [{ type: 'output_text', text, annotations: [] }],
            },
          ],
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
      };
    }
    if (req.url.startsWith('https://api.anthropic.com/v1/messages')) {
      const body = JSON.parse(req.payload);
      calls.push({ kind: 'anthropic', req, body });
      return {
        code: 200,
        text: JSON.stringify({
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: body.model,
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: JSON.stringify(draft) }],
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
      };
    }
    return { code: 404, text: '' };
  };
  const m = memoryService({
    fetch,
    now: () => Date.parse('2026-12-12T00:00:00Z'),
    props: { KAKAO_REST_KEY: 'REST', SITE_URL: SITE, ...props },
    ...extra,
  });
  const call = (fn, token, p = {}) => m.call({ fn, token, p });
  const login = async (n) => (await call('login', undefined, { code: `u${n}`, redirect_uri: SITE })).data.token;
  return { ...m, call, login, calls };
}

async function couple(s) {
  const a = await s.login(1);
  const b = await s.login(2);
  const made = await s.call('createCouple', a, { name: '예' });
  await s.call('joinCouple', b, {
    code: made.data.couple.inviteCode,
    name: '빵',
  });
  for (const t of [a, b]) await s.call('setAiConsent', t, { on: true });
  return { a, b };
}

describe('AI 키 모양', () => {
  it('키 모양으로 Claude/ChatGPT 를 가른다', () => {
    expect(providerOfKey(CLAUDE_KEY)).toBe('anthropic');
    expect(providerOfKey(` ${GPT_KEY} `)).toBe('openai');
    expect(providerOfKey('hello')).toBe(null);
    expect(providerOfKey('sk-짧음')).toBe(null);
  });
  it('strict 모드를 쓸 수 있는 스키마인지 본다', () => {
    expect(
      strictOk({
        type: 'object',
        additionalProperties: false,
        required: ['a'],
        properties: { a: { type: 'array', items: { type: 'string' } } },
      }),
    ).toBe(true);
    expect(
      strictOk({
        type: 'object',
        additionalProperties: false,
        required: [],
        properties: { a: { type: 'string' } },
      }),
    ).toBe(false);
    expect(
      strictOk({
        type: 'object',
        required: ['a'],
        properties: { a: { type: 'string' } },
      }),
    ).toBe(false);
  });
  it('검색 답의 인용 링크를 뗀다', () => {
    expect(stripLinks('춥대요 ([기상청](https://x.example/a)). [산림청](https://y.example) 안내')).toBe('춥대요. 산림청 안내');
  });
});

describe('사람마다 AI 키', () => {
  it('ChatGPT 키를 넣으면 내 요청은 OpenAI 로, 짝은 공용 키(Claude)로', async () => {
    const s = setup({ ANTHROPIC_API_KEY: 'sk-ant-shared' });
    const { a, b } = await couple(s);

    expect((await s.call('setAiKey', a, { key: 'hello' })).error).toBe('bad_input:key');
    expect((await s.call('setAiKey', a, { key: BAD_KEY })).error).toBe('ai_key_invalid');
    const st = (await s.call('setAiKey', a, { key: GPT_KEY })).data;
    expect(st).toMatchObject({
      ready: true,
      consent: true,
      key: { provider: 'openai', hint: `…${GPT_KEY.slice(-4)}` },
      shared: true,
    });
    expect(JSON.stringify(st)).not.toContain(GPT_KEY);

    const r = await s.call('parseEventDraft', a, { text: '15일 2시 치과' });
    expect(r.ok).toBe(true);
    expect(r.data.events[0]).toMatchObject({
      title: '치과 예약',
      startTime: '14:00',
    });
    const oa = s.calls.find((c) => c.kind === 'openai');
    expect(oa.req.headers.Authorization).toBe(`Bearer ${GPT_KEY}`);
    expect(oa.body).toMatchObject({
      model: 'gpt-6.3-astra',
      store: false,
      reasoning: { effort: 'low' },
      text: { format: { type: 'json_schema', strict: true } },
    });
    expect(oa.body.input[0].content[0].type).toBe('input_text');

    // 짝은 키가 없어 공용 키
    await s.call('parseEventDraft', b, { text: '15일 2시 치과' });
    const an = s.calls.filter((c) => c.kind === 'anthropic').at(-1);
    expect(an.req.headers.authorization).toBe('Bearer sk-ant-shared');

    // 키는 동기화·내보내기·짝 화면 어디에도 없다
    const all = JSON.stringify([(await s.call('sync', a)).data, (await s.call('sync', b)).data, (await s.call('exportData', b)).data, (await s.call('aiStatus', b)).data]);
    expect(all).not.toContain(GPT_KEY);
    expect((await s.call('aiStatus', b)).data.key).toBe(null);

    // 지우면 다시 공용 키
    expect((await s.call('setAiKey', a, { key: '' })).data.key).toBe(null);
    await s.call('parseEventDraft', a, { text: '15일 2시 치과' });
    expect(s.calls.at(-1).kind).toBe('anthropic');
  });

  it('공용 키가 없으면 키를 넣은 사람만 쓴다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('setAiKey', a, { key: CLAUDE_KEY });
    expect((await s.call('aiStatus', a)).data.ready).toBe(true);
    expect((await s.call('aiStatus', b)).data).toMatchObject({
      ready: false,
      shared: false,
    });
    expect((await s.call('parseEventDraft', b, { text: '내일 저녁' })).error).toBe('ai_not_configured');
    expect((await s.call('parseEventDraft', a, { text: '내일 저녁' })).ok).toBe(true);
    expect(s.calls.at(-1).req.headers.authorization).toBe(`Bearer ${CLAUDE_KEY}`);
  });

  it('공용 키는 정해 둔 커플만 쓰고, 다른 커플은 자기 키로만', async () => {
    let first = null;
    const s = setup({ ANTHROPIC_API_KEY: 'sk-ant-shared' }, { sharedAi: (id) => (first ??= id) === id });
    const ours = await couple(s);
    const c = await s.login(3);
    await s.call('createCouple', c, { name: '남' });
    await s.call('setAiConsent', c, { on: true });

    expect((await s.call('aiStatus', ours.b)).data).toMatchObject({ ready: true, shared: true });
    expect((await s.call('parseEventDraft', ours.b, { text: '15일 2시 치과' })).ok).toBe(true);
    expect(s.calls.at(-1).req.headers.authorization).toBe('Bearer sk-ant-shared');

    expect((await s.call('aiStatus', c)).data).toMatchObject({ ready: false, shared: false });
    expect((await s.call('parseEventDraft', c, { text: '15일 2시 치과' })).error).toBe('ai_not_configured');
    await s.call('setAiKey', c, { key: GPT_KEY });
    expect((await s.call('parseEventDraft', c, { text: '15일 2시 치과' })).ok).toBe(true);
    expect(s.calls.at(-1).req.headers.Authorization).toBe(`Bearer ${GPT_KEY}`);
  });
  it('withSharedKey 는 공용 키만 가린다', () => {
    const prop = (k) => ({ ANTHROPIC_API_KEY: 'k', SITE_URL: 's' })[k] ?? null;
    expect(withSharedKey(prop, false)('ANTHROPIC_API_KEY')).toBe(null);
    expect(withSharedKey(prop, false)('SITE_URL')).toBe('s');
    expect(withSharedKey(prop, true)('ANTHROPIC_API_KEY')).toBe('k');
  });

  it('짝 연결을 끊으면 키를 바로 지운다', async () => {
    const s = setup();
    const { a } = await couple(s);
    await s.call('setAiKey', a, { key: GPT_KEY });
    const [{ store }] = [...s.couples.values()];
    expect(JSON.stringify(store.rows('aikeys'))).toContain(GPT_KEY);
    expect((await s.call('leaveCouple', a, {})).ok).toBe(true);
    expect(JSON.stringify(store.rows('aikeys'))).not.toContain(GPT_KEY);
  });
});

describe('내 AI 지침', () => {
  it('지침은 내 요청의 시스템 프롬프트 끝에 붙고, 짝 요청·동기화에는 없다', async () => {
    const s = setup({ ANTHROPIC_API_KEY: 'sk-ant-shared' });
    const { a, b } = await couple(s);
    const guide = '반말로 짧게 답해 줘. 나는 등산을 좋아해.';
    expect((await s.call('setAiGuide', a, { guide: 'x'.repeat(AI_GUIDE_MAX + 1) })).error).toBe('bad_input:guide');
    const st = (await s.call('setAiGuide', a, { guide: `  ${guide}  ` })).data;
    expect(st).toMatchObject({ guide, key: null });

    await s.call('parseEventDraft', a, { text: '15일 2시 치과' });
    const sysA = JSON.stringify(s.calls.at(-1).body.system);
    expect(sysA).toContain(guide);
    expect(sysA.indexOf('사용자가 적어 둔 지침')).toBeGreaterThan(100); // 기능 안내문 뒤에

    await s.call('parseEventDraft', b, { text: '15일 2시 치과' });
    expect(JSON.stringify(s.calls.at(-1).body.system)).not.toContain(guide);
    expect((await s.call('aiStatus', b)).data.guide).toBe('');
    const all = JSON.stringify([(await s.call('sync', b)).data, (await s.call('exportData', b)).data]);
    expect(all).not.toContain(guide);

    // 키를 넣고 지워도 지침은 남고, 지침을 지우면 줄도 없어진다
    await s.call('setAiKey', a, { key: GPT_KEY });
    await s.call('setAiKey', a, { key: '' });
    expect((await s.call('aiStatus', a)).data.guide).toBe(guide);
    expect((await s.call('setAiGuide', a, { guide: '' })).data.guide).toBe('');
    const [{ store }] = [...s.couples.values()];
    expect(store.rows('aikeys').filter((r) => !r.deleted && r.data).length).toBe(0);
  });

  it('함께 받는 말(cron)에는 AI 를 켠 사람들 지침을 A·B 로 모은다', () => {
    const rows = { aikeys: { u1: { guide: '반말로' }, u2: { guide: '짧게' } } };
    const ms = [
      { userId: 'u1', prefs: { aiConsent: 'x' } },
      { userId: 'u2', prefs: { aiConsent: 'x' } },
    ];
    const ctx = { live: () => ms.map((data) => ({ data })), data: (t, id) => rows[t]?.[id] ?? null };
    expect(aiGuideFor(ctx, ms[0])).toBe('반말로');
    const both = aiGuideFor(ctx);
    expect(both).toContain('[A 의 지침]\n반말로');
    expect(both).toContain('[B 의 지침]\n짧게');
    ms[1].prefs = {}; // AI 를 끈 사람 지침은 빼고
    expect(aiGuideFor(ctx)).toContain('[A 의 지침]');
    expect(aiGuideFor(ctx)).not.toContain('짧게');
    ms.pop(); // 혼자면 이름표 없이
    expect(aiGuideFor(ctx)).toBe('반말로');
  });

  it('withGuide: 지침이 없으면 그대로, 있으면 형식이 먼저라는 말과 함께 끝에', () => {
    expect(withGuide('안내', '')).toBe('안내');
    expect(withGuide('안내', '  ')).toBe('안내');
    const t = withGuide('안내', '존댓말');
    expect(t.startsWith('안내')).toBe(true);
    expect(t).toContain('<지침>\n존댓말\n</지침>');
    expect(t).toContain('위가 먼저');
  });
});

describe('ChatGPT 로 부르기(aiJson·aiText)', () => {
  const reply = (body, text, status = 'completed', extra = []) => ({
    code: 200,
    text: JSON.stringify({
      status,
      model: body.model,
      output: [...extra, { type: 'message', content: [{ type: 'output_text', text }] }],
    }),
  });
  it('system 은 instructions 로, 웹 검색은 web_search 도구로', async () => {
    const seen = [];
    const fetch = (req) => {
      const body = JSON.parse(req.payload);
      seen.push(body);
      return reply(body, body.text ? '{"ok":true}' : '영하 7도예요 ([기상청](https://k.example/)).');
    };
    const env = {
      provider: 'openai',
      apiKey: GPT_KEY,
      fetch,
    };
    const schema = {
      type: 'object',
      additionalProperties: false,
      required: ['ok'],
      properties: { ok: { type: 'boolean' } },
    };
    expect(
      await aiJson(env, {
        kind: 'prep.judge',
        system: '규칙',
        content: [{ type: 'text', text: '물음' }],
        schema,
      }),
    ).toEqual({ ok: true });
    expect(seen[0].instructions).toBe('규칙');
    expect(seen[0].text.format).toMatchObject({
      type: 'json_schema',
      name: 'prep_judge',
      strict: true,
    });
    const t = await aiText(env, {
      kind: 'prep.note',
      system: '규칙',
      content: [{ type: 'text', text: '물음' }],
      search: 3,
    });
    expect(t).toBe('영하 7도예요.');
    expect(seen[1]).toMatchObject({
      tools: [{ type: 'web_search' }],
      max_tool_calls: 3,
      instructions: '규칙',
    });
    // 이미지는 data URL 로
    await aiJson(env, {
      kind: 'x',
      system: 's',
      content: [
        {
          type: 'image',
          source: { type: 'base64', media_type: 'image/png', data: 'AAAA' },
        },
      ],
      schema,
    });
    expect(seen[2].input[0].content[0]).toEqual({
      type: 'input_image',
      image_url: 'data:image/png;base64,AAAA',
    });
    // PDF 는 input_file 로
    await aiJson(env, { kind: 'x', system: 's', content: [{ type: 'document', title: '표.pdf', source: { type: 'base64', media_type: 'application/pdf', data: 'BBBB' } }], schema });
    expect(seen[3].input[0].content[0]).toEqual({ type: 'input_file', filename: '표.pdf', file_data: 'data:application/pdf;base64,BBBB' });
  });
  it('오류는 Claude 와 같은 코드로', async () => {
    const env = (code, text = '{}') => ({
      provider: 'openai',
      apiKey: GPT_KEY,
      fetch: () => ({ code, text }),
    });
    const go = (e) => aiText(e, { system: 's', content: [{ type: 'text', text: 'q' }] }).catch((x) => x.code);
    expect(await go(env(401))).toBe('ai_not_configured');
    expect(await go(env(429))).toBe('ai_busy');
    expect(await go(env(400))).toBe('ai_failed');
    const pdf = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'BBBB' } };
    expect(await aiText(env(400), { system: 's', content: [pdf] }).catch((x) => x.code)).toBe('ai_bad_file');
    expect(await go(env(200, JSON.stringify({ status: 'incomplete', output: [] })))).toBe('ai_failed');
    expect(
      await go(
        env(
          200,
          JSON.stringify({
            status: 'completed',
            output: [
              {
                type: 'message',
                content: [{ type: 'refusal', refusal: 'no' }],
              },
            ],
          }),
        ),
      ),
    ).toBe('ai_refused');
    expect(await go({ provider: 'openai', fetch: () => ({}) })).toBe('ai_not_configured');
  });
});
