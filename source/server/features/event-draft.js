// 캡처·문자로 일정 넣기: parseEventDraft({text?, images?}) → { events: [초안], note }. 저장은 하지 않는다.
import { aiEnvFor } from '../ai.js';
import { parseEventDraft } from '../eventDraft.js';

export default (ctx) => ({
  fns: {
    parseEventDraft: async (p, who) => {
      const me = ctx.requireMember(who);
      const members = ctx.live('members').map((r) => r.data);
      const categories = ctx.live('categories').map((r) => r.data);
      return parseEventDraft(aiEnvFor(ctx, me), { member: me, members, categories, now: ctx.env.now() }, p);
    },
  },
});
