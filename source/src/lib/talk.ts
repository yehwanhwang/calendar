// 알림 탭 = AI 와 나누는 대화 공간(2026-12-20). 알림(activity)과 내가 AI 와 나눈 말(aiChat)을 시간순(오래된 것 위) 한 줄기로 엮는다.
// - 내가 한 일('내가 일정을 바꿨어요')은 이미 아는 일이라 뺀다.
// - AI 가 남긴 말(브리핑·미리 챙겨요·물음 답)은 왼쪽 말풍선, 기념일 알림과 상대 소식은 테두리 작은 카드.
// - 같은 사람이 같은 날 잇달아 한 같은 종류의 일(일정 추가 여러 개 등)은 카드 한 장으로 묶는다. 댓글은 묶지 않는다(말이 보여야 해서).
// - 2026-12-21: AI 대화는 둘이 같이 본다(상대가 한 말은 왼쪽에 프사·이름). 상대가 한 일이 쌓이면 AI 가 정리한 말풍선(digest)이
//   그 알림들을 대신하고, 원래 카드는 '하나씩 보기'로 펼친다.
// 앱은 같은 규칙을 native-app 의 domain/Talk.kt 에 둔다.
import type { Activity, ActivityKind } from './types';
import { addDays, formatDay, todayLocal } from './dates';
import type { AiAttached } from './aiAttach';

/** 대화 탭(예전 이름 비서·알림)에서 AI 와 나눈 말(서버 aiChat). 둘이 쓰면 상대가 나눈 말도 온다 */
export interface AiChatMsg extends AiAttached {
  id: string;
  /** 'me' = 사람이 한 말(누가 했는지는 userId), 'ai' = 그 답 */
  role: 'me' | 'ai';
  /** 말한 사람(답이면 물은 사람). 옛 서버는 없다(= 나) */
  userId?: string;
  /** 둘이 같이 보는 말 */
  shared?: boolean;
  body: string;
  /** 글 없이 붙이기만 한 말(body 는 '사진 2장'처럼 옛 앱이 보일 글이라 그리지 않는다) */
  bare?: boolean;
  createdAt: string;
  /** 이 답에서 내 지침에 담은 것 */
  guide?: { note: string; undone: boolean };
  /** 이 답에서 AI 가 넣은 일정·할 일(2026-12-21) */
  added?: { items: AiAdded[]; undone: boolean };
  /** 화면에서만: 보내는 중 / 보내지 못함 */
  sending?: boolean;
  failed?: string;
}

/** AI 가 정리한 상대 소식(서버 aiNews, 받는 사람에게만) */
export interface AiNews {
  id: string;
  /** 비어 있으면 아직 정리하는 중('•••') */
  body: string;
  /** 정리한 알림 id */
  ids: string[];
  /** 단추로 보일 알림 id */
  targets: string[];
  /** 정리한 마지막 알림 시각(줄기에서 이 자리에 놓인다) */
  createdAt: string;
}

/** 이 말을 한 사람이 나인지(옛 서버는 userId 가 없어 늘 나) */
export const isMineMsg = (m: AiChatMsg, meId: string | null | undefined): boolean => !m.userId || m.userId === meId;

/** AI 가 대화에서 넣은 일정·할 일 하나, 또는 탭 달력에 넣고 뺀 날(mark) */
export interface AiAdded {
  kind: 'event' | 'todo' | 'mark';
  eventId: string;
  title: string;
  date: string;
  startTime?: string;
  /** mark: 어느 탭 달력에 무엇을(제목은 달력 이름) */
  calId?: string;
  action?: 'add' | 'remove';
  dates?: string[];
}

/** 날짜 목록을 짧게: '1월 4·6·11일', 이어진 날은 '12월 3~7일', 달이 바뀌면 ', 2월 1일' */
export function daysText(dates: readonly string[]): string {
  const runs: string[][] = [];
  for (const d of [...dates].sort()) {
    const last = runs[runs.length - 1];
    if (last && addDays(last[last.length - 1], 1) === d) last.push(d);
    else runs.push([d]);
  }
  const months = new Map<string, string[]>();
  for (const r of runs) {
    const a = r[0];
    const z = r[r.length - 1];
    const sameMonth = a.slice(0, 7) === z.slice(0, 7);
    const day = (d: string) => String(Number(d.slice(8)));
    const bits = r.length > 2 ? [sameMonth ? `${day(a)}~${day(z)}` : `${day(a)}일~${Number(z.slice(5, 7))}월 ${day(z)}`] : r.map((d) => (d.slice(0, 7) === a.slice(0, 7) ? day(d) : `${Number(d.slice(5, 7))}월 ${day(d)}`));
    months.set(a.slice(0, 7), [...(months.get(a.slice(0, 7)) ?? []), ...bits]);
  }
  return [...months].map(([m, bits]) => `${Number(m.slice(5))}월 ${bits.join('·')}일`).join(', ');
}

