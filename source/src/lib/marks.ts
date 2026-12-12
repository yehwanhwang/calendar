import type { MemberPrefs } from './types';

type Marks = NonNullable<MemberPrefs['marks']>;

/** 하루에 붙일 수 있는 스티커 수(서버 STICKER_MAX 와 같다) */
export const STICKER_MAX = 3;

/** 날짜 → 그날 스티커(이모지) 목록 */
export function stickersOf(m: Marks | undefined | null): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [d, v] of Object.entries(m?.days ?? {})) {
    const list = (Array.isArray(v) ? v : [v]).filter((e) => typeof e === 'string' && e);
    if (list.length) out[d] = list;
  }
  return out;
}

/** 그날 칸에 보일 스티커: 내 것 먼저, 겹치는 것은 한 번만, 셋까지 */
export function dayStickers(mine: Record<string, string[]>, theirs: Record<string, string[]>, date: string): string[] {
  return [...new Set([...(mine[date] ?? []), ...(theirs[date] ?? [])])].slice(0, STICKER_MAX);
}
