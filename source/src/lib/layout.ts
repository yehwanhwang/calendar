import type { Occurrence } from './types';
import { addDays, diffDays } from './dates';
import { compareOcc } from './recurrence';

export interface Bar {
  occ: Occurrence;
  /** 주의 몇 번째 칸에서 시작하는지 (0=일) */
  col: number;
  /** 몇 칸을 차지하는지 */
  span: number;
  /** 몇 번째 줄인지 (0이 맨 위) */
  lane: number;
  /** 앞 주·앞 달에서 이어져 오는지 */
  contLeft: boolean;
  /** 다음 주·다음 달로 이어지는지 */
  contRight: boolean;
}

export interface WeekLayout {
  bars: Bar[];
  /** 칸마다 줄이 모자라 못 보여 준 일정 수 */
  more: number[];
}

/**
 * 한 주(일~토)에 일정 막대를 줄 단위로 배치한다.
 * 여러 날 일정이 먼저 위쪽 줄을 차지하고, 같은 일정은 주 안에서 한 줄로 이어진다.
 * clipStart~clipEnd 밖(다른 달)은 그리지 않는다.
 */
export function layoutWeek(occs: Occurrence[], weekStart: string, lanes: number, clipStart = weekStart, clipEnd = addDays(weekStart, 6)): WeekLayout {
  const from = clipStart > weekStart ? clipStart : weekStart;
  const weekEnd = addDays(weekStart, 6);
  const to = clipEnd < weekEnd ? clipEnd : weekEnd;
  const items = occs
    .filter((o) => o.date <= to && o.endDate >= from)
    .map((o) => {
      const s = o.date < from ? from : o.date;
      const e = o.endDate > to ? to : o.endDate;
      return { o, col: diffDays(s, weekStart), span: diffDays(e, s) + 1, multi: o.date !== o.endDate };
    })
    .sort((a, b) => Number(b.multi) - Number(a.multi) || a.col - b.col || b.span - a.span || compareOcc(a.o, b.o));

  const used: boolean[][] = [];
  const bars: Bar[] = [];
  const more = [0, 0, 0, 0, 0, 0, 0];
  for (const it of items) {
    let lane = 0;
    for (;;) {
      if (!used[lane]) used[lane] = [false, false, false, false, false, false, false];
      let free = true;
      for (let c = it.col; c < it.col + it.span; c++) {
        if (used[lane][c]) {
          free = false;
          break;
        }
      }
      if (free) break;
      lane++;
    }
    for (let c = it.col; c < it.col + it.span; c++) used[lane][c] = true;
    if (lane < lanes) {
      bars.push({ occ: it.o, col: it.col, span: it.span, lane, contLeft: it.o.date < from, contRight: it.o.endDate > to });
    } else {
      for (let c = it.col; c < it.col + it.span; c++) more[c]++;
    }
  }
  return { bars, more };
}
