// 기념일 챙기기: 미리 알림(매일 아침 cron) + 선물·장소 아이디어(Claude) + 근처 둘 다 쉬는 날.
// 기념일은 따로 표를 두지 않고 기념일 일정(isAnniversary)을 그대로 쓴다. 규칙은 src/lib/anniversary.ts(웹과 같이 씀).
import { DEFAULT_REMIND, REMIND_CHOICES, dueReminders, reminderText, upcomingAnniversaries } from '../../src/lib/anniversary.ts';
import { ANN_KIND_LABEL } from '../../src/lib/types.ts';
import { addDays, diffDays, parts, weekday, WEEKDAYS } from '../../src/lib/dates.ts';
import { aiEnvFor, aiJson, requireAiConsent } from '../ai.js';

const KST = 9 * 3600000;
/** 같은 회차 아이디어를 다시 만들 수 있는 횟수(처음 것 빼고) */
const MAX_REFRESH = 3;
/** 아이디어용 쉬는 날을 찾는 범위: 기념일 앞뒤 며칠 */
const NEAR = 10;
const BUDGETS = ['', '5만원 이하', '5~10만원', '10~30만원', '30만원 이상'];

export const kstToday = (now) => new Date(now + KST).toISOString().slice(0, 10);

/** 아이디어 응답 모양(구조화 출력) */
export const IDEAS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['gifts', 'places', 'plan', 'message'],
  properties: {
    gifts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'price', 'why'],
        properties: { name: { type: 'string' }, price: { type: 'string' }, why: { type: 'string' } },
      },
    },
    places: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'kind', 'why'],
        properties: { name: { type: 'string' }, kind: { type: 'string' }, why: { type: 'string' } },
      },
    },
    plan: {
      type: 'object',
      additionalProperties: false,
      required: ['date', 'title', 'steps'],
      properties: { date: { type: 'string' }, title: { type: 'string' }, steps: { type: 'array', items: { type: 'string' } } },
    },
    message: { type: 'string' },
  },
};

const SYSTEM = `너는 한국 커플의 기념일을 챙겨 주는 도우미야. 커플 캘린더 앱 안에서 기념일 카드에 보여 줄 아이디어를 만든다.
- 선물 3개, 장소 3개, 하루 계획 1개, 짧은 한마디를 준다. 모두 친근한 해요체 한국어.
- 선물: 예산에 맞는 구체적인 물건이나 경험. price 는 '3만원대'처럼 대략. why 는 한 문장.
- 장소: 동네가 주어지면 그 근처에서 실제로 찾기 쉬운 종류(예: '한강 근처 루프톱 바')로. 특정 가게 이름은 지어내지 말고 종류와 분위기로 쓴다. kind 는 '식당'·'카페'·'산책'·'전시'·'공방' 같은 한 단어.
- plan.date 는 주어진 '둘 다 쉬는 날' 중 하나(없으면 기념일 당일). 평일 휴무라면 평일에만 좋은 점(한산함, 평일 할인)을 살린다. steps 는 시간 순서로 4~5개, 각 한 줄.
- 계절과 요일을 반영한다. 생일이면 생일인 사람을 위한 선물, 둘의 기념일이면 서로 주고받거나 함께 즐길 것.
- 같은 회차를 다시 요청받으면 앞의 아이디어와 겹치지 않게 한다.`;

function season(m) {
  return m <= 2 || m === 12 ? '겨울' : m <= 5 ? '봄' : m <= 8 ? '여름' : '가을';
}
const dayText = (d) => {
  const { m, d: dd } = parts(d);
  return `${m}월 ${dd}일(${WEEKDAYS[weekday(d)]})`;
};

/**
 * 기념일 앞뒤로 둘 다 쉬는 날. 휴무 패턴은 '둘의 쉬는 날' 기능(prefs.offPattern)을 읽는다.
 * freetime 은 그 기능의 commonOffDays 가 있으면 그걸 쓴다.
 */
export function nearOffDays(members, date, freetime) {
  const from = addDays(date, -NEAR);
  const to = addDays(date, NEAR);
  let days = [];
  if (freetime?.commonOffDays && members.length === 2) {
    days = freetime.commonOffDays({ a: members[0].prefs?.offPattern, b: members[1].prefs?.offPattern }, from, to, {}).map((x) => x.date);
  } else {
    const sets = members.map((m) => m.prefs?.offPattern?.weekdays).filter(Array.isArray);
    if (sets.length === members.length && sets.length > 0) {
      for (let d = from; d <= to; d = addDays(d, 1)) if (sets.every((s) => s.includes(weekday(d)))) days.push(d);
    }
  }
  return days.sort((a, b) => Math.abs(diffDays(a, date)) - Math.abs(diffDays(b, date)) || a.localeCompare(b)).slice(0, 4);
}

