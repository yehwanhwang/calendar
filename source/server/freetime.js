// 둘의 쉬는 날 찾기 — AI 없이 계산하는 부분(순수 함수). 서버(커플 DO)와 테스트가 같이 쓴다.
//
// 쉬는 날 패턴(member.prefs.offPattern):
//   { weekdays: [1],                                // 고정 휴무 요일 (0=일 … 6=토)
//     cycle: null | { start: 'YYYY-MM-DD', work: 4, off: 2 },  // 교대: start 부터 work 일 일하고 off 일 쉼 (있으면 weekdays 대신)
//     holidays: true,                               // 공휴일에 쉼
//     extraOff: ['YYYY-MM-DD'], extraWork: ['YYYY-MM-DD'] }    // 그날만 예외
//
// 일정 제목으로도 그날 쉬는지/일하는지를 읽는다: '휴무·연차·휴가…' → 쉼, '출근·근무·당직…' → 일함.
// 일정 주인은 카테고리 owner 로 정한다: 'both' 면 두 사람 다, 'a'/'b'(옛 husband/wife) 면 그 사람.
import { AI_LABELS, hideNames } from './aiNames.js';
import { expandAll } from '../src/lib/recurrence.ts';
import { addDays, diffDays, weekday, WEEKDAYS } from '../src/lib/dates.ts';
import { fail } from './errors.js';
import { ACTIVITIES, activitiesOf } from './activities.js';
import * as KR from '@hyunbinseo/holidays-kr/all';

const YMD = /^\d{4}-\d{2}-\d{2}$/;
export const OFF_WORDS = /휴무|쉬는\s*날|연차|월차|휴가|오프|대체\s*휴일|day\s*off|\boff\b/i;
export const WORK_WORDS = /출근|근무|당직|야근|특근|나이트|이브닝|\bduty\b/i;
/** 반차·조퇴처럼 반만 쉬는 날은 쉬는 날로 치지 않는다 */
const HALF_WORDS = /반차|반반차|조퇴/;

const ROLE = { husband: 'a', wife: 'b', a: 'a', b: 'b' };

/** 우주항공청 월력요항 공휴일(대체공휴일 포함) from~to → { 'YYYY-MM-DD': ['이름'] }. 자료가 없는 해는 비어 있다. */
const FRIENDLY = { 기독탄신일: '크리스마스', '1월 1일': '신정', '3ㆍ1절': '삼일절' };
export function holidaysBetween(from, to) {
  const out = {};
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    for (const [d, names] of Object.entries(KR[`y${y}`] ?? {})) if (d >= from && d <= to) out[d] = names.map((n) => FRIENDLY[n] ?? n);
  }
  return out;
}

export const dateList = (v, name) => {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > 400) fail(`bad_input:${name}`);
  return [...new Set(v.map((d) => (typeof d === 'string' && YMD.test(d) ? d : fail(`bad_input:${name}`))))].sort();
};

/** 화면에서 받은 패턴을 검사해 저장할 모양으로 만든다. null 이면 '아직 안 정함'. */
export function cleanOffPattern(p) {
  if (p == null) return null;
  if (typeof p !== 'object') fail('bad_input:offPattern');
  const weekdays = Array.isArray(p.weekdays)
    ? [...new Set(p.weekdays.map((d) => (Number.isInteger(d) && d >= 0 && d <= 6 ? d : fail('bad_input:weekdays'))))].sort()
    : [];
  let cycle = null;
  if (p.cycle != null) {
    const c = p.cycle;
    const ok = (n) => Number.isInteger(n) && n >= 1 && n <= 28;
    if (typeof c !== 'object' || !YMD.test(c.start ?? '') || !ok(c.work) || !ok(c.off)) fail('bad_input:cycle');
    cycle = { start: c.start, work: c.work, off: c.off };
  }
  // 오래된 예외 날짜는 1년 지나면 버린다(호출하는 쪽이 today 를 넘기면)
  return {
    weekdays,
    cycle,
    holidays: p.holidays !== false,
    extraOff: dateList(p.extraOff, 'extraOff'),
    extraWork: dateList(p.extraWork, 'extraWork'),
  };
}

