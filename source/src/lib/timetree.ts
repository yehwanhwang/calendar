// 타임트리 원본(.json)을 우리 달력의 기능에 맞춰 옮긴다.
// - 라벨(색) → 카테고리(함께 / 나 / 짝): 라벨마다 누구 일정인지 짐작하고, 화면에서 고칠 수 있다
// - 내 '출근' 일정 → 달력 밑줄(setMarks 의 dates). 짝의 출근은 짝 카테고리의 일정으로 둔다
// - 생일·결혼기념일 → 기념일 일정(종류·누구 생일)
// - 장소·메모 → 메모(첫 줄 '장소: …')
// - 달력에 이미 있는 카테고리 이름에 맞춰 나눈다: '운동' 카테고리가 있으면 운동 일정은 거기로, '출근'이 있으면 출근 일정은 거기로,
//   그 밖에는 제목에 카테고리 이름이 들어 있으면 그 카테고리로
// - 타임트리 메모(category 2, 달력에 안 보이는 것) → 우리 메모. 메모에 달린 대화는 메모 글 아래에 붙인다
// - 일정 안 대화(글) → 일정 대화(쓴 사람 그대로). 대화 사진은 아직 옮기지 않는다
// - 넣지 않는 것: 할 일·메모용 빈 일정('To do', '5월 정리', 그림만 있는 제목), 달력에 이미 있는 일정
// 원본 모양: { source:'timetree', version:2, calendar, me, users:[{id,name}], labels:[{id,name,color}], events:[타임트리 events/sync 의 일정],
//   comments:[{id, event_id, author_id, content, created_at}] (version 2부터, 일정마다 activities 의 글 대화), photos: 대화 사진 수 }
import type { AnnKind, CalEvent, Category, Comment, Memo, Repeat } from './types';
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
  created_at?: number;
}

/** 일정 안 대화 한 줄(타임트리 activities 의 type 0 글) */
export interface TimeTreeRawComment {
  id: string;
  event_id: string;
  author_id?: number;
  content: string;
  created_at?: number;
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
  comments?: TimeTreeRawComment[];
  /** 대화에 올린 사진 수(아직 옮기지 않는다) */
  photos?: number;
}

/** 가져올 대화: 일정은 sourceUid 로 찾는다(전에 가져온 일정에도 붙도록) */
export type TtComment = Pick<Comment, 'id' | 'eventId' | 'authorId' | 'authorName' | 'body' | 'createdAt'> & { eventSourceUid: string };
export type TtMemo = Pick<Memo, 'id' | 'title' | 'body' | 'createdBy' | 'createdAt'>;

/** 누구 일정인지: 가져오는 사람 기준 */
export type TtWho = 'both' | 'me' | 'partner';

export interface TtPerson {
  userId: string;
  name: string;
  /** 우리 달력의 자리 값(카테고리 owner 와 견준다) */
  role?: string;
}

/** 지금 달력의 모습: 카테고리 이름에 맞춰 나누고, 이미 있는 일정은 다시 넣지 않는다 */
export interface TtCalendar {
  categories?: Category[];
  events?: CalEvent[];
}

/** 제목을 보고 보낼 카테고리 */
export interface TtRoute {
  categoryId: string;
  name: string;
  count: number;
  samples: string[];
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
  /** 할 일·메모용 빈 일정 */
  junk: boolean;
  /** 달력에 이미 있는 일정(같은 날 같은 제목) */
  dupe: boolean;
  /** 제목에 한 사람 이름만 들어 있으면 그 사람 */
  titleWho: TtWho | null;
  /** 제목으로 보면 어울리는 카테고리(앞의 것부터 견준다) */
  routes: string[];
}