/** Claude 에 보낼 글. 이름·메모 같은 개인정보는 넣지 않는다. */
export function ideasPrompt({ item, viewerIsFor, offDays, area, budget, avoid }) {
  const kind = ANN_KIND_LABEL[item.kind];
  const what = item.days ? `${kind} ${item.days}일` : item.kind === 'birthday' ? '생일' : item.years > 0 ? `${kind} ${item.years}주년` : kind;
  const whom = item.kind === 'birthday' ? (viewerIsFor === true ? '내 생일(상대가 나에게 줄 선물이 아니라, 둘이 함께 즐길 것 위주)' : '연인의 생일(내가 연인에게 줄 선물)') : '둘의 기념일';
  const lines = [
    `기념일: ${what}`,
    `누구를 위한: ${whom}`,
    `날짜: ${dayText(item.date)}, ${season(parts(item.date).m)}, 오늘부터 ${item.dday}일 뒤`,
    `둘 다 쉬는 날(가까운 순): ${offDays.length ? offDays.map(dayText).join(', ') : '알 수 없음'}`,
    `자주 가는 동네: ${area || '알 수 없음(서울 기준으로 무난하게)'}`,
    `선물 예산: ${budget || '정하지 않음'}`,
  ];
  if (avoid.length) lines.push(`이미 보여 준 것(겹치지 않게): ${avoid.join(', ')}`);
  return lines.join('\n');
}

