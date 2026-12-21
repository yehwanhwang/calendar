// 알림 탭의 AI 대화(2026-12-20 사용자: "알림 창 자체가 하나의 대화 공간이 되는 방식은 어때?").
// 아침 브리핑·미리 챙겨 준 말이 쌓이는 알림 탭 맨 아래 입력 칸에서 AI 에게 답하거나 묻는다.
// - 답한 말 가운데 앞으로도 지킬 바람("일정 나열 말고 짧게")은 AI 가 골라 내 AI 지침(aikeys.guide, PR 54)에 합쳐 담는다.
//   담았을 때만 답 아래 '내 지침에 담았어요 · 되돌리기'가 보이고, 되돌리면 담기 전 지침으로 돌아간다.
// - 대화는 사람마다 따로(상대에게 안 보임). 'aichat' 표는 동기화·내보내기 밖(aikeys 와 같다). 화면이 aiChat 으로 받아 간다.
// - 바뀌는 사실(날씨·영업 시간)을 묻는 말이면 웹 검색으로 한 번 더 찾아 답한다.
// - 일정·할 일 넣기(2026-12-21 사용자: "일정과 할 일을 상황에 맞춰서 알아서 추가해줘"): 넣어 달라거나 그날 알려 달라는 말,
//   말 속에 날짜가 정해진 새 약속·해야 할 일이 있으면 AI 가 일정(시간 있는 약속)인지 할 일(그날 처리할 일)인지 골라 바로 넣는다.
//   화면 함수 saveEvent 를 그대로 불러 같은 규칙·알림을 탄다. 답 아래 '✓ 할 일 · 3월 21일 수영 재등록 · 되돌리기'.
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
/** 한 번에 넣는 일정·할 일 수 */
const MAX_ADDS = 5;
const ADD_REPEATS = ['none', 'weekly', 'monthly', 'yearly'];

const dayText = (d) => {
  const { m, d: dd } = parts(d);
  return `${m}월 ${dd}일(${WEEKDAYS[weekday(d)]})`;
};

const AI_KIND = { ai_brief: '아침 브리핑', ai_prep: '미리 챙겨 준 말', ai_answer: '일정 대화의 물음에 한 답', ai_ann: '기념일 알림' };

const CHAT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'needSearch', 'focus', 'saveGuide', 'newGuide', 'guideNote', 'adds'],
  properties: {
    reply: { type: 'string' },
    needSearch: { type: 'boolean' },
    focus: { type: 'string' },
    saveGuide: { type: 'boolean' },
    newGuide: { type: 'string' },
    guideNote: { type: 'string' },
    adds: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'title', 'date', 'endDate', 'startTime', 'endTime', 'repeat', 'category', 'memo'],
        properties: {
          kind: { type: 'string', enum: ['event', 'todo'] },
          title: { type: 'string' },
          date: { type: 'string' },
          endDate: { type: 'string' },
          startTime: { type: 'string' },
          endTime: { type: 'string' },
          repeat: { type: 'string', enum: ADD_REPEATS },
          category: { type: 'string' },
          memo: { type: 'string' },
        },
      },
    },
  },
};

