// 탭 달력(2026-12-23 사용자: "아예 탭으로 별도의 달력들을 만들어 각각의 달력을 쓰는 방식", "일정엔 안 보이게", "일정처럼 항목을 표시").
// 되풀이되는 날을 일정 달력에 섞지 않고 달력 위 탭에서 따로 넣고 본다.
// 미리 들어 있는 달력은 없다(같은 날 사용자: "지금의 요구사항만 충족… 확장성이 전혀 없어. 출근 달력은 공통이 아니잖아? 더 생길 수도 있으니").
// 달력마다 정하는 것: 찍을 것(items: 주간·야간·비번처럼 하루에 하나) · 누구 기록(who: 각자/함께) · 쉬는 날 찾기에 쓰기(busy) · 숨기기(hidden).
// 종류(kind)는 셋(같은 날 저녁 사용자: "기본 일정 달력이랑 똑같이 가자", "템플릿에 기본 달력이랑 생리 주기, 원 하나 찍는 달력"):
//   events = 기본 달력. tab 표시가 붙은 카테고리 하나가 달력 하나다. 일정 달력과 같은 화면·같은 일정 편집을 쓰고, 그 일정은 일정 달력에서 빠진다.
//   mark   = 원 하나 찍는 달력. 날짜 아래 원 하나, 두 번 눌러 찍고 지운다.
//   period = 생리 주기. 날짜 아래 원(생리·예정·가임기·배란일).
// 서버(server/features/cal-tabs.js)·웹·미리보기가 같은 함수를 쓰고, 앱은 domain/CalTabs.kt 에 같은 규칙을 둔다.
//
// 넣은 날은 사람마다 member.prefs.marks 에 둔다: cals[달력 id] (찍을 것이 여럿이면 둘째부터 cals['달력 id.찍을 것 id']), 생리는 period.
// 예전 출근 밑줄(marks.dates)은 id 'work' 인 달력으로 이어 보인다(옛 앱도 그대로 읽고 쓴다). 누구 것이든 둘 다 넣고 뺄 수 있다.
import { addDays, diffDays } from './dates';
import { STICKER_MAX, stickersOf } from './marks';
import { PERIOD_SEG_LABEL, periodDay, periodDayText, periodSegs, periodSummary } from './period';
import type { CalTab, CalTabItem, ColorName, MemberPrefs, Occurrence, CalEvent } from './types';

/** 예전 출근 밑줄(marks.dates)을 잇는 달력 id. 새로 만드는 달력에는 쓰지 않는다 */
export const WORK_TAB = 'work';
export const PERIOD_TAB = 'period';
export const TAB_NAME_MAX = 8;
export const ITEM_NAME_MAX = 6;
/** 달력 하나에 둘 수 있는 '찍을 것' 수 */
export const ITEM_MAX = 8;
/** 달력 수는 화면에서 막지 않는다. 저장 크기를 지키는 넉넉한 끝만 둔다 */
export const TAB_MAX = 30;
/** 달력 하나의 한 자리에 남겨 두는 날 수와 기간(생리는 주기를 읽어야 해서 2년) */
export const TAB_DAYS_MAX = 400;
/** 첫 '찍을 것'의 id. 달력의 원래 자리(cals[달력 id])를 그대로 쓴다: 한 가지로 쓰다 여러 가지로 나눠도 넣어 둔 날이 남는다 */
export const BASE_ITEM = '0';
const KEEP = 366;
const KEEP_PERIOD = 731;
const PALETTE: ColorName[] = ['blue', 'green', 'orange', 'purple', 'teal', 'pink', 'brown', 'indigo', 'mint', 'yellow'];

export interface TabMember {
  userId: string;
  prefs?: MemberPrefs;
}

const uniq = (xs: readonly string[]) => [...new Set(xs)].sort();

/** 기본 달력이 되는 카테고리에서 읽는 것 */
export interface TabCat {
  id: string;
  name: string;
  color: ColorName;
  kind?: string;
  sort?: number;
  tab?: boolean;
}