export default (ctx) => {
  const { store, live, data, fail, text } = ctx;
  const today = () => kstToday(ctx.env.now());
  const events = () => live('events').map((r) => r.data).filter((e) => e.isAnniversary);
  const remindOf = (m) => (Array.isArray(m.prefs?.annRemind) ? m.prefs.annRemind : DEFAULT_REMIND);

  /** 화면이 고른 회차가 정말 다가오는 회차인지 확인한다 */
  function findItem(eventId, date) {
    const e = data('events', ctx.id(eventId));
    if (!e || !e.isAnniversary) fail('not_found');
    const d = ctx.date(date, 'date');
    const item = upcomingAnniversaries([e], today(), 400).find((x) => x.date === d);
    if (!item) fail('bad_input:date');
    return item;
  }

  const cacheId = (item) => item.key.replace(':', '_');
  const view = (item, c) => ({ key: item.key, label: item.label, date: item.date, offDays: c.offDays, ideas: c.ideas, refreshLeft: Math.max(0, MAX_REFRESH - c.refreshes), createdAt: c.createdAt });

  /** Claude 로 아이디어를 만들어 annideas 표에 둔다. viewer 는 생일 주인인지 가르는 데만 쓴다 */
  async function makeIdeas(item, viewer, prev) {
    const members = live('members').map((r) => r.data);
    const offDays = nearOffDays(members, item.date, ctx.freetime);
    const pick = (k) => members.map((m) => m.prefs?.[k]).find((v) => v) ?? '';
    const prompt = ideasPrompt({
      item,
      viewerIsFor: item.event.annFor && viewer ? item.event.annFor === viewer.userId : null,
      offDays,
      area: pick('area'),
      budget: pick('giftBudget'),
      avoid: prev ? [...prev.ideas.gifts.map((g) => g.name), ...prev.ideas.places.map((x) => x.name)] : [],
    });
    const ideas = await aiJson(aiEnvFor(ctx), { kind: 'anniversary.ideas', system: SYSTEM, content: [{ type: 'text', text: prompt }], schema: IDEAS_SCHEMA, effort: 'low', maxTokens: 6000 });
    const clean = {
      gifts: ideas.gifts.slice(0, 3),
      places: ideas.places.slice(0, 3),
      plan: { ...ideas.plan, steps: ideas.plan.steps.slice(0, 6) },
      message: ideas.message,
    };
    const saved = { id: cacheId(item), eventId: item.event.id, date: item.date, offDays, ideas: clean, refreshes: prev ? prev.refreshes + 1 : 0, createdAt: ctx.nowIso() };
    ctx.env.lock(() => {
      store.put('annideas', saved.id, saved, `${item.date} ${item.label}`);
      store.flush();
    });
    return saved;
  }

  return {
    fns: {
      /** 기념일 설정: 미리 알림 날짜, 동네, 선물 예산 (내 것) */
      saveAnnPrefs: (p, who) =>
        ctx.write(who, (me) => {
          const prefs = { ...(me.prefs ?? {}) };
          if (p.annRemind !== undefined) {
            if (!Array.isArray(p.annRemind) || p.annRemind.some((x) => !REMIND_CHOICES.includes(x))) fail('bad_input:annRemind');
            prefs.annRemind = [...new Set(p.annRemind)].sort((a, b) => b - a);
          }
          if (p.area !== undefined) prefs.area = text(p.area ?? '', 40, 'area');
          if (p.giftBudget !== undefined) {
            if (!BUDGETS.includes(p.giftBudget)) fail('bad_input:giftBudget');
            prefs.giftBudget = p.giftBudget;
          }
          const saved = { ...me, prefs };
          store.put('members', me.userId, saved, `${me.role} ${me.name}`);
          return saved;
        }),

      /**
       * 기념일 한 회차의 아이디어. 회차마다 한 번 만들어 두고 둘이 같이 본다.
       * p = { eventId, date, refresh? } → { key, label, date, offDays, ideas, refreshLeft, createdAt }
       */
      anniversaryIdeas: async (p, who) => {
        const me = ctx.requireMember(who);
        const item = findItem(p.eventId, p.date);
        const cached = data('annideas', cacheId(item));
        if (cached && !p.refresh) return view(item, cached);
        requireAiConsent(me);
        if (cached && cached.refreshes >= MAX_REFRESH) fail('ai_limit');
        return view(item, await makeIdeas(item, me, cached));
      },
    },

    internal: {
      /**
       * 매일 아침(한국 9시) cron: 오늘 알릴 기념일을 두 사람에게 보낸다. 각자 정한 날짜(annRemind)를 따른다.
       * 같은 회차·같은 D-n 은 한 번만 보낸다(annsent 표).
       */
      annReminders: async (args = {}) => {
        const day = args.today ?? today();
        const members = live('members').map((r) => r.data);
        if (members.length < 2) return { sent: 0 };
        const evs = events();
        const due = [];
        for (const m of members) {
          for (const a of dueReminders(evs, day, remindOf(m))) {
            const sid = `${m.userId}_${cacheId(a)}_${a.dday}`;
            if (!data('annsent', sid)) due.push({ m, a, sid });
          }
        }
        // 알림에 선물 아이디어 하나를 붙인다: 아직 없으면 AI 에 동의한 사람이 있을 때 한 번 만든다(회차마다 한 번)
        const consented = members.find((m) => m.prefs?.aiConsent);
        const ideasOf = new Map();
        for (const { a } of due) {
          if (ideasOf.has(a.key)) continue;
          let c = data('annideas', cacheId(a));
          if (!c && consented && ctx.env.prop('ANTHROPIC_API_KEY')) {
            try {
              c = await makeIdeas(a, null, null);
            } catch (e) {
              ctx.env.log(`기념일 아이디어 미리 만들기 실패 ${e && (e.code || e.message)}`);
            }
          }
          ideasOf.set(a.key, c ?? null);
        }
        let queued = 0;
        ctx.env.lock(() => {
          for (const { m, a, sid } of due) {
            if (data('annsent', sid)) continue;
            store.put('annsent', sid, { id: sid, at: ctx.nowIso() }, a.label);
            const { title, body } = reminderText(a, ideasOf.get(a.key)?.ideas);
            // queuePush 는 '상대에게' 보낸다: m 에게 보내려면 m 의 짝을 보낸 사람으로 넘긴다
            ctx.queuePush(ctx.partnerOf(m), { title, body, url: `./#/anniversary?e=${a.event.id}&d=${a.date}`, tag: `ann-${a.key}` });
            queued++;
          }
          // 오래된 보낸 기록은 지운다(60일)
          for (const r of live('annsent')) if (Date.parse(r.data.at) < ctx.env.now() - 60 * 86400000) store.remove('annsent', r.id);
          store.flush();
        });
        const sent = await ctx.sendPushes();
        return { queued, sent };
      },
    },
  };
};