const CHAT_SYSTEM = `너는 캘린더 앱의 AI 야. 앱의 비서 탭(예전 이름 알림 탭)은 너와 이 사람이 나누는 대화 공간이야. 네가 남긴 아침 브리핑·미리 챙겨 준 말·기념일 알림이 여기에 쌓이고, 이 사람은 그 아래 입력 칸에서 너에게 답하거나 묻는다.
- reply: 방금 한 말에 대한 답. 친근한 해요체 1~3문장, 마크다운·목록·이모지 없이. 받은 일정 정보로 답할 수 있으면 날짜·시간을 정확히 짚는다. 받은 정보에 없는 것은 지어내지 않는다.
- needSearch: 날씨·기온·영업 시간·길·행사처럼 웹에서 찾아봐야 정확히 답할 수 있는 물음이면 true, 그때 focus 에 찾아볼 것 한 줄(예: '12월 21일 소백산 일출 시각과 정상 기온'). 아니면 false·빈 글. true 면 reply 는 비워도 된다.
- adds: 달력에 넣을 일정·할 일(최대 ${MAX_ADDS}개). 넣어 달라·적어 둬·그날 알려 줘·잊지 않게 해 줘 같은 말이거나, 말 속에 날짜가 정해진 새 약속·해야 할 일이 분명히 있으면 묻지 말고 알아서 넣는다. '네가 넣어 줘'처럼 앞 대화에서 말한 것을 가리키면 그것을 넣는다. 넣을 게 없으면 빈 배열.
  - kind: 정해진 때에 가거나 만나거나 하는 것(약속·예약·수업·경기·여행·병원·모임) = 'event'. 그날 처리하면 되는 일(등록·재등록·결제·신청·연락·사기·내기·챙기기) = 'todo'.
  - date: YYYY-MM-DD. 연도 없이 말한 날짜가 오늘보다 앞이면 다음 해. '다음 주 화요일'·'모레'도 날짜로 바꾼다. 언제인지 알 수 없으면 넣지 말고 reply 에서 언제인지 묻는다.
  - title: 날짜·시간을 뺀 짧은 이름(예: '수영 재등록', '치과').
  - event 일 때만: startTime·endTime 은 HH:MM(말하지 않았으면 빈 글, 시작만 있으면 endTime 빈 글), endDate 는 여러 날일 때만 YYYY-MM-DD(아니면 빈 글), repeat 은 매주·매달·매년이라 했을 때만(아니면 'none'), category 는 [카테고리] 가운데 하나의 이름(모르면 빈 글), memo 는 장소·준비물처럼 말에 나온 덧붙일 것(없으면 빈 글). todo 면 이 칸들은 빈 글·'none'.
  - 받은 일정·할 일에 이미 있는 것은 다시 넣지 않는다.
  - 넣었다면 reply 에서 무엇을 언제 어디(일정/할 일)에 넣었는지 한 문장으로 말한다(예: '3월 21일 할 일에 수영 재등록을 넣어 뒀어요'). 직접 넣으라고 하지 않는다.
- 일정·할 일 고치기·지우기, 설정 바꾸기는 네가 할 수 없다. 어디서 하는지 한 문장으로 알려 준다.
- saveGuide: 이 말이 앞으로도 계속 지켜 달라는 바람일 때만 true. 날짜가 정해진 한 번의 일('3월 21일에 재등록 알려 줘')은 지침이 아니라 adds 로 넣는다. 예) 브리핑·알림·답의 길이·말투·다룰 것·뺄 것('일정 나열 말고 챙길 것만', '내일 일정은 빼 줘', '더 짧게', '반말로'), 기억해 둘 사실('월요일은 늘 쉬어', '나는 등산을 좋아해'). 한 번 묻는 말·오늘만의 부탁·고맙다는 말·잡담은 false. 애매하면 false.
- newGuide: saveGuide 일 때 [지금 지침]에 이번 바람을 합쳐 다시 쓴 지침 전체. 원래 줄은 되도록 그대로 두고, 겹치거나 부딪치는 줄만 새 바람으로 고친다. 짧은 줄로, ${AI_GUIDE_MAX}자 안. 아니면 빈 글.
- guideNote: saveGuide 일 때 담은 내용을 20자 안팎 한 마디로(예: '브리핑은 챙길 것만 짧게'). 아니면 빈 글.
- 지침에 담았다면 reply 에서 '다음 브리핑부터 그렇게 할게요'처럼 앞으로 그렇게 하겠다고 짧게 말한다. '지침'이라는 낱말은 쓰지 않아도 된다.`;

