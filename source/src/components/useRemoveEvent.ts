import { useStore } from '../store';
import type { CalEvent } from '../lib/types';
import { removeScope, type RepeatScope } from '../lib/repeatEdit';

/** 일정 지우기(묻고 지운다). 반복 일정이면 이 날만·이후 모두·전체를 고른다. 지웠으면 true */
export function useRemoveEvent() {
  const { confirm, choose, deleteEvent, saveEvent, catOf } = useStore();
  return async (e: CalEvent, date: string | null): Promise<boolean> => {
    let scope: RepeatScope = 'all';
    if (e.repeat !== 'none' && date) {
      const got = await choose('반복되는 일정이에요. 어디까지 지울까요?', [
        { id: 'one', label: '이 날만', danger: true },
        ...(date > e.startDate ? [{ id: 'after', label: '이 날부터 뒤로 모두', danger: true }] : []),
        { id: 'all', label: '반복 전체', danger: true },
      ]);
      if (!got) return false;
      scope = got as RepeatScope;
    } else if (!(await confirm(catOf(e).kind === 'todo' ? '이 날의 할 일 목록을 지울까요?' : e.repeat === 'none' ? '이 일정을 지울까요?' : '반복되는 일정 전체가 지워져요. 지울까요?'))) return false;
    const next = removeScope(e, date ?? e.startDate, scope);
    if (next) await saveEvent(next, false, e);
    else await deleteEvent(e);
    return true;
  };
}
