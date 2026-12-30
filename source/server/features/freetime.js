// 둘의 쉬는 날 찾기·데이트 제안. 설정 없이 일정을 읽어 알아서 파악한다(2026-12-12 사용자 요청).
// 계산은 server/freetime.js(AI 없음). AI(server/ai.js)는 둘의 활동 프로필 정리와 질문 답에만.
//
// 사람별 쉬는 패턴: 사람이 고친 값(prefs.offPattern) > AI 프로필 > 일정 짐작(inferOffPattern).
// 둘의 활동 프로필: 'freetime' 표 id 'profile'. 7일마다 다시 만든다(두 사람 다 AI 동의 + 키가 있으면 AI, 아니면 일정 제목 횟수).
//
// 화면이 부르는 함수
//   setOffPattern({ pattern, region?, weekly? }) → member   짐작이 틀렸을 때 고치기(null 이면 다시 짐작), 동네, 주간 알림
//   setMarks({ add?, remove?, set?, name?, work? }) → member   옛 앱의 달력 표시: 밑줄 친 날(add·remove. 지금은 탭 달력 'work' 로 보이고, 그 달력의 '쉬는 날 찾기에 쓰기'가 켜져 있으면 일하는 날로 본다)과 날짜 스티커(set: {날짜: [이모지]}), 생리 기록(periodAdd·periodRemove)
//   freeDays({ from, to }) → { days, missing, patterns:{a,b}, profile }   둘 다 쉬는 날(최대 400일)
//   askFreeTime({ q }) → { answer, picks:[{date, idea}], days, ai }     "이번 달 둘 다 쉬는 날 언제야?"
// 서버만 부르는 함수(cron, 목 20시 KST)
//   weeklyDateSuggest() → { sent }                         프로필을 새로 만들고, 다음 주 둘 다 쉬는 날이 있으면 둘에게 맞춘 제안과 함께 알림
import { busyDays } from '../../src/lib/calTabs.ts';
import {
  applyMarks,
  cleanOffPattern,
  commonOffDays,
  withMarks,
  effectivePatterns,
  holidaysBetween,
  weeklyNudge,
  plainAnswer,
  plainProfile,
  profilePrompt,
  cleanProfile,
  profileIdea,
  scopeDays,
  askRange,
  askPrompt,
  cleanAiAnswer,
} from '../freetime.js';
import { showNamesIn } from '../aiNames.js';
import { aiEnvFor, aiJson, requireAiConsent } from '../ai.js';
import { addDays, todayKST } from '../../src/lib/dates.ts';
import { AppError } from '../errors.js';

/** AI 를 못 쓸 때 계산만으로 답하는 오류들 */
const SOFT_AI_ERRORS = new Set(['ai_not_configured', 'ai_limit', 'ai_busy', 'ai_refused', 'ai_failed', 'ai_consent_required']);
const PROFILE_DAYS = 7;

/** 다른 기능(기념일 등)이 둘의 활동 프로필을 읽을 때: { likes, ideas, people, summary, source, updatedAt } | null */
export const readProfile = (ctx) => ctx.data('freetime', 'profile');

