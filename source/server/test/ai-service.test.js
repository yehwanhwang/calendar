// 서버 전체(메모리)로 AI 기능 확인: 동의 → parseEventDraft (Anthropic 요청은 가짜 env.fetch 가 받는다)
import { describe, expect, it } from 'vitest';
import { memoryService } from '../memory-service.js';

const SITE = 'https://calendar.example/';

function setup(props = { ANTHROPIC_API_KEY: 'sk-test' }) {
  const ai = [];
  const fetch = (req) => {
    if (req.url === 'https://kauth.kakao.com/oauth/token') return { code: 200, text: JSON.stringify({ access_token: `at-${req.payload.code}` }) };
    if (req.url === 'https://kapi.kakao.com/v2/user/me') {
      const n = req.headers.Authorization.replace(/^Bearer at-u/, '');
      return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: `사용자${n}` } } }) };
    }
    if (req.url.startsWith('https://api.anthropic.com/v1/messages')) {
      const body = JSON.parse(req.payload);
      ai.push({ req, body });
      const answer = {
        note: '',
        events: [{ title: '치과 예약', startDate: '2026-12-15', endDate: '2026-12-15', startTime: '14:00', endTime: '', location: '연세치과', categoryId: '', memo: '', checklist: [] }],
      };
      return {
        code: 200,
        text: JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answer) }], usage: { input_tokens: 1, output_tokens: 1 } }),
      };
    }
    return { code: 404, text: '' };
  };
  const m = memoryService({ fetch, now: () => Date.parse('2026-12-12T00:00:00Z'), props: { KAKAO_REST_KEY: 'REST', SITE_URL: SITE, ...props } });
  const call = (fn, token, p = {}) => m.call({ fn, token, p });
  return { ...m, ai, call };
}

describe('AI 기능(서버 전체)', () => {
  it('동의해야 쓰고, SDK 요청이 env.fetch 로 나간다', async () => {
    const s = setup();
    const a = (await s.call('login', undefined, { code: 'u1', redirect_uri: SITE })).data.token;
    await s.call('createCouple', a, { name: '예빵' });
    expect((await s.call('aiStatus', a)).data).toEqual({ ready: true, consent: false, key: null, about: '', shared: true });
    expect((await s.call('parseEventDraft', a, { text: '15일 2시 연세치과' })).error).toBe('ai_consent_required');

    const me = (await s.call('setAiConsent', a, { on: true })).data;
    expect(me.prefs.aiConsent).toBe('2026-12-12T00:00:00.000Z');
    const r = await s.call('parseEventDraft', a, { text: '15일 2시 연세치과' });
    expect(r.ok).toBe(true);
    expect(r.data.events[0]).toMatchObject({ title: '치과 예약', startTime: '14:00', memo: '장소: 연세치과' });
    const h = s.ai[0].req.headers;
    expect(h['x-api-key'] ?? h.authorization).toMatch(/sk-test/);
    expect(s.ai[0].req.url).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/);
    expect(s.ai[0].body.model).toBe('claude-opus-5-5');

    // 끄면 다시 막힌다, 다른 설정은 그대로
    await s.call('savePrefs', a, { prefs: { hidden: ['x'] } });
    const off = (await s.call('setAiConsent', a, { on: false })).data;
    expect(off.prefs).toEqual({ hidden: ['x'] });
  });

  it('키가 없으면 ai_not_configured', async () => {
    const s = setup({});
    const a = (await s.call('login', undefined, { code: 'u1', redirect_uri: SITE })).data.token;
    await s.call('createCouple', a, { name: '예빵' });
    await s.call('setAiConsent', a, { on: true });
    expect((await s.call('parseEventDraft', a, { text: '내일 저녁' })).error).toBe('ai_not_configured');
  });
});