function storedTabs(members: readonly TabMember[]): CalTab[] {
  const saved = members.map((m) => m.prefs?.calTabs).filter((t) => !!t && Array.isArray(t.list)).sort((a, b) => (a!.at < b!.at ? 1 : -1))[0];
  if (saved) return saved.list;
  const marks = members.map((m) => m.prefs?.marks);
  const work = marks.filter((m) => !!m?.dates?.length);
  const out: CalTab[] = [];
  if (work.length) out.push({ id: WORK_TAB, name: work[0]?.name?.trim().slice(0, TAB_NAME_MAX) || '출근', kind: 'mark', color: 'blue', ...(work.some((m) => m?.work !== false) ? { busy: true } : {}) });
  if (marks.some((m) => !!m?.period?.length)) out.push({ id: PERIOD_TAB, name: '생리', kind: 'period', color: 'red' });
  return out;
}

/**
 * 지금 쓰는 탭 달력(순서대로). 한 번도 정한 적이 없으면 예전에 해 둔 출근 밑줄·생리 기록이 있는 것만 달력으로 보인다.
 * cats(카테고리)를 주면 기본 달력(tab 표시가 붙은 카테고리)을 끼운다: 저장해 둔 순서·숨기기 자리에, 아직 자리가 없으면 맨 뒤에. 이름·색은 늘 카테고리 것.
 * cats 를 주지 않으면 원 찍는 달력·생리 달력만 돌려준다(날짜를 찍는 규칙은 이것만 본다).
 */
export function calTabsOf(members: readonly TabMember[], cats?: readonly TabCat[]): CalTab[] {
  const list = storedTabs(members);
  if (!cats) return list.filter((t) => t.kind !== 'events');
  const tabCats = cats.filter((c) => c.tab && c.kind !== 'todo').sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  const asTab = (c: TabCat, old?: CalTab): CalTab => ({ id: c.id, name: c.name, kind: 'events', color: c.color, ...(old?.hidden ? { hidden: true } : {}) });
  const out = list.flatMap((t) => {
    if (t.kind !== 'events') return [t];
    const c = tabCats.find((x) => x.id === t.id);
    return c ? [asTab(c, t)] : [];
  });
  for (const c of tabCats) if (!out.some((t) => t.id === c.id)) out.push(asTab(c));
  return out;
}

/** 탭 줄에 보이는 달력(숨긴 것 빼고). 지금 보고 있는 달력은 숨긴 것이어도 제자리에 보인다 */
export const shownTabs = (tabs: readonly CalTab[], current = ''): CalTab[] => tabs.filter((t) => !t.hidden || t.id === current);

/** 두 사람이 한 기록을 같이 쓰는 달력인지(생리는 늘 함께) */
export const isTogether = (tab: CalTab): boolean => tab.kind === 'period' || tab.who === 'together';

/** 날짜를 두는 자리 하나: 찍을 것이 없으면 달력 자체 */
export interface TabSlot {
  key: string;
  item: CalTabItem | null;
}

export const itemKey = (tabId: string, itemId?: string | null): string => (!itemId || itemId === BASE_ITEM ? tabId : `${tabId}.${itemId}`);

export function tabSlots(tab: CalTab): TabSlot[] {
  const items = tab.kind === 'period' ? [] : (tab.items ?? []);
  return items.length ? items.map((item) => ({ key: itemKey(tab.id, item.id), item })) : [{ key: tab.id, item: null }];
}

/** 한 사람이 그 자리(달력 id 또는 '달력 id.찍을 것 id')에 넣은 날 */
export function tabDays(prefs: MemberPrefs | undefined, key: string): string[] {
  const m = prefs?.marks;
  return (key === WORK_TAB ? m?.dates : key === PERIOD_TAB ? m?.period : m?.cals?.[key]) ?? [];
}

/** 두 사람 것을 합친 날(생리는 누가 넣었든 하나의 기록으로 본다) */
export const allTabDays = (members: readonly TabMember[], key: string): string[] => uniq(members.flatMap((m) => tabDays(m.prefs, key)));

