// 타임트리 원본(.json)을 우리 달력의 기능에 맞춰 옮긴다.
// - 라벨(색) → 카테고리(함께 / 나 / 짝): 라벨마다 누구 일정인지 짐작하고, 화면에서 고칠 수 있다
// - 내 '출근' 일정 → 날짜 찍기(빗금). 짝의 출근은 짝 카테고리의 일정으로 둔다
// - 생일·결혼기념일 → 기념일 일정(종류·누구 생일)
// - 장소·메모 → 메모(첫 줄 '장소: …')
// 원본 모양: { source:'timetree', version:1, calendar, me, users:[{id,name}], labels:[{id,name,color}], events:[타임트리 events/sync 의 일정] }
import type { AnnKind, CalEvent, Repeat } from './types';
import { newId, pad } from './dates';

export interface TimeTreeRawEvent {
  uuid?: string;
  id?: string;
  title?: string | null;
  all_day?: boolean;
  start_at: number;
  end_at?: number;
  label_id?: number;
  /** 1 = 일정, 2 = 날짜를 둔 메모(Keep) */
  category?: number;
  /** 1 = 생일 */
  type?: number;
  author_id?: number;
  attendees?: number[];
  recurrences?: string[];
  location?: string | null;
  url?: string | null;
  note?: string | null;
  deactivated_at?: number | null;
}

export interface TimeTreeDump {
  source: 'timetree';
  version: number;
  calendar?: { id?: number; name?: string };
  /** 원본을 뽑은 사람의 타임트리 사용자 id */
  me: number;
  users: Array<{ id: number; name: string }>;
  labels: Array<{ id: number; name?: string; color?: number }>;
  events: TimeTreeRawEvent[];
}

/** 누구 일정인지: 가져오는 사람 기준 */
export type TtWho = 'both' | 'me' | 'partner';

export interface TtPerson {
  userId: string;
  name: string;
}

export interface TtLabelPlan {
  id: number;
  /** '#2ecc87' */
  color: string;
  name: string;
  count: number;
  samples: string[];
  who: TtWho;
}

interface Planned {
  event: CalEvent;
  labelId: number;
  /** 라벨과 상관없이 정해진 사람(출근·생일) */
  fixedWho: TtWho | null;
  /** 내 출근이라 날짜 찍기로 바꿀 수 있는 일정 */
  stamp: boolean;
}

export interface TimeTreePlan {
  calendarName: string;
  labels: TtLabelPlan[];
  items: Planned[];
  /** 내 출근 날짜(날짜 찍기로 옮길 것) */
  stampDates: string[];
  anniversaries: number;
}

const KST_MS = 9 * 3_600_000;
const WORK_ONLY = /^(출근|근무|당직|야근|특근)$/;
const WEDDING = /결혼\s*기념일/;
const DATING = /사귄\s*날|처음\s*만난\s*날|^우리\s*1\s*일$|^1\s*일$/;

const isDump = (v: unknown): v is TimeTreeDump => !!v && typeof v === 'object' && (v as TimeTreeDump).source === 'timetree' && Array.isArray((v as TimeTreeDump).events);

export function parseTimeTree(text: string): TimeTreeDump {
  const v: unknown = JSON.parse(text);
  if (!isDump(v)) throw new Error('타임트리 원본 파일이 아니에요.');
  return v;
}

/** 이름으로 제목을 훑을 때 쓰는 말: 전체 이름, 세 글자 한글 이름이면 성을 뺀 두 글자도 */
export function nameKeys(name: string | null | undefined): string[] {
  const n = (name ?? '').trim();
  if (n.length < 2) return [];
  return /^[가-힣]{3}$/.test(n) ? [n, n.slice(1)] : [n];
}

function stamp(ms: number, allDay: boolean): { date: string; time: string | null } {
  // 하루 종일 일정은 UTC 자정으로, 시간이 있는 일정은 한국 시간으로 옮긴다
  const iso = new Date(ms + (allDay ? 0 : KST_MS)).toISOString();
  return { date: iso.slice(0, 10), time: allDay ? null : iso.slice(11, 16) };
}

function mapRepeat(recurrences: string[] | undefined): { repeat: Repeat; repeatDays: number[] } {
  const rule = (recurrences ?? []).find((r) => r.startsWith('RRULE:'));
  if (!rule) return { repeat: 'none', repeatDays: [] };
  const parts = Object.fromEntries(
    rule
      .slice(6)
      .split(';')
      .map((kv) => kv.split('=') as [string, string]),
  );
  if (parts.INTERVAL && parts.INTERVAL !== '1') return { repeat: 'none', repeatDays: [] };
  const days = (parts.BYDAY ?? '')
    .split(',')
    .map((d) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(d))
    .filter((i) => i >= 0);
  switch (parts.FREQ) {
    case 'DAILY':
      return { repeat: 'daily', repeatDays: [] };
    case 'WEEKLY':
      return { repeat: 'weekly', repeatDays: days };
    case 'MONTHLY':
      return { repeat: 'monthly', repeatDays: [] };
    case 'YEARLY':
      return { repeat: 'yearly', repeatDays: [] };
    default:
      return { repeat: 'none', repeatDays: [] };
  }
}

