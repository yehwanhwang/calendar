import { useEffect, useMemo, useState } from 'react';
import { back, go, useStore } from '../store';
import type { Comment } from '../lib/types';
import { nextOccurrence } from '../lib/recurrence';
import { formatDay, todayLocal } from '../lib/dates';
import { useToday } from '../lib/useToday';
import { Dot, Icon, TintButton } from './ui';

export function SearchView() {
  const { events, repo, showToast, catOf } = useStore();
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
          e.checklist.some((c) => c.text.toLowerCase().includes(query)),
      )
      .map((e) => {
        const next = e.repeat === 'none' ? null : nextOccurrence(e, today);
        return { e, date: next?.date ?? e.startDate };
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 50);
  }, [events, query, today]);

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
          <input autoFocus type="search" enterKeyHint="search" placeholder="일정, 메모, 대화 찾기" aria-label="검색어" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <TintButton onClick={() => back('/')}>취소</TintButton>
      </div>
      {query && eventHits.length === 0 && comments.length === 0 && <p className="empty">찾는 내용이 없어요.</p>}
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