/** 한 기록(각자면 who 의 것, 함께면 두 사람 것을 합쳐)에서 날짜마다 찍힌 것 */
export function tabRecord(tab: CalTab, members: readonly TabMember[], who: string | null | undefined): Map<string, TabSlot> {
  const out = new Map<string, TabSlot>();
  const people = isTogether(tab) ? members : members.filter((m) => m.userId === who);
  for (const s of tabSlots(tab)) for (const m of people) for (const d of tabDays(m.prefs, s.key)) if (!out.has(d)) out.set(d, s);
  return out;
}

function withDays(prefs: MemberPrefs | undefined, key: string, dates: string[]): MemberPrefs {
  const marks = { name: '출근', work: true, dates: [], days: {}, ...prefs?.marks };
  if (key === WORK_TAB) marks.dates = dates;
  else if (key === PERIOD_TAB) {
    if (dates.length) marks.period = dates;
    else delete marks.period;
  } else {
    const cals = { ...marks.cals };
    if (dates.length) cals[key] = dates;
    else delete cals[key];
    if (Object.keys(cals).length) marks.cals = cals;
    else delete marks.cals;
  }
  return { ...prefs, marks };
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * 날짜 넣고 빼기 → 바뀐 사람들(prefs 를 갈아 끼운 줄).
 * 각자 쓰는 달력은 who 의 것에만. 함께 쓰는 달력(생리 포함)은 넣기는 who 줄에, 빼기는 두 사람 모두에게서.
 * 하루에 하나: item 을 넣으면 그 기록의 그날 다른 '찍을 것'은 빠진다. item 이 없으면 넣기는 첫 번째 것에, 빼기는 늘 모든 것에서.
 */
export function editTabDays<T extends TabMember>(members: readonly T[], who: string, p: { id: string; item?: string | null; add?: string[]; remove?: string[] }, today: string): T[] {
  const tab = calTabsOf(members).find((t) => t.id === p.id);
  if (!tab) return [];
  const slots = tabSlots(tab);
  const target = slots.find((s) => s.item && s.item.id === p.item) ?? slots[0];
  const together = isTogether(tab);
  const add = new Set(p.add ?? []);
  const remove = new Set(p.remove ?? []);
  const oldest = addDays(today, -(tab.kind === 'period' ? KEEP_PERIOD : KEEP));
  // 함께 쓰는 기록에서 상대 줄에 이미 같은 것으로 들어 있는 날은 내 줄에 또 넣지 않는다
  const theirs = new Set(together ? members.filter((m) => m.userId !== who).flatMap((m) => tabDays(m.prefs, target.key)) : []);
  const out: T[] = [];
  for (const m of members) {
    const mine = m.userId === who;
    if (!mine && !together) continue;
    let prefs = m.prefs;
    for (const s of slots) {
      const now = uniq(tabDays(prefs, s.key));
      const put = s !== target ? now.filter((d) => !add.has(d)) : mine ? uniq([...now, ...[...add].filter((d) => !theirs.has(d))]) : now;
      const next = put.filter((d) => !remove.has(d) && d >= oldest);
      if (!same(now, next) || now.length !== tabDays(prefs, s.key).length) prefs = withDays(prefs, s.key, next);
    }
    if (prefs !== m.prefs) out.push({ ...m, prefs });
  }
  return out;
}

/** 날짜 스티커 하나 붙이고 떼기. 떼기는 누가 붙였든 떨어진다. 하루에 두 사람 합쳐 STICKER_MAX 개까지 */
export function editSticker<T extends TabMember>(members: readonly T[], me: string, p: { date: string; emoji: string; on: boolean }): T[] {
  const has = members.map((m) => stickersOf(m.prefs?.marks)[p.date] ?? []);
  if (p.on && (has.flat().includes(p.emoji) || new Set(has.flat()).size >= STICKER_MAX)) return [];
  const out: T[] = [];
  members.forEach((m, i) => {
    const next = p.on ? (m.userId === me ? [...has[i], p.emoji] : has[i]) : has[i].filter((e) => e !== p.emoji);
    if (next.length === has[i].length) return;
    const days = { ...m.prefs?.marks?.days };
    if (next.length) days[p.date] = next;
    else delete days[p.date];
    out.push({ ...m, prefs: { ...m.prefs, marks: { name: '출근', work: true, dates: [], ...m.prefs?.marks, days } } });
  });
  return out;
}

/** 화면에서 고친 달력(색은 고르지 않는다) */
export interface TabDraft {
  id: string;
  name: string;
  kind?: CalTab['kind'];
  items?: { id: string; name: string; rest?: boolean }[];
  who?: CalTab['who'];
  busy?: boolean;
  hidden?: boolean;
}

const nextColor = (used: ReadonlySet<ColorName>, n: number): ColorName => PALETTE.find((c) => !used.has(c)) ?? PALETTE[n % PALETTE.length];

/** 아직 안 쓴 '찍을 것' id: '0', '1', '2' … (첫 번째는 달력의 원래 자리를 이어 쓴다) */
export function newItemId(items: readonly { id: string }[]): string {
  for (let i = 0; ; i++) if (!items.some((x) => x.id === String(i))) return String(i);
}

/**
 * 저장할 모양으로 다듬는다: 이름 자르기, 찍을 것 정리(빈 이름·같은 이름 빼기), 색 정하기. 이름이 비면 null.
 * 이미 있는 달력이면 종류와 색은 그대로. 서버와 화면이 같은 함수를 써서 먼저 보인 모양과 저장된 모양이 같다.
 */
export function cleanTab(tabs: readonly CalTab[], raw: TabDraft): CalTab | null {
  const old = tabs.find((t) => t.id === raw.id);
  // 기본 달력은 카테고리가 본체라 여기서는 탭 줄에서 숨기기만 바꾼다(이름·색은 카테고리에서)
  if (old?.kind === 'events') return { id: old.id, name: old.name, kind: 'events', color: old.color, ...(raw.hidden ? { hidden: true } : {}) };
  if (raw.kind === 'events') return null;
  const kind = old?.kind ?? (raw.kind === 'period' ? 'period' : 'mark');
  const name = String(raw.name ?? '').trim().slice(0, TAB_NAME_MAX);
  if (!name) return null;
  const color = old?.color ?? (kind === 'period' ? 'red' : nextColor(new Set(tabs.map((t) => t.color)), tabs.length));
  const tab: CalTab = { id: raw.id, name, kind, color };
  if (raw.hidden) tab.hidden = true;
  if (kind === 'period') return tab;
  const items: CalTabItem[] = [];
  for (const it of raw.items ?? []) {
    const id = String(it?.id ?? '');
    const itemName = String(it?.name ?? '').trim().slice(0, ITEM_NAME_MAX);
    if (!/^[0-9a-z]{1,8}$/.test(id) || !itemName || items.length >= ITEM_MAX || items.some((x) => x.id === id || x.name === itemName)) continue;
    const was = old?.items?.find((x) => x.id === id);
    const used = new Set<ColorName>([color, ...items.map((x) => x.color)]);
    items.push({ id, name: itemName, color: was?.color ?? (items.length ? nextColor(used, items.length) : color), ...(raw.busy && it.rest ? { rest: true } : {}) });
  }
  if (items.length) tab.items = items;
  if (raw.who === 'together') tab.who = 'together';
  if (raw.busy) tab.busy = true;
  return tab;
}

/** 달력 목록을 내 줄에 두고 상대 줄의 옛 목록은 지운다(시계가 조금 달라도 마지막에 바꾼 것이 남게) → 바뀐 사람들 */
function withTabs<T extends TabMember>(before: readonly T[], members: readonly T[], me: string, list: CalTab[], at: string): T[] {
  const next = members.map((m) => {
    if (m.userId === me) return { ...m, prefs: { ...m.prefs, calTabs: { at, list } } };
    if (!m.prefs?.calTabs) return m;
    const { calTabs: _old, ...prefs } = m.prefs;
    return { ...m, prefs };
  });
  return next.filter((m, i) => m !== before[i]);
}

/**
 * 달력 만들기·고치기(같은 id 면 갈아 끼운다). tab 은 cleanTab 을 거친 것.
 * 없앤 '찍을 것'에 넣어 둔 날은 같이 지운다. 옛 출근 달력의 이름·쉬는 날 스위치는 옛 앱이 읽는 marks 에도 넣는다.
 */
export function saveTab<T extends TabMember>(members: readonly T[], me: string, tab: CalTab, at: string, cats: readonly TabCat[] = []): T[] {
  const tabs = calTabsOf(members, cats);
  const old = tabs.find((t) => t.id === tab.id);
  const list = old ? tabs.map((t) => (t.id === tab.id ? tab : t)) : [...tabs, tab];
  const keep = new Set(tabSlots(tab).map((s) => s.key));
  const gone = old ? tabSlots(old).map((s) => s.key).filter((k) => !keep.has(k)) : [];
  const next = members.map((m) => {
    let prefs = m.prefs;
    for (const k of gone) if (tabDays(prefs, k).length) prefs = withDays(prefs, k, []);
    const marks = prefs?.marks;
    if (tab.id === WORK_TAB && marks && (marks.name !== tab.name || marks.work !== !!tab.busy)) prefs = { ...prefs, marks: { ...marks, name: tab.name, work: !!tab.busy } };
    return prefs === m.prefs ? m : { ...m, prefs };
  });
  return withTabs(members, next, me, list, at);
}

/** 달력 지우기: 두 사람이 넣은 날도 같이 지운다 */
export function deleteTab<T extends TabMember>(members: readonly T[], me: string, id: string, at: string, cats: readonly TabCat[] = []): T[] {
  const tabs = calTabsOf(members, cats);
  const keys = tabs.filter((t) => t.id === id).flatMap((t) => tabSlots(t).map((s) => s.key));
  const next = members.map((m) => {
    let prefs = m.prefs;
    for (const k of keys) if (tabDays(prefs, k).length) prefs = withDays(prefs, k, []);
    return prefs === m.prefs ? m : { ...m, prefs };
  });
  return withTabs(members, next, me, tabs.filter((t) => t.id !== id), at);
}

/** 달력 순서 바꾸기: ids 순서대로, 빠진 것은 원래 순서로 뒤에 */
export function orderTabs<T extends TabMember>(members: readonly T[], me: string, ids: readonly string[], at: string, cats: readonly TabCat[] = []): T[] {
  const tabs = calTabsOf(members, cats);
  const at0 = (t: CalTab) => (ids.includes(t.id) ? ids.indexOf(t.id) : ids.length + tabs.indexOf(t));
  return withTabs(members, members, me, [...tabs].sort((a, b) => at0(a) - at0(b)), at);
}

/**
 * 쉬는 날 찾기가 '바쁜 날'로 보는 날: '쉬는 날 찾기에 쓰기'를 켠 달력에 그 사람이 넣은 날(함께 쓰는 달력이면 두 사람 모두).
 * 찍을 것 가운데 쉬는 날로 표시한 것(비번 등)은 뺀다.
 */
export function busyDays(members: readonly TabMember[], userId: string | null | undefined): string[] {
  const out: string[] = [];
  for (const tab of calTabsOf(members)) {
    if (!tab.busy || tab.kind === 'period') continue;
    const people = isTogether(tab) ? members : members.filter((m) => m.userId === userId);
    for (const s of tabSlots(tab)) if (!s.item?.rest) for (const m of people) out.push(...tabDays(m.prefs, s.key));
  }
  return uniq(out);
}

/** 탭 달력의 막대 하나를 일정 막대와 같은 자리에 그리려고 만든 가짜 일정 */
export interface TabBar extends Occurrence {
  color: ColorName;
  /** 예정(짐작)이라 점선 테두리로 */
  soft?: boolean;
}

const bar = (key: string, title: string, date: string, endDate: string, color: ColorName, soft = false): TabBar => ({
  event: { id: key, title, startDate: date, endDate, startTime: null, endTime: null } as CalEvent,
  date,
  endDate,
  key: `${key}:${date}`,
  color,
  ...(soft ? { soft } : {}),
});

const SEG_COLOR = { rec: 'red', pred: 'red', fertile: 'teal', ovul: 'purple' } as const;

type Named = TabMember & { name?: string };
const nameOf = (m: Named) => m.name?.trim() || '상대방';

/**
 * 그 달력에 그릴 막대. 날짜를 찍는 달력은 하루에 하나씩, 글자는 찍은 것 이름(한 가지면 달력 이름).
 * 각자 쓰는 달력을 둘 다 쓰면 사람 이름을 붙이고(내 것은 제 색, 상대 것은 회색), 함께 쓰는 달력은 누가 넣었든 같은 막대.
 * 생리 달력은 이어진 막대: 생리 · 생리 예정(점선) · 가임기 · 배란일.
 */
export function tabBars(tab: CalTab, members: readonly Named[], me: string | null, today: string): TabBar[] {
  if (tab.kind === 'events') return [];
  if (tab.kind === 'period') {
    return periodSegs(allTabDays(members, tab.id), today).map((s, i, all) => {
      // 배란일 뒤 하루짜리 가임기에는 글자를 또 쓰지 않는다
      const tail = s.kind === 'fertile' && all[i - 1]?.kind === 'ovul';
      return bar(`~${s.kind}`, tail ? '' : PERIOD_SEG_LABEL[s.kind], s.start, s.end, SEG_COLOR[s.kind], s.kind === 'pred');
    });
  }
  const slots = tabSlots(tab);
  const together = isTogether(tab);
  const both = !together && members.filter((m) => slots.some((s) => tabDays(m.prefs, s.key).length)).length > 1;
  const order = [...members].sort((a, b) => Number(b.userId === me) - Number(a.userId === me));
  const seen = new Set<string>();
  const out: TabBar[] = [];
  for (const m of order) {
    const who = together ? '' : m.userId;
    for (const s of slots) {
      for (const d of tabDays(m.prefs, s.key)) {
        if (seen.has(`${who}:${d}`)) continue;
        seen.add(`${who}:${d}`);
        const title = s.item ? (both ? `${nameOf(m)} ${s.item.name}` : s.item.name) : both ? nameOf(m) : tab.name;
        out.push(bar(`~${tab.id}-${s.item?.id ?? ''}-${who}`, title, d, d, together || m.userId === me ? (s.item?.color ?? tab.color) : 'gray'));
      }
    }
  }
  return out;
}

/** 날짜 아래에 그리는 원 하나. kind: 생리 달력은 rec(생리)·pred(생리 예정)·fertile(가임기)·ovul(배란일), 원 찍는 달력은 mine(내 것·함께 쓰는 것)·theirs(상대 것) */
export interface TabDot {
  kind: 'rec' | 'pred' | 'fertile' | 'ovul' | 'mine' | 'theirs';
  color: ColorName;
  label: string;
}

/**
 * 원 찍는 달력·생리 달력의 날짜마다 그릴 원(2026-12-23 사용자: 삼성 헬스 여성 건강 달력처럼 날짜마다 원, "다만 원이 날짜 아래쪽으로").
 * 원 찍는 달력은 하루에 원 하나(각자 쓰는 달력을 둘 다 쓰면 내 것 + 상대 것 회색). 막대(tabBars)와 같은 기록을 날짜별로 편 것이다.
 */
export function tabDots(tab: CalTab, members: readonly Named[], me: string | null, today: string): Map<string, TabDot[]> {
  const out = new Map<string, TabDot[]>();
  for (const b of tabBars(tab, members, me, today)) {
    const seg = b.event.id.slice(1) as TabDot['kind'];
    const kind: TabDot['kind'] = tab.kind === 'period' ? seg : b.color === 'gray' ? 'theirs' : 'mine';
    for (let d = b.date; d <= b.endDate; d = addDays(d, 1)) {
      const list = out.get(d) ?? [];
      if (tab.kind === 'period' && list.length) continue;
      list.push({ kind, color: b.color, label: tab.kind === 'period' ? PERIOD_SEG_LABEL[seg as keyof typeof PERIOD_SEG_LABEL] : b.event.title });
      out.set(d, list);
    }
  }
  return out;
}

/**
 * 일정 달력의 고른 날 한 줄에 말로 알릴 것: '지우·하늘 운동', '근무 야간', '지우 야간 · 하늘 비번'. 없으면 빈 글.
 * 일정 달력 칸에는 탭 달력이 보이지 않아서 이 줄로만 알린다. 생리는 lib/period.ts 의 periodLabel 을 쓴다.
 */
export function tabDayLabel(tab: CalTab, members: readonly Named[], me: string | null, date: string): string {
  if (tab.kind !== 'mark') return '';
  const one = (s: TabSlot) => (s.item ? `${tab.name} ${s.item.name}` : tab.name);
  if (isTogether(tab) || members.length < 2) {
    const s = tabRecord(tab, members, me).get(date);
    return s ? one(s) : '';
  }
  const hits = [...members]
    .sort((a, b) => Number(b.userId === me) - Number(a.userId === me))
    .map((m) => ({ m, s: tabRecord(tab, members, m.userId).get(date) }))
    .filter((x): x is { m: Named; s: TabSlot } => !!x.s);
  if (!hits.length) return '';
  if (!hits[0].s.item) return `${hits.map((x) => nameOf(x.m)).join('·')} ${tab.name}`;
  // 내 것만 있으면 '근무 야간', 상대 것이 끼면 이름으로 '지우 야간 · 하늘 비번'
  return hits.length === 1 && hits[0].m.userId === me ? one(hits[0].s) : hits.map((x) => `${nameOf(x.m)} ${x.s.item?.name}`).join(' · ');
}

/** 이 달에 넣은 날 수 */
export const countInMonth = (days: readonly string[], ym: string): number => days.filter((d) => d.startsWith(ym)).length;

/** 한 기록의 이 달 셈: 찍을 것마다 몇 번 */
export function monthCounts(tab: CalTab, members: readonly TabMember[], who: string | null | undefined, ym: string): { slot: TabSlot; n: number }[] {
  const rec = tabRecord(tab, members, who);
  return tabSlots(tab).map((slot) => ({ slot, n: [...rec].filter(([d, s]) => s.key === slot.key && d.startsWith(ym)).length }));
}

/**
 * 달력 목록과 아래 칸에 쓰는 이 달 한 줄.
 * 찍을 것이 여럿이면 '주간 11 · 야간 8', 각자 쓰는 달력을 둘 다 쓰면 '지우 9 · 하늘 6', 그 밖에는 '이 달 9번', 생리는 '생리 2일째'·'예정 D-4'.
 */
export function tabSummary(tab: CalTab, members: readonly Named[], me: string | null, ym: string, today: string): string {
  // 기본 달력의 이 달 일정 수는 일정을 아는 화면이 센다
  if (tab.kind === 'events') return '';
  if (tab.kind === 'period') {
    const days = allTabDays(members, tab.id);
    const sum = periodSummary(days, today);
    if (!sum) return '';
    const now = periodDay(days, today, today);
    return now.nth ? periodDayText(now) : sum.late ? `예정일 ${sum.late}일 지남` : `예정 ${dayGap(sum.next, today)}`;
  }
  const slots = tabSlots(tab);
  if (slots.length > 1 || slots[0].item) {
    const mine = monthCounts(tab, members, me, ym).filter((x) => x.n > 0);
    return mine.map((x) => `${x.slot.item?.name ?? tab.name} ${x.n}`).join(' · ');
  }
  if (isTogether(tab)) {
    const n = monthCounts(tab, members, me, ym)[0].n;
    return n ? `이 달 ${n}번` : '';
  }
  const each = [...members].sort((a, b) => Number(b.userId === me) - Number(a.userId === me)).map((m) => ({ m, n: countInMonth(tabDays(m.prefs, tab.id), ym) })).filter((x) => x.n > 0);
  return each.length > 1 ? each.map((x) => `${nameOf(x.m)} ${x.n}`).join(' · ') : each.length ? `이 달 ${each[0].n}번` : '';
}

/** 'n일 뒤'·'오늘'·'n일 지남' */
export function dayGap(date: string, today: string): string {
  const n = diffDays(date, today);
  return n === 0 ? '오늘' : n > 0 ? `D-${n}` : `${-n}일 지남`;
}
