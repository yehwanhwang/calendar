// 미리 챙겨요: 일정 대화방의 AI. 이름 없이 로봇 프사를 단 대화 참여자로 보인다.
// - 매일 아침(한국 9시) 앞으로 열흘 일정을 읽고, 미리 알려 줄 게 있는 일정만 골라 알맞은 날 그 일정 대화에 한 마디 남긴다
//   (예: 산 아래는 맑아도 정상은 영하·눈이 남아 있으면 아이젠). 정해진 규칙 없이 AI 가 일정 값과 지난 기록을 읽고 판단한다.
// - 대화에 올라온 말을 읽고(부르지 않아도), 찾아봐서 도울 수 있는 물음일 때만 로봇 참여자로 대화에 답하고 두 사람에게 알린다
//   (찾아보는 동안 '…' 말). 도울 게 없으면 아무것도 남기지 않는다.
// - 말에 준비물이 있으면 '준비물에 넣기' 한 번으로 그 일정 준비물에 들어간다(addPrepItems).
// AI 말은 comments 표에 authorId 없이 authorName BOT_NAME, bot: true 로 저장한다(옛 앱에서는 그 이름의 말로 보인다).
import { addDays, diffDays, parts, weekday, WEEKDAYS } from '../../src/lib/dates.ts';
import { expandAll } from '../../src/lib/recurrence.ts';
import { BOT_NAME, BOT_NAME_MAX, botProfile, botPushTitle, worthReading } from '../../src/lib/bot.ts';
import { hideNames, showNames } from '../aiNames.js';
import { aiEnvFor, aiJson, aiText, hasAiKey } from '../ai.js';

export { BOT_NAME, worthReading };
/** 앞으로 며칠 일정까지 볼지 */
const WINDOW = 10;
/** 하트를 켠 기다리는 일정(여행 등)은 예약·준비할 시간이 있게 더 멀리 본다 */
const WINDOW_STARRED = 21;
/** 지난 기록(메모·대화가 있는 일정)을 얼마나 거슬러 볼지 */
const LOOKBACK = 730;
/** 하루에 새로 남기는 미리 챙겨요 수(커플당) */
const MAX_PER_DAY = 3;
/** 한 번 답할 때 웹 검색 최대 횟수 */
const SEARCHES = 5;
/** 하루에 대화 말을 읽어 판단하는 수(커플당). 아침 미리 챙겨요 몫을 남겨 둔다 */
const MAX_READS = 25;
const KST = 9 * 3600000;
const SOFT = new Set(['ai_not_configured', 'ai_limit', 'ai_busy', 'ai_refused', 'ai_failed', 'ai_consent_required']);

export const kstToday = (now) => new Date(now + KST).toISOString().slice(0, 10);
const dayText = (d) => {
  const { m, d: dd } = parts(d);
  return `${m}월 ${dd}일(${WEEKDAYS[weekday(d)]})`;
};

/** 일정이 바뀌었는지 보는 값(바뀌면 다시 판단한다) */
const sigOf = (e, date) => [e.title, date, e.startTime, e.endTime, e.categoryId, e.memo, ...(e.place ? [e.place] : [])].join('|');

/** 답 끝의 '준비물: a, b' 줄을 떼어 낸다 → { text, items } */
export function splitItems(answer) {
  const lines = String(answer ?? '').trim().split('\n');
  let items = [];
  const last = lines.length ? lines[lines.length - 1].trim() : '';
  const m = last.match(/^준비물\s*[:：]\s*(.*)$/);
  if (m) {
    lines.pop();
    items = m[1]
      .split(/[,，·]/)
      .map((x) => x.trim().replace(/^[-•]\s*/, ''))
      .filter((x) => x && x !== '없음' && x.length <= 40)
      .slice(0, 8);
  }
  return { text: lines.join('\n').trim(), items: [...new Set(items)] };
}

const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['checks'],
  properties: {
    checks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'worth', 'notifyOn', 'focus', 'lesson'],
        properties: {
          key: { type: 'string' },
          worth: { type: 'boolean' },
          notifyOn: { type: 'string' },
          focus: { type: 'string' },
          lesson: { type: 'string' },
        },
      },
    },
  },
};

