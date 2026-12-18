// 일정 대화에서 짝의 말과 AI 말을 같은 모양으로 보인다(2026-12-18 사용자: 와이프가 얘기하는 거랑 AI 가 얘기하는 게 UI 가 달라).
// 왼쪽 말(짝·AI)은 같은 사람이 이어 말하면 첫 말에만 프사·이름을 달고, 다음 말은 프사 자리만 비워 둔다.
// 앱 native-app ui/EventScreen.kt 의 ChatRun 과 같은 규칙.
import type { Comment } from './types';

type RunKey = Pick<Comment, 'authorId' | 'createdAt'> & Partial<Pick<Comment, 'authorName' | 'bot'>>;

/** 한국 시간 날짜(YYYY-MM-DD) */
const kstDay = (iso: string): string => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/** 같은 사람(AI 는 AI 끼리)이 같은 날 바로 앞에 말했는지 */
export function sameRun(prev: RunKey | undefined, c: RunKey): boolean {
  if (!prev) return false;
  if ((prev.bot === true) !== (c.bot === true)) return false;
  if (c.bot !== true && (prev.authorId !== c.authorId || (!c.authorId && prev.authorName !== c.authorName))) return false;
  if (!prev.createdAt || !c.createdAt) return true;
  return kstDay(prev.createdAt) === kstDay(c.createdAt);
}