/** '할 일 · 3월 21일 (일) 수영 재등록', '일정 · 12월 23일 (수) 14:00 치과', '출근 · 1월 4·6·11일' */
export function addedLabel(a: AiAdded): string {
  if (a.kind === 'mark') return `${a.title}${a.action === 'remove' ? '에서 뺌' : ''} · ${daysText(a.dates ?? [a.date])}`;
  return `${a.kind === 'todo' ? '할 일' : '일정'} · ${formatDay(a.date)}${a.startTime ? ` ${a.startTime}` : ''} ${a.title}`;
}

export type TalkItem =
  | { type: 'day'; key: string; label: string }
  | { type: 'new'; key: string }
  | { type: 'ai'; key: string; a: Activity }
  | { type: 'ann'; key: string; a: Activity }
  | { type: 'news'; key: string; list: Activity[] }
  | { type: 'chat'; key: string; m: AiChatMsg }
  | { type: 'digest'; key: string; n: AiNews; list: Activity[][]; count: number; targets: Activity[] };

/** 여러 개를 한 카드로 묶을 수 있는 종류와 그때 문구 */
const GROUPED: Partial<Record<ActivityKind, (n: number) => string>> = {
  event_created: (n) => `일정 ${n}개를 추가했어요`,
  event_updated: (n) => `일정 ${n}개를 바꿨어요`,
  event_deleted: (n) => `일정 ${n}개를 지웠어요`,
  checklist: (n) => `체크리스트 ${n}곳을 바꿨어요`,
  reaction: (n) => `반응 ${n}개를 남겼어요`,
  memo_created: (n) => `메모 ${n}개를 추가했어요`,
  memo_updated: (n) => `메모 ${n}개를 고쳤어요`,
  memo_deleted: (n) => `메모 ${n}개를 지웠어요`,
  diary_created: (n) => `사진 일기 ${n}개를 올렸어요`,
  diary_like: (n) => `일기 ${n}개에 하트를 남겼어요`,
};

/** 묶인 카드의 문구(하나면 보통 문구). 같은 일정을 여러 번 바꾼 것은 하나로 센다 */
export function groupLabel(list: Activity[], single: string): string {
  const n = targetsOf(list).length;
  const f = GROUPED[list[0].kind];
  return n > 1 && f ? f(n) : single;
}

/** 묶인 카드에 보일 대상(같은 일정·메모·일기는 한 번만, 최근 것) */
export function targetsOf(list: Activity[]): Activity[] {
  const seen = new Set<string>();
  const out: Activity[] = [];
  for (const a of [...list].reverse()) {
    const k = a.eventId ?? a.memoId ?? a.diaryId ?? a.id;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a);
  }
  return out.reverse();
}

const dayOf = (iso: string) => todayLocal(Date.parse(iso));

export function dayLabel(d: string, today: string): string {
  if (d === today) return '오늘';
  if (d === addDays(today, -1)) return '어제';
  return formatDay(d, d.slice(0, 4) !== today.slice(0, 4));
}

/** 상대 소식을 카드로: 같은 사람이 잇달아 한 같은 종류는 한 장 */
export function groupNews(list: Activity[]): Activity[][] {
  const out: Activity[][] = [];
  for (const a of list) {
    const last = out[out.length - 1];
    if (last && GROUPED[a.kind] && last[0].kind === a.kind && last[0].actorId === a.actorId) last.push(a);
    else out.push([a]);
  }
  return out;
}

const SORT_DAYS = 3;
const SORT_MAX = 40;

/**
 * 상대 소식을 AI 가 정리하는 동안 카드 대신 보일 자리(body 가 빈 정리). 정리할 것이 없으면 null.
 * 고르는 규칙은 서버 pendingNews 와 같다: 기준 시각·지난 정리 뒤, 3일 안, 두 개 이상.
 */