export interface TimeTreePlan {
  calendarName: string;
  labels: TtLabelPlan[];
  items: Planned[];
  /** 내 출근 날짜(날짜 찍기로 옮길 것) */
  stampDates: string[];
  anniversaries: number;
  /** 제목으로 나눌 카테고리(운동·출근 등)와 거기로 갈 일정 수 */
  routes: TtRoute[];
  /** 할 일·메모용 빈 일정 */
  junk: { count: number; samples: string[] };
  /** 타임트리 메모(Keep) → 우리 메모 */
  memos: TtMemo[];
  /** 일정 대화(글) */
  comments: TtComment[];
  /** 옮기지 못하는 대화 사진 수 */
  photos: number;
  /** 달력에 이미 있어 넣지 않는 수 */
  dupes: number;
  /** 이 파일에 든 모든 일정의 sourceUid(넣지 않기로 한 것 포함) */
  allUids: string[];
  /** 카테고리 id → 누구 것(both | 자리 값) */
  catOwner: Record<string, string>;
  roles: { me: string | null; partner: string | null };
}

const KST_MS = 9 * 3_600_000;
const WORK_ONLY = /^(출근|근무|당직|야근|특근)$/;
const WORK_ANY = /출근|근무|당직|야근|특근/;
const WORK_CAT = /출근|근무|회사|일터/;
const EXERCISE_CAT = /운동|스포츠|헬스|피트니스|workout|exercise/i;
/** 운동으로 볼 제목(server/activities.js 의 등산·클라이밍·수영·요가·자전거·달리기·철인3종 묶음과 같은 낱말) */
const EXERCISE =
  /등산|산행|종주|능선|트레킹|하이킹|⛰|클라이밍|클라임|볼더링|리드|암벽|암장|딥워터|수영|바수|오픈\s*워터|어푸어푸|🏊|다이빙|요가|빈야사|아쉬탕가|필라테스|싱잉볼|명상|애니멀플로우|스트레칭|헬스|크로스핏|자전거|저전거|라이딩|따르릉|🚲|🚴|러닝|런닝|달리기|마라톤|트레일|조깅|뛰뛰|철인|[3삼]종|테니스|배드민턴|골프|운동|🧗/;