const PLAN_SYSTEM = `너는 혼자 쓰거나 두 사람(연인·부부·친구·가족 등)이 함께 쓰는 캘린더의 AI 야. 다가오는 일정을 보고, 미리 알려 주면 실제로 도움이 될 일정만 고른다.
- 도움이 되는 경우: 날씨·기온·높이(산 정상은 아래보다 춥다)·눈·비·바람·해 지는 시각에 따라 준비가 달라지는 야외 활동(등산·캠핑·자전거·수영·철인3종·여행), 미리 사거나 예약해야 하는 것, 지난 비슷한 일정에서 둘이 남긴 아쉬움·교훈이 있는 일정.
- 매일 하는 일·출근·실내 일상·이미 준비가 다 된 일정은 고르지 않는다(worth=false). 애매하면 고르지 않는다. 알림이 많으면 귀찮다.
- notifyOn 은 알려 줄 날(YYYY-MM-DD, 오늘~일정 시작일). 날씨는 예보가 맞아지는 1~2일 전, 사거나 빌릴 물건이 있으면 사러 갈 시간이 있게 3~5일 전, 미리 예약해야 하는 것(하트를 켠 여행 등)은 1~2주 전. 일정이 코앞이면 오늘.
- focus 는 그날 찾아볼 것(예: '중미산 정상 기온·최근 적설, 아이젠 필요 여부'). lesson 은 지난 기록에서 이 일정과 이어지는 말이 있으면 그대로 짧게(없으면 빈 글).
- 받은 모든 key 에 대해 하나씩 답한다.`;

const SAY_SYSTEM = `너는 혼자 쓰거나 두 사람이 함께 쓰는 캘린더의 일정 대화방을 함께 보는 AI 야. 다가오는 일정에 대해 미리 챙길 것을 알려 준다.
- 웹 검색으로 그 장소·그 날의 실제 상황을 찾아본다: 일기 예보(산이면 정상 높이 기온과 바람, 체감 온도), 최근 눈·비·결빙, 최근 다녀온 사람들의 후기, 해 지는 시각, 휴무·예약 같은 것.
- 일반론(물 챙기세요, 안전 산행) 말고 이 일정에만 해당하는 구체적인 사실과 숫자로 말한다. 찾은 사실이 불확실하면 그렇다고 짧게 말한다.
- 지난 기록에 이어지는 교훈이 있으면 한 문장으로 짚어 준다.
- 단체 대화방에 한 사람이 남기는 말처럼 짧게: 친근한 해요체 2~3문장, 이모지·목록·마크다운 없이. 이름 대신 '두 분'.
- 일정에 장소가 없어 어디인지 모르면 날씨를 짐작하지 말고, 장소와 상관없이 챙길 것(예약·준비물)만 말하거나 SKIP.
- 사야 하거나 챙길 물건이 있으면 마지막 줄에 '준비물: 물건1, 물건2' (짧은 낱말, 5개까지). 이미 준비물에 있는 것은 빼고, 없으면 그 줄을 쓰지 않는다.
- 찾아보니 특별히 챙길 게 없으면 한 낱말 SKIP 만 쓴다.`;

const NOTE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['help', 'focus'],
  properties: { help: { type: 'boolean' }, focus: { type: 'string' } },
};

const JUDGE_SYSTEM = `너는 혼자 쓰거나 두 사람이 함께 쓰는 캘린더의 일정 대화방에 함께 있는 AI 참여자야. 둘의 대화를 방해하지 않고, 방금 올라온 말에 네가 찾아봐서 실제로 도움이 될 때만 끼어든다.
- help=true: 웹에서 찾거나 일정 정보로 확인할 수 있는 사실을 묻거나 궁금해하는 말. 예) 날씨·기온·눈비·바람, 해 지는 시각, 길·거리·걸리는 시간·주차, 영업·휴무·예약·입장료, 준비물·복장, 지난 기록에 남은 정보. 물음표가 없어도 '~려나', '~할까' 처럼 궁금해하면 해당한다.
- help=false: 짝에게 하는 말·약속 정하기·마음 묻기('몇 시에 볼까?', '뭐 먹지?', '좋아?'), 인사·감탄·대답, 두 사람만 아는 것, 이미 대화에 답이 나온 것. 애매하면 false. 괜히 끼어들면 둘의 대화를 방해한다.
- focus: help=true 일 때 찾아볼 것 한 줄(예: '12월 21일 중미산 일몰 시각'). 아니면 빈 글.`;

