// 알림 탭의 AI 대화(2026-12-20 사용자: "알림 창 자체가 하나의 대화 공간이 되는 방식은 어때?").
// 아침 브리핑·미리 챙겨 준 말이 쌓이는 알림 탭 맨 아래 입력 칸에서 AI 에게 답하거나 묻는다.
// - 답한 말 가운데 앞으로도 지킬 바람("일정 나열 말고 짧게")은 AI 가 골라 내 AI 지침(aikeys.guide, PR 54)에 합쳐 담는다.
//   담았을 때만 답 아래 '내 지침에 담았어요 · 되돌리기'가 보이고, 되돌리면 담기 전 지침으로 돌아간다.
// - 대화는 사람마다 따로(상대에게 안 보임). 'aichat' 표는 동기화·내보내기 밖(aikeys 와 같다). 화면이 aiChat 으로 받아 간다.
// - 바뀌는 사실(날씨·영업 시간)을 묻는 말이면 웹 검색으로 한 번 더 찾아 답한다.
import { addDays, parts, weekday, WEEKDAYS } from '../../src/lib/dates.ts';
import { expandAll } from '../../src/lib/recurrence.ts';
import { AI_GUIDE_MAX, aiEnvFor, aiGuideFor, aiJson, aiText, hasAiKey, requireAiConsent, saveAiRow } from '../ai.js';
import { kstToday } from './prep.js';

/** 대화 한 줄 최대 글자 수 */
export const AI_CHAT_MAX = 500;
/** 한 사람이 하루에 보낼 수 있는 말 수 */
export const AI_CHAT_DAILY = 40;
/** 남겨 두는 대화 줄 수(사람마다)와 기간 */
const KEEP_ROWS = 300;
const KEEP_DAYS = 90;
/** AI 에게 함께 보내는 지난 대화 수 */
const HISTORY = 16;
/** 내다보는 일정 날 수 */
const AHEAD = 14;
const SEARCHES = 3;

const dayText = (d) => {
  const { m, d: dd } = parts(d);
  return `${m}월 ${dd}일(${WEEKDAYS[weekday(d)]})`;
};

const AI_KIND = { ai_brief: '아침 브리핑', ai_prep: '미리 챙겨 준 말', ai_answer: '일정 대화의 물음에 한 답', ai_ann: '기념일 알림' };

const CHAT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'needSearch', 'focus', 'saveGuide', 'newGuide', 'guideNote'],
  properties: {
    reply: { type: 'string' },
    needSearch: { type: 'boolean' },
    focus: { type: 'string' },
    saveGuide: { type: 'boolean' },
    newGuide: { type: 'string' },
    guideNote: { type: 'string' },
  },
};

const CHAT_SYSTEM = `너는 캘린더 앱의 AI 야. 앱의 알림 탭은 너와 이 사람이 나누는 대화 공간이야. 네가 남긴 아침 브리핑·미리 챙겨 준 말·기념일 알림이 여기에 쌓이고, 이 사람은 그 아래 입력 칸에서 너에게 답하거나 묻는다.
- reply: 방금 한 말에 대한 답. 친근한 해요체 1~3문장, 마크다운·목록·이모지 없이. 받은 일정 정보로 답할 수 있으면 날짜·시간을 정확히 짚는다. 받은 정보에 없는 것은 지어내지 않는다.
- needSearch: 날씨·기온·영업 시간·길·행사처럼 웹에서 찾아봐야 정확히 답할 수 있는 물음이면 true, 그때 focus 에 찾아볼 것 한 줄(예: '12월 21일 소백산 일출 시각과 정상 기온'). 아니면 false·빈 글. true 면 reply 는 비워도 된다.
- 앱에서 직접 해야 하는 일(일정 만들기·고치기·지우기, 설정 바꾸기)은 네가 할 수 없다. 어디서 하는지 한 문장으로 알려 준다.
- saveGuide: 이 말이 앞으로도 계속 지켜 달라는 바람일 때만 true. 예) 브리핑·알림·답의 길이·말투·다룰 것·뺄 것('일정 나열 말고 챙길 것만', '내일 일정은 빼 줘', '더 짧게', '반말로'), 기억해 둘 사실('월요일은 늘 쉬어', '나는 등산을 좋아해'). 한 번 묻는 말·오늘만의 부탁·고맙다는 말·잡담은 false. 애매하면 false.
- newGuide: saveGuide 일 때 [지금 지침]에 이번 바람을 합쳐 다시 쓴 지침 전체. 원래 줄은 되도록 그대로 두고, 겹치거나 부딪치는 줄만 새 바람으로 고친다. 짧은 줄로, ${AI_GUIDE_MAX}자 안. 아니면 빈 글.
- guideNote: saveGuide 일 때 담은 내용을 20자 안팎 한 마디로(예: '브리핑은 챙길 것만 짧게'). 아니면 빈 글.
- 지침에 담았다면 reply 에서 '다음 브리핑부터 그렇게 할게요'처럼 앞으로 그렇게 하겠다고 짧게 말한다. '지침'이라는 낱말은 쓰지 않아도 된다.`;