// 달력에 해 두는 표시(member.prefs.marks). 두 가지다.
//   { name: '출근', work: true, dates: ['YYYY-MM-DD'], days: { 'YYYY-MM-DD': ['🍞', '❤️'] } }
//   dates = 밑줄 친 날(프리랜서 출근일처럼 요일이 그때그때 다른 일). work 면 일하는 날로 보고,
//           패턴이 없으면 '밑줄이 하나라도 있는 달'에서 밑줄 없는 날을 쉬는 날로 본다.
//   days  = 날짜 스티커(이모지, 하루 STICKER_MAX 개까지). 보이기만 하고 계산에는 안 쓴다.
//   period = 생리 기록(피가 있던 날). 기간·주기 평균으로 다음 예정일을 짐작한다(src/lib/period.ts). 2년 남긴다.
//            두 사람 달력에 같이 보인다. AI 에는 보내지 않는다.
//   cals  = 직접 만든 탭 달력의 날짜 { 달력 id: ['YYYY-MM-DD'] }. 넣고 빼기는 features/cal-tabs.js. 여기서는 그대로 둔다.
// 새 화면은 cal-tabs.js 로 고치고, setMarks(아래 applyMarks)는 탭 달력이 없는 옛 앱이 부른다.
export const MARK_MAX = 400;
const PERIOD_KEEP = 731;
export const STICKER_MAX = 3;

/** 이모지 하나(또는 글자 하나)만 받는다. 아니면 bad_input:emoji */
export function cleanEmoji(v) {
  if (typeof v !== 'string') fail('bad_input:emoji');
  const e = v.trim();
  if (!e || e.length > 16 || /[\s\u0000-\u001f]/.test(e)) fail('bad_input:emoji');
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    if ([...new Intl.Segmenter().segment(e)].length !== 1) fail('bad_input:emoji');
  } else if ([...e].length > 8) fail('bad_input:emoji');
  return e;
}

const cleanStickers = (v) => {
  if (v == null || v === '') return [];
  const list = Array.isArray(v) ? v : [v];
  if (list.length > STICKER_MAX) fail('bad_input:too_many');
  return [...new Set(list.map(cleanEmoji))];
};

/**
 * 표시 바꾸기. p = { add?: [날짜], remove?: [날짜], set?: { 날짜: [이모지]|null }, periodAdd?: [날짜], periodRemove?: [날짜], name?, work? }
 *   add·remove 는 밑줄(dates), set 은 그날 스티커 전체(빈 값이면 뗌), periodAdd·periodRemove 는 생리 기록.
 *   1년(생리 기록은 2년) 넘게 지난 날짜는 버린다.
 */
export function applyMarks(prev, p, today) {
  const base = prev ?? { name: '출근', work: true, dates: [] };
  const add = dateList(p.add, 'add');
  const remove = new Set(dateList(p.remove, 'remove'));
  const oldest = addDays(today, -366);
  const dates = [...new Set([...(base.dates ?? []), ...add])].filter((d) => !remove.has(d) && d >= oldest).sort();
  if (dates.length > MARK_MAX) fail('bad_input:too_many');
  const all = { ...(base.days ?? {}) };
  if (p.set != null) {
    if (typeof p.set !== 'object' || Array.isArray(p.set)) fail('bad_input:set');
    const entries = Object.entries(p.set);
    if (entries.length > MARK_MAX) fail('bad_input:set');
    for (const [d, v] of entries) {
      if (!YMD.test(d)) fail('bad_input:set');
      const list = cleanStickers(v);
      if (list.length) all[d] = list;
      else delete all[d];
    }
  }
  const days = {};
  for (const d of Object.keys(all).sort()) if (d >= oldest) days[d] = all[d];
  if (Object.keys(days).length > MARK_MAX) fail('bad_input:too_many');
  let name = base.name ?? '출근';
  if (p.name !== undefined) {
    name = typeof p.name === 'string' ? p.name.trim().slice(0, 8) : '';
    if (!name) fail('bad_input:name');
  }
  const work = p.work === undefined ? base.work !== false : p.work !== false;
  const pAdd = dateList(p.periodAdd, 'periodAdd');
  const pRemove = new Set(dateList(p.periodRemove, 'periodRemove'));
  const pOldest = addDays(today, -PERIOD_KEEP);
  const period = [...new Set([...(base.period ?? []), ...pAdd])].filter((d) => !pRemove.has(d) && d >= pOldest).sort();
  if (period.length > MARK_MAX) fail('bad_input:too_many');
  return { name, work, dates, days, ...(period.length ? { period } : {}), ...(base.cals ? { cals: base.cals } : {}) };
}

/**
 * 쉬는 날 계산에 쓸 패턴: offPattern 에 '바쁜 날'을 얹는다.
 * @param workDates '쉬는 날 찾기에 쓰기'를 켠 탭 달력에 그 사람이 넣은 날(src/lib/calTabs.ts 의 busyDays)
 */
