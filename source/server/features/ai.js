// AI 공통: 켜기·끄기(동의), 내 AI 키, 나에 대해. 문구는 화면 한 곳(src/lib/ai.ts)에서 보여 준다.
// 기능별 AI 함수는 각자 파일(event-draft.js 등)에 두고 server/ai.js 의 aiJson·aiText 만 쓴다.
//
// 키는 사람마다(2026-12-18 사용자): Claude(sk-ant-…) 또는 ChatGPT(sk-…) 키를 붙여 넣으면 모양으로 어느 AI 인지 안다.
// 'aikeys' 표(id = userId)는 동기화·내보내기에 넣지 않고(SYNCED·export 밖), 짝에게도 화면에도 키 전체를 돌려주지 않는다.
import { ABOUT_MAX, aiKeyRow, checkAiKey, hasAiKey, providerOfKey } from '../ai.js';

const hint = (key) => `…${String(key).slice(-4)}`;

export default (ctx) => {
  const status = (me) => {
    const row = aiKeyRow(ctx, me.userId);
    return {
      ready: hasAiKey(ctx, me),
      consent: !!me.prefs?.aiConsent,
      key: row?.key ? { provider: row.provider, hint: hint(row.key) } : null,
      about: row?.about ?? '',
      shared: !!ctx.env.prop('ANTHROPIC_API_KEY'),
    };
  };
  const saveRow = (me, patch) => {
    const prev = aiKeyRow(ctx, me.userId) ?? { id: me.userId, provider: null, key: null, about: '' };
    const next = { ...prev, ...patch, id: me.userId, at: ctx.nowIso() };
    ctx.env.lock(() => {
      if (!next.key && !next.about) ctx.store.remove('aikeys', me.userId);
      // 요약 칸에는 키를 적지 않는다
      else ctx.store.put('aikeys', me.userId, next, `${me.role} ${next.provider ?? '-'}`);
      ctx.store.flush();
    });
  };

  return {
    fns: {
      /** setAiConsent({on}) → 내 member. 켜면 prefs.aiConsent = 지금 시각, 끄면 지운다 */
      setAiConsent: (p, who) =>
        ctx.write(who, (me) => {
          const { aiConsent: _old, ...others } = me.prefs ?? {};
          const prefs = p.on === true ? { ...others, aiConsent: ctx.nowIso() } : others;
          const saved = { ...me, prefs };
          ctx.store.put('members', me.userId, saved, `${me.role} ${me.name}`);
          return saved;
        }),

      /** aiStatus() → { ready: 내가 AI 를 부를 키가 있는지, consent, key: {provider, hint}|null, about, shared: 일꾼 공용 키가 있는지 } */
      aiStatus: async (p, who) => status(ctx.requireMember(who)),

      /**
       * setAiKey({ key }) → aiStatus. 키 모양으로 Claude/ChatGPT 를 가르고, 한 번 불러 맞는 키인지 본다.
       * key 가 비었거나 null 이면 내 키를 지운다. 틀린 모양 bad_input:key, 틀린 키 ai_key_invalid.
       */
      setAiKey: async (p, who) => {
        const me = ctx.requireMember(who);
        const key = typeof p.key === 'string' ? p.key.trim() : '';
        if (!key) {
          saveRow(me, { provider: null, key: null });
          return status(ctx.memberOf(me.userId));
        }
        const provider = providerOfKey(key);
        if (!provider || key.length > 300) ctx.fail('bad_input:key');
        if ((await checkAiKey(ctx.env.fetch, provider, key)) === false) ctx.fail('ai_key_invalid');
        saveRow(me, { provider, key });
        return status(ctx.memberOf(me.userId));
      },

      /** setAiAbout({ text }) → aiStatus. 나에 대해(다른 AI 의 메모리를 옮겨 붙여도 된다). 나만 보고, 내가 부른 AI 에만 같이 보낸다 */
      setAiAbout: async (p, who) => {
        const me = ctx.requireMember(who);
        const text = typeof p.text === 'string' ? p.text.trim().slice(0, ABOUT_MAX) : '';
        saveRow(me, { about: text });
        return status(ctx.memberOf(me.userId));
      },
    },
  };
};