const NOTE_SYSTEM = `너는 혼자 쓰거나 두 사람이 함께 쓰는 캘린더의 일정 대화방에 함께 있는 AI 참여자야. 방금 올라온 물음에 단체 대화방의 친구처럼 답한다. 답은 대화 말로 올라가고 두 사람에게 알림이 간다.
- 날씨·장소·길·영업 시간처럼 바뀌는 것은 웹 검색으로 확인하고 구체적인 사실과 숫자로 답한다.
- 짧게: 첫 문장에 답, 필요하면 한 문장 더(모두 2~3문장). 친근한 해요체, 마크다운·목록·이모지 없이, 이름 대신 '두 분'.
- 준비물에 넣을 만한 물건을 권하면 마지막 줄에 '준비물: 물건1, 물건2' (5개까지, 이미 준비물에 있는 것은 빼고). 없으면 그 줄을 쓰지 않는다.
- 찾아봐도 확실한 답이 없거나 도움이 안 되면 한 낱말 SKIP 만 쓴다. 선물·쇼핑 추천은 하지 않는다.`;

const BRIEF_SYSTEM = `너는 혼자 쓰거나 두 사람이 함께 쓰는 캘린더의 AI 야. 매일 아침 오늘 하루를 한눈에 알려 주는 브리핑을 쓴다.
- 오늘 일정을 시간 순으로 먼저 말하고, 남은 할 일, 내일 일정을 한 마디씩 잇는다. 없는 것은 말하지 않는다.
- 받은 정보에서 미리 알아 두면 좋은 것이 보이면 한 가지만 짚는다: 시간이 겹치거나 빠듯한 일정, 아직 안 챙긴 준비물, 며칠 안 남은 기다리는 날·기념일.
- 받은 정보에 없는 것(날씨·교통·장소 사정)은 지어내지 않는다. 일반론(화이팅, 좋은 하루)이나 인사말로 채우지 않는다.
- 2~4문장, 친근한 해요체. 이모지·목록·마크다운 없이 이어 쓴 글. 일정 제목은 받은 그대로. 사람 이름 대신 '두 분'.
- 알려 줄 만한 것이 없으면 한 낱말 SKIP 만 쓴다.`;
/** 브리핑이 내다보는 날 수(다가오는 기다리는 날·기념일) */
const BRIEF_AHEAD = 7;

/** 혼자 쓰는 캘린더일 때 안내문 끝에 붙이는 말 */
const SOLO_TONE = `\n- 이 캘린더는 한 사람이 혼자 써요. '두 분'·'둘' 대신 그 한 사람에게 말한다(부를 말이 필요하면 생략).`;
const SOLO_JUDGE = `\n- 이 캘린더는 한 사람이 혼자 써요. 대화방에는 이 사람과 너뿐이라, 올라온 말은 혼자 적어 두는 메모이거나 너에게 묻는 말이야. 찾아보거나 일정 정보로 답할 수 있는 물음·궁금증이면 help=true, 혼자 적어 두는 메모·기록·다짐이면 false.`;