/** 제목에서 이름·꾸밈표·빈칸을 뺀 나머지 */
const bare = (title: string, keys: string[]) =>
  keys
    .reduce((t, k) => t.split(k).join(''), title)
    .replace(/[^\p{L}\p{N}]/gu, '')
    .trim();

/**
 * 원본을 읽어 옮길 계획을 세운다. me·partner 는 우리 달력의 두 사람(가져오는 사람 = 타임트리에서 원본을 뽑은 사람).
 */
export function planTimeTree(dump: TimeTreeDump, me: TtPerson, partner: TtPerson | null): TimeTreePlan {
  const ttMe = dump.users.find((u) => u.id === dump.me);
  const ttPartner = dump.users.find((u) => u.id !== dump.me);
  const myKeys = [...new Set([...nameKeys(me.name), ...nameKeys(ttMe?.name)])];
  const partnerKeys = [...new Set([...nameKeys(partner?.name), ...nameKeys(ttPartner?.name)])].filter((k) => !myKeys.includes(k));
  const allKeys = [...myKeys, ...partnerKeys];
  const hasMine = (t: string) => myKeys.some((k) => t.includes(k));
  const hasPartner = (t: string) => partnerKeys.some((k) => t.includes(k));
  const whoOfUser = (id: number | undefined): TtWho | null => (id == null ? null : id === dump.me ? 'me' : 'partner');

  const live = dump.events.filter((e) => !e.deactivated_at && Number.isFinite(e.start_at) && e.start_at > Date.UTC(1900, 0, 1));
  const hasWedding = live.some((e) => WEDDING.test(e.title ?? ''));
  const now = new Date().toISOString();
  const items: Planned[] = [];
  let anniversaries = 0;

  for (const raw of live) {
    const allDay = !!raw.all_day;
    const start = stamp(raw.start_at, allDay);
    const end = stamp(raw.end_at ?? raw.start_at, allDay);
    const endDate = end.date < start.date ? start.date : end.date;
    const title0 = (raw.title ?? '').trim();
    const sole = raw.attendees?.length === 1 ? whoOfUser(raw.attendees[0]) : null;
    const author = whoOfUser(raw.author_id);

    let title = title0 || '(제목 없음)';
    let fixedWho: TtWho | null = null;
    let isStamp = false;
    let annKind: AnnKind | null = null;
    let annFor: string | null = null;
    let { repeat, repeatDays } = mapRepeat(raw.recurrences);

    if (raw.type === 1) {
      // 타임트리 생일: 제목이 비어 있고 쓴 사람이 생일 주인
      const whose = author ?? 'me';
      const person = whose === 'me' ? me : partner;
      annKind = 'birthday';
      annFor = person?.userId ?? null;
      if (!title0) title = `${person?.name ?? '짝'} 생일`;
      repeat = 'yearly';
      fixedWho = 'both';
    } else if (WEDDING.test(title0)) {
      annKind = 'wedding';
      if (repeat === 'none') repeat = 'yearly';
      fixedWho = 'both';
    } else if (!hasWedding && DATING.test(title0.replace(/[^\p{L}\p{N}\s]/gu, '').trim())) {
      // 사귄 날은 결혼기념일이 없는 커플만 기념일로(결혼하면 결혼기념일을 챙긴다)
      annKind = 'dating';
      repeat = 'yearly';
      fixedWho = 'both';
    } else if (WORK_ONLY.test(bare(title0, allKeys))) {
      // '예환출근'·'출근': 이름이 있으면 그 사람, 없으면 혼자 참석한 사람, 그것도 없으면 쓴 사람
      const mine = hasMine(title0);
      const theirs = hasPartner(title0);
      fixedWho = mine !== theirs ? (mine ? 'me' : 'partner') : (sole ?? author ?? 'me');
      isStamp = fixedWho === 'me' && repeat === 'none';
    }
    if (annKind) anniversaries++;

    const memo = [raw.location ? `장소: ${raw.location.trim()}` : '', (raw.note ?? '').trim(), (raw.url ?? '').trim()].filter(Boolean).join('\n').slice(0, 5000);
    const uid = raw.uuid ?? raw.id ?? null;
    items.push({
      labelId: raw.label_id ?? 0,
      fixedWho,
      stamp: isStamp,
      event: {
        id: newId(),
        title: title.slice(0, 200),
        categoryId: null,
        startDate: start.date,
        endDate,
        startTime: start.time,
        endTime: start.time ? end.time : null,
        repeat,
        repeatDays,
        lunarMonth: null,
        lunarDay: null,
        lunarLeap: false,
        isAnniversary: !!annKind,
        annKind,
        countDays: null,
        annFor,
        memo,
        checklist: [],
        sourceUid: uid ? `timetree:${uid}` : null,
        createdBy: null,
        updatedBy: null,
        createdAt: now,
        updatedAt: now,
      },
    });
  }
  items.sort((a, b) => (a.event.startDate < b.event.startDate ? -1 : a.event.startDate > b.event.startDate ? 1 : 0));

  // 라벨마다 누구 일정인지 짐작: 한 사람만 참석한 일정이 대부분이거나, 제목에 한 사람 이름만 나오는 일정이 대부분이면 그 사람
  const byLabel = new Map<number, Array<{ raw: TimeTreeRawEvent; p: Planned }>>();
  const rawByUid = new Map(live.map((e) => [`timetree:${e.uuid ?? e.id}`, e]));
  for (const p of items) {
    if (p.fixedWho) continue;
    const raw = rawByUid.get(p.event.sourceUid ?? '');
    if (!raw) continue;
    if (!byLabel.has(p.labelId)) byLabel.set(p.labelId, []);
    byLabel.get(p.labelId)!.push({ raw, p });
  }
  const biggest = [...byLabel.entries()].sort((a, b) => b[1].length - a[1].length)[0]?.[0];
  const labels: TtLabelPlan[] = [...byLabel.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([id, list]) => {
      const n = list.length;
      const soleShare = (w: TtWho) => list.filter(({ raw }) => raw.attendees?.length === 1 && whoOfUser(raw.attendees[0]) === w).length / n;
      const nameShare = (w: TtWho) => list.filter(({ p }) => (w === 'me' ? hasMine(p.event.title) && !hasPartner(p.event.title) : hasPartner(p.event.title) && !hasMine(p.event.title))).length / n;
      let who: TtWho = 'both';
      // 가장 많이 쓴 라벨은 기본 라벨이라 '함께'로 둔다. 일정이 두세 개뿐인 라벨도 짐작하지 않는다
      if ((id !== biggest || byLabel.size === 1) && n >= 3) {
        for (const w of ['me', 'partner'] as const) {
          const other = w === 'me' ? 'partner' : 'me';
          if ((soleShare(w) >= 0.6 && soleShare(w) > soleShare(other) * 2) || (nameShare(w) >= 0.5 && nameShare(w) > nameShare(other) * 2)) who = w;
        }
      }
      const label = dump.labels.find((l) => l.id === id);
      const seen = new Set<string>();
      const samples: string[] = [];
      for (const { p } of list) {
        if (seen.has(p.event.title)) continue;
        seen.add(p.event.title);
        samples.push(p.event.title);
        if (samples.length === 3) break;
      }
      return { id, color: `#${(label?.color ?? 0x999999).toString(16).padStart(6, '0')}`, name: (label?.name ?? '').trim(), count: n, samples, who };
    });

  const stampDates = [...new Set(items.filter((p) => p.stamp).flatMap((p) => datesBetween(p.event.startDate, p.event.endDate)))].sort();
  return { calendarName: dump.calendar?.name ?? '', labels, items, stampDates, anniversaries };
}