export function sortingNews(activity: Activity[], partner: { userId: string } | null | undefined, meRole: string | undefined, since: string, news: AiNews[], now = Date.now()): AiNews | null {
  if (!partner) return null;
  const floor = [since, ...news.map((n) => n.createdAt), new Date(now - SORT_DAYS * 86_400_000).toISOString()].reduce((m, v) => (v > m ? v : m), '');
  const list = activity
    .filter((a) => a.actorId === partner.userId && !a.kind.startsWith('ai_') && a.createdAt > floor)
    .sort((x, y) => (x.createdAt < y.createdAt ? -1 : x.createdAt > y.createdAt ? 1 : 0))
    .slice(-SORT_MAX);
  if (list.length < 2) return null;
  const last = list[list.length - 1];
  // 서버가 붙일 id 와 같게(정리가 오면 그 자리에서 글만 채워진다)
  return { id: `news-${meRole}-${last.id}`, body: '', ids: list.map((a) => a.id), targets: [], createdAt: last.createdAt };
}

/**
 * 알림과 AI 대화를 한 줄기로.
 * @param activity 알림(받기 범위로 이미 거른 것, 순서 상관없음)
 * @param chat     내가 AI 와 나눈 말
 * @param meId     내 userId(내가 한 일은 뺀다)
 * @param seenAt   이 화면을 열기 전에 본 시각('새 알림' 줄을 그 뒤 첫 알림·상대 말 앞에 둔다)
 * @param news     AI 가 정리한 상대 소식(정리한 알림은 줄기에서 빼고 그 정리 안에 접어 둔다)
 */
export function buildTalk(activity: Activity[], chat: AiChatMsg[], meId: string | null | undefined, seenAt: string, today = todayLocal(), news: AiNews[] = []): TalkItem[] {
  type Raw = { at: string; a?: Activity; m?: AiChatMsg; n?: AiNews };
  const shown = activity.filter((a) => !(a.actorId && a.actorId === meId));
  const byId = new Map(shown.map((a) => [a.id, a]));
  // 한 알림이 두 정리에 들었으면(그 뒤에 또 바뀐 일정) 나중 정리에 둔다
  const owner = new Map<string, string>();
  for (const n of [...news].sort((x, y) => (x.createdAt < y.createdAt ? -1 : 1))) for (const id of n.ids) owner.set(id, n.id);
  const raw: Raw[] = [
    ...shown.filter((a) => !owner.has(a.id)).map((a) => ({ at: a.createdAt, a })),
    ...news.map((n) => ({ at: n.createdAt, n })),
    ...chat.map((m) => ({ at: m.createdAt, m })),
  ].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0));

  const out: TalkItem[] = [];
  let day = '';
  let marked = false;
  for (const r of raw) {
    const d = dayOf(r.at);
    if (d !== day) {
      day = d;
      out.push({ type: 'day', key: `day-${d}`, label: dayLabel(d, today) });
    }
    // 내가 보낸 말은 '새 알림'이 아니다
    if (!marked && seenAt && (r.a || r.n || (r.m && r.m.role === 'me' && !isMineMsg(r.m, meId))) && r.at > seenAt) {
      marked = true;
      out.push({ type: 'new', key: 'new' });
    }
    if (r.m) {
      out.push({ type: 'chat', key: `m-${r.m.id}`, m: r.m });
      continue;
    }
    if (r.n) {
      const n = r.n;
      const list = n.ids.filter((id) => owner.get(id) === n.id).map((id) => byId.get(id)).filter((a): a is Activity => !!a);
      const targets = n.targets.map((id) => byId.get(id) ?? activity.find((a) => a.id === id)).filter((a): a is Activity => !!a);
      out.push({ type: 'digest', key: `n-${n.id}`, n, list: groupNews(list), count: list.length, targets });
      continue;
    }
    const a = r.a!;
    if (a.kind === 'ai_ann') out.push({ type: 'ann', key: a.id, a });
    else if (a.kind.startsWith('ai_')) out.push({ type: 'ai', key: a.id, a });
    else {
      const last = out[out.length - 1];
      if (last?.type === 'news' && GROUPED[a.kind] && last.list[0].kind === a.kind && last.list[0].actorId === a.actorId) last.list.push(a);
      else out.push({ type: 'news', key: a.id, list: [a] });
    }
  }
  return out;
}
