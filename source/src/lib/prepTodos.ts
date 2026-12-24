import type { CalEvent, Category, ChecklistItem, Occurrence, Role } from './types';
import { nextOccurrence } from './recurrence';

/** 앱의 '상대 할 일도 보기'(prefs.hidden 에 두는 표시 문자열, 앱 Repo.kt 의 PARTNER_TODOS) */
export const PARTNER_TODOS = '~partner-todos';

/** 할 일 목록에 같이 보이는 일정 준비물 한 줄 */
export interface PrepTodo {
  e: CalEvent;
  c: ChecklistItem;
  occ: Occurrence;
}

/**
 * 준비물이 할 일에 같이 보이는 일정을 날짜별로(아직 준비물이 없는 일정도). '할 일 추가' 칸에서 고를 수 있는 일정이 이것이라,
 * 넣은 준비물은 늘 그 날 목록에 바로 보인다.
 */
export function prepEvents(events: CalEvent[], catOf: (e: CalEvent) => Pick<Category, 'kind' | 'owner'>, myRole: Role | null, showPartner: boolean, today: string): Map<string, Occurrence[]> {
  const occs: Occurrence[] = [];
  for (const e of events) {
    const cat = catOf(e);
    if (cat.kind === 'todo') continue;
    if (cat.owner !== 'both' && cat.owner !== myRole && !showPartner) continue;
    const occ = nextOccurrence(e, today);
    if (occ) occs.push(occ);
  }
  const out = new Map<string, Occurrence[]>();
  for (const occ of occs.sort((a, b) => (a.event.startTime ?? '').localeCompare(b.event.startTime ?? '') || a.event.title.localeCompare(b.event.title, 'ko'))) {
    out.set(occ.date, [...(out.get(occ.date) ?? []), occ]);
  }
  return out;
}

/**
 * 일정 준비물을 할 일처럼 날짜별로 모은다 (앱 domain/PrepTodos.kt 와 같은 규칙).
 * - 일정이 시작하는 날에 보인다. 끝난 일정은 뺀다(지난 준비물이 빨간 숫자로 남지 않게).
 * - 반복 일정은 준비물 체크가 모든 회차에 하나라서 다가오는 한 번에만 보인다.
 * - 상대만의 일정(카테고리 owner 가 상대)은 '상대 할 일도 보기'를 켰을 때만.
 */
export function prepTodos(...args: Parameters<typeof prepEvents>): Map<string, PrepTodo[]> {
  const out = new Map<string, PrepTodo[]>();
  for (const [date, occs] of prepEvents(...args)) {
    const list = occs.flatMap((occ) => occ.event.checklist.map((c) => ({ e: occ.event, c, occ })));
    if (list.length) out.set(date, list);
  }
  return out;
}
