import { useMemo, useState } from 'react';
import { go, useStore } from '../store';
import { formatDay, parts, todayKST } from '../lib/dates';
import type { CalEvent } from '../lib/types';
import { Icon, Nav, SettingsButton } from './ui';

const PAGE = 60;

/**
 * 앨범: 지나간 일정이 곧 앨범 한 권.
 * 지금(1단계)은 일정 카드만 있고, 2단계에서 원드라이브를 연결하면 그 시간에 찍은 사진이 카드에 채워진다.
 */
export function AlbumView() {
  const { events, catOf, hidden } = useStore();
  const [limit, setLimit] = useState(PAGE);
  const today = todayKST();

  const albums = useMemo(
    () =>
      events
        .filter((e) => e.repeat === 'none' && e.startDate <= today)
        .filter((e) => catOf(e).kind !== 'todo' && !(e.categoryId && hidden.has(e.categoryId)))
        .sort((a, b) => (a.startDate < b.startDate ? 1 : a.startDate > b.startDate ? -1 : a.title.localeCompare(b.title, 'ko'))),
    [events, today, catOf, hidden],
  );

  const shown = albums.slice(0, limit);
  const months: Array<{ key: string; label: string; list: CalEvent[] }> = [];
  for (const e of shown) {
    const p = parts(e.startDate);
    const key = `${p.y}-${p.m}`;
    const label = p.y === parts(today).y ? `${p.m}월` : `${p.y}년 ${p.m}월`;
    const last = months[months.length - 1];
    if (last && last.key === key) last.list.push(e);
    else months.push({ key, label, list: [e] });
  }

  return (
    <div className="screen">
      <Nav right={<SettingsButton />} />
      <h1 className="large-title">앨범</h1>
      <div className="album-note">
        <Icon name="photo" size={20} />
        <span>일정이 곧 앨범이에요. 2단계에서 원드라이브를 연결하면 일정 시간에 찍은 사진·동영상이 올리지 않아도 여기 채워져요.</span>
      </div>
      {albums.length === 0 && <p className="empty">지나간 일정이 생기면 여기에 앨범으로 쌓여요.</p>}
      {months.map((m) => (
        <section key={m.key} className="album-month">
          <h2>{m.label}</h2>
          <div className="album-grid">
            {m.list.map((e) => {
              const cat = catOf(e);
              return (
                <button key={e.id} type="button" className={`album-card c-${cat.color}`} onClick={() => go(`/event/${e.id}?d=${e.startDate}`)}>
                  <span className="cover" aria-hidden="true">
                    <Icon name="photo" size={26} weight={1.5} />
                  </span>
                  <span className="a-title">{e.title}</span>
                  <span className="a-date">{formatDay(e.startDate, parts(e.startDate).y !== parts(today).y)}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {albums.length > limit && (
        <button type="button" className="more-btn" onClick={() => setLimit((n) => n + PAGE)}>
          더 보기
        </button>
      )}
    </div>
  );
}
