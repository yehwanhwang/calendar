import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { formatDay, formatTime, todayLocal, diffDays } from '../lib/dates';
import type { TrashItem } from '../lib/types';
import { Sheet } from './ui';

const DAY = 86400000;
const KIND: Record<TrashItem['kind'], string> = { event: '일정', memo: '메모', diary: '일기' };
const RESTORED: Record<TrashItem['kind'], string> = { event: '일정을 되살렸어요.', memo: '메모를 되살렸어요.', diary: '일기를 되살렸어요.' };

/** 지운 지: 오늘·어제·3일 전 */
function ago(iso: string): string {
  const n = diffDays(todayLocal(), todayLocal(Date.parse(iso)));
  return n <= 0 ? '오늘' : n === 1 ? '어제' : `${n}일 전`;
}

/** 휴지통: 지운 일정·일기·메모를 30일 동안 모아 두고 되살리거나 영구 삭제한다(서버 features/trash.js) */
export function TrashSheet({ onClose }: { onClose: () => void }) {
  const { repo, showToast, confirm, nameOf, user, categories } = useStore();
  const [items, setItems] = useState<TrashItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    repo
      .listTrash()
      .then((x) => alive && setItems(x))
      .catch((e) => {
        if (!alive) return;
        showToast((e as Error).message);
        setItems([]);
      });
    return () => {
      alive = false;
    };
  }, [repo, showToast]);

  const restore = async (t: TrashItem) => {
    setBusy(t.id);
    try {
      await repo.restoreTrash(t.id);
      setItems((xs) => xs?.filter((x) => x.id !== t.id) ?? null);
      showToast(RESTORED[t.kind]);
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const purge = async (t: TrashItem) => {
    if (!(await confirm('영구 삭제할까요? 사진까지 지워져 되돌릴 수 없어요.', '영구 삭제'))) return;
    setBusy(t.id);
    try {
      await repo.purgeTrash(t.id);
      setItems((xs) => xs?.filter((x) => x.id !== t.id) ?? null);
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const catColor = (id: string | null | undefined) => categories.find((c) => c.id === id)?.color;
  const what = (t: TrashItem) => {
    if (t.kind === 'memo') return t.body?.replace(/\n/g, ' ') || '';
    const parts = [t.date ? formatDay(t.date) + (t.time ? ` ${formatTime(t.time)}` : '') : ''];
    if (t.kind === 'event' && t.comments) parts.push(`대화 ${t.comments}개`);
    if (t.photos) parts.push(`사진 ${t.photos}장`);
    return parts.filter(Boolean).join(' · ');
  };
  const left = (t: TrashItem) => Math.max(1, Math.ceil((Date.parse(t.expiresAt) - Date.now()) / DAY));

  return (
    <Sheet title="휴지통" onClose={onClose}>
      <div className="group-wrap trash">
        <p className="group-foot trash-intro">지운 일정·일기·메모를 30일 동안 모아 둬요. 지나면 저절로 지워져요.</p>
        {items === null ? (
          <p className="empty">불러오는 중…</p>
        ) : items.length === 0 ? (
          <p className="empty">휴지통이 비어 있어요.</p>
        ) : (
          <div className="group">
            {items.map((t) => {
              const color = t.kind !== 'diary' ? catColor(t.categoryId) : undefined;
              return (
                <div key={t.id} className={`row trash-row ${color ? `c-${color} has-cat` : ''}`}>
                  {t.kind === 'diary' && <TrashThumb id={t.photo ?? null} />}
                  <span className="trash-text">
                    <strong>
                      <span className="trash-kind">{KIND[t.kind]}</span>
                      {t.title || (t.kind === 'diary' ? `사진 ${t.photos ?? 0}장` : '제목 없음')}
                    </strong>
                    {what(t) && <span className="meta">{what(t)}</span>}
                    <span className="meta">
                      {t.deletedBy === user?.id ? '내가' : nameOf(t.deletedBy)} {ago(t.deletedAt)} 지움 · {left(t)}일 남음
                    </span>
                  </span>
                  <span className="trash-acts">
                    <button type="button" className="trash-restore" disabled={busy === t.id} onClick={() => void restore(t)}>
                      되살리기
                    </button>
                    {t.canPurge && (
                      <button type="button" className="trash-purge" disabled={busy === t.id} onClick={() => void purge(t)}>
                        영구 삭제
                      </button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** 일기 첫 사진(작은 것) */
function TrashThumb({ id }: { id: string | null }) {
  const { repo } = useStore();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    repo
      .photoUrl(id)
      .then((u) => alive && setSrc(u))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id, repo]);
  return <span className="trash-thumb">{src && <img src={src} alt="" />}</span>;
}