export function withMarks(pattern, workDates) {
  if (!workDates?.length) return pattern ?? null;
  const workMonths = [...new Set(workDates.map((d) => d.slice(0, 7)))];
  if (!pattern) return { weekdays: [], cycle: null, holidays: true, extraOff: [], extraWork: [], workDates, workMonths, markedOnly: true, source: 'marks' };
  // 일정에서 짐작한 '출근 없는 날 쉼' 패턴이면 밑줄 친 날을 합친다
  if (pattern.markedOnly) {
    const all = [...new Set([...(pattern.workDates ?? []), ...workDates])].sort();
    return { ...pattern, workDates: all, workMonths: [...new Set([...(pattern.workMonths ?? []), ...workMonths])] };
  }
  return { ...pattern, workDates, workMonths, markedOnly: false };
}

/** 패턴만으로 본 그날: true(쉼) / false(일함) / null(패턴 없음) */
export function isOffDay(pattern, date, holidays = {}) {
  if (!pattern) return null;
  if (pattern.extraWork?.includes(date)) return false;
  if (pattern.extraOff?.includes(date)) return true;
  if (pattern.workDates?.includes(date)) return false;
  if (pattern.markedOnly) {
    // 날짜로만 찍는 사람: 찍은 달이면 안 찍은 날은 쉼, 아직 안 찍은 달은 모름
    if (!pattern.workMonths.includes(date.slice(0, 7))) return null;
    return true;
  }
  if (pattern.holidays && holidays[date]) return true;
  if (pattern.cycle) {
    const { start, work, off } = pattern.cycle;
    const n = ((diffDays(date, start) % (work + off)) + (work + off)) % (work + off);
    return n >= work;
  }
  return pattern.weekdays.includes(weekday(date));
}

/** 패턴으로 쉬는 이유 한 마디 */
function patternReason(pattern, date, holidays) {
  if (pattern.extraOff?.includes(date)) return '쉬는 날로 바꾼 날';
  if (pattern.holidays && holidays[date]) return holidays[date][0] ?? '공휴일';
  if (pattern.markedOnly) return '일 없는 날';
  if (pattern.cycle) return '교대 휴무';
  return `${WEEKDAYS[weekday(date)]}요일 휴무`;
}

/** 카테고리 owner → 일정 주인 'a' | 'b' | 'both' */
export function ownerOf(event, categoryById) {
  const owner = categoryById[event.categoryId]?.owner;
  return ROLE[owner] ?? 'both';
}

function kindOf(title) {
  if (HALF_WORDS.test(title)) return null;
  if (OFF_WORDS.test(title)) return 'off';
  if (WORK_WORDS.test(title)) return 'work';
  return null;
}

/**
 * 일정들을 날짜별로 나눈다. 반복 일정도 펼친다. 할 일(kind todo)은 뺀다.
 * → Map(date → [{ owner, kind:'off'|'work'|null, title, startTime, endTime, id }])
 */
/** 이름 후보: '황예환' → ['황예환', '예환'] */
function nameKeys(name) {
  const n = typeof name === 'string' ? name.replace(/님$/, '').trim() : '';
  if (n.length < 2) return [];
  return n.length >= 3 && /^[가-힣]+$/.test(n) ? [n, n.slice(-2)] : [n];
}

/**
 * '함께' 카테고리 일정이라도 제목에 한 사람 이름만 들어 있으면('예환출근', '혜선 병원') 그 사람 일정으로 본다.
 * names = { a: '이름', b: '이름' } | null
 */
export function attributeOwner(owner, title, names) {
  if (owner !== 'both' || !names) return owner;
  const has = (seat) => nameKeys(names[seat]).some((k) => title.includes(k));
  const a = has('a');
  const b = has('b');
  return a && !b ? 'a' : b && !a ? 'b' : owner;
}

export function dayIndex(events, categories, from, to, names = null) {
  const byId = Object.fromEntries(categories.map((c) => [c.id, c]));
  const out = new Map();
  for (const o of expandAll(events.filter((e) => byId[e.categoryId]?.kind !== 'todo'), from, to)) {
    const e = o.event;
    const item = { id: e.id, owner: attributeOwner(ownerOf(e, byId), e.title, names), kind: kindOf(e.title), title: e.title, startTime: e.startTime, endTime: e.endTime, isAnniversary: e.isAnniversary };
    for (let d = o.date < from ? from : o.date; d <= o.endDate && d <= to; d = addDays(d, 1)) {
      if (!out.has(d)) out.set(d, []);
      out.get(d).push(item);
    }
  }
  return out;
}

const mine = (item, who) => item.owner === who || item.owner === 'both';

/** 한 사람의 그날: { off: true|false|null, reason } — 일정 제목이 패턴보다 앞선다 */
function personDay(pattern, who, date, items, holidays) {
  const own = items.filter((it) => mine(it, who));
  const offEv = own.find((it) => it.kind === 'off');
  if (offEv) return { off: true, reason: offEv.title };
  const workEv = own.find((it) => it.kind === 'work');
  if (workEv) return { off: false, reason: workEv.title };
  const off = isOffDay(pattern, date, holidays);
  return { off, reason: off ? patternReason(pattern, date, holidays) : null };
}

