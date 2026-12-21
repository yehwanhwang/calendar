// 알림 탭 = AI 와 나누는 대화 공간(2026-12-20). 알림(activity)과 내가 AI 와 나눈 말(aiChat)을 시간순(오래된 것 위) 한 줄기로 엮는다.
// - 내가 한 일('내가 일정을 바꿨어요')은 이미 아는 일이라 뺀다.
// - AI 가 남긴 말(브리핑·미리 챙겨요·물음 답)은 왼쪽 말풍선, 기념일 알림과 상대 소식은 테두리 작은 카드.
// - 같은 사람이 같은 날 잇달아 한 같은 종류의 일(일정 추가 여러 개 등)은 카드 한 장으로 묶는다. 댓글은 묶지 않는다(말이 보여야 해서).
// 앱은 같은 규칙을 native-app 의 domain/Talk.kt 에 둔다.
import type { Activity, ActivityKind } from './types';
import { addDays, formatDay, todayKST } from './dates';

/** 알림 탭에서 내가 AI 와 나눈 말(서버 aiChat, 나에게만) */
export interface AiChatMsg {
  id: string;
  role: 'me' | 'ai';
  body: string;
  createdAt: string;
  /** 이 답에서 내 지침에 담은 것 */
  guide?: { note: string; undone: boolean };
  /** 이 답에서 AI 가 넣은 일정·할 일(2026-12-21) */
  added?: { items: AiAdded[]; undone: boolean };
  /** 화면에서만: 보내는 중 / 보내지 못함 */
  sending?: boolean;
  failed?: string;
}

/** AI 가 대화에서 넣은 일정·할 일 하나 */
export interface AiAdded {
  kind: 'event' | 'todo';
  eventId: string;
  title: string;
  date: string;
  startTime?: string;
}

/** '할 일 · 3월 21일 (일) 수영 재등록', '일정 · 12월 23일 (수) 14:00 치과' */
export function addedLabel(a: AiAdded): string {
  return `${a.kind === 'todo' ? '할 일' : '일정'} · ${formatDay(a.date)}${a.startTime ? ` ${a.startTime}` : ''} ${a.title}`;
}

export type TalkItem =
  | { type: 'day'; key: string; label: string }
  | { type: 'new'; key: string }
  | { type: 'ai'; key: string; a: Activity }
  | { type: 'ann'; key: string; a: Activity }
  | { type: 'news'; key: string; list: Activity[] }
  | { type: 'chat'; key: string; m: AiChatMsg };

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

const dayOf = (iso: string) => todayKST(Date.parse(iso));

export function dayLabel(d: string, today: string): string {
  if (d === today) return '오늘';
  if (d === addDays(today, -1)) return '어제';
  return formatDay(d, d.slice(0, 4) !== today.slice(0, 4));
}

/**
 * 알림과 AI 대화를 한 줄기로.
 * @param activity 알림(받기 범위로 이미 거른 것, 순서 상관없음)
 * @param chat     내가 AI 와 나눈 말
 * @param meId     내 userId(내가 한 일은 뺀다)
 * @param seenAt   이 화면을 열기 전에 본 시각('새 알림' 줄을 그 뒤 첫 알림 앞에 둔다)
 */
export function buildTalk(activity: Activity[], chat: AiChatMsg[], meId: string | null | undefined, seenAt: string, today = todayKST()): TalkItem[] {
  type Raw = { at: string; a?: Activity; m?: AiChatMsg };
  const raw: Raw[] = [
    ...activity.filter((a) => !(a.actorId && a.actorId === meId)).map((a) => ({ at: a.createdAt, a })),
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
    if (!marked && seenAt && r.a && r.at > seenAt) {
      marked = true;
      out.push({ type: 'new', key: 'new' });
    }
    if (r.m) {
      out.push({ type: 'chat', key: `m-${r.m.id}`, m: r.m });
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
