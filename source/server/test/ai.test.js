import { describe, it, expect } from 'vitest';
import { aiJson, requireAiConsent, imageBlocks, AI_MODEL } from '../ai.js';
import { parseEventDraft, cleanDrafts } from '../eventDraft.js';

function memKv() {
  const m = new Map();
  return { get: async (k) => m.get(k), put: async (k, v) => void m.set(k, v), m };
}
function fakeClient(answer, calls = []) {
  return {
    calls,
    beta: {
      messages: {
        create: async (req) => {
          calls.push(req);
          const r = typeof answer === 'function' ? answer(req) : answer;
          return { model: req.model, stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'text', text: JSON.stringify(r) }], ...(r?.__raw ?? {}) };
        },
      },
    },
  };
}
const NOW = Date.parse('2026-12-12T01:00:00Z'); // 한국 2026-12-12 10:00 (토)
const SCHEMA = { type: 'object', additionalProperties: false, required: ['a'], properties: { a: { type: 'string' } } };

describe('ai.js', () => {
  it('키가 없으면 ai_not_configured', async () => {
    await expect(aiJson({}, { content: [{ type: 'text', text: 'x' }], schema: SCHEMA })).rejects.toMatchObject({ code: 'ai_not_configured' });
  });

  it('최신 모델·JSON 스키마·fallbacks 로 부르고 답을 파싱한다', async () => {
    const client = fakeClient({ a: '좋아요' });
    const v = await aiJson({ client, now: () => NOW }, { kind: 't', system: 's', content: [{ type: 'text', text: 'x' }], schema: SCHEMA });
    expect(v).toEqual({ a: '좋아요' });
    const req = client.calls[0];
    expect(req.model).toBe(AI_MODEL);
    expect(req.fallbacks).toBe('default');
    expect(req.output_config.format).toEqual({ type: 'json_schema', schema: SCHEMA });
    expect(req.output_config.effort).toBe('low');
  });

  it('하루 한도를 넘으면 ai_limit, 날이 바뀌면 다시 된다', async () => {
    const kv = memKv();
    let now = NOW;
    const env = { client: fakeClient({ a: '' }), kv, now: () => now, aiDailyLimit: 2 };
    const o = { kind: 'k', content: [{ type: 'text', text: 'x' }], schema: SCHEMA };
    await aiJson(env, o);
    await aiJson(env, o);
    await expect(aiJson(env, o)).rejects.toMatchObject({ code: 'ai_limit' });
    expect(kv.m.get('aiUse:2026-12-12')).toEqual({ n: 2, kinds: { k: 2 } });
    now += 86400000;
    await expect(aiJson(env, o)).resolves.toEqual({ a: '' });
  });

  it('cacheKey 가 같으면 다시 부르지 않고 횟수도 안 쓴다', async () => {
    const kv = memKv();
    const client = fakeClient({ a: '1' });
    const env = { client, kv, now: () => NOW };
    const o = { kind: 'k', cacheKey: 'ann:1:2026-12-24', content: [{ type: 'text', text: 'x' }], schema: SCHEMA };
    await aiJson(env, o);
    await aiJson(env, o);
    expect(client.calls.length).toBe(1);
    expect(kv.m.get('aiUse:2026-12-12').n).toBe(1);
  });

  it('거절이면 ai_refused', async () => {
    const env = { client: fakeClient({ __raw: { stop_reason: 'refusal', content: [] } }) };
    await expect(aiJson(env, { content: [{ type: 'text', text: 'x' }], schema: SCHEMA })).rejects.toMatchObject({ code: 'ai_refused' });
  });

  it('동의가 없으면 ai_consent_required', () => {
    expect(() => requireAiConsent({ prefs: {} })).toThrow('ai_consent_required');
    expect(() => requireAiConsent({ prefs: { aiConsent: '2026-12-12T00:00:00Z' } })).not.toThrow();
  });

  it('이미지 검사', () => {
    expect(imageBlocks([{ mediaType: 'image/jpeg', data: 'QUJD' }])[0].source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: 'QUJD' });
    expect(() => imageBlocks([{ mediaType: 'text/html', data: 'QUJD' }])).toThrow('bad_input:images');
    expect(() => imageBlocks(new Array(5).fill({ mediaType: 'image/png', data: 'QQ==' }))).toThrow('bad_input:images');
  });
});

describe('parseEventDraft', () => {
  const cats = [
    { id: 'catBoth1', name: '함께', owner: 'both', kind: 'event' },
    { id: 'catA0001', name: '예빵', owner: 'a', kind: 'event' },
    { id: 'catTodo1', name: '할 일', owner: 'both', kind: 'todo' },
  ];
  const ctx = { member: { userId: 'k1', role: 'a', name: '예빵', prefs: { aiConsent: 'x' } }, members: [{ role: 'a', name: '예빵' }, { role: 'b', name: '짝' }], categories: cats, now: NOW };

  it('문자를 보내 초안을 받고 다듬는다', async () => {
    const client = fakeClient({
      note: '',
      events: [
        { title: '민지 결혼식', startDate: '2027-01-16', endDate: '2027-01-16', startTime: '12:30', endTime: '', location: '더채플 청담', categoryId: 'catBoth1', memo: '축의금 계좌 국민 123', checklist: ['축의금'] },
        { title: '이상한 것', startDate: '2027-02-30', endDate: '', startTime: '', endTime: '', location: '', categoryId: 'zzz', memo: '', checklist: [] },
      ],
    });
    const r = await parseEventDraft({ client, now: () => NOW }, ctx, { text: '1월 16일 토 12시 30분 더채플 청담 민지♥준호 결혼합니다' });
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toMatchObject({ title: '민지 결혼식', startTime: '12:30', endTime: null, categoryId: 'catBoth1', checklist: ['축의금'] });
    expect(r.events[0].memo).toBe('장소: 더채플 청담\n축의금 계좌 국민 123');
    const sent = client.calls[0].messages[0].content;
    expect(sent[0].text).toContain('오늘: 2026-12-12 (토요일)');
    expect(sent[0].text).not.toContain('catTodo1');
    expect(sent.at(-1).text).toContain('결혼합니다');
  });

  it('잘못된 카테고리·시간은 비운다', () => {
    const r = cleanDrafts({ events: [{ title: 't', startDate: '2027-01-02', endDate: '2027-01-01', startTime: '25:00', endTime: '10:00', location: '', categoryId: 'x', memo: '', checklist: [] }], note: 'n' }, cats);
    expect(r.events[0]).toMatchObject({ endDate: '2027-01-02', startTime: null, endTime: null, categoryId: null });
  });

  it('빈 요청·동의 없음', async () => {
    const env = { client: fakeClient({ events: [], note: '' }) };
    await expect(parseEventDraft(env, ctx, {})).rejects.toMatchObject({ code: 'bad_input:empty' });
    await expect(parseEventDraft(env, { ...ctx, member: { prefs: {} } }, { text: 'a' })).rejects.toMatchObject({ code: 'ai_consent_required' });
  });
});