/**
 * from~to(둘 다 포함) 중 둘 다 쉬는 날.
 * patterns = { a, b } (offPattern 또는 null), holidays = { 'YYYY-MM-DD': ['이름'] }
 * → { days: [{ date, weekday, reasons:{a,b}, planned:[제목], busy:[{who,title,startTime,endTime}], free:'all'|'partial'|'planned' }],
 *     missing: ['a'|'b'] }  // 패턴도 일정도 없어 알 수 없는 사람
 */
export function commonOffDays(patterns, from, to, { events = [], categories = [], holidays = {}, names = null } = {}) {
  if (!YMD.test(from) || !YMD.test(to) || to < from || diffDays(to, from) > 400) fail('bad_input:range');
  const idx = dayIndex(events, categories, from, to, names);
  const days = [];
  let knownA = !!patterns.a;
  let knownB = !!patterns.b;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const items = idx.get(d) ?? [];
    const a = personDay(patterns.a, 'a', d, items, holidays);
    const b = personDay(patterns.b, 'b', d, items, holidays);
    if (a.off !== null) knownA ||= a.off;
    if (b.off !== null) knownB ||= b.off;
    if (!(a.off && b.off)) continue;
    const rest = items.filter((it) => it.kind !== 'off');
    const planned = rest.filter((it) => it.owner === 'both' && !it.isAnniversary).map((it) => it.title);
    const busy = rest
      .filter((it) => it.owner !== 'both' && it.startTime)
      .map((it) => ({ who: it.owner, title: it.title, startTime: it.startTime, endTime: it.endTime }));
    const allDayBusy = rest.some((it) => it.owner !== 'both' && !it.startTime);
    days.push({
      date: d,
      weekday: weekday(d),
      reasons: { a: a.reason, b: b.reason },
      planned,
      busy,
      free: planned.length ? 'planned' : busy.length || allDayBusy ? 'partial' : 'all',
    });
  }
  const missing = [];
  if (!knownA) missing.push('a');
  if (!knownB) missing.push('b');
  return { days, missing };
}

/**
 * 설정 없이 일정만 보고 한 사람(seat)이 쉬는 날을 짐작한다.
 * 본인 카테고리(또는 제목에 그 사람 이름만 든 '함께' 일정, 예: '예환출근')에 '출근·근무' 일정이 4번 이상(지난 weeks 주~앞으로 6달) 있으면 날짜 방식: 출근 일정이 있는 달에서 출근 없는 날은 쉼.
 * 아니면 지난 weeks 주 동안 그 사람(본인 카테고리 + 함께 카테고리) 일정 중
 *   쉬는 표시: '휴무·연차·휴가…' 일정, 낮 시간(06~16시 시작) 일정
 *   일하는 표시: '출근·근무·당직…' 일정
 * 이 같은 요일에 3번 이상, 일정이 있던 주의 40% 이상 쉬는 표시가 있고 일하는 표시가 그 절반 미만이면 쉬는 요일.
 * 공휴일에 '출근' 일정이 있던 적이 있으면 공휴일에도 일하는 사람으로 본다.
 * → { weekdays, cycle:null, holidays, extraOff:[], extraWork:[], source:'events', seen } | null
 */
export function inferOffPattern(events, categories, seat, today, { weeks = 16, holidays = null, names = null } = {}) {
  const from = addDays(today, -7 * weeks);
  const to = addDays(today, -1);
  // 1) 출근을 날짜마다 일정으로 적는 사람(프리랜서 등): 출근 일정이 있는 달은 출근 없는 날이 쉬는 날
  const ahead = dayIndex(events, categories, from, addDays(today, 183), names);
  const workDates = [...ahead.entries()]
    .filter(([, items]) => items.some((it) => it.owner === seat && it.kind === 'work'))
    .map(([d]) => d)
    .sort();
  if (workDates.length >= 4) {
    const workMonths = [...new Set(workDates.map((d) => d.slice(0, 7)))];
    return { weekdays: [], cycle: null, holidays: true, extraOff: [], extraWork: [], workDates, workMonths, markedOnly: true, source: 'events' };
  }
  // 2) 출근을 안 적는 사람: 요일마다 쉬는 표시를 센다
  const idx = dayIndex(events, categories, from, to, names);
  const off = [0, 0, 0, 0, 0, 0, 0];
  const work = [0, 0, 0, 0, 0, 0, 0];
  const activeWeeks = new Set();
  let workedHoliday = false;
  const hol = holidays ?? holidaysBetween(from, to);
  for (const [d, items] of idx) {
    const own = items.filter((it) => mine(it, seat) && !it.isAnniversary);
    if (!own.length) continue;
    activeWeeks.add(Math.floor(diffDays(d, from) / 7));
    const wd = weekday(d);
    if (own.some((it) => it.kind === 'work')) {
      work[wd]++;
      if (hol[d]) workedHoliday = true;
      continue;
    }
    const offEv = own.some((it) => it.kind === 'off');
    const daytime = own.some((it) => it.kind == null && it.startTime && it.startTime >= '06:00' && it.startTime < '16:00');
    if (offEv || daytime) off[wd]++;
  }
  const w = activeWeeks.size;
  if (w < 4) return null;
  const weekdays = [0, 1, 2, 3, 4, 5, 6].filter((d) => off[d] >= 3 && off[d] >= w * 0.4 && work[d] * 2 < off[d]);
  if (!weekdays.length || weekdays.length > 4) return null;
  return { weekdays, cycle: null, holidays: !workedHoliday, extraOff: [], extraWork: [], source: 'events', seen: off };
}