/** 산 이름: '○○산' 뒤에 다른 한글이 이어지지 않을 때('계양산+수영장', '북한산비봉'). 산에서 캠핑·집 보기는 운동이 아니다 */
const MOUNTAIN = /[가-힣]산(?=[^가-힣]|$|비봉|데이|등)/;
const NOT_MOUNTAIN = /부동산|생산|자산|예산|우산|계산|정산|결산|재산|출산|분양|캠핑|휴양림|(?<![가-힣])(부산|일산|안산|울산|군산|서산|마산|아산|오산|용산|익산|양산|경산|논산|발산)/;
/** 보기만 하는 것·사는 것·집 보러 가는 것은 운동이 아니다 */
const NOT_EXERCISE = /시청|관람|중계|직관|사진전|전시|영화|운동화|마드리드|하이브리드|임장|부동산|구매|구경|픽업|정비|가지러|갈까하다/;
export const isExercise = (title: string) => !NOT_EXERCISE.test(title) && (EXERCISE.test(title) || (MOUNTAIN.test(title) && !NOT_MOUNTAIN.test(title)));
/** 할 일·메모용으로 날짜에 걸어 둔 빈 일정: 'To do', '할일', '오늘할일', '5월', '4월정리' */
const JUNK = /^(todo|할일|오늘할일|오늘의할일|메모|\d{1,2}월(정리)?)?$/i;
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
export function planTimeTree(dump: TimeTreeDump, me: TtPerson, partner: TtPerson | null, cal: TtCalendar = {}): TimeTreePlan {
  const ttMe = dump.users.find((u) => u.id === dump.me);
  const ttPartner = dump.users.find((u) => u.id !== dump.me);
  const myKeys = [...new Set([...nameKeys(me.name), ...nameKeys(ttMe?.name)])];
  const partnerKeys = [...new Set([...nameKeys(partner?.name), ...nameKeys(ttPartner?.name)])].filter((k) => !myKeys.includes(k));
  const allKeys = [...myKeys, ...partnerKeys];
  const hasMine = (t: string) => myKeys.some((k) => t.includes(k));
  const hasPartner = (t: string) => partnerKeys.some((k) => t.includes(k));
  const whoOfUser = (id: number | undefined): TtWho | null => (id == null ? null : id === dump.me ? 'me' : 'partner');

  const valid = dump.events.filter((e) => !e.deactivated_at && Number.isFinite(e.start_at) && e.start_at > Date.UTC(1900, 0, 1));
  // 메모(Keep, category 2)는 달력에 안 보이는 보관 메모라 일정이 아니라 메모로 넣는다
  const live = valid.filter((e) => e.category !== 2);
  const keeps = valid.filter((e) => e.category === 2);

  // 지금 달력의 카테고리: 누구 것인지에 따라 넣는 기본 카테고리(함께·나·짝)는 빼고, 이름으로 나눌 것만
  const cats = (cal.categories ?? []).filter((c) => c.kind === 'event');
  const baseIds = new Set(['both', me.role, partner?.role].map((o) => cats.find((c) => c.owner === o)?.id).filter(Boolean));
  const named = cats.filter((c) => !baseIds.has(c.id) && c.name.trim().length >= 2);
  const workCat = named.find((c) => WORK_CAT.test(c.name));
  const exerciseCat = named.find((c) => EXERCISE_CAT.test(c.name));
  const otherCats = named.filter((c) => c !== workCat && c !== exerciseCat).sort((a, b) => b.name.length - a.name.length);
  const routesOf = (title: string): string[] => {
    const out: string[] = [];
    if (workCat && WORK_ANY.test(title)) out.push(workCat.id);
    if (exerciseCat && isExercise(title)) out.push(exerciseCat.id);
    for (const c of otherCats) if (title.includes(c.name.trim())) out.push(c.id);
    return out;
  };

  // 달력에 이미 있는 일정(타임트리에서 온 것 말고): 같은 날 같은 제목이면 다시 넣지 않는다
  const flat = (t: string) => t.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
  const mineByDay = new Map<string, string[]>();
  for (const e of cal.events ?? []) {
    if (e.sourceUid?.startsWith('timetree:')) continue;
    const k = flat(e.title);
    if (k.length < 2) continue;
    if (!mineByDay.has(e.startDate)) mineByDay.set(e.startDate, []);
    mineByDay.get(e.startDate)!.push(k);
  }
  let dupes = 0;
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
    // 달력에 이미 있는 일정: 같은 날, 제목이 같거나 한쪽이 다른 쪽을 품을 때. 내 출근은 달력의 '출근'과 견준다
    const k = flat(title);
    const kBare = bare(title0, allKeys).toLowerCase();
    const dupe = !annKind && (mineByDay.get(start.date) ?? []).some((m) => m === k || m === kBare || (m.length >= 3 && k.includes(m)) || (k.length >= 3 && m.includes(k)));
    if (dupe && !isStamp) dupes++;
    // 할 일·메모용 일정: 이름·꾸밈표를 빼면 '할일'·'5월 정리'만 남거나 아무것도 안 남는 제목(전화기 그림만 있는 일정 등)
    const junk = !annKind && raw.type !== 1 && JUNK.test(kBare);
    const titleWho: TtWho | null = hasMine(title0) !== hasPartner(title0) ? (hasMine(title0) ? 'me' : 'partner') : null;
    items.push({
      labelId: raw.label_id ?? 0,
      fixedWho,
      stamp: isStamp,
      junk,
      dupe,
      titleWho,
      routes: annKind ? [] : routesOf(title0),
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
  const catOwner = Object.fromEntries(cats.map((c) => [c.id, c.owner]));
  const roles = { me: me.role ?? null, partner: partner?.role ?? null };
  const plan: TimeTreePlan = {
    calendarName: dump.calendar?.name ?? '',
    labels,
    items,
    stampDates,
    anniversaries,
    routes: [],
    junk: { count: 0, samples: [] },
    memos: [],
    comments: [],
    photos: dump.photos ?? 0,
    dupes,
    allUids: valid.map((e) => `timetree:${e.uuid ?? e.id}`),
    catOwner,
    roles,
  };
  // 화면에 보일 요약: 짐작한 라벨 주인대로 나눴을 때 카테고리마다 몇 개가 가는지, 빈 일정이 몇 개인지
  const owners = Object.fromEntries(labels.map((l) => [l.id, l.who]));
  const tally = new Map<string, string[]>();
  const junkTitles: string[] = [];
  for (const p of items) {
    if (p.dupe) continue;
    if (p.junk) {
      junkTitles.push(p.event.title);
      continue;
    }
    if (p.stamp) continue;
    const to = routeFor(plan, p, owners, {});
    if (!to) continue;
    if (!tally.has(to)) tally.set(to, []);
    tally.get(to)!.push(p.event.title);
  }
  plan.routes = named.filter((c) => tally.has(c.id)).map((c) => ({ categoryId: c.id, name: c.name, count: tally.get(c.id)!.length, samples: [...new Set(tally.get(c.id)!)].slice(0, 3) }));
  plan.junk = { count: junkTitles.length, samples: [...new Set(junkTitles)].slice(0, 4) };

  // 대화: 쓴 사람을 우리 달력의 사람으로(원본을 뽑은 사람 = 나)
  const personOf = (authorId: number | undefined) => (authorId == null ? null : authorId === dump.me ? me : authorId === ttPartner?.id ? partner : null);
  const nameOf = (authorId: number | undefined) => personOf(authorId)?.name ?? dump.users.find((u) => u.id === authorId)?.name ?? null;
  const iso = (ms: number | undefined) => (Number.isFinite(ms) ? new Date(ms!).toISOString() : now);
  const byEvent = new Map<string, TimeTreeRawComment[]>();
  for (const c of dump.comments ?? []) {
    if (!c?.id || !c.event_id || !(c.content ?? '').trim()) continue;
    if (!byEvent.has(c.event_id)) byEvent.set(c.event_id, []);
    byEvent.get(c.event_id)!.push(c);
  }
  for (const list of byEvent.values()) list.sort((a, b) => (a.created_at ?? 0) - (b.created_at ?? 0));
  const ttId = (v: string) => `tt_${v.replace(/[^A-Za-z0-9_-]/g, '')}`.slice(0, 64);
  for (const raw of live) {
    const uid = raw.uuid ?? raw.id;
    if (!uid) continue;
    for (const c of byEvent.get(raw.id ?? uid) ?? []) {
      plan.comments.push({
        id: ttId(c.id),
        eventId: '',
        eventSourceUid: `timetree:${uid}`,
        authorId: personOf(c.author_id)?.userId ?? null,
        authorName: nameOf(c.author_id),
        body: c.content.trim().slice(0, 2000),
        createdAt: iso(c.created_at),
      });
    }
  }
  for (const raw of keeps) {
    const uid = raw.uuid ?? raw.id;
    if (!uid) continue;
    const note = (raw.note ?? '').trim();
    const title = (raw.title ?? '').trim() || note.split('\n')[0].slice(0, 60) || '(제목 없음)';
    const talk = (byEvent.get(raw.id ?? uid) ?? []).map((c) => `${nameOf(c.author_id) ?? ''} · ${kstText(c.created_at)}\n${c.content.trim()}`);
    const body = [note, raw.location ? `장소: ${raw.location.trim()}` : '', (raw.url ?? '').trim(), talk.length ? `— 대화 —\n${talk.join('\n\n')}` : '']
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 20000);
    plan.memos.push({ id: ttId(uid), title: title.slice(0, 200), body, createdBy: personOf(raw.author_id)?.userId ?? null, createdAt: iso(raw.created_at ?? raw.start_at) });
  }
  return plan;
}

/** 메모에 붙이는 대화 시각: '2026-10-17 14:03'(한국 시간) */
function kstText(ms: number | undefined): string {
  if (!Number.isFinite(ms)) return '';
  return new Date(ms! + KST_MS).toISOString().slice(0, 16).replace('T', ' ');
}

/** 제목으로 보낼 카테고리: 그 카테고리가 '함께' 것이거나 일정 주인의 것일 때만. 없으면 null */
function routeFor(plan: TimeTreePlan, p: Planned, owners: Record<number, TtWho>, off: Record<string, boolean>): string | null {
  const who = p.fixedWho ?? owners[p.labelId] ?? 'both';
  const roleOf = (w: TtWho | null) => (w === 'both' ? 'both' : w === 'me' ? plan.roles.me : w === 'partner' ? plan.roles.partner : null);
  for (const id of p.routes) {
    if (off[id]) continue;
    const owner = plan.catOwner[id];
    // '함께' 카테고리는 누구 일정이든, 한 사람 카테고리는 그 사람 일정(라벨로 보거나 제목에 그 사람 이름만 있을 때)만
    if (owner === 'both' || owner === roleOf(who) || owner === roleOf(p.titleWho)) return id;
  }
  return null;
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
 * owners: 라벨 id → 누구(화면에서 고친 값), categoryOf: 누구 → 넣을 카테고리 id, useStamps: 내 출근을 날짜 찍기로,
 * routesOff: 제목으로 나누지 않을 카테고리, keepJunk: 할 일·메모용 빈 일정도 넣기
 * → events: 넣을 일정, stampDates: 찍을 날, unstampDates: 찍기를 껐을 때 지울 날, drop: 이 파일에 있지만 넣지 않는 일정의 sourceUid(전에 넣었으면 지운다)
 */
export function buildTimeTreeImport(
  plan: TimeTreePlan,
  opts: { owners: Record<number, TtWho>; categoryOf: (who: TtWho) => string | null; useStamps: boolean; today: string; routesOff?: Record<string, boolean>; keepJunk?: boolean },
): { events: CalEvent[]; stampDates: string[]; unstampDates: string[]; drop: string[]; comments: TtComment[]; memos: TtMemo[] } {
  const oldest = shiftDays(opts.today, -366);
  // 날짜 찍기로 옮길 수 있는 날(최근 1년, 최대 400일). 못 옮기는 출근은 일정으로 남긴다
  const stampable = new Set(opts.useStamps ? plan.stampDates.filter((d) => d >= oldest).slice(-STAMP_MAX) : []);
  const events: CalEvent[] = [];
  for (const p of plan.items) {
    if (p.junk && !opts.keepJunk) continue;
    // 찍은 날로 옮기는 출근은 일정으로 넣지 않는다. 달력에 이미 있는 일정도 넣지 않는다(출근은 찍기만 한다)
    if (p.stamp && datesBetween(p.event.startDate, p.event.endDate).every((d) => stampable.has(d))) continue;
    if (p.dupe) continue;
    const who = p.fixedWho ?? opts.owners[p.labelId] ?? 'both';
    const categoryId = routeFor(plan, p, opts.owners, opts.routesOff ?? {}) ?? opts.categoryOf(who) ?? opts.categoryOf('both');
    events.push({ ...p.event, categoryId });
  }
  const going = new Set(events.map((e) => e.sourceUid));
  return {
    events,
    stampDates: [...stampable].sort(),
    unstampDates: opts.useStamps ? [] : plan.stampDates.filter((d) => d >= oldest),
    drop: plan.allUids.filter((u) => !going.has(u)),
    // 대화는 이번에 넣는 일정(이미 있는 것 포함)에만. 메모는 다 보낸다(이미 있으면 서버가 건너뛴다)
    comments: plan.comments.filter((c) => going.has(c.eventSourceUid)),
    memos: plan.memos,
  };
}

function shiftDays(date: string, days: number): string {
  const d = new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
