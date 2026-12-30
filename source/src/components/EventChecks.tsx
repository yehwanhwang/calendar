import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useStore } from '../store';
import type { CalEvent } from '../lib/types';
import { Icon } from './ui';

/**
 * 일정의 준비물(할 일 목록이면 할 일): 바로 체크하고, 눌러서 고치고, 맨 아래 칸에서 엔터로 연달아 넣는다.
 * 편집 화면에 들어가지 않는다(2026-12-24 사용자). 일정 방에서만 쓴다: 그날 목록에는 보이기만 한다(2026-12-26 사용자).
 */
export function EventChecks({ event, todo = false, canEdit = true, focusAdd = false, onEmptied }: { event: CalEvent; todo?: boolean; canEdit?: boolean; focusAdd?: boolean; onEmptied?: () => void }) {
  const { user, nameOf, saveEvent, deleteEvent, addCheck, catOf, showToast } = useStore();
  if (!canEdit && event.checklist.length === 0) return null;

  const save = async (checklist: CalEvent['checklist']) => {
    try {
      // 할 일 목록은 비면 목록째 지운다. 일정은 준비물이 비어도 그대로
      if (todo && checklist.length === 0) {
        await deleteEvent(event);
        onEmptied?.();
      } else await saveEvent({ ...event, checklist }, false, event);
    } catch (e) {
      showToast((e as Error).message);
    }
  };
  const toggle = (id: string) => save(event.checklist.map((c) => (c.id === id ? { ...c, done: !c.done, doneBy: !c.done ? (user?.id ?? null) : null } : c)));
  const edit = (id: string, value: string) => {
    const t = value.trim();
    return save(t ? event.checklist.map((c) => (c.id === id ? { ...c, text: t } : c)) : event.checklist.filter((c) => c.id !== id));
  };

  return (
    <div className={`d-checks c-${catOf(event).color}`}>
      {event.checklist.map((c) => (
        <div key={c.id} className={`todo-item ${c.done ? 'done' : ''}`}>
          {canEdit ? (
            <button type="button" role="checkbox" aria-checked={c.done} aria-label={c.text} className={`circle-check ${c.done ? 'on' : ''}`} onClick={() => void toggle(c.id)}>
              {c.done && <Icon name="check" size={13} weight={2.6} />}
            </button>
          ) : (
            <span className={`circle-check ${c.done ? 'on' : ''}`} role="img" aria-label={c.done ? '했어요' : '아직'}>
              {c.done && <Icon name="check" size={13} weight={2.6} />}
            </span>
          )}
          <CheckText text={c.text} onSave={canEdit ? (v) => void edit(c.id, v) : undefined} />
          {c.done && c.doneBy && c.doneBy !== user?.id && <span className="by">{nameOf(c.doneBy)}</span>}
        </div>
      ))}
      {canEdit && <CheckAdd label={`${todo ? '할 일' : '준비물'} 추가`} focus={focusAdd} count={event.checklist.length} onAdd={(t) => addCheck(event.id, t)} />}
    </div>
  );
}

/** 한글 조합 중 엔터는 글자 확정용이라 넘긴다 */
const isEnter = (e: KeyboardEvent) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229;

/** 준비물 한 줄의 글자: 누르면 그 자리에서 고치고, 비우거나 X 를 누르면 뺀다 */
function CheckText({ text, onSave }: { text: string; onSave?: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (!onSave) return <span className="txt">{text}</span>;
  if (draft === null)
    return (
      <button type="button" className="txt" aria-label={`${text} 고치기`} onClick={() => setDraft(text)}>
        {text}
      </button>
    );
  const done = (value: string) => {
    setDraft(null);
    if (value.trim() !== text) onSave(value);
  };
  return (
    <>
      <input
        className="txt"
        autoFocus
        value={draft}
        maxLength={200}
        enterKeyHint="done"
        aria-label={`${text} 고치기`}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => done(draft)}
        onKeyDown={(e) => {
          if (isEnter(e)) e.currentTarget.blur();
        }}
      />
      <button type="button" className="txt-x" aria-label={`${text} 빼기`} onMouseDown={(e) => e.preventDefault()} onClick={() => done('')}>
        <Icon name="close" size={16} />
      </button>
    </>
  );
}

/** 준비물 추가 칸: 엔터(완료)를 누르면 바로 저장하고, 칸을 비운 채 커서를 둬 연달아 적는다. 칸을 벗어나도 적은 것은 저장한다 */
function CheckAdd({ label, focus, count, onAdd }: { label: string; focus?: boolean; count: number; onAdd: (text: string) => Promise<void> }) {
  const { showToast } = useStore();
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  // 줄이 늘어도 적는 칸이 보이게
  useEffect(() => {
    if (document.activeElement === ref.current) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [count]);
  const add = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    try {
      await onAdd(t);
    } catch (e) {
      showToast((e as Error).message);
      setText(t);
    }
  };
  return (
    <label className="todo-add">
      <span className="plus" aria-hidden="true">
        <Icon name="plus" size={18} weight={2.2} />
      </span>
      <input
        ref={ref}
        value={text}
        maxLength={200}
        placeholder={label}
        aria-label={label}
        enterKeyHint="done"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void add()}
        onKeyDown={(e) => {
          if (isEnter(e)) {
            e.preventDefault();
            void add();
          }
        }}
      />
    </label>
  );
}