/** AI 프로필의 사람 정보 → 패턴 */
function profilePattern(person) {
  const wds = Array.isArray(person?.offWeekdays) ? person.offWeekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  if (!wds.length || person.confidence === 'low') return null;
  return { weekdays: [...new Set(wds)].sort(), cycle: null, holidays: person.holidays !== false, extraOff: [], extraWork: [], source: 'ai' };
}

/**
 * 사람별 최종 패턴: 사람이 고친 값(prefs.offPattern) > AI 프로필 > 일정 짐작.
 * members = { a, b } (member 또는 undefined) → { a: pattern|null, b: pattern|null } (pattern.source = 'set'|'ai'|'events')
 */
export function effectivePatterns({ members, events, categories, today, profile }) {
  const names = { a: members.a?.name ?? null, b: members.b?.name ?? null };
  const out = {};
  for (const seat of ['a', 'b']) {
    const m = members[seat];
    if (!m) {
      out[seat] = null;
      continue;
    }
    const set = m.prefs?.offPattern;
    if (set) {
      out[seat] = { ...set, source: 'set' };
      continue;
    }
    // 출근 일정을 날짜마다 적는 사람은 일정이 가장 정확하다 → 그다음 AI 프로필 → 요일 짐작
    const guess = inferOffPattern(events, categories, seat, today, { names });
    out[seat] = guess?.markedOnly ? guess : profilePattern(profile?.people?.[seat]) ?? guess;
  }
  return out;
}

// ---- 둘의 활동 프로필(데이트 제안을 둘에게 맞추려고) ----

const PLACE = /^장소:\s*(.+)$/m;

/** 활동으로 볼 일정: 할 일·기념일·휴무/출근 표시는 뺀다 */
function activityItems(events, categories, from, to) {
  const byId = Object.fromEntries(categories.map((c) => [c.id, c]));
  return expandAll(
    events.filter((e) => byId[e.categoryId]?.kind !== 'todo' && !e.isAnniversary && !kindOf(e.title)),
    from,
    to,
  ).map((o) => ({
    date: o.date,
    time: o.event.startTime,
    owner: ownerOf(o.event, byId),
    title: o.event.title.trim(),
    place: o.event.place?.slice(0, 40) ?? (o.event.memo ?? '').match(PLACE)?.[1]?.trim().slice(0, 40) ?? null,
  }));
}

/** AI 없이 만드는 프로필: 지난 6개월 일정을 활동 묶음(activitiesOf)으로 센다. 일정 하나(회차 하나)는 한 번만. */
export function plainProfile(events, categories, today) {
  const items = activityItems(events, categories, addDays(today, -183), today);
  const count = new Map();
  for (const x of items) {
    for (const what of activitiesOf(x.title)) {
      const c = count.get(what) ?? { what, count: 0, last: x.date, where: null };
      c.count++;
      if (x.date >= c.last) {
        c.last = x.date;
        if (x.place) c.where = x.place;
      }
      count.set(what, c);
    }
  }
  const named = new Set(ACTIVITIES.map(([n]) => n));
  // 묶음에 없는 제목은 세 번 넘게 반복될 때만
  const likes = [...count.values()]
    .filter((c) => (named.has(c.what) ? c.count >= 2 : c.count >= 3))
    .sort((a, b) => b.count - a.count || (b.last > a.last ? 1 : -1))
    .slice(0, 6);
  return { likes, ideas: [], people: {}, summary: '', source: 'events' };
}

