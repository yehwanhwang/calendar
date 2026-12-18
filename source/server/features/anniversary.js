// 기념일 챙기기: 2주 전 일정 제안 + 당일 축하 알림(매일 아침 cron), 회차마다 '둘이 평소 하는 일'에 맞춘 일정 제안(Claude).
// 설정을 묻지 않는다: 쉬는 요일·자주 하는 일·날 세기(100일) 여부는 지난 일정에서 읽는다. 선물은 제안하지 않는다(달력이니 일정만).
// 기념일은 따로 표를 두지 않고 기념일 일정(isAnniversary)을 그대로 쓴다. 규칙은 src/lib/anniversary.ts(웹과 같이 씀).
import { dueReminders, mergeSameDayBirthdays, reminderText, upcomingAnniversaries, isDayCountTitle } from '../../src/lib/anniversary.ts';
import { ANN_KIND_LABEL } from '../../src/lib/types.ts';
import { addDays, diffDays, parts, weekday, WEEKDAYS } from '../../src/lib/dates.ts';
import { aiEnvFor, aiJson, hasAiKey, requireAiConsent } from '../ai.js';
import { commonOffDays, dayIndex, effectivePatterns, holidaysBetween, OFF_WORDS, WORK_WORDS } from '../freetime.js';
import { readProfile } from './freetime.js';
import { ACTIVITIES, activitiesOf } from '../activities.js';

export { ACTIVITIES, activitiesOf };

const KST = 9 * 3600000;
/** 같은 회차 제안을 다시 만들 수 있는 횟수(처음 것 빼고) */
const MAX_REFRESH = 3;
/** 제안 날짜를 찾는 범위: 기념일 앞뒤 며칠 */
const NEAR = 10;
const EMPTY_MESSAGE = '아직 둘이 함께한 일정이 적어서 제안을 만들지 않았어요. 일정이 쌓이면 두 분에게 맞는 걸 골라 드릴게요.';
const EMPTY_MESSAGE_SOLO = '아직 일정이 적어서 제안을 만들지 않았어요. 일정이 쌓이면 평소 하는 일에 맞는 걸 골라 드릴게요.';
/** 패턴을 읽는 기간 */
const LOOKBACK = 365;

export const kstToday = (now) => new Date(now + KST).toISOString().slice(0, 10);

/** 제안 응답 모양(구조화 출력): 일정 2~3개 */
export const IDEAS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['plans', 'message'],
  properties: {
    plans: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['date', 'title', 'why', 'steps'],
        properties: {
          date: { type: 'string' },
          title: { type: 'string' },
          why: { type: 'string' },
          steps: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    message: { type: 'string' },
  },
};

const SYSTEM = `너는 혼자 쓰거나 두 사람(연인·부부·친구·가족 등)이 함께 쓰는 캘린더 앱에서 기념일에 할 '일정'을 제안하는 도우미야. 선물·쇼핑은 제안하지 않는다.
- 이 두 사람이 지난 일정에서 실제로 자주 한 일(활동·장소 종류·요일·시간대)을 바탕으로, 평소 즐기는 일을 기념일답게 조금 특별하게 만든 일정을 2~3개 준다.
  예: 늘 산에 가는 두 사람이면 '일출 산행 + 정상에서 기념 사진 + 하산 후 온천', 늘 운동하는 두 사람이면 '둘이 처음 가 보는 코스 러닝 + 브런치'.
  평소 패턴과 동떨어진 제안(산에 다니는 두 사람에게 백화점 쇼핑 등)은 하지 않는다. 자료가 적으면 무난하고 소박하게.
- date 는 주어진 '둘 다 쉬는 날' 중에서 고른다(가까운 날 먼저). 없으면 기념일 당일. 형식 YYYY-MM-DD.
- title 은 달력에 그대로 넣을 짧은 일정 이름(20자 안). why 는 '평소 ○○을 자주 해서'처럼 이 두 사람의 패턴에 근거한 한 문장. steps 는 시간 순서로 3~5개, 각 한 줄.
- 특정 가게 이름은 지어내지 말고 종류와 분위기로 쓴다. 지난 일정에 나온 장소 이름은 써도 된다.
- message 는 기념일을 맞는 둘에게 건네는 한 문장(친근한 해요체).
- 둘이 이미 잡아 둔 일정이 있으면 새 일정을 따로 짜지 말고, 그 일정을 기념일답게 채우는 제안(그 일정 안에서 할 일, 앞뒤로 붙일 일)을 한다. date 는 그 일정 날짜로.
- 같은 회차를 다시 요청받으면 앞의 제안과 겹치지 않게 한다.`;

