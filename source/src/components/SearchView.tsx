import { useEffect, useMemo, useState } from 'react';
import { back, go, useStore } from '../store';
import type { Comment } from '../lib/types';
import { nextOccurrence } from '../lib/recurrence';
import { formatDay, formatStamp } from '../lib/dates';
import { useToday } from '../lib/useToday';
import { Dot, Icon, TintButton } from './ui';

export function SearchView() {
  const { events, memos, diary, repo, showToast, catOf } = useStore();
  const [q, setQ] = useState('');
  const [comments, setComments] = useState<Comment[]>([]);
  const today = useToday();
  const query = q.trim().toLowerCase();

  const eventHits = useMemo(() => {
    if (!query) return [];
    return events
      .filter(
        (e) =>
          e.title.toLowerCase().includes(query) ||
          e.memo.toLowerCase().includes(query) ||
          (e.place ?? '').toLowerCase().includes(query) ||
          e.checklist.some((c) => c.text.toLowerCase().includes(query)),
      )
      .map((e) => {
        const next = e.repeat === 'none' ? null : nextOccurrence(e, today);
        return { e, date: next?.date ?? e.startDate };
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 50);
  }, [events, query, today]);

  const memoHits = useMemo(() => (query ? memos.filter((m) => `${m.title}\n${m.body}`.toLowerCase().includes(query)).slice(0, 50) : []), [memos, query]);
  const diaryHits = useMemo(
    () =>
      query
        ? diary
            .filter((p) => p.body.toLowerCase().includes(query) || p.comments.some((c) => c.body.toLowerCase().includes(query)))
            .sort((a, b) => (a.date < b.date ? 1 : -1))
            .slice(0, 50)
        : [],
    [diary, query],
  );
  /** 긴 글에서 찾은 말이 보이게 그 언저리만 */
  const around = (text: string) => {
    const t = text.replace(/\s+/g, ' ');
    const at = t.toLowerCase().indexOf(query);
    return at > 12 ? `…${t.slice(at - 8)}` : t;
  };

  useEffect(() => {
    if (!query) {
      setComments([]);
      return;
    }
    const t = window.setTimeout(() => {
      repo
        .searchComments(query)
        .then(setComments)
        .catch((e) => showToast((e as Error).message));
    }, 250);
    return () => window.clearTimeout(t);
  }, [query, repo, showToast]);

  const titleOf = (eventId: string) => events.find((e) => e.id === eventId)?.title ?? '';

  return (
    <div className="screen search">
      <div className="search-bar">
        <label className="search-field">
          <Icon name="search" size={17} />
          <input autoFocus type="search" enterKeyHint="search" placeholder="일정, 메모, 일기, 대화 찾기" aria-label="검색어" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <TintButton onClick={() => back('/')}>취소</TintButton>
      </div>
      {query && !eventHits.length && !memoHits.length && !diaryHits.length && !comments.length && <p className="empty">찾는 내용이 없어요.</p>}
      {eventHits.length > 0 && (
        <>
          <p className="result-section">일정</p>
          {eventHits.map(({ e, date }) => (
            <button key={e.id} type="button" className="result" onClick={() => go(`/event/${e.id}?d=${date}`)}>
              <Dot color={catOf(e).color} small />
              <span className="r-title">{e.title}</span>
              <span className="r-meta">{formatDay(date, date.slice(0, 4) !== today.slice(0, 4))}</span>
            </button>
          ))}
        </>
      )}
      {memoHits.length > 0 && (
        <>
          <p className="result-section">메모</p>
          {memoHits.map((m) => (
            <button key={m.id} type="button" className="result" onClick={() => go(`/memo?open=${m.id}`)}>
              <Icon name="compose" size={16} />
              <span className="r-title">{m.title.toLowerCase().includes(query) ? m.title : around(m.body)}</span>
              <span className="r-meta">{formatStamp(m.updatedAt).split(' ')[0]}</span>
            </button>
          ))}
        </>
      )}
      {diaryHits.length > 0 && (
        <>
          <p className="result-section">일기</p>
          {diaryHits.map((p) => (
            <button key={p.id} type="button" className="result" onClick={() => go(`/diary?open=${p.id}`)}>
              <Icon name="photo" size={16} />
              <span className="r-title">{around(p.body.toLowerCase().includes(query) ? p.body : (p.comments.find((c) => c.body.toLowerCase().includes(query))?.body ?? ''))}</span>
              <span className="r-meta">{formatDay(p.date, p.date.slice(0, 4) !== today.slice(0, 4))}</span>
            </button>
          ))}
        </>
      )}
      {comments.length > 0 && (
        <>
          <p className="result-section">대화</p>
          {comments.map((c) => (
            <button key={c.id} type="button" className="result" onClick={() => go(`/event/${c.eventId}`)}>
              <Icon name="bubble" size={16} />
              <span className="r-title">{c.body}</span>
              <span className="r-meta">{titleOf(c.eventId)}</span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
