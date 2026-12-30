import { useEffect, useRef, useState } from 'react';
import { dropGuard, go, useLeaveGuard, useStore } from '../store';
import type { Category, Memo } from '../lib/types';
import { isEventCat } from '../lib/types';
import { formatStamp, newId } from '../lib/dates';
import { Dot, IconBtn, Nav, SettingsButton, Sheet, TintButton } from './ui';

export function MemoView({ openId }: { openId: string | null }) {
  const { memos, repo, reload, showToast, nameOf, confirm, categories, alone } = useStore();
  const [editing, setEditing] = useState<Memo | null>(null);
  const isNewMemo = !!editing && !editing.createdBy && !memos.some((m) => m.id === editing.id);
  // 카테고리로 거르기: null = 전체
  const [filter, setFilter] = useState<string | null>(null);
  const memoCats = categories.filter(isEventCat);
  const catOf = (m: Memo) => memoCats.find((c) => c.id === m.categoryId) ?? null;
  // 메모에 붙은 카테고리만 거르기 칩으로 (하나도 없으면 칩 줄을 안 보인다)
  const usedCats = memoCats.filter((c) => memos.some((m) => m.categoryId === c.id));
  const activeFilter = usedCats.some((c) => c.id === filter) ? filter : null;
  const shown = activeFilter ? memos.filter((m) => m.categoryId === activeFilter) : memos;

  // 대화 탭에서 메모를 눌러 들어오면 바로 연다
  useEffect(() => {
    if (!openId) return;
    const m = memos.find((x) => x.id === openId);
    if (m) setEditing(m);
    go('/memo', true);
  }, [openId, memos]);

  const startNew = () => {
    const now = new Date().toISOString();
    setEditing({ id: newId(), title: '', body: '', categoryId: activeFilter, createdBy: null, createdAt: now, updatedAt: now });
  };

  const save = async (m: Memo) => {
    const title = m.title.trim() || m.body.trim().split('\n')[0].slice(0, 30);
    const before = memos.find((x) => x.id === m.id);
    if (!title && !m.body.trim()) {
      setEditing(null);
      return;
    }
    if (before && before.title === title && before.body === m.body && (before.categoryId ?? null) === (m.categoryId ?? null)) {
      setEditing(null);
      return;
    }
    try {
      // 고치기 시작한 때의 모습도 보내 그사이 상대가 고친 칸을 살린다
      await repo.saveMemo({ ...m, title }, before && editing && !isNewMemo ? editing : null);
      await reload('memos');
      setEditing(null);
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  const remove = async (m: Memo) => {
    if (!(await confirm('이 메모를 지울까요?'))) return;
    try {
      await repo.deleteMemo(m.id);
      await reload('memos');
      setEditing(null);
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  const toEvent = (m: Memo) => {
    const params = new URLSearchParams({ title: m.title, memo: m.body });
    if (m.categoryId) params.set('cat', m.categoryId);
    setEditing(null);
    go(`/new?${params.toString()}`);
  };

  return (
    <div className="screen grouped">
      <Nav
        right={
          <>
            <IconBtn icon="compose" label="새 메모" onClick={startNew} />
            <SettingsButton />
          </>
        }
      />
      <h1 className="large-title">메모</h1>
      {usedCats.length > 0 && (
        <div className="chips memo-filter" role="radiogroup" aria-label="카테고리로 거르기">
          <button type="button" role="radio" aria-checked={activeFilter === null} className={`chip ${activeFilter === null ? 'on' : ''}`} onClick={() => setFilter(null)}>
            전체
          </button>
          {usedCats.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={activeFilter === c.id} className={`chip ${activeFilter === c.id ? 'on' : ''}`} onClick={() => setFilter(activeFilter === c.id ? null : c.id)}>
              <Dot color={c.color} small />
              {c.name}
            </button>
          ))}
        </div>
      )}
      <div className="group-wrap">
        {memos.length === 0 ? (
          <p className="empty">가고 싶은 곳, 사고 싶은 것처럼 날짜가 아직 없는 걸 적어 두세요.</p>
        ) : (
          <div className="group">
            {shown.map((m) => {
              const c = catOf(m);
              return (
                <button key={m.id} type="button" className={`row memo-row ${c ? `c-${c.color} has-cat` : ''}`} onClick={() => setEditing(m)}>
                  <strong>{m.title}</strong>
                  <span className="meta">
                    <b>{formatStamp(m.updatedAt)}</b>
                    {m.body.replace(/\n/g, ' ') || (alone ? '' : nameOf(m.createdBy))}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <p className="group-foot">
          {activeFilter ? `${usedCats.find((c) => c.id === activeFilter)?.name} 메모 ${shown.length}개` : `메모 ${memos.length}개`}{alone ? '' : ' · 두 사람이 같이 봐요'}
        </p>
      </div>
      {editing && (
        <MemoSheet
          memo={editing}
          categories={memoCats}
          isNew={isNewMemo}
          onClose={() => setEditing(null)}
          onSave={save}
          onDelete={remove}
          onToEvent={toEvent}
        />
      )}
    </div>
  );
}

function MemoSheet({
  memo,
  categories,
  isNew,
  onClose,
  onSave,
  onDelete,
  onToEvent,
}: {
  memo: Memo;
  categories: Category[];
  isNew: boolean;
  onClose: () => void;
  onSave: (m: Memo) => void;
  onDelete: (m: Memo) => void;
  onToEvent: (m: Memo) => void;
}) {
  const { confirm } = useStore();
  const [m, setM] = useState(memo);
  const dirty = m.title !== memo.title || m.body !== memo.body || (m.categoryId ?? null) !== (memo.categoryId ?? null);
  const askDrop = () => confirm(isNew ? '쓰던 메모를 버릴까요?' : '고친 내용을 버릴까요?', '버리기');
  useLeaveGuard(dirty, askDrop);
  // 고른 카테고리 칩이 보이게 처음에 한 번 옆으로 밀어 둔다
  const chipsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = chipsRef.current;
    const on = box?.querySelector<HTMLElement>('.chip.on');
    if (box && on && on.offsetLeft + on.offsetWidth > box.clientWidth) box.scrollLeft = on.offsetLeft - 16;
  }, []);
  return (
    <Sheet
      title={isNew ? '새 메모' : '메모'}
      onClose={() => onSave(m)}
      left={<TintButton onClick={async () => (!dirty || (await askDrop())) && onClose()}>취소</TintButton>}
      right={
        <TintButton bold onClick={() => onSave(m)}>
          완료
        </TintButton>
      }
    >
      <div className="group-wrap">
        <div className="group">
          <input className="row title-input" placeholder="제목" aria-label="제목" value={m.title} autoFocus={isNew} onChange={(e) => setM({ ...m, title: e.target.value })} />
          {/* 카테고리: 일정과 같은 목록(할 일 제외). 고른 걸 다시 누르면 빠진다 */}
          <div className="row-block memo-cats">
            <div className="chips" ref={chipsRef} role="radiogroup" aria-label="카테고리">
              <button type="button" role="radio" aria-checked={!m.categoryId} className={`chip ${!m.categoryId ? 'on' : ''}`} onClick={() => setM({ ...m, categoryId: null })}>
                없음
              </button>
              {categories.map((c) => (
                <button key={c.id} type="button" role="radio" aria-checked={m.categoryId === c.id} className={`chip ${m.categoryId === c.id ? 'on' : ''}`} onClick={() => setM({ ...m, categoryId: m.categoryId === c.id ? null : c.id })}>
                  <Dot color={c.color} small />
                  {c.name}
                </button>
              ))}
            </div>
          </div>
          <div className="row-block">
            <textarea rows={7} placeholder="내용" aria-label="내용" value={m.body} onChange={(e) => setM({ ...m, body: e.target.value })} />
          </div>
        </div>
        <div className="group">
          <button type="button" className="row blue" onClick={() => (dropGuard(), onToEvent(m))}>
            이 메모로 일정 만들기
          </button>
          {!isNew && (
            <button type="button" className="row tint" onClick={() => onDelete(m)}>
              메모 삭제
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
