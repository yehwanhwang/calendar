// 둘의 쉬는 날 찾기·데이트 제안. 계산은 server/freetime.js(AI 없음), 질문 답·아이디어만 AI(server/ai.js).
//
// 화면이 부르는 함수
//   setOffPattern({ pattern, region?, weekly? }) → member   내 쉬는 날 패턴(null 이면 지움), 사는 곳(데이트 제안용), 주간 알림 켜기
//   setMarks({ name?, work?, add?, remove? }) → member      달력에서 찍은 날(출근 등). work 면 쉬는 날 계산에 '일하는 날'로
//   dismissOffGuess() → member                              "월요일마다 쉬시나 봐요" 안내를 다시 안 보이게
//   freeDays({ from, to }) → { days, missing, patterns:{a,b}, guess }   둘 다 쉬는 날(최대 400일)
//   askFreeTime({ q }) → { answer, picks:[{date, idea}], days, ai }     "이번 달 둘 다 쉬는 날 언제야?"
// 서버만 부르는 함수(cron, 목 20시 KST)
//   weeklyDateSuggest() → { sent }                         다음 주 둘 다 쉬는 날이 있으면 두 사람에게 알림
import {
  applyMarks,
  cleanOffPattern,
  commonOffDays,
  withMarks,
  guessWeekdays,
  holidaysBetween,
  weeklyNudge,
  plainAnswer,
  scopeDays,
  askRange,
  askPrompt,
  cleanAiAnswer,
} from '../freetime.js';
import { aiEnvFor, aiJson, requireAiConsent } from '../ai.js';
import { addDays, todayKST } from '../../src/lib/dates.ts';
import { AppError } from '../errors.js';

/** AI 를 못 쓸 때 계산만으로 답하는 오류들 */
const SOFT_AI_ERRORS = new Set(['ai_not_configured', 'ai_limit', 'ai_busy', 'ai_refused', 'ai_failed']);

export default (ctx) => {
  const { env, live, store, fail, text } = ctx;

  const members = () => live('members').map((r) => r.data);
  const byRole = () => Object.fromEntries(members().map((m) => [m.role, m]));
  const names = (r) => ({ a: r.a?.name ?? '나', b: r.b?.name ?? '짝' });
  const today = () => todayKST(env.now());

  function compute(from, to) {
    const r = byRole();
    const pat = (m) => withMarks(m?.prefs?.offPattern ?? null, m?.prefs?.marks);
    const result = commonOffDays({ a: pat(r.a), b: pat(r.b) }, from, to, {
      events: live('events').map((x) => x.data),
      categories: live('categories').map((x) => x.data),
      holidays: holidaysBetween(from, to),
    });
    return { r, result };
  }

  function savePrefs(me, patch) {
    const saved = { ...me, prefs: { ...(me.prefs ?? {}), ...patch } };
    store.put('members', me.userId, saved, `${me.role} ${me.name}`);
    return saved;
  }

  return {
    fns: {
      setOffPattern: (p, who) =>
        ctx.write(who, (me) => {
          const patch = { offPattern: cleanOffPattern(p.pattern) };
          if (p.region !== undefined) patch.dateRegion = p.region == null ? null : text(p.region, 40, 'region');
          if (p.weekly !== undefined) patch.weeklyNudge = p.weekly !== false;
          return savePrefs(me, patch);
        }),

      // 달력에서 찍은 날(출근 등): { name?, work?, add?:[날짜], remove?:[날짜] } → member
      setMarks: (p, who) => ctx.write(who, (me) => savePrefs(me, { marks: applyMarks(me.prefs?.marks, p, today()) })),

      dismissOffGuess: (p, who) => ctx.write(who, (me) => savePrefs(me, { offGuessDismissed: true })),

      freeDays: async (p, who) => {
        const me = ctx.requireMember(who);
        const from = ctx.date(p.from, 'from');
        const to = ctx.date(p.to, 'to');
        const { r, result } = compute(from, to);
        // 내 패턴이 없으면 지난 일정에서 고정 휴무 요일을 짐작해 물어본다
        let guess = null;
        if (!me.prefs?.offPattern && !me.prefs?.offGuessDismissed) {
          guess = guessWeekdays(live('events').map((x) => x.data), live('categories').map((x) => x.data), me.role, today());
        }
        return { ...result, patterns: { a: r.a?.prefs?.offPattern ?? null, b: r.b?.prefs?.offPattern ?? null }, guess };
      },

      askFreeTime: async (p, who) => {
        const me = ctx.requireMember(who);
        const q = text(p.q, 300, 'q', false);
        const t = today();
        const { from, to } = askRange(t);
        const { r, result } = compute(from, to);
        const nm = names(r);
        const base = { days: result.days, missing: result.missing };
        if (result.missing.length) return { ...base, answer: plainAnswer(result, nm), picks: [], ai: false };
        requireAiConsent(me);
        try {
          const raw = await aiJson(aiEnvFor(ctx), askPrompt({ q, today: t, result, names: nm, region: me.prefs?.dateRegion ?? null }));
          return { ...base, ...cleanAiAnswer(raw, result), ai: true };
        } catch (e) {
          if (!(e instanceof AppError) || !SOFT_AI_ERRORS.has(e.code)) throw e;
          return { ...base, answer: plainAnswer(scopeDays(result, q, t), nm), picks: [], ai: false, reason: e.code };
        }
      },
    },

    internal: {
      /** 매주 목요일 저녁: 다음 주 둘 다 쉬는 날이 있으면 알림(같은 주는 한 번만). AI 는 쓰지 않는다. */
      weeklyDateSuggest: async () => {
        const t = today();
        const { r, result } = compute(t, addDays(t, 14));
        if (!r.a || !r.b || result.missing.length) return { sent: 0 };
        const msg = weeklyNudge(result, t);
        if (!msg) return { sent: 0 };
        const key = `weekly-${msg.date}`;
        if (ctx.data('freetime', key)) return { sent: 0 };
        let sent = 0;
        env.lock(() => {
          // queuePush(보낸 사람, …) 는 그 사람의 짝에게 간다
          for (const [from, to] of [[r.a, r.b], [r.b, r.a]]) {
            if (to.prefs?.weeklyNudge === false) continue;
            ctx.queuePush(from, { title: msg.title, body: msg.body, url: `./#${msg.url}`, tag: key });
            sent++;
          }
          store.put('freetime', key, { id: key, sentAt: ctx.nowIso() }, key);
          store.flush();
        });
        await ctx.sendPushes();
        return { sent };
      },
    },
  };
};