function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= end && out.length < 31; t += 86_400_000) {
    const d = new Date(t);
    out.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`);
  }
  return out;
}

/** 날짜 찍기는 400일까지, 1년 넘게 지난 날은 서버가 버린다 */
export const STAMP_MAX = 400;

/**
 * 계획을 실제로 넣을 일정으로 바꾼다.
 * owners: 라벨 id → 누구(화면에서 고친 값), categoryOf: 누구 → 넣을 카테고리 id, useStamps: 내 출근을 날짜 찍기로
 */
export function buildTimeTreeImport(
  plan: TimeTreePlan,
  opts: { owners: Record<number, TtWho>; categoryOf: (who: TtWho) => string | null; useStamps: boolean; today: string },
): { events: CalEvent[]; stampDates: string[] } {
  const oldest = shiftDays(opts.today, -366);
  // 날짜 찍기로 옮길 수 있는 날(최근 1년, 최대 400일). 못 옮기는 출근은 일정으로 남긴다
  const stampable = new Set(opts.useStamps ? plan.stampDates.filter((d) => d >= oldest).slice(-STAMP_MAX) : []);
  const events: CalEvent[] = [];
  for (const p of plan.items) {
    if (p.stamp && datesBetween(p.event.startDate, p.event.endDate).every((d) => stampable.has(d))) continue;
    const who = p.fixedWho ?? opts.owners[p.labelId] ?? 'both';
    events.push({ ...p.event, categoryId: opts.categoryOf(who) ?? opts.categoryOf('both') });
  }
  return { events, stampDates: [...stampable].sort() };
}

function shiftDays(date: string, days: number): string {
  const d = new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