/** 프로필을 만들 AI 요청: 지난 6개월 일정(날짜·요일·시각·누구·제목·장소만, 메모 본문은 보내지 않음) */
export function profilePrompt({ events, categories, today, names, upcoming = [] }) {
  const items = activityItems(events, categories, addDays(today, -183), today);
  const offWork = dayIndex(events, categories, addDays(today, -112), today);
  const who = (o) => (o === 'both' ? '[함께]' : AI_LABELS[o]);
  const hide = (t) => hideNames(t, names);
  const lines = items.slice(-400).map((x) => `${x.date} ${WEEKDAYS[weekday(x.date)]} ${x.time ?? '종일'} ${who(x.owner)} ${hide(x.title)}${x.place ? ` @${x.place}` : ''}`);
  const marks = [];
  for (const [d, list] of [...offWork.entries()].sort()) {
    for (const it of list) if (it.kind) marks.push(`${d} ${WEEKDAYS[weekday(d)]} ${who(it.owner)} ${it.kind === 'off' ? '쉼' : '일함'}: ${hide(it.title)}`);
  }
  return {
    kind: 'freeTime.profile',
    effort: 'medium',
    maxTokens: 4000,
    system: [
      '너는 두 사람(연인·부부·친구·가족 등)이 함께 쓰는 캘린더 앱의 도우미야. 두 사람의 지난 일정을 보고 생활 패턴을 정리해.',
      '1) 사람마다 고정으로 쉬는 요일(0=일 … 6=토)을 짐작해. 낮 시간에 여가·개인 일정이 반복되는 요일, 휴무·연차 표시, 출근 표시를 근거로. 근거가 약하면 confidence 를 low 로.',
      '2) 둘이 실제로 자주 함께 한 활동(예: 등산, 러닝, 전시)을 횟수와 함께. 일정에 없는 활동은 지어내지 마.',
      '3) 그 패턴에 맞는 다음에 둘이 함께 할 일 제안 3개를 짧게(20자 안쪽). 해 온 활동의 연장선으로(새 코스·새 장소·계절에 맞게). 둘이 해 본 적 없는 쇼핑·카페 같은 흔한 제안은 하지 마. 선물 제안도 하지 마.',
      '4) summary: 두 사람 패턴 한 문장, 해요체.',
    ].join('\n'),
    content: [
      {
        type: 'text',
        text: [
          `오늘: ${today} (${WEEKDAYS[weekday(today)]})`,
          `두 사람: a=${AI_LABELS.a}, b=${AI_LABELS.b}(부를 때는 이 표시 그대로)`,
          upcoming.length ? `다가오는 둘 다 쉬는 날: ${upcoming.join(', ')}` : '',
          '',
          '쉼/일함 표시 일정(지난 16주):',
          ...(marks.length ? marks.slice(-200) : ['(없음)']),
          '',
          '활동 일정(지난 6개월):',
          ...(lines.length ? lines : ['(없음)']),
        ].join('\n'),
      },
    ],
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['people', 'likes', 'ideas', 'summary'],
      properties: {
        people: {
          type: 'object',
          additionalProperties: false,
          required: ['a', 'b'],
          properties: Object.fromEntries(
            ['a', 'b'].map((k) => [
              k,
              {
                type: 'object',
                additionalProperties: false,
                required: ['offWeekdays', 'confidence', 'holidays'],
                properties: {
                  offWeekdays: { type: 'array', items: { type: 'integer' } },
                  confidence: { type: 'string', enum: ['high', 'low'] },
                  holidays: { type: 'boolean', description: '공휴일에도 쉬는지' },
                },
              },
            ]),
          ),
        },
        likes: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['what', 'count', 'where'],
            properties: { what: { type: 'string' }, count: { type: 'integer' }, where: { type: 'string', description: '자주 간 곳, 없으면 빈 문자열' } },
          },
        },
        ideas: { type: 'array', items: { type: 'string' } },
        summary: { type: 'string' },
      },
    },
  };
}