function season(m) {
  return m <= 2 || m === 12 ? '겨울' : m <= 5 ? '봄' : m <= 8 ? '여름' : '가을';
}
const dayText = (d) => {
  const { m, d: dd } = parts(d);
  return `${m}월 ${dd}일(${WEEKDAYS[weekday(d)]})`;
};
const slot = (t) => (!t ? '종일' : t < '12:00' ? '오전' : t < '17:00' ? '오후' : '저녁');

/**
 * 지난 1년 일정에서 두 사람의 패턴을 읽는다(AI 없이). 여러 날 일정도 한 번으로 센다.
 * → { likes: [{ what, count, who:'함께'|'각자', weekdays:['월'], slot, examples:[제목] }], togetherWeekdays: [1], lastTime: [제목], planned: [제목] }
 */
export function readPattern(events, categories, today, anniversaryDate = null) {
  const from = addDays(today, -LOOKBACK);
  const to = addDays(today, -1);
  const idx = dayIndex(events, categories, from, to);
  const acts = new Map();
  const together = [0, 0, 0, 0, 0, 0, 0];
  let togetherDays = 0;
  const counted = new Set();
  for (const [d, items] of [...idx].sort(([x], [y]) => x.localeCompare(y))) {
    const wd = weekday(d);
    let any = false;
    for (const it of items) {
      if (it.isAnniversary || it.kind || OFF_WORDS.test(it.title) || WORK_WORDS.test(it.title) || isDayCountTitle(it.title)) continue;
      const names = activitiesOf(it.title);
      if (names.length && it.owner === 'both') any = true;
      if (counted.has(it.id)) continue; // 여러 날 일정은 첫날만
      counted.add(it.id);
      for (const k of names) {
        if (!acts.has(k)) acts.set(k, { what: k, count: 0, both: 0, wd: [0, 0, 0, 0, 0, 0, 0], slots: {}, ex: new Map() });
        const a = acts.get(k);
        a.count++;
        a.wd[wd]++;
        a.slots[slot(it.startTime)] = (a.slots[slot(it.startTime)] ?? 0) + 1;
        if (it.owner === 'both') a.both++;
        const ex = it.title.replace(/[^\p{L}\p{N}\s&+]/gu, ' ').replace(/\s+/g, ' ').trim();
        if (ex && ex !== k) a.ex.set(ex, (a.ex.get(ex) ?? 0) + 1);
      }
    }
    if (any) {
      together[wd]++;
      togetherDays++;
    }
  }
  const top = (arr) => arr.map((n, i) => [i, n]).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]);
  const likes = [...acts.values()]
    .filter((a) => a.count >= 2)
    .sort((x, y) => y.both * 2 + y.count - (x.both * 2 + x.count))
    .slice(0, 12)
    .map((a) => ({
      what: a.what,
      count: a.count,
      who: a.both * 2 >= a.count ? '함께' : '각자',
      weekdays: top(a.wd).slice(0, 2).map(([i]) => WEEKDAYS[i]),
      slot: Object.entries(a.slots).sort((x, y) => y[1] - x[1])[0][0],
      examples: [...a.ex].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([t]) => t),
    }));
  const togetherWeekdays = togetherDays >= 6 ? top(together).filter(([, n]) => n >= togetherDays * 0.25).map(([i]) => i) : [];
  // 지난해 같은 기념일 즈음(앞뒤 3일)에 한 일
  // 활동으로 읽히는 함께 일정(출근·생활 일정 빼고) 제목
  const activityTitles = (from2, to2, { bothOnly = false } = {}) =>
    [...new Set([...dayIndex(events, categories, from2, to2).values()].flat()
      .filter((it) => !it.isAnniversary && !it.kind && !WORK_WORDS.test(it.title) && (!bothOnly || it.owner === 'both'))
      .filter((it) => ACTIVITIES.some(([, re]) => re.test(it.title)))
      .map((it) => it.title))].slice(0, 5);
  let lastTime = [];
  let planned = [];
  if (anniversaryDate) {
    const ly = `${Number(anniversaryDate.slice(0, 4)) - 1}${anniversaryDate.slice(4)}`;
    lastTime = activityTitles(addDays(ly, -3), addDays(ly, 3));
    // 이번 기념일 즈음 둘이 이미 잡아 둔 일정(있으면 새로 짜지 말고 거기에 맞춘다)
    planned = activityTitles(addDays(anniversaryDate, -3), addDays(anniversaryDate, 3), { bothOnly: true });
  }
  return { likes, togetherWeekdays, lastTime, planned };
}

