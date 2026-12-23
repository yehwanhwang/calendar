// 탭 달력(2026-12-23 사용자: "아예 탭으로 별도의 달력들을 만들어 각각의 달력을 쓰는 방식", "일정엔 안 보이게", "일정처럼 항목을 표시").
// 출근·생리처럼 되풀이되는 날을 일정 달력에 섞지 않고 달력 위 탭에서 따로 넣고 본다.
// 서버(server/features/cal-tabs.js)·웹·미리보기가 같은 함수를 쓰고, 앱은 domain/CalTabs.kt 에 같은 규칙을 둔다.
//
// 넣은 날은 사람마다 member.prefs.marks 에 둔다: 출근 dates(쉬는 날 계산이 읽는다), 생리 period, 그 밖 cals[id].
// 옛 앱(표시하기)도 dates·period 를 그대로 읽고 쓴다. 누구 것이든 둘 다 넣고 뺄 수 있다.
import { addDays, diffDays } from './dates';
import { STICKER_MAX, stickersOf } from './marks';
import { PERIOD_SEG_LABEL, periodSegs } from './period';
import type { CalTab, ColorName, MemberPrefs, Occurrence, CalEvent } from './types';

export const WORK_TAB = 'work';
export const PERIOD_TAB = 'period';
export const TAB_NAME_MAX = 8;
/** 일정 말고 만들 수 있는 달력 수 */
export const TAB_MAX = 6;
/** 달력 하나에 남겨 두는 날 수와 기간(생리는 주기를 읽어야 해서 2년) */
export const TAB_DAYS_MAX = 400;
const KEEP = 366;
const KEEP_PERIOD = 731;
const PALETTE: ColorName[] = ['blue', 'green', 'orange', 'purple', 'teal', 'brown'];

export interface TabMember {
  userId: string;
  prefs?: MemberPrefs;
}

const uniq = (xs: readonly string[]) => [...new Set(xs)].sort();

/** 지금 쓰는 탭 달력. 한 번도 정한 적이 없으면 예전에 해 둔 출근 밑줄·생리 기록이 있을 때만 두 달력을 보인다 */
export function calTabsOf(members: readonly TabMember[]): CalTab[] {
  const saved = members.map((m) => m.prefs?.calTabs).filter((t) => !!t && Array.isArray(t.list)).sort((a, b) => (a!.at < b!.at ? 1 : -1))[0];
  if (saved) return saved.list;
  const old = members.map((m) => m.prefs?.marks).filter((m) => !!m?.dates?.length || !!m?.period?.length);
  if (!old.length) return [];
  const name = old.find((m) => m?.dates?.length)?.name?.trim() || '출근';
  return [workTab(name), periodTab()];
}

const workTab = (name: string): CalTab => ({ id: WORK_TAB, name, kind: 'mark', color: 'blue' });
const periodTab = (name = '생리'): CalTab => ({ id: PERIOD_TAB, name, kind: 'period', color: 'red' });

/** 새 달력. 이름이 출근·근무면 쉬는 날 계산이 읽는 출근 달력으로 만든다(없을 때만) */
export function newTab(tabs: readonly CalTab[], name: string, kind: CalTab['kind'], id: string): CalTab {
  if (kind === 'period') return periodTab(name);
  if (/출근|근무/.test(name) && !tabs.some((t) => t.id === WORK_TAB)) return workTab(name);
  const used = new Set(tabs.map((t) => t.color));
  return { id, name, kind: 'mark', color: PALETTE.find((c) => !used.has(c)) ?? 'blue' };
}

/** 한 사람이 그 달력에 넣은 날 */
export function tabDays(prefs: MemberPrefs | undefined, id: string): string[] {
  const m = prefs?.marks;
  return (id === WORK_TAB ? m?.dates : id === PERIOD_TAB ? m?.period : m?.cals?.[id]) ?? [];
}

/** 두 사람 것을 합친 날(생리는 누가 넣었든 하나의 기록으로 본다) */
export const allTabDays = (members: readonly TabMember[], id: string): string[] => uniq(members.flatMap((m) => tabDays(m.prefs, id)));

