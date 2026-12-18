// 알림 받을 범위: 받는 사람이 고른다(웹·앱·서버 공용).
// 끈 묶음은 폰 알림이 오지 않고 알림 탭에도 보이지 않는다. 짝이 들어옴·연결 해제 같은 알림은 늘 온다.

export type NotifyGroup = 'event' | 'talk' | 'todo' | 'suggest';

export const NOTIFY_DEFAULT: Record<NotifyGroup, boolean> = { event: true, talk: true, todo: false, suggest: true };

/** 설정 화면 순서와 문구 */
export const NOTIFY_ITEMS: Array<{ key: NotifyGroup; label: string; sub: string }> = [
  { key: 'event', label: '일정', sub: '추가하거나 바꾸거나 지울 때' },
  { key: 'talk', label: '대화·사진 일기', sub: '일정 방 대화, 일기 글·하트·댓글' },
  { key: 'todo', label: '할 일 체크', sub: '할 일·체크리스트를 추가하거나 체크할 때' },
  { key: 'suggest', label: '브리핑·기념일·쉬는 날', sub: '아침 브리핑, 기념일 2주 전·당일, 둘 다 쉬는 날' },
];

/** 혼자 쓸 때 오는 알림은 AI 가 남긴 말과 아침 브리핑·기념일뿐이라 그 둘만 고른다(같은 묶음 키. 앱 Notify.SOLO_ITEMS 와 같게) */
export const NOTIFY_ITEMS_SOLO: Array<{ key: NotifyGroup; label: string; sub: string }> = [
  { key: 'talk', label: 'AI가 남긴 말', sub: '미리 챙겨 주는 말, 내 물음에 찾아본 답' },
  { key: 'suggest', label: '아침 브리핑·기념일', sub: '오늘 일정 브리핑, 기념일 2주 전·당일' },
];

/** 알림 탭 기록 종류 → 묶음 */
export function notifyGroupOf(kind: string): NotifyGroup | null {
  if (kind === 'checklist') return 'todo';
  if (kind.startsWith('event_') || kind.startsWith('memo_')) return 'event';
  if (kind === 'comment' || kind === 'reaction' || kind.startsWith('diary_')) return 'talk';
  // AI 가 남긴 기록: 일정 대화에 남긴 말은 대화 묶음, 아침 브리핑·기념일은 제안 묶음
  if (kind === 'ai_prep' || kind === 'ai_answer') return 'talk';
  if (kind === 'ai_brief' || kind === 'ai_ann') return 'suggest';
  return null;
}

/** 이 사람이 그 묶음을 받는지. 묶음이 없으면(짝 들어옴 등) 늘 받는다 */
export function wantsNotify(prefs: { notify?: Partial<Record<NotifyGroup, boolean>> } | null | undefined, group: NotifyGroup | null | undefined): boolean {
  if (!group) return true;
  const v = prefs?.notify?.[group];
  return typeof v === 'boolean' ? v : NOTIFY_DEFAULT[group];
}

/** 체크리스트가 어떻게 바뀌었는지: 새로 체크한 것과 새로 넣은 것 */
export function checklistChange(
  prev: Array<{ id: string; text: string; done: boolean }>,
  next: Array<{ id: string; text: string; done: boolean }>,
): { done: string[]; added: string[] } {
  const before = new Map(prev.map((c) => [c.id, c]));
  const done: string[] = [];
  const added: string[] = [];
  for (const c of next) {
    const p = before.get(c.id);
    if (!p) added.push(c.text);
    if (c.done && !p?.done) done.push(c.text);
  }
  return { done, added };
}