/**
 * 두 사람의 쉬는 요일(설정 없이): '둘의 쉬는 날' 기능의 effectivePatterns(고친 값 > AI 프로필 > 일정 짐작).
 * 그래도 모르는 사람은 둘이 함께 일정을 자주 잡은 요일로 본다.
 */
export function inferPatterns(members, events, categories, today, pattern, profile = null) {
  const bySeat = {};
  for (const m of members) {
    const seat = m.role === 'husband' ? 'a' : m.role === 'wife' ? 'b' : m.role;
    if (seat === 'a' || seat === 'b') bySeat[seat] = m;
  }
  const out = effectivePatterns({ members: bySeat, events, categories, today, profile });
  const fallback = pattern.togetherWeekdays.length ? { weekdays: pattern.togetherWeekdays, holidays: false, source: 'together' } : null;
  const a = out.a ?? fallback;
  const b = out.b ?? fallback;
  // 한 사람만 알면, 모르는 사람은 출근·근무 일정이 없는 날을 쉬는 날로 본다
  const anyDay = { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: true, source: 'unknown' };
  if (a && !b) return { a, b: anyDay };
  if (b && !a) return { a: anyDay, b };
  return { a, b };
}

/** 지난 일정 횟수와 '둘의 쉬는 날'의 활동 프로필을 합친 근거(많은 순, 같은 활동은 한 번) */
export function mergeLikes(pattern, profile) {
  const out = [...pattern.likes];
  const has = (w) => out.some((l) => l.what.includes(w) || w.includes(l.what));
  for (const l of profile?.likes ?? []) {
    if (!l?.what || has(l.what)) continue;
    out.push({ what: l.where ? `${l.where} ${l.what}` : l.what, count: l.count ?? 0, who: '함께', weekdays: [], slot: '' });
  }
  return out.slice(0, 12);
}

/** 기념일 앞뒤로 둘 다 쉬는 날(가까운 순, 최대 4개). 둘이 이미 함께 일정을 잡은 날은 뺀다. */
/** { a: 이름, b: 이름 } (옛 역할 husband/wife 도) */
const seatNames = (members) => Object.fromEntries(members.map((m) => [m.role === 'husband' ? 'a' : m.role === 'wife' ? 'b' : m.role, m.name]));

export function nearOffDays(patterns, date, { events = [], categories = [], names } = {}) {
  if (!patterns.a || !patterns.b) return [];
  const from = addDays(date, -NEAR);
  const to = addDays(date, NEAR);
  const r = commonOffDays(patterns, from, to, { events, categories, holidays: holidaysBetween(from, to), names });
  return r.days
    .filter((d) => d.free !== 'planned')
    .map((d) => d.date)
    .sort((x, y) => Math.abs(diffDays(x, date)) - Math.abs(diffDays(y, date)) || x.localeCompare(y))
    .slice(0, 4);
}

/** Claude 에 보낼 글. 사람 이름·메모는 넣지 않는다(일정 제목은 패턴을 읽으려고 보낸다). */
const likeLine = (l) => {
  const when = [l.weekdays.length ? `주로 ${l.weekdays.join('·')}요일` : '', l.slot].filter(Boolean).join(' ');
  const ex = l.examples?.length ? ` (예: ${l.examples.join(', ')})` : '';
  return `- ${l.what}: ${l.count ? `${l.count}번` : '자주'}, ${l.who}${when ? `, ${when}` : ''}${ex}`;
};