const SEARCH_SYSTEM = `너는 캘린더 앱의 AI 야. 이 사람이 비서 탭에서 물은 말에 웹 검색으로 찾아보고 답한다.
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
    const catNames = live('categories')
      .map((r) => r.data)
      .filter((c) => c.kind !== 'todo')
      .map((c) => c.name);
    return [
      `[카테고리] ${catNames.join(', ') || '없음'} (기본: ${defaultCategory(me)?.name ?? '없음'})\n`,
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

  /** 일정을 넣을 기본 카테고리: 하나뿐이면 그것, 둘이면 내 이름 카테고리 → 함께 → 첫 카테고리 */
  function defaultCategory(me) {
    const cats = live('categories')
      .map((r) => r.data)
      .filter((c) => c.kind !== 'todo')
      .sort((x, y) => (x.sort ?? 99) - (y.sort ?? 99));
    return cats.find((c) => c.owner === me.role) ?? cats.find((c) => c.owner === 'both') ?? cats[0] ?? null;
  }

  const norm = (t) => String(t ?? '').replace(/\s+/g, '').toLowerCase();
  const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
  const hhmm = (v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);

  /**
   * AI 가 고른 일정·할 일을 넣는다. 화면 함수(saveEvent·saveCategory)를 그대로 불러 같은 검사·동기화·알림을 탄다.
   * 날짜가 이상하거나(지난 1년 ~ 앞으로 3년 밖) 같은 날 같은 이름이 이미 있으면 건너뛴다.
   * @returns 넣은 것 [{ kind, eventId, itemId?, title, date, startTime? }]
   */
  async function applyAdds(list, me, who, day) {
    const out = [];
    for (const a of (Array.isArray(list) ? list : []).slice(0, MAX_ADDS)) {
      const title = String(a?.title ?? '').trim().replace(/\s+/g, ' ').slice(0, 100);
      const date = a?.date;
      if (!title || !isDay(date) || date < addDays(day, -365) || date > addDays(day, 3 * 366)) continue;
      const cats = live('categories').map((r) => r.data);
      if (a.kind === 'todo') {
        let cat = cats.find((c) => c.kind === 'todo');
        if (!cat) {
          // 화면 addTodo 와 같은 숨은 할 일 카테고리
          cat = await ctx.fns.saveCategory({ category: { id: ctx.newKey(12), name: '할 일', color: 'gray', owner: 'both', kind: 'todo', notify: false, sort: cats.reduce((n, c) => Math.max(n, c.sort ?? 0), 0) + 1 } }, who);
        }
        const list = live('events')
          .map((r) => r.data)
          .find((e) => e.categoryId === cat.id && e.startDate === date && e.createdBy === me.userId);
        if (list?.checklist.some((c) => norm(c.text) === norm(title))) continue;
        const item = { id: ctx.newKey(12), text: title, done: false, doneBy: null };
        const saved = await ctx.fns.saveEvent(
          {
            event: list
              ? { ...list, checklist: [...list.checklist, item] }
              : { id: ctx.newKey(12), title: '할 일', categoryId: cat.id, startDate: date, endDate: date, startTime: null, endTime: null, repeat: 'none', repeatDays: [], memo: '', checklist: [item] },
          },
          who,
        );
        out.push({ kind: 'todo', eventId: saved.id, itemId: item.id, title, date });
        continue;
      }
      const same = live('events')
        .map((r) => r.data)
        .some((e) => cats.find((c) => c.id === e.categoryId)?.kind !== 'todo' && e.startDate === date && norm(e.title) === norm(title));
      if (same) continue;
      const cat = cats.find((c) => c.kind !== 'todo' && c.name === String(a.category ?? '').trim()) ?? defaultCategory(me);
      const endDate = isDay(a.endDate) && a.endDate > date && a.endDate <= addDays(date, 60) ? a.endDate : date;
      const startTime = hhmm(a.startTime);
      const endTime = startTime && hhmm(a.endTime) && (endDate > date || hhmm(a.endTime) > startTime) ? hhmm(a.endTime) : null;
      const repeat = ADD_REPEATS.includes(a.repeat) ? a.repeat : 'none';
      const saved = await ctx.fns.saveEvent(
        {
          event: {
            id: ctx.newKey(12),
            title,
            categoryId: cat?.id ?? null,
            startDate: date,
            endDate,
            startTime,
            endTime,
            repeat,
            repeatDays: repeat === 'weekly' ? [weekday(date)] : [],
            memo: String(a.memo ?? '').trim().slice(0, 1000),
            checklist: [],
            starred: false,
          },
        },
        who,
      );
      out.push({ kind: 'event', eventId: saved.id, title, date, ...(startTime ? { startTime } : {}) });
    }
    return out;
  }

  const shown = (r) => ({
    id: r.id,
    role: r.role,
    body: r.body,
    createdAt: r.createdAt,
    ...(r.guide ? { guide: { note: r.guide.note, undone: !!r.guide.undone } } : {}),
    ...(r.added ? { added: { items: r.added.items.map(({ kind, eventId, title, date, startTime }) => ({ kind, eventId, title, date, ...(startTime ? { startTime } : {}) })), undone: !!r.added.undone } } : {}),
  });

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
              `\n[비서 탭에 남은 AI 말(최근)]\n${recentAi().join('\n') || '없음'}`,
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
        // 다시 보내기로 같은 말이 또 와도 두 번 넣지 않게, 넣기 전에 한 번 더 본다
        const items = data('aichat', rid) ? [] : await applyAdds(out?.adds, me, who, day);
        const added = items.length ? { items } : null;
        ctx.env.lock(() => {
          store.put('aichat', rid, { id: rid, userId: me.userId, role: 'ai', body: reply, createdAt: ctx.nowIso(), replyTo: id, ...(guide ? { guide } : {}), ...(added ? { added } : {}) }, `${me.role} ai`);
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

      /**
       * undoAiAdd({ id }) → { reply }: 그 답에서 넣은 일정·할 일을 뺀다.
       * 일정은 지운다(휴지통으로), 할 일은 그 줄만 빼고 목록이 비면 목록째 지운다. 이미 지웠거나 없는 것은 건너뛴다.
       */
      undoAiAdd: async (p, who) => {
        const me = ctx.requireMember(who);
        const r = data('aichat', ctx.id(p.id));
        if (!r || r.userId !== me.userId || !r.added) ctx.fail('not_found');
        if (r.added.undone) return { reply: shown(r) };
        for (const a of r.added.items) {
          const e = data('events', a.eventId);
          if (!e) continue;
          if (a.kind === 'todo') {
            const rest = e.checklist.filter((c) => c.id !== a.itemId);
            if (rest.length === e.checklist.length) continue;
            if (rest.length) await ctx.fns.saveEvent({ event: { ...e, checklist: rest } }, who);
            else await ctx.fns.deleteEvent({ id: e.id }, who);
          } else await ctx.fns.deleteEvent({ id: e.id }, who);
        }
        const saved = { ...r, added: { ...r.added, undone: true } };
        ctx.env.lock(() => {
          store.put('aichat', r.id, saved, `${me.role} ai`);
          store.flush();
        });
        return { reply: shown(saved) };
      },
    },
  };
};