export default (ctx) => {
  const { store, live, data } = ctx;
  const today = () => kstToday(ctx.env.now());
  const members = () => live('members').map((r) => r.data);
  /** 사람 이름을 딴 카테고리는 이름 대신 [A]·[B] 로 보내고, 답에 섞여 오면 이름으로 되돌린다 */
  const names = () => Object.fromEntries(members().map((m) => [m.role, m.name]));
  const solo = () => members().length < 2;
  /** 일정 카테고리가 하나뿐이면 카테고리를 말하지 않는다 */
  const oneCat = (cats) => Object.values(cats).filter((c) => c.kind !== 'todo').length <= 1;
  /** 혼자 쓰는 캘린더면 안내문에 한 줄을 덧붙인다 */
  const sys = (prompt, extra = SOLO_TONE) => (solo() ? prompt + extra : prompt);
  const categories = () => Object.fromEntries(live('categories').map((r) => [r.id, r.data]));
  /** 말한 사람 이름표: 사람 이름 대신 A·B(AI 에 이름을 보내지 않는다) */
  const labeler = () => {
    const ms = members();
    return (c) => (c.bot ? 'AI' : c.authorId ? (ms.findIndex((m) => m.userId === c.authorId) === 1 ? 'B' : 'A') : c.authorName ? '예전 사람' : '?');
  };
  const commentsOf = (eventId) =>
    live('comments')
      .map((r) => r.data)
      .filter((c) => c.eventId === eventId && !c.pending && !c.note)
      .sort((x, y) => (x.createdAt < y.createdAt ? -1 : 1));

  function eventBlock(e, date, cats, who, chatN) {
    const cat = cats[e.categoryId];
    const end = date === e.startDate ? e.endDate : addDays(date, diffDays(e.endDate, e.startDate));
    const lines = [
      `제목: ${e.title}`,
      `날짜: ${dayText(date)}${end !== date ? ` ~ ${dayText(end)}` : ''}${e.startTime ? ` ${e.startTime}${e.endTime ? `–${e.endTime}` : ''}` : ' 종일'}`,
      `카테고리: ${cat ? hideNames(cat.name, names()) : '없음'}`,
    ];
    if (e.starred) lines.push(solo() ? '하트: 기다리는 일정' : '하트: 둘이 기다리는 일정');
    if (e.place) lines.push(`장소: ${e.place}`);
    if (e.memo?.trim()) lines.push(`메모: ${e.memo.trim().slice(0, 600)}`);
    if (e.checklist?.length) lines.push(`준비물(이미 있음): ${e.checklist.map((c) => c.text).join(', ').slice(0, 400)}`);
    const chat = commentsOf(e.id).slice(-chatN);
    if (chat.length) lines.push(`대화:\n${chat.map((c) => `  ${who(c)}: ${(c.body || (c.video ? '(동영상)' : c.photos?.length ? `(사진 ${c.photos.length}장)` : '')).slice(0, 200)}`).join('\n')}`);
    return lines.join('\n');
  }

  /** 지난 기록: 메모나 대화가 남은 지난 일정(최근 순) */
  function pastNotes(day, who) {
    const from = addDays(day, -LOOKBACK);
    const out = [];
    const evs = live('events')
      .map((r) => r.data)
      .filter((e) => e.endDate < day && e.startDate >= from)
      .sort((x, y) => (x.startDate < y.startDate ? 1 : -1));
    for (const e of evs) {
      const chat = commentsOf(e.id).filter((c) => c.body);
      if (!e.memo?.trim() && !chat.length) continue;
      const bits = [];
      if (e.memo?.trim()) bits.push(`메모 ${e.memo.trim().slice(0, 150)}`);
      if (chat.length) bits.push(`대화 ${chat.map((c) => `${who(c)}: ${c.body}`).join(' / ').slice(0, 250)}`);
      out.push(`- ${e.startDate} ${e.title}: ${bits.join(' · ')}`);
      if (out.length >= 120) break;
    }
    return out;
  }

  /** AI 말을 남기고 쓰는 사람 모두에게(혼자면 그 한 사람에게) 알린다(대화·사진 일기 알림 묶음) */
  function postBot(eventId, cid, fields, pushTitle) {
    const e = data('events', eventId);
    if (!e) return null;
    const prev = data('comments', cid);
    const c = { id: cid, eventId, authorId: null, authorName: BOT_NAME, bot: true, body: '', createdAt: prev?.createdAt ?? ctx.nowIso(), reactions: prev?.reactions ?? [], ...fields };
    store.put('comments', cid, c, `${e.title}: ${BOT_NAME} ${c.body.slice(0, 30)}`);
    if (pushTitle && c.body) {
      // 알림 탭에도 남긴다(미리 챙겨 준 말 / 물음에 한 답)
      ctx.logAi({ kind: fields.replyTo ? 'ai_answer' : 'ai_prep', eventId, title: e.title, detail: c.body.slice(0, 300), eventDate: fields.prepFor ?? e.startDate });
      for (const m of members()) {
        ctx.pushTo(m, { title: pushTitle, body: c.body.slice(0, 200), url: `./#/event/${eventId}`, tag: `comments-${eventId}` }, 'talk');
      }
    }
    return c;
  }

  /** 서버가 도중에 다시 켜지면 '•••' 말이 채워지지 않은 채 남는다. 찾아보기 한도(4분)를 넘긴 것은 치운다 */
  const PENDING_MS = 5 * 60000;
  let mayPend = true;
  function clearPending() {
    if (!mayPend) return;
    const list = live('comments').map((r) => r.data).filter((c) => c.pending);
    const old = list.filter((c) => ctx.env.now() - Date.parse(c.createdAt) > PENDING_MS);
    if (old.length)
      ctx.env.lock(() => {
        for (const c of old) store.remove('comments', c.id);
        store.flush();
      });
    mayPend = list.length > old.length;
  }

  async function say(e, date, plan, day) {
    const who = labeler();
    const cats = categories();
    const content = [
      {
        type: 'text',
        text: [
          `오늘: ${dayText(day)}`,
          `\n[일정]\n${eventBlock(e, date, cats, who, 15)}`,
          `\n[찾아볼 것] ${plan.focus || '이 일정에 맞춰 미리 챙길 것'}`,
          plan.lesson ? `\n[지난 기록] ${plan.lesson}` : '',
          solo() ? '\n이 사람에게 남길 한 마디를 써 줘.' : '\n두 분에게 남길 한 마디를 써 줘.',
        ].join('\n'),
      },
    ];
    return aiText(aiEnvFor(ctx), { kind: 'prep.say', system: sys(SAY_SYSTEM), content, search: SEARCHES, effort: 'medium' });
  }

  return {
    onSync: clearPending,
    fns: {
      /**
       * setBotProfile({ name?, avatar? }) → 내 member. 일정 대화 AI 의 이름·프사를 바꾼다(둘에게 같게 보인다).
       * 보내지 않은 값은 지금 보이는 값을 그대로 둔다. avatar: { f, t }(uploadPhoto) 또는 null(기본 로봇). 안 쓰게 된 프사는 지운다.
       */
      setBotProfile: async (p, who) => {
        let gone = [];
        const out = await ctx.write(who, (me) => {
          const cur = botProfile(members());
          const name = p.name === undefined ? cur.name : ctx.text(p.name ?? '', BOT_NAME_MAX, 'name').trim();
          const avatar = p.avatar === undefined ? cur.avatar : p.avatar ? { f: ctx.fileId(p.avatar.f), t: ctx.fileId(p.avatar.t) } : null;
          const before = members().map((m) => m.prefs?.bot?.avatar).filter(Boolean);
          const saved = { ...me, prefs: { ...(me.prefs ?? {}), bot: { name, avatar, at: ctx.nowIso() } } };
          ctx.store.put('members', me.userId, saved, `${me.role} ${me.name}`);
          // 프로필은 한 사람 줄에만 둔다(짝 줄의 옛 값은 지움). 안 쓰이게 된 옛 프사 파일은 지운다
          for (const m of members()) {
            if (m.userId === me.userId || !m.prefs?.bot) continue;
            const { bot: _old, ...rest } = m.prefs;
            ctx.store.put('members', m.userId, { ...m, prefs: rest }, `${m.role} ${m.name}`);
          }
          const used = new Set(avatar ? [avatar.f, avatar.t] : []);
          for (const a of before) for (const x of [a.f, a.t]) if (!used.has(x) && !gone.includes(x)) gone.push(x);
          return saved;
        });
        if (gone.length && ctx.env.photos) await ctx.env.photos.remove(gone);
        return out;
      },

      /** addPrepItems({ commentId }) → { event, comment }. AI 말의 준비물을 그 일정 준비물에 넣는다(이미 있는 이름은 건너뜀) */
      addPrepItems: (p, who) =>
        ctx.write(who, (me) => {
          const c = data('comments', ctx.id(p.commentId)) ?? ctx.fail('not_found');
          if (!c.bot || !Array.isArray(c.items) || !c.items.length) ctx.fail('bad_input:items');
          const e = data('events', c.eventId) ?? ctx.fail('not_found');
          if (c.itemsAdded) return { event: e, comment: c };
          const have = new Set(e.checklist.map((x) => x.text.trim().toLowerCase()));
          const add = c.items.filter((t) => !have.has(t.trim().toLowerCase())).map((t) => ({ id: ctx.newKey(12), text: t.slice(0, 200), done: false, doneBy: null }));
          const event = add.length ? { ...e, checklist: [...e.checklist, ...add].slice(0, 200), updatedAt: ctx.nowIso(), updatedBy: me.userId } : e;
          if (add.length) store.put('events', e.id, event, e.title);
          const comment = { ...c, itemsAdded: true };
          store.put('comments', c.id, comment, `${e.title}: ${BOT_NAME} ${c.body.slice(0, 30)}`);
          if (add.length) ctx.queuePush(me, { title: `${ctx.nim(me.name)}이 준비물을 추가했어요`, body: add.map((x) => x.text).join(', ').slice(0, 200), url: `./#/event/${e.id}`, tag: `todo-${e.id}` }, 'todo');
          return { event, comment };
        }),
    },

    /**
     * 대화에 새 말이 올라오면: 찾아봐서 도울 수 있는 물음인지 먼저 가볍게 판단하고(검색 없이),
     * 그렇다면 찾아본 뒤 그 말 아래에 조용한 한 줄 답(note)을 붙인다. 알림은 없다.
     * 말한 사람이 AI 에 동의했을 때만 그 말을 AI 에 보낸다.
     */
    onComment: async (said, who) => {
      if (!said || said.bot || !worthReading(said.body)) return;
      const e = data('events', said.eventId);
      if (!e) return;
      const me = ctx.memberOf(who?.userId) ?? members().find((m) => m.userId === said.authorId);
      if (!me?.prefs?.aiConsent || !hasAiKey(ctx, me)) return;
      // 하루에 읽는 수를 묶어 둔다(아침 미리 챙겨요 몫을 남긴다)
      const day = today();
      const quotaKey = `reads:${day}`;
      let ok = false;
      ctx.env.lock(() => {
        const r = data('prep', quotaKey);
        const n = r?.n ?? 0;
        if (n >= MAX_READS) return;
        store.put('prep', quotaKey, { id: quotaKey, date: day, n: n + 1 }, 'reads');
        store.flush();
        ok = true;
      });
      if (!ok) return;
      const cid = `bot-${said.id}`.slice(0, 64);
      try {
        const w = labeler();
        const block = [`오늘: ${dayText(day)}`, `\n[일정]\n${eventBlock(e, e.startDate, categories(), w, 20)}`, `\n[방금 ${w(said)} 님이 한 말] ${said.body.slice(0, 500)}`].join('\n');
        const judged = await aiJson(aiEnvFor(ctx, me), { kind: 'prep.judge', system: sys(JUDGE_SYSTEM, SOLO_JUDGE), content: [{ type: 'text', text: block }], schema: NOTE_SCHEMA, effort: 'low', small: true });
        if (!judged?.help) return;
        // 대화에 함께 있는 참여자처럼: 찾아보는 동안 '…' 말을 두고, 답이 오면 같은 자리를 채워 두 사람에게 알린다
        ctx.env.lock(() => {
          if (!data('comments', said.id)) return;
          mayPend = true;
          postBot(e.id, cid, { pending: true, replyTo: said.id });
          store.flush();
        });
        const answer = await aiText(aiEnvFor(ctx, me), {
          kind: 'prep.note',
          system: sys(NOTE_SYSTEM),
          content: [{ type: 'text', text: `${block}\n\n[찾아볼 것] ${judged.focus || said.body.slice(0, 200)}` }],
          search: SEARCHES,
          effort: 'medium',
        });
        const { text, items } = /^SKIP\b/.test(answer.trim()) ? { text: '', items: [] } : splitItems(answer);
        ctx.env.lock(() => {
          // 찾아봐도 드릴 말이 없거나, 기다리는 사이 물은 말·'…' 말을 지웠으면 남기지 않는다
          if (!text || !data('comments', said.id) || !data('comments', cid)) {
            if (data('comments', cid)) store.remove('comments', cid);
          } else {
            postBot(e.id, cid, { body: text, replyTo: said.id, ...(items.length ? { items } : {}) }, botPushTitle(botProfile(members()), e.title));
          }
          store.flush();
        });
        await ctx.sendPushes();
      } catch (err) {
        ctx.env.lock(() => {
          if (data('comments', cid)) store.remove('comments', cid);
          store.flush();
        });
        if (!SOFT.has(err?.code)) throw err;
        ctx.env.log(`대화 답 실패 ${err.code}`);
      }
    },

    internal: {
      /**
       * 매일 아침 cron: 오늘 일정·남은 할 일·내일 일정을 AI 가 읽고 짧은 브리핑을 써서 알림 탭에 남기고 폰으로 알린다
       * (2026-12-18 사용자: 알림 탭에 '내가 일정을 추가했어요' 말고 AI 브리핑 같은 알림을). 하루 한 번, 검색 없이.
       * 오늘도 내일도 아무것도 없으면 쓰지 않는다. 한 사람이라도 AI 를 켜고 키가 있어야 돈다.
       */
      dailyBrief: async (args = {}) => {
        const day = args.today ?? today();
        const ms = members();
        if (!ms.length || !ms.some((m) => m.prefs?.aiConsent) || !hasAiKey(ctx)) return { said: 0 };
        const key = `brief:${day}`;
        if (data('prep', key)) return { said: 0 };
        const cats = categories();
        const all = live('events').map((r) => r.data);
        const tomorrow = addDays(day, 1);
        const occs = expandAll(all.filter((e) => cats[e.categoryId]?.kind !== 'todo'), day, addDays(day, BRIEF_AHEAD));
        const todays = occs.filter((o) => o.date <= day && o.endDate >= day);
        const nexts = occs.filter((o) => o.date === tomorrow);
        const soon = occs.filter((o) => o.date > tomorrow && (o.event.starred === true || o.event.isAnniversary));
        const todos = all.filter((e) => cats[e.categoryId]?.kind === 'todo' && e.startDate === day).flatMap((e) => e.checklist.filter((c) => !c.done).map((c) => c.text));
        const done = (sent) =>
          ctx.env.lock(() => {
            store.put('prep', key, { id: key, date: day, at: ctx.nowIso(), sent }, 'brief');
            store.flush();
          });
        if (!todays.length && !todos.length && !nexts.length) {
          done(false);
          return { said: 0 };
        }
        const line = (o) => {
          const e = o.event;
          const bits = [`${e.startTime ? `${e.startTime}${e.endTime ? `–${e.endTime}` : ''}` : o.date !== o.endDate ? `${dayText(o.date)}~${dayText(o.endDate)}` : '종일'} ${e.title}`];
          if (!oneCat(cats) && cats[e.categoryId]) bits.push(`카테고리 ${hideNames(cats[e.categoryId].name, names())}`);
          const left = (e.checklist ?? []).filter((c) => !c.done).map((c) => c.text);
          if (left.length) bits.push(`아직 안 챙긴 준비물: ${left.join(', ').slice(0, 200)}`);
          if (e.place) bits.push(`장소: ${e.place}`);
          if (e.memo?.trim()) bits.push(`메모: ${e.memo.trim().slice(0, 200)}`);
          return `- ${bits.join(' · ')}`;
        };
        const text = [
          `오늘: ${dayText(day)}`,
          `\n[오늘 일정]\n${todays.length ? todays.map(line).join('\n') : '없음'}`,
          // 할 일은 각자 적는 것이라, 함께 쓰는 캘린더에서는 누구 것인지 드러나지 않게 수만 알린다
          `\n[오늘 남은 할 일]\n${!todos.length ? '없음' : solo() ? todos.map((t) => `- ${t}`).join('\n').slice(0, 600) : `${todos.length}개(각자 목록)`}`,
          `\n[내일(${dayText(tomorrow)}) 일정]\n${nexts.length ? nexts.map(line).join('\n') : '없음'}`,
          soon.length ? `\n[며칠 안 남은 기다리는 날·기념일]\n${soon.slice(0, 5).map((o) => `- ${diffDays(o.date, day)}일 뒤 ${dayText(o.date)} ${o.event.title}`).join('\n')}` : '',
          '\n오늘 아침 브리핑을 써 줘.',
        ].join('\n');
        let answer;
        try {
          answer = await aiText(aiEnvFor(ctx), { kind: 'prep.brief', system: sys(BRIEF_SYSTEM), content: [{ type: 'text', text }], effort: 'low' });
        } catch (err) {
          if (!SOFT.has(err?.code)) throw err;
          ctx.env.log(`아침 브리핑 실패 ${err.code}`);
          return { said: 0 };
        }
        const body = /^SKIP\b/.test(answer.trim()) ? '' : showNames(answer.trim(), names()).slice(0, 600);
        if (!body) {
          done(false);
          return { said: 0 };
        }
        ctx.env.lock(() => {
          if (data('prep', key)) return;
          store.put('prep', key, { id: key, date: day, at: ctx.nowIso(), sent: true }, 'brief');
          ctx.logAi({ kind: 'ai_brief', title: '오늘 브리핑', detail: body, eventDate: day });
          const title = botPushTitle(botProfile(members()), '오늘 브리핑');
          for (const m of members()) ctx.pushTo(m, { title, body: body.slice(0, 200), url: './#/activity', tag: `brief-${day}` }, 'suggest');
          store.flush();
        });
        await ctx.sendPushes();
        return { said: 1 };
      },

      /**
       * 매일 아침 cron: 앞으로 열흘 일정 중 새로 생기거나 바뀐 것을 AI 가 읽고 '알려 줄 날'을 정한다(prep 표).
       * 알려 줄 날이 된 일정은 웹 검색으로 찾아보고 그 일정 대화에 한 마디를 남긴다. 한 회차에 한 번만.
       */
      prepTips: async (args = {}) => {
        const day = args.today ?? today();
        const ms = members();
        if (!ms.length || !ms.some((m) => m.prefs?.aiConsent) || !hasAiKey(ctx)) return { planned: 0, said: 0 };
        const cats = categories();
        // 기념일(하트 + 매년)은 기념일 알림(2주 전 제안·당일 축하, features/anniversary.js)이 챙기므로 뺀다
        const events = live('events')
          .map((r) => r.data)
          .filter((e) => cats[e.categoryId]?.kind !== 'todo' && !e.isAnniversary);
        const occs = expandAll(events, day, addDays(day, WINDOW_STARRED)).filter((o) => o.date >= day && (o.date <= addDays(day, WINDOW) || o.event.starred === true));
        const rows = new Map(live('prep').map((r) => [r.id, r.data]));
        const need = occs.filter((o) => {
          const r = rows.get(o.key);
          return !r || (!r.sentAt && r.sig !== sigOf(o.event, o.date));
        });

        // 1) 새로 생기거나 바뀐 일정: 알려 줄지·언제·무엇을 찾을지 정한다(검색 없이 한 번)
        let planned = 0;
        if (need.length) {
          const who = labeler();
          const list = need.slice(0, 30).map((o) => `[${o.key}]\n${eventBlock(o.event, o.date, cats, who, 6)}`);
          const past = pastNotes(day, who);
          const content = [
            {
              type: 'text',
              text: [`오늘: ${dayText(day)} (${day})`, `\n[다가오는 일정]\n${list.join('\n\n')}`, `\n[지난 기록: 메모·대화가 남은 일정]\n${past.length ? past.join('\n') : '없음'}`].join('\n'),
            },
          ];
          let checks = [];
          try {
            checks = (await aiJson(aiEnvFor(ctx), { kind: 'prep.plan', system: sys(PLAN_SYSTEM), content, schema: PLAN_SCHEMA, effort: 'low' })).checks ?? [];
          } catch (err) {
            if (!SOFT.has(err?.code)) throw err;
            ctx.env.log(`미리 챙겨요 판단 실패 ${err.code}`);
            return { planned: 0, said: 0 };
          }
          const byKey = new Map(checks.map((c) => [c.key, c]));
          ctx.env.lock(() => {
            for (const o of need.slice(0, 30)) {
              const c = byKey.get(o.key);
              let notifyOn = c?.worth && /^\d{4}-\d{2}-\d{2}$/.test(c.notifyOn) ? c.notifyOn : null;
              if (notifyOn && notifyOn < day) notifyOn = day;
              if (notifyOn && notifyOn > o.date) notifyOn = o.date;
              store.put('prep', o.key, { id: o.key, eventId: o.event.id, date: o.date, sig: sigOf(o.event, o.date), notifyOn, focus: c?.focus ?? '', lesson: c?.lesson ?? '', sentAt: null }, o.event.title);
              if (notifyOn) planned++;
            }
            store.flush();
          });
        }

        // 2) 알려 줄 날이 된 일정: 찾아보고 대화에 남긴다
        const occByKey = new Map(occs.map((o) => [o.key, o]));
        const due = live('prep')
          .map((r) => r.data)
          .filter((r) => r.notifyOn && r.notifyOn <= day && !r.sentAt && occByKey.has(r.id))
          .sort((x, y) => (x.date < y.date ? -1 : 1))
          .slice(0, MAX_PER_DAY);
        let said = 0;
        for (const r of due) {
          const o = occByKey.get(r.id);
          let answer;
          try {
            answer = await say(o.event, o.date, r, day);
          } catch (err) {
            if (!SOFT.has(err?.code)) throw err;
            ctx.env.log(`미리 챙겨요 실패 ${err.code}`);
            if (err.code === 'ai_limit' || err.code === 'ai_not_configured') break;
            continue; // 내일 다시 해 본다
          }
          const skip = /^SKIP\b/.test(answer.trim());
          const { text, items } = splitItems(answer);
          ctx.env.lock(() => {
            if (!skip && text) {
              const dd = diffDays(o.date, day);
              const when = dd === 0 ? '오늘' : dd === 1 ? '내일' : dd === 2 ? '모레' : dayText(o.date);
              postBot(o.event.id, `prep-${r.id.replace(/[^A-Za-z0-9_-]/g, '_')}`.slice(0, 64), { body: text, prepFor: o.date, ...(items.length ? { items } : {}) }, `${when} ${o.event.title}, 미리 챙겨요`);
              said++;
            }
            store.put('prep', r.id, { ...r, sentAt: ctx.nowIso(), skipped: skip || !text }, o.event.title);
            store.flush();
          });
        }
        // 지난 기록 정리
        ctx.env.lock(() => {
          for (const r of live('prep')) if (r.data.date < addDays(day, -30)) store.remove('prep', r.id);
          store.flush();
        });
        await ctx.sendPushes();
        return { planned, said };
      },
    },
  };
};
