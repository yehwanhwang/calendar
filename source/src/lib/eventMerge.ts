// 두 사람(두 기기)이 같은 것을 겹쳐 고쳤을 때 합치기(서버가 쓴다).
// 화면은 고치기 시작한 때의 모습(base)과 고친 뒤 모습(next)을 같이 보낸다. 서버의 지금 모습(prev)에서
// 내가 바꾼 칸만 바꾸고 나머지는 상대가 그사이 고친 것을 살린다. base 가 없는 옛 앱은 예전처럼 통째로 바꾼다.
import type { ChecklistItem } from './types';

type Row = Record<string, unknown>;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** 같이 움직여야 말이 되는 칸 묶음: 하나라도 바꿨으면 묶음째 내 것으로 */
const GROUPS = [
  ['startDate', 'endDate', 'startTime', 'endTime'],
  ['repeat', 'repeatDays', 'repeatEvery', 'lunarMonth', 'lunarDay', 'lunarLeap'],
  ['isAnniversary', 'annKind', 'countDays', 'annFor', 'starred'],
];

/** 체크리스트는 줄마다 합친다: 그사이 상대가 넣거나 체크한 줄은 남고, 내가 지운 줄은 빠진다 */
export function mergeChecklist(prev: ChecklistItem[], base: ChecklistItem[], next: ChecklistItem[]): ChecklistItem[] {
  const was = new Map(base.map((c) => [c.id, c]));
  const now = new Map(prev.map((c) => [c.id, c]));
  const mine = new Set(next.map((c) => c.id));
  const out: ChecklistItem[] = [];
  for (const c of next) {
    const b = was.get(c.id);
    const p = now.get(c.id);
    const edited = !b || b.text !== c.text || b.done !== c.done;
    if (!p) {
      // 상대가 그사이 지운 줄: 내가 손대지 않았으면 지운 대로
      if (edited) out.push(c);
      continue;
    }
    if (!b) out.push(p);
    else {
      const done = b.done !== c.done ? c : p;
      out.push({ ...p, text: b.text !== c.text ? c.text : p.text, done: done.done, doneBy: done.doneBy });
    }
  }
  for (const c of prev) if (!mine.has(c.id) && !was.has(c.id)) out.push(c);
  return out;
}

/** 일정 한 건 합치기. 빈 칸은 저장하지 않는 칸(place·remind …)도 있어 세 모습의 칸을 모두 본다 */
export function mergeEvent<T extends object>(prevRow: T, baseRow: object, nextRow: T): T {
  const [prev, base, next] = [prevRow as Row, baseRow as Row, nextRow as Row];
  const out: Row = { ...prev, id: next.id };
  const take = (k: string) => {
    if (next[k] === undefined) delete out[k];
    else out[k] = next[k];
  };
  const seen = new Set(['id', 'checklist', 'skipDates']);
  for (const g of GROUPS) {
    g.forEach((k) => seen.add(k));
    if (g.some((k) => !same(base[k], next[k]))) g.forEach(take);
  }
  for (const k of new Set([...Object.keys(base), ...Object.keys(next)])) if (!seen.has(k) && !same(base[k], next[k])) take(k);
  // 하루만 뺀 날은 줄마다: 두 사람이 서로 다른 회차를 지웠을 수 있다. 내가 되돌린 날은 뺀다
  const list = (r: Row) => (r.skipDates as string[] | undefined) ?? [];
  const skip = [...new Set([...list(prev).filter((d) => list(next).includes(d) || !list(base).includes(d)), ...list(next).filter((d) => !list(base).includes(d))])].sort();
  if (skip.length) out.skipDates = skip;
  else delete out.skipDates;
  const checks = (r: Row) => (r.checklist as ChecklistItem[] | undefined) ?? [];
  out.checklist = mergeChecklist(checks(prev), checks(base), checks(next));
  return out as T;
}