export default (ctx) => {
  const { env, live, store, text } = ctx;

  const members = () => live('members').map((r) => r.data);
  const byRole = () => Object.fromEntries(members().map((m) => [m.role, m]));
  const names = (r) => ({ a: r.a?.name ?? '나', b: r.b?.name ?? '상대방' });
  const today = () => todayKST(env.now());
  const events = () => live('events').map((x) => x.data);
  const categories = () => live('categories').map((x) => x.data);

  function compute(from, to, profile = readProfile(ctx)) {
    const r = byRole();
    const eff = effectivePatterns({ members: r, events: events(), categories: categories(), today: today(), profile });
    // '쉬는 날 찾기에 쓰기'를 켠 탭 달력에 넣은 날(바쁜 날)을 그날 판정으로 얹는다
    const people = [r.a, r.b].filter(Boolean);
    const pats = { a: withMarks(eff.a, busyDays(people, r.a?.userId)), b: withMarks(eff.b, busyDays(people, r.b?.userId)) };
    const result = commonOffDays(pats, from, to, { events: events(), categories: categories(), holidays: holidaysBetween(from, to), names: { a: r.a?.name ?? null, b: r.b?.name ?? null } });
    return { r, result, pats };
  }

  /** 프로필이 없거나 오래됐으면 새로 만든다. AI 를 못 쓰면 일정 제목 횟수로. */
  async function ensureProfile({ force = false, upcoming = [] } = {}) {
    const old = readProfile(ctx);
    if (!force && old && env.now() - Date.parse(old.updatedAt) < PROFILE_DAYS * 86400000) return old;
    const r = byRole();
    const t = today();
    let profile = plainProfile(events(), categories(), t);
    // 둘의 일정을 함께 보내므로 두 사람 다 AI에 동의했을 때만
    if (r.a?.prefs?.aiConsent && r.b?.prefs?.aiConsent) {
      try {
        const raw = await aiJson(aiEnvFor(ctx), profilePrompt({ events: events(), categories: categories(), today: t, names: names(r), upcoming }));
        profile = cleanProfile(showNamesIn(raw, names(r)));
      } catch (e) {
        if (!(e instanceof AppError) || !SOFT_AI_ERRORS.has(e.code)) throw e;
        if (old?.source === 'ai') profile = old; // AI 가 잠깐 안 되면 옛 AI 프로필을 조금 더 쓴다
      }
    }
    const saved = { ...profile, id: 'profile', updatedAt: ctx.nowIso() };
    env.lock(() => {
      store.put('freetime', 'profile', saved, 'profile');
      store.flush();
    });
    return saved;
  }

  function savePrefs(me, patch) {
    const saved = { ...me, prefs: { ...(me.prefs ?? {}), ...patch } };
    store.put('members', me.userId, saved, `${me.role} ${me.name}`);
    return saved;
  }

  const publicPattern = (p) =>
    p ? { weekdays: p.weekdays ?? [], cycle: p.cycle ?? null, holidays: p.holidays !== false, markedOnly: p.markedOnly === true, source: p.source ?? 'set' } : null;
  const publicProfile = (p) => (p ? { likes: p.likes ?? [], ideas: p.ideas ?? [], summary: p.summary ?? '', source: p.source, updatedAt: p.updatedAt } : null);

  return {
    fns: {
      setOffPattern: (p, who) =>
        ctx.write(who, (me) => {
          const patch = { offPattern: cleanOffPattern(p.pattern) };
          if (p.region !== undefined) patch.dateRegion = p.region == null ? null : text(p.region, 40, 'region');
          if (p.weekly !== undefined) patch.weeklyNudge = p.weekly !== false;
          return savePrefs(me, patch);
        }),

      // 달력 표시: { add?:[날짜], remove?:[날짜] } 밑줄, { set?:{날짜:[이모지]|null} } 스티커 → member
      setMarks: (p, who) => ctx.write(who, (me) => savePrefs(me, { marks: applyMarks(me.prefs?.marks, p, today()) })),

      freeDays: async (p, who) => {
        ctx.requireMember(who);
        const from = ctx.date(p.from, 'from');
        const to = ctx.date(p.to, 'to');
        const profile = await ensureProfile();
        const { result, pats } = compute(from, to, profile);
        return { ...result, patterns: { a: publicPattern(pats.a), b: publicPattern(pats.b) }, profile: publicProfile(profile) };
      },

      askFreeTime: async (p, who) => {
        const me = ctx.requireMember(who);
        const q = text(p.q, 300, 'q', false);
        const t = today();
        const { from, to } = askRange(t);
        const profile = await ensureProfile();
        const { r, result } = compute(from, to, profile);
        const nm = names(r);
        const base = { days: result.days, missing: result.missing };
        if (result.missing.length) return { ...base, answer: plainAnswer(result, nm), picks: [], ai: false };
        requireAiConsent(me);
        try {
          const raw = await aiJson(aiEnvFor(ctx, me), askPrompt({ q, today: t, result, names: nm, region: me.prefs?.dateRegion ?? null, profile }));
          return { ...base, ...cleanAiAnswer(showNamesIn(raw, nm), result), ai: true };
        } catch (e) {
          if (!(e instanceof AppError) || !SOFT_AI_ERRORS.has(e.code)) throw e;
          return { ...base, answer: plainAnswer(scopeDays(result, q, t), nm), picks: [], ai: false, reason: e.code };
        }
      },
    },

    internal: {
      /** 매주 목요일 저녁: 프로필을 새로 만들고, 다음 주 둘 다 쉬는 날이 있으면 둘에게 맞춘 제안과 함께 알림(같은 주는 한 번만). */
      weeklyDateSuggest: async () => {
        const t = today();
        const first = compute(t, addDays(t, 14));
        if (!first.r.a || !first.r.b) return { sent: 0 };
        const profile = await ensureProfile({ force: true, upcoming: first.result.days.map((d) => d.date) });
        const { r, result } = compute(t, addDays(t, 14), profile);
        if (result.missing.length) return { sent: 0 };
        const msg = weeklyNudge(result, t, profileIdea(profile, Math.floor(env.now() / (7 * 86400000))));
        if (!msg) return { sent: 0 };
        const key = `weekly-${msg.date}`;
        if (ctx.data('freetime', key)) return { sent: 0 };
        let sent = 0;
        env.lock(() => {
          // queuePush(보낸 사람, …) 는 그 사람의 짝에게 간다
          for (const [from, to] of [[r.a, r.b], [r.b, r.a]]) {
            if (to.prefs?.weeklyNudge === false) continue;
            ctx.queuePush(from, { title: msg.title, body: msg.body, url: `./#${msg.url}`, tag: key }, 'suggest');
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
