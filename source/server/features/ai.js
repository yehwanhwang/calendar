// AI 도우미 공통: 켜기·끄기(동의). 문구는 화면 한 곳(src/lib/ai.ts)에서 보여 준다.
// 기능별 AI 함수는 각자 파일(event-draft.js 등)에 두고 server/ai.js 의 aiJson 만 쓴다.
export default (ctx) => ({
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
    /** aiStatus() → { ready: 서버에 키가 있는지, consent: 내가 켰는지 } */
    aiStatus: async (p, who) => {
      const me = ctx.requireMember(who);
      return { ready: !!ctx.env.prop('ANTHROPIC_API_KEY'), consent: !!me.prefs?.aiConsent };
    },
  },
});