/** AI 프로필 검사 */
export function cleanProfile(raw) {
  const person = (p) => ({
    offWeekdays: Array.isArray(p?.offWeekdays) ? [...new Set(p.offWeekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [],
    confidence: p?.confidence === 'high' ? 'high' : 'low',
    holidays: p?.holidays !== false,
  });
  const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  return {
    people: { a: person(raw?.people?.a), b: person(raw?.people?.b) },
    likes: (Array.isArray(raw?.likes) ? raw.likes : [])
      .filter((l) => str(l?.what, 20))
      .slice(0, 6)
      .map((l) => ({ what: str(l.what, 20), count: Number.isInteger(l.count) ? Math.max(0, l.count) : 0, where: str(l.where, 40) || null })),
    ideas: (Array.isArray(raw?.ideas) ? raw.ideas : []).map((x) => str(x, 30)).filter(Boolean).slice(0, 3),
    summary: str(raw?.summary, 200),
    source: 'ai',
  };
}

/** 프로필로 만든 제안 한 마디(알림용) */
export function profileIdea(profile, n = 0) {
  if (profile?.ideas?.length) return profile.ideas[n % profile.ideas.length];
  const top = profile?.likes?.[0];
  if (!top) return null;
  return top.where ? `${top.where} ${top.what}` : `요즘 자주 한 ${top.what}`;
}

/**
 * 지난 일정에서 고정 휴무 요일을 알아챈다(패턴을 아직 안 정한 사람에게 "월요일마다 쉬시나 봐요" 묻기용).
 * today 기준 지난 weeks 주 동안 '휴무·연차…' 일정이 같은 요일에 3번 이상, 그리고 그 기간 주의 절반 이상이면 그 요일.
 * → { weekdays:[1], seen:{1:5}, weeks } | null
 */
export function guessWeekdays(events, categories, who, today, weeks = 12) {
  const from = addDays(today, -7 * weeks);
  const to = addDays(today, 27);
  const idx = dayIndex(events, categories, from, to);
  const seen = {};
  const workSeen = {};
  for (const [d, items] of idx) {
    const own = items.filter((it) => mine(it, who) && it.owner !== 'both');
    if (own.some((it) => it.kind === 'off')) seen[weekday(d)] = (seen[weekday(d)] ?? 0) + 1;
    if (own.some((it) => it.kind === 'work')) workSeen[weekday(d)] = (workSeen[weekday(d)] ?? 0) + 1;
  }
  const dates = [...idx.keys()].filter((d) => (idx.get(d) ?? []).some((it) => mine(it, who) && it.owner !== 'both' && it.kind === 'off')).sort();
  if (!dates.length) return null;
  const span = Math.max(1, Math.ceil((diffDays(dates[dates.length - 1], dates[0]) + 1) / 7));
  const weekdays = Object.keys(seen)
    .map(Number)
    .filter((wd) => seen[wd] >= 3 && seen[wd] >= span * 0.5 && (workSeen[wd] ?? 0) < seen[wd] / 3)
    .sort();
  return weekdays.length ? { weekdays, seen, weeks: span } : null;
}

const fmt = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}(${WEEKDAYS[weekday(d)]})`;

/** 다음 주(월~일) 둘 다 쉬는 날 알림 문구. 보낼 게 없으면 null. today 는 KST 날짜. */
export function weeklyNudge(result, today, idea = null) {
  const wd = weekday(today);
  const nextMon = addDays(today, ((8 - wd) % 7) || 7);
  const nextSun = addDays(nextMon, 6);
  const days = result.days.filter((x) => x.date >= nextMon && x.date <= nextSun && x.free !== 'planned');
  if (!days.length) return null;
  const list = days.map((x) => fmt(x.date)).join(', ');
  return {
    title: '다음 주 둘 다 쉬는 날',
    body: idea
      ? `${list}${days.length === 1 ? '에' : ''} 둘 다 쉬어요. ${idea} 어때요?`
      : days.length === 1 ? `${list}에 둘 다 쉬어요. 함께 할 계획 세워 볼까요?` : `${list} 둘 다 쉬어요. 어디 갈지 정해 볼까요?`,
    date: days[0].date,
    url: `/free?d=${days[0].date}`,
  };
}

/** AI 없이 하는 답(키가 없거나 한도를 넘었을 때). */
export function plainAnswer(result, names = { a: '나', b: '상대방' }) {
  if (result.missing.length) {
    const who = result.missing.map((r) => names[r]).join('·');
    return `아직 일정이 적어서 ${who}님이 쉬는 날을 모르겠어요. '휴무'·'연차' 같은 일정이나 쉬는 날 약속이 쌓이면 알아서 파악해요.`;
  }
  const open = result.days.filter((x) => x.free !== 'planned');
  if (!open.length) return '이 기간에는 둘 다 쉬는 날이 없어요.';
  const list = open.slice(0, 8).map((x) => fmt(x.date) + (x.free === 'partial' ? ' (일정 조금 있음)' : '')).join(', ');
  return `둘 다 쉬는 날은 ${list}${open.length > 8 ? ` 외 ${open.length - 8}일` : ''}이에요.`;
}

/** AI 없이 답할 때 질문의 '이번 달·다음 달·이번 주·다음 주·주말'만 알아듣는다 */
export function scopeDays(result, q, today) {
  const ym = today.slice(0, 7);
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const nextYm = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  const wd = weekday(today);
  const thisMon = addDays(today, -((wd + 6) % 7));
  let days = result.days;
  if (/다음\s*달/.test(q)) days = days.filter((x) => x.date.startsWith(nextYm));
  else if (/이번\s*달|이달/.test(q)) days = days.filter((x) => x.date.startsWith(ym));
  else if (/다음\s*주/.test(q)) days = days.filter((x) => x.date >= addDays(thisMon, 7) && x.date <= addDays(thisMon, 13));
  else if (/이번\s*주/.test(q)) days = days.filter((x) => x.date <= addDays(thisMon, 6));
  if (/주말/.test(q)) days = days.filter((x) => x.weekday === 0 || x.weekday === 6);
  return { ...result, days };
}

/** 질문에 답할 범위: 오늘부터 다음 달 말까지(질문이 더 먼 달을 말해도 AI 가 그 안에서 고른다). 최대 92일. */
export function askRange(today) {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const ny = m >= 11 ? y + 1 : y;
  const nm = ((m + 1) % 12) + 1; // 다다음 달
  const firstOfAfterNext = `${ny}-${String(nm).padStart(2, '0')}-01`;
  const end = addDays(firstOfAfterNext, -1);
  return { from: today, to: diffDays(end, today) > 92 ? addDays(today, 92) : end };
}

/** AI 에 넘길 요청(source/server/ai.js 의 aiJson 모양). 일정 제목은 그날 둘이 함께 잡은 것·개인 시간 일정만 넘긴다. */
export function askPrompt({ q, today, result, names, region, profile }) {
  const hide = (t) => hideNames(t, names);
  const lines = result.days.map((x) => {
    const bits = [`${x.date} ${WEEKDAYS[x.weekday]}`];
    if (x.planned.length) bits.push(`이미 함께: ${hide(x.planned.join(', '))}`);
    for (const b of x.busy) bits.push(`${AI_LABELS[b.who]} ${b.startTime}${b.endTime ? `~${b.endTime}` : ''} ${hide(b.title)}`);
    return '- ' + bits.join(' / ');
  });
  return {
    kind: 'freeTime.ask',
    effort: 'low',
    maxTokens: 2000,
    system: [
      '너는 두 사람(연인·부부·친구·가족 등)이 함께 쓰는 캘린더 앱의 도우미야. 두 사람이 둘 다 쉬는 날을 묻거나 함께 할 날을 고를 때 답해.',
      '아래 "둘 다 쉬는 날" 목록은 앱이 계산한 사실이야. 목록에 없는 날을 쉬는 날이라고 하지 마.',
      '질문이 목록 기간 밖을 물으면 그 기간은 아직 못 본다고 짧게 말해.',
      '답은 친근한 해요체, 두세 문장. 날짜는 "12월 14일(월)" 꼴로.',
      '함께 할 일 제안은 "둘이 해 온 것" 목록에 맞춰(같은 활동의 새 코스·새 장소·계절에 맞게) 하나씩. 둘이 해 본 적 없는 쇼핑·카페 같은 흔한 제안이나 선물 제안은 하지 마.',
      '그날 일정 사이 빈 시간·요일(평일이면 덜 붐빔)도 고려해. 장소를 모르면 장소 이름을 지어내지 마.',
    ].join('\n'),
    content: [
      {
        type: 'text',
        text: [
          `오늘: ${today} (${WEEKDAYS[weekday(today)]}), 시간대 Asia/Seoul`,
          `두 사람: ${AI_LABELS.a}, ${AI_LABELS.b}(부를 때는 이 표시 그대로)${region ? ` / 사는 곳: ${region}` : ''}`,
          `둘이 해 온 것: ${profile?.likes?.length ? profile.likes.map((l) => `${l.what}${l.where ? `(${l.where})` : ''} ${l.count}번`).join(', ') : '(모름)'}`,
          profile?.summary ? `패턴: ${hide(profile.summary)}` : '',
          `둘 다 쉬는 날(${result.days.length ? '' : '없음'}):`,
          ...lines,
          '',
          `질문: ${hide(q)}`,
        ].join('\n'),
      },
    ],
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['answer', 'picks'],
      properties: {
        answer: { type: 'string', description: '질문에 대한 답, 두세 문장' },
        picks: {
          type: 'array',
          description: '추천하는 날 최대 3개',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['date', 'idea'],
            properties: {
              date: { type: 'string', description: 'YYYY-MM-DD, 목록에 있는 날만' },
              idea: { type: 'string', description: '둘이 함께 할 아이디어 한 줄(일정 제목으로 쓸 수 있게 20자 안쪽)' },
            },
          },
        },
      },
    },
  };
}

/** AI 답을 검사: 목록에 없는 날은 버린다. */
export function cleanAiAnswer(raw, result) {
  const ok = new Set(result.days.map((x) => x.date));
  const answer = typeof raw?.answer === 'string' ? raw.answer.slice(0, 600) : '';
  const picks = (Array.isArray(raw?.picks) ? raw.picks : [])
    .filter((p) => p && ok.has(p.date) && typeof p.idea === 'string')
    .slice(0, 3)
    .map((p) => ({ date: p.date, idea: p.idea.slice(0, 40) }));
  return { answer, picks };
}