function withDays(prefs: MemberPrefs | undefined, id: string, dates: string[]): MemberPrefs {
  const marks = { name: '출근', work: true, dates: [], days: {}, ...prefs?.marks };
  if (id === WORK_TAB) marks.dates = dates;
  else if (id === PERIOD_TAB) {
    if (dates.length) marks.period = dates;
    else delete marks.period;
  } else {
    const cals = { ...marks.cals };
    if (dates.length) cals[id] = dates;
    else delete cals[id];
    if (Object.keys(cals).length) marks.cals = cals;
    else delete marks.cals;
  }
  return { ...prefs, marks };
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * 날짜 넣고 빼기 → 바뀐 사람들(prefs 를 갈아 끼운 줄).
 * who 의 것에 넣고 뺀다. 생리는 넣기는 who 에게, 빼기는 두 사람 모두에게서(하나의 기록이라).
 */
export function editTabDays<T extends TabMember>(members: readonly T[], who: string, p: { id: string; add?: string[]; remove?: string[] }, today: string): T[] {
  const add = p.add ?? [];
  const remove = new Set(p.remove ?? []);
  const oldest = addDays(today, -(p.id === PERIOD_TAB ? KEEP_PERIOD : KEEP));
  const others = p.id === PERIOD_TAB ? new Set(members.filter((m) => m.userId !== who).flatMap((m) => tabDays(m.prefs, p.id))) : new Set<string>();
  const out: T[] = [];
  for (const m of members) {
    const mine = m.userId === who;
    if (!mine && p.id !== PERIOD_TAB) continue;
    const now = tabDays(m.prefs, p.id);
    const next = uniq([...now, ...(mine ? add.filter((d) => !others.has(d)) : [])]).filter((d) => !remove.has(d) && d >= oldest);
    if (!same(uniq(now), next)) out.push({ ...m, prefs: withDays(m.prefs, p.id, next) });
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

/** 달력 만들기·이름 바꾸기(같은 id 면 이름만). 출근 달력 이름은 옛 앱이 읽는 marks.name 에도 넣는다 */
export function saveTab<T extends TabMember>(members: readonly T[], me: string, tab: CalTab, at: string): T[] {
  const tabs = calTabsOf(members);
  const old = tabs.find((t) => t.id === tab.id);
  const list = old ? tabs.map((t) => (t.id === tab.id ? { ...t, name: tab.name } : t)) : [...tabs, tab];
  const next = members.map((m) => (tab.id === WORK_TAB && m.prefs?.marks ? { ...m, prefs: { ...m.prefs, marks: { ...m.prefs.marks, name: tab.name } } } : m));
  return withTabs(members, next, me, list, at);
}

/** 달력 지우기: 두 사람이 넣은 날도 같이 지운다 */
export function deleteTab<T extends TabMember>(members: readonly T[], me: string, id: string, at: string): T[] {
  const list = calTabsOf(members).filter((t) => t.id !== id);
  const next = members.map((m) => (tabDays(m.prefs, id).length ? { ...m, prefs: withDays(m.prefs, id, []) } : m));
  return withTabs(members, next, me, list, at);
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

/**
 * 그 달력에 그릴 막대. 날짜를 넣는 달력은 하루에 하나씩: 한 사람만 쓰면 달력 이름, 둘 다 쓰면 사람 이름(내 것은 달력 색, 상대 것은 회색).
 * 생리 달력은 이어진 막대: 생리 · 생리 예정(점선) · 가임기 · 배란일.
 */
export function tabBars(tab: CalTab, members: ReadonlyArray<TabMember & { name?: string }>, me: string | null, today: string): TabBar[] {
  if (tab.kind === 'period') {
    return periodSegs(allTabDays(members, tab.id), today).map((s, i, all) => {
      // 배란일 뒤 하루짜리 가임기에는 글자를 또 쓰지 않는다
      const tail = s.kind === 'fertile' && all[i - 1]?.kind === 'ovul';
      return bar(`~${s.kind}`, tail ? '' : PERIOD_SEG_LABEL[s.kind], s.start, s.end, SEG_COLOR[s.kind], s.kind === 'pred');
    });
  }
  const both = members.filter((m) => tabDays(m.prefs, tab.id).length).length > 1;
  const order = [...members].sort((a, b) => Number(b.userId === me) - Number(a.userId === me));
  return order.flatMap((m) =>
    tabDays(m.prefs, tab.id).map((d) => bar(`~${tab.id}-${m.userId}`, both ? m.name?.trim() || '상대방' : tab.name, d, d, m.userId === me ? tab.color : 'gray')),
  );
}

/** 이 달에 그 사람이 넣은 날 수 */
export const countInMonth = (days: readonly string[], ym: string): number => days.filter((d) => d.startsWith(ym)).length;

/** 'n일 뒤'·'오늘'·'n일 지남' */
export function dayGap(date: string, today: string): string {
  const n = diffDays(date, today);
  return n === 0 ? '오늘' : n > 0 ? `D-${n}` : `${-n}일 지남`;
}