const SEARCH_SYSTEM = `너는 캘린더 앱의 AI 야. 이 사람이 알림 탭 대화에서 물은 말에 웹 검색으로 찾아보고 답한다.
- 첫 문장에 답, 필요하면 한 문장 더(모두 2~3문장). 구체적인 사실과 숫자로. 확실하지 않으면 그렇다고 짧게 말한다.
- 친근한 해요체, 마크다운·목록·이모지·링크 없이.`;

const SOLO_TONE = `\n- 이 캘린더는 한 사람이 혼자 써요.`;
const PAIR_TONE = `\n- 이 캘린더는 두 사람이 함께 써요. 이 대화는 지금 말하는 사람에게만 보인다. 브리핑은 두 사람이 같이 받는다(사람 이름 대신 A·B).`;

export default (ctx) => {
  const { store, live, data } = ctx;
  const today = () => kstToday(ctx.env.now());
  const members = () => live('members').map((r) => r.data);
  const mine = (userId) =>
    live('aichat')
      .map((r) => r.data)
      .filter((r) => r.userId === userId)
      .sort((x, y) => (x.createdAt < y.createdAt ? -1 : x.createdAt > y.createdAt ? 1 : 0));

  /** 오래된 대화를 비운다(사람마다 KEEP_ROWS 줄, KEEP_DAYS 일) */
  function prune(userId) {
    const list = mine(userId);
    const cut = new Date(ctx.env.now() - KEEP_DAYS * 86400000).toISOString();
    const drop = list.filter((r, i) => r.createdAt < cut || i < list.length - KEEP_ROWS);
    for (const r of drop) store.remove('aichat', r.id);
  }

  /** AI 에 보낼 일정 요약: 지난 사흘 ~ 앞으로 AHEAD 일, 할 일은 내 것만 */
  function calendarText(me, day) {
    const cats = Object.fromEntries(live('categories').map((r) => [r.id, r.data]));
    const all = live('events').map((r) => r.data);
    const occs = expandAll(
      all.filter((e) => cats[e.categoryId]?.kind !== 'todo'),
      addDays(day, -3),
      addDays(day, AHEAD),
    );
    const line = (o) => {
      const e = o.event;
      const time = e.startTime ? `${e.startTime}${e.endTime ? `–${e.endTime}` : ''}` : '종일';
      const span = o.date !== o.endDate ? `${dayText(o.date)}~${dayText(o.endDate)}` : dayText(o.date);
      const bits = [`${span} ${time} ${e.title}`];
      if (e.starred) bits.push('하트(기다리는 날)');
      const left = (e.checklist ?? []).filter((c) => !c.done).map((c) => c.text);
      if (left.length) bits.push(`안 챙긴 준비물: ${left.join(', ').slice(0, 150)}`);
      if (e.memo?.trim()) bits.push(`메모: ${e.memo.trim().slice(0, 150)}`);
      return `- ${bits.join(' · ')}`;
    };
    const todos = all
      .filter((e) => cats[e.categoryId]?.kind === 'todo' && e.createdBy === me.userId && e.startDate >= day && e.startDate <= addDays(day, 7))
      .flatMap((e) => e.checklist.filter((c) => !c.done).map((c) => `- ${dayText(e.startDate)} ${c.text}`));
    return [
      `[일정: ${dayText(addDays(day, -3))} ~ ${dayText(addDays(day, AHEAD))}]\n${occs.length ? occs.slice(0, 60).map(line).join('\n') : '없음'}`,
      `\n[내 남은 할 일(일주일)]\n${todos.length ? todos.slice(0, 30).join('\n') : '없음'}`,
    ].join('\n');
  }

  /** 알림 탭에 남은 AI 말(브리핑 등) 최근 몇 개 */
  function recentAi() {
    return live('activity')
      .map((r) => r.data)
      .filter((a) => !a.actorId && AI_KIND[a.kind])
      .sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1))
      .slice(0, 6)
      .reverse()
      .map((a) => `- ${a.createdAt.slice(0, 16).replace('T', ' ')} UTC ${AI_KIND[a.kind]}${a.kind === 'ai_brief' ? '' : ` (${a.title})`}: ${String(a.detail ?? '').slice(0, 400)}`);
  }

  const shown = (r) => ({ id: r.id, role: r.role, body: r.body, createdAt: r.createdAt, ...(r.guide ? { guide: { note: r.guide.note, undone: !!r.guide.undone } } : {}) });

  return {
    fns: {
      /** aiChat() → { list }: 알림 탭에서 내가 AI 와 나눈 말(오래된 것부터, 나에게만) */
      aiChat: async (p, who) => {
        const me = ctx.requireMember(who);
        return { list: mine(me.userId).map(shown) };
      },

      /**
       * askAi({ id, text }) → { mine, reply }: 알림 탭에서 AI 에게 답하거나 묻는다.
       * id 는 화면이 만든 내 말 id(같은 id 로 다시 보내면 이미 받은 답을 그대로 돌려준다 — 다시 보내기).
       * 앞으로도 지킬 바람이면 내 지침에 합쳐 담고 reply.guide = { note } 를 붙인다.
       */
      askAi: async (p, who) => {
        const me = ctx.requireMember(who);
        requireAiConsent(me);
        if (!hasAiKey(ctx, me)) ctx.fail('ai_not_configured');
        const id = ctx.id(p.id);
        const body = ctx.text(p.text ?? '', AI_CHAT_MAX, 'text').trim();
        if (!body) ctx.fail('bad_input:text');
        const rid = `${id}-r`.slice(0, 64);
        const had = data('aichat', id);
        if (had && had.userId !== me.userId) ctx.fail('not_found');
        const done = data('aichat', rid);
        if (had && done) return { mine: shown(had), reply: shown(done) };

        const day = today();
        if (!had) {
          const sent = mine(me.userId).filter((r) => r.role === 'me' && kstToday(Date.parse(r.createdAt)) === day).length;
          if (sent >= AI_CHAT_DAILY) ctx.fail('ai_limit');
          ctx.env.lock(() => {
            store.put('aichat', id, { id, userId: me.userId, role: 'me', body, createdAt: ctx.nowIso() }, `${me.role} me`);
            store.flush();
          });
        }
        const said = data('aichat', id);
        const history = mine(me.userId)
          .filter((r) => r.id !== id)
          .slice(-HISTORY)
          .map((r) => `${r.role === 'me' ? '사람' : 'AI'}: ${r.body.slice(0, 300)}`);
        const solo = members().length < 2;
        const guideNow = aiGuideFor(ctx, me);
        const content = [
          {
            type: 'text',
            text: [
              `오늘: ${dayText(day)} (${day})`,
              `\n${calendarText(me, day)}`,
              `\n[알림 탭에 남은 AI 말(최근)]\n${recentAi().join('\n') || '없음'}`,
              `\n[지금 지침]\n${guideNow || '없음'}`,
              `\n[이 대화의 지난 말]\n${history.join('\n') || '없음'}`,
              `\n[방금 한 말]\n${said.body}`,
            ].join('\n'),
          },
        ];
        const env = aiEnvFor(ctx, me);
        // 지침은 [지금 지침]으로 따로 보냈으니 시스템 프롬프트 끝에는 붙이지 않는다(같은 말이 두 번 가지 않게)
        const out = await aiJson({ ...env, guide: '' }, { kind: 'chat', system: CHAT_SYSTEM + (solo ? SOLO_TONE : PAIR_TONE), content, schema: CHAT_SCHEMA, effort: 'low' });
        let reply = String(out?.reply ?? '').trim();
        if (out?.needSearch) {
          try {
            const found = await aiText(env, {
              kind: 'chat.search',
              system: SEARCH_SYSTEM,
              content: [{ type: 'text', text: `오늘: ${dayText(day)}\n\n${calendarText(me, day)}\n\n[물은 말] ${said.body}\n[찾아볼 것] ${out.focus || said.body}` }],
              search: SEARCHES,
              effort: 'medium',
            });
            if (found && !/^SKIP\b/.test(found)) reply = found;
          } catch (err) {
            if (!reply) throw err;
          }
        }
        if (!reply) reply = '잘 모르겠어요. 조금 다르게 물어봐 주실래요?';
        reply = reply.slice(0, 1200);

        let guide = null;
        const next = String(out?.newGuide ?? '').trim().slice(0, AI_GUIDE_MAX);
        if (out?.saveGuide && next && next !== guideNow) {
          saveAiRow(ctx, me, { guide: next });
          guide = { note: String(out.guideNote ?? '').trim().slice(0, 40) || '앞으로 그렇게 할게요', before: guideNow, after: next };
        }
        ctx.env.lock(() => {
          store.put('aichat', rid, { id: rid, userId: me.userId, role: 'ai', body: reply, createdAt: ctx.nowIso(), replyTo: id, ...(guide ? { guide } : {}) }, `${me.role} ai`);
          prune(me.userId);
          store.flush();
        });
        return { mine: shown(data('aichat', id)), reply: shown(data('aichat', rid)) };
      },

      /**
       * undoAiGuide({ id }) → { reply }: 그 답에서 담은 지침을 되돌린다(담기 전 지침으로).
       * 그 뒤에 지침이 또 바뀌었으면 guide_changed(설정에서 직접 고치게).
       */
      undoAiGuide: async (p, who) => {
        const me = ctx.requireMember(who);
        const r = data('aichat', ctx.id(p.id));
        if (!r || r.userId !== me.userId || !r.guide) ctx.fail('not_found');
        if (r.guide.undone) return { reply: shown(r) };
        if (aiGuideFor(ctx, me) !== r.guide.after) ctx.fail('guide_changed');
        saveAiRow(ctx, me, { guide: r.guide.before });
        const saved = { ...r, guide: { ...r.guide, undone: true } };
        ctx.env.lock(() => {
          store.put('aichat', r.id, saved, `${me.role} ai`);
          store.flush();
        });
        return { reply: shown(saved) };
      },
    },
  };
};
