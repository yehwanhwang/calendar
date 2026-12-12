import type { MemberPrefs } from './types';

type Marks = NonNullable<MemberPrefs['marks']>;

export const WORK_EMOJI = '💼';

/** 날짜 → 이모지. 옛 모양(dates 만)은 일하는 날 이모지(기본 💼)로 찍은 것으로 읽는다 */
export function markDays(m: Marks | undefined | null): Record<string, string> {
  if (!m) return {};
  if (m.days) return m.days;
  const e = m.emoji || WORK_EMOJI;
  return Object.fromEntries((m.dates ?? []).map((d) => [d, e]));
}