export function ideasPrompt({ item, viewerIsFor, offDays, region, pattern, avoid, names = [], solo = false }) {
  // 한국 이름 세 글자면 성을 뺀 이름도 지운다(제목엔 '예환이네'처럼 이름만 쓰는 일이 많다)
  const ns = [...new Set(names.filter((n) => n && n.length >= 2).flatMap((n) => (/^[가-힣]{3}$/.test(n) ? [n, n.slice(1)] : [n])))];
  const scrub = (t) => ns.reduce((acc, n) => acc.split(n).join(''), t).replace(/\s+/g, ' ').trim();
  const kind = ANN_KIND_LABEL[item.kind];
  const what = item.days ? `${kind} ${item.days}일` : item.kind === 'birthday' ? '생일' : item.years > 0 ? `${kind} ${item.years}주년` : kind;
  const whom = solo
    ? item.kind === 'birthday' ? (viewerIsFor === true ? '내 생일' : '내가 챙기는 사람의 생일') : '내가 챙기는 기념일'
    : item.together ? '두 사람 생일이 같은 날이라 둘의 생일' : item.kind === 'birthday' ? (viewerIsFor === true ? '내 생일' : '상대방의 생일') : '둘의 기념일';
  const lines = [
    `기념일: ${what} (${whom})`,
    `날짜: ${dayText(item.date)}, ${season(parts(item.date).m)}, 오늘부터 ${item.dday}일 뒤`,
    ...(solo ? ['이 캘린더는 한 사람이 혼자 써요. 아래의 "둘"·"둘 다 쉬는 날"은 이 한 사람(쉬는 날)으로 읽고, 혼자 하거나 가족·친구와 하기 좋은 일정으로 제안해. message 도 한 사람에게 건네.'] : []),
    `둘 다 쉬는 날(가까운 순): ${offDays.length ? offDays.map(dayText).join(', ') : '알 수 없음'}`,
    `사는 곳: ${region || '알 수 없음'}`,
    '지난 1년 자주 한 일(많은 순):',
    ...(pattern.likes.length ? pattern.likes.map((l) => scrub(likeLine({ ...l, examples: (l.examples ?? []).filter((e) => !ns.some((n) => e.includes(n))) }))) : ['- 기록이 거의 없어요']),
  ];
  if (pattern.ideas?.length) lines.push(`둘에게 어울린다고 본 것: ${pattern.ideas.map(scrub).join(', ')}`);
  if (pattern.lastTime.length) lines.push(`지난해 이 기념일 즈음 일정: ${pattern.lastTime.map(scrub).join(', ')}`);
  if (pattern.planned?.length) lines.push(`이번 기념일 즈음 둘이 이미 잡아 둔 일정: ${pattern.planned.map(scrub).join(', ')}`);
  if (avoid.length) lines.push(`이미 보여 준 제안(겹치지 않게): ${avoid.join(', ')}`);
  return lines.join('\n');
}

