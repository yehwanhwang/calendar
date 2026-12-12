import { useEffect, useState } from 'react';
import { go, useStore } from '../store';
import type { Memo } from '../lib/types';
import { formatStamp, newId } from '../lib/dates';
import { IconBtn, Nav, SettingsButton, Sheet, TintButton } from './ui';

export function MemoView({ openId }: { openId: string | null }) {
  const { memos, repo, reload, showToast, nameOf, confirm } = useStore();
  const [editing, setEditing] = useState<Memo | null>(null);

  // 알림 탭에서 메모를 눌러 들어오면 바로 연다
  useEffect(() => {
    if (!openId) return;
    const m = memos.find((x) => x.id === openId);
    if (m) setEditing(m);
    go('/memo', true);
  }, [openId, memos]);

  const startNew = () => {
    const now = new Date().toISOString();
    setEditing({ id: newId(), title: '', body: '', createdBy: null, createdAt: now, updatedAt: now });
  };

  const save = async (m: Memo) => {
    const title = m.title.trim() || m.body.trim().split('\n')[0].slice(0, 30);
    const before = memos.find((x) => x.id === m.id);
    if (!title && !m.body.trim()) {
      setEditing(null);
      return;
    }
    if (before && before.title === title && before.body === m.body) {
      setEditing(null);
      return;
    }
    try {
      await repo.saveMemo({ ...m, title });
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
      <div className="group-wrap">
        {memos.length === 0 ? (
          <p className="empty">가고 싶은 곳, 사고 싶은 것처럼 날짜가 아직 없는 걸 적어 두세요.</p>
        ) : (
          <div className="group">
            {memos.map((m) => (
              <button key={m.id} type="button" className="row memo-row" onClick={() => setEditing(m)}>
                <strong>{m.title}</strong>
                <span className="meta">
                  <b>{formatStamp(m.updatedAt)}</b>
                  {m.body.replace(/\n/g, ' ') || nameOf(m.createdBy)}
                </span>
              </button>
            ))}
          </div>
        )}
        <p className="group-foot">메모 {memos.length}개 · 두 사람이 같이 봐요</p>
      </div>
      {editing && (
        <MemoSheet
          memo={editing}
          isNew={!memos.some((m) => m.id === editing.id)}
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
  isNew,
  onClose,
  onSave,
  onDelete,
  onToEvent,
}: {
  memo: Memo;
  isNew: boolean;
  onClose: () => void;
  onSave: (m: Memo) => void;
  onDelete: (m: Memo) => void;
  onToEvent: (m: Memo) => void;
}) {
  const [m, setM] = useState(memo);
  return (
    <Sheet
      title={isNew ? '새 메모' : '메모'}
      onClose={() => onSave(m)}
      left={<TintButton onClick={onClose}>취소</TintButton>}
      right={
        <TintButton bold onClick={() => onSave(m)}>
          완료
        </TintButton>
      }
    >
      <div className="group-wrap">
        <div className="group">
          <input className="row title-input" placeholder="제목" aria-label="제목" value={m.title} autoFocus={isNew} onChange={(e) => setM({ ...m, title: e.target.value })} />
          <div className="row-block">
            <textarea rows={7} placeholder="내용" aria-label="내용" value={m.body} onChange={(e) => setM({ ...m, body: e.target.value })} />
          </div>
        </div>
        <div className="group">
          <button type="button" className="row blue" onClick={() => onToEvent(m)}>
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