export default (ctx) => {
  const { store, live, data, fail } = ctx;
  const today = () => kstToday(ctx.env.now());
  const allEvents = () => live('events').map((r) => r.data);
  const categories = () => live('categories').map((r) => r.data);

  /** 화면이 고른 회차가 정말 다가오는 회차인지 확인한다 */
  function findItem(eventId, date) {
    const e = data('events', ctx.id(eventId));
    if (!e || !e.isAnniversary) fail('not_found');
    const d = ctx.date(date, 'date');
    const list = upcomingAnniversaries(allEvents(), today(), 400);
    const raw = list.find((x) => x.event.id === e.id && x.date === d);
    if (!raw) fail('bad_input:date');
    // 같은 날 생일 둘은 한 회차로 보고 제안도 하나를 같이 본다
    return mergeSameDayBirthdays(list).find((x) => x.date === d && (x.event.id === e.id || (x.together && raw.kind === 'birthday'))) ?? raw;
  }

  const cacheId = (item) => item.key.replace(':', '_');
  const view = (item, c) => ({
    key: item.key,
    label: item.label,
    date: item.date,
    offDays: c.offDays,
    basis: c.basis ?? [],
    ideas: c.ideas,
    refreshLeft: Math.max(0, MAX_REFRESH - c.refreshes),
    createdAt: c.createdAt,
  });

  /** Claude 로 일정 제안을 만들어 annideas 표에 둔다. viewer 는 생일 주인인지 가르는 데만 쓴다 */
  async function makeIdeas(item, viewer, prev) {
    const members = live('members').map((r) => r.data);
    const evs = allEvents();
    const cats = categories();
    const t = today();
    const profile = readProfile(ctx);
    const read = readPattern(evs, cats, t, item.date);
    const pattern = { ...read, likes: mergeLikes(read, profile), ideas: (profile?.ideas ?? []).slice(0, 3) };
    const offDays = nearOffDays(inferPatterns(members, evs, cats, t, read, profile), item.date, { events: evs, categories: cats, names: seatNames(members) });
    // 둘의 기록이 없으면 흔한 제안을 지어내지 않는다
    if (!pattern.likes.length) return { id: cacheId(item), offDays, basis: [], ideas: { plans: [], message: members.length < 2 ? EMPTY_MESSAGE_SOLO : EMPTY_MESSAGE }, refreshes: prev?.refreshes ?? 0, createdAt: ctx.nowIso(), empty: true };
    const region = members.map((m) => m.prefs?.dateRegion).find((v) => v) ?? '';
    const prompt = ideasPrompt({
      item,
      names: members.map((m) => m.name),
      // 혼자 쓰는 캘린더면 생일 주인이 나인지 아닌지만 가른다
      viewerIsFor: members.length < 2 ? item.event.annFor === members[0]?.userId : item.event.annFor && viewer ? item.event.annFor === viewer.userId : null,
      solo: members.length < 2,
      offDays,
      region,
      pattern,
      avoid: prev ? prev.ideas.plans.map((x) => x.title) : [],
    });
    const raw = await aiJson(aiEnvFor(ctx, viewer), { kind: 'anniversary.ideas', system: SYSTEM, content: [{ type: 'text', text: prompt }], schema: IDEAS_SCHEMA, effort: 'low', maxTokens: 6000 });
    const ideas = {
      plans: raw.plans.slice(0, 3).map((x) => ({ date: x.date, title: x.title.slice(0, 60), why: x.why, steps: x.steps.slice(0, 6) })),
      message: raw.message,
    };
    const basis = pattern.likes.slice(0, 4).map((l) => `${l.what} ${l.count}번`);
    const saved = { id: cacheId(item), eventId: item.event.id, date: item.date, offDays, basis, ideas, refreshes: prev ? prev.refreshes + 1 : 0, createdAt: ctx.nowIso() };
    ctx.env.lock(() => {
      store.put('annideas', saved.id, saved, `${item.date} ${item.label}`);
      store.flush();
    });
    return saved;
  }

  return {
    fns: {
      /**
       * 기념일 한 회차의 일정 제안. 회차마다 한 번 만들어 두고 둘이 같이 본다.
       * p = { eventId, date, refresh? } → { key, label, date, offDays, basis, ideas:{plans, message}, refreshLeft, createdAt }
       */
      anniversaryIdeas: async (p, who) => {
        const me = ctx.requireMember(who);
        const item = findItem(p.eventId, p.date);
        const cached = data('annideas', cacheId(item));
        // 예전 모양(선물·장소)으로 저장된 것은 새로 만든다
        const usable = cached?.ideas?.plans ? cached : null;
        if (usable && !p.refresh) return view(item, usable);
        requireAiConsent(me);
        if (usable && usable.refreshes >= MAX_REFRESH) fail('ai_limit');
        return view(item, await makeIdeas(item, me, usable));
      },
    },

    internal: {
      /**
       * 매일 아침(한국 9시) cron: 2주 전에는 '다가와요 + 이런 일정은 어때요?', 당일에는 축하만. 두 사람 모두에게.
       * 같은 회차·같은 D-n 은 한 번만 보낸다(annsent 표).
       */
      annReminders: async (args = {}) => {
        const day = args.today ?? today();
        const members = live('members').map((r) => r.data);
        if (!members.length) return { queued: 0, sent: 0 };
        const solo = members.length < 2;
        const due = [];
        for (const a of dueReminders(allEvents(), day)) {
          for (const m of members) {
            const sid = `${m.userId}_${cacheId(a)}_${a.dday}`;
            if (!data('annsent', sid)) due.push({ m, a, sid });
          }
        }
        // 2주 전 알림에 일정 제안 하나를 붙인다: AI 에 동의한 사람이 있으면 회차마다 한 번 만든다
        const consented = members.find((m) => m.prefs?.aiConsent);
        const planOf = new Map();
        for (const { a } of due) {
          if (a.dday === 0 || planOf.has(a.key)) continue;
          let c = data('annideas', cacheId(a));
          if (!c?.ideas?.plans && consented && hasAiKey(ctx)) {
            try {
              c = await makeIdeas(a, null, null);
            } catch (e) {
              ctx.env.log(`기념일 제안 미리 만들기 실패 ${e && (e.code || e.message)}`);
            }
          }
          planOf.set(a.key, c?.ideas?.plans?.[0] ?? null);
        }
        let queued = 0;
        const logged = new Set();
        ctx.env.lock(() => {
          for (const { m, a, sid } of due) {
            if (data('annsent', sid)) continue;
            store.put('annsent', sid, { id: sid, at: ctx.nowIso() }, a.label);
            const { title, body } = reminderText(a, planOf.get(a.key), solo, a.event.annFor === m.userId);
            // 알림 탭에도 한 번 남긴다(두 사람에게 같은 기록)
            if (!logged.has(a.key)) {
              logged.add(a.key);
              ctx.logAi({ kind: 'ai_ann', eventId: a.event.id, title, detail: body, eventDate: a.date });
            }
            ctx.pushTo(m, { title, body, url: `./#/anniversary?e=${a.event.id}&d=${a.date}`, tag: `ann-${a.key}` }, 'suggest');
            queued++;
          }
          for (const r of live('annsent')) if (Date.parse(r.data.at) < ctx.env.now() - 60 * 86400000) store.remove('annsent', r.id);
          store.flush();
        });
        const sent = await ctx.sendPushes();
        return { queued, sent };
      },
    },
  };
};
