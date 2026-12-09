import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import { go, useStore } from '../store';
import { expandAll, onDay } from '../lib/recurrence';
import { layoutWeek } from '../lib/layout';
import { ddayLabel, upcomingAnniversaries, yearsAt, type AnniversaryInfo } from '../lib/anniversary';
import { WEEKDAYS, addDays, addMonths, daysInMonth, formatDay, formatTime, parts, todayKST, weekday, ymd } from '../lib/dates';
import type { CalEvent, Occurrence } from '../lib/types';
import { REPEAT_LABEL } from '../lib/types';
import { formatLunar } from '../lib/lunar';
import { isDemo } from '../lib/config';
import { Icon, IconBtn, Nav, SettingsButton, TintButton } from './ui';
import { CategoryFilterSheet } from './CategoryViews';

export interface CalCursor {
  y: number;
  m: number;
  selected: string;
}

const LANES = 2;
const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

export function CalendarView({ cursor, setCursor }: { cursor: CalCursor; setCursor: (c: CalCursor) => void }) {
  const { events, holidays, ensureHolidays, catOf, hidden, todoCategory, canWriteTodo } = useStore();
  const [showCats, setShowCats] = useState(false);
  const today = todayKST();

  const first = ymd(cursor.y, cursor.m, 1);
  const last = ymd(cursor.y, cursor.m, daysInMonth(cursor.y, cursor.m));
  const gridStart = addDays(first, -weekday(first));
  const weeks = Math.ceil((weekday(first) + daysInMonth(cursor.y, cursor.m)) / 7);

  useEffect(() => {
    ensureHolidays([cursor.y]);
  }, [cursor.y, ensureHolidays]);

  const todoId = todoCategory?.id ?? null;
  const visible = useMemo(() => events.filter((e) => !(e.categoryId && hidden.has(e.categoryId))), [events, hidden]);
  const calEvents = useMemo(() => (todoId ? visible.filter((e) => e.categoryId !== todoId) : visible), [visible, todoId]);
  const todoLists = useMemo(() => (todoId ? visible.filter((e) => e.categoryId === todoId) : []), [visible, todoId]);

  const occs = useMemo(() => expandAll(calEvents, first, last), [calEvents, first, last]);
  const todoByDate = useMemo(() => {
    const m = new Map<string, CalEvent[]>();
    for (const e of todoLists) m.set(e.startDate, [...(m.get(e.startDate) ?? []), e]);
    return m;
  }, [todoLists]);
  const dayOccs = useMemo(() => onDay(expandAll(calEvents, cursor.selected, cursor.selected), cursor.selected), [calEvents, cursor.selected]);
  const anniversaries = useMemo(() => upcomingAnniversaries(visible, today, 366).slice(0, 5), [visible, today]);

  const select = (date: string) => setCursor({ y: cursor.y, m: cursor.m, selected: date });
  const move = (delta: number) => {
    const n = addMonths(cursor.y, cursor.m, delta);
    const t = parts(today);
    setCursor({ y: n.y, m: n.m, selected: n.y === t.y && n.m === t.m ? today : ymd(n.y, n.m, 1) });
  };
  const goToday = () => {
    const t = parts(today);
    setCursor({ y: t.y, m: t.m, selected: today });
  };

  // 옆으로 밀어서 달 넘기기
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const s = touch.current;
    touch.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
  };

  // 키보드: 화살표로 날짜 옮기기
  const onGridKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = addDays(cursor.selected, step);
    const p = parts(next);
    setCursor({ y: p.y, m: p.m, selected: next });
    window.setTimeout(() => document.querySelector<HTMLButtonElement>(`[data-date="${next}"]`)?.focus(), 0);
  };

  const hol = holidays[cursor.selected];
  const selectedTodos = todoByDate.get(cursor.selected) ?? [];
  const showTodoCard = Boolean(todoCategory && !hidden.has(todoCategory.id) && (selectedTodos.length > 0 || canWriteTodo));

  return (
    <div className="screen calendar">
      <Nav
        left={
          <>
            <TintButton onClick={goToday}>오늘</TintButton>
            <TintButton onClick={() => setShowCats(true)}>카테고리</TintButton>
          </>
        }
        right={
          <>
            <IconBtn icon="search" label="검색" onClick={() => go('/search')} />
            <IconBtn icon="plus" label="일정 추가" onClick={() => go(`/new?date=${cursor.selected}`)} />
            <SettingsButton />
          </>
        }
      />

      <div className="month-head">
        <div>
          <h1 className="month">{cursor.y === parts(today).y ? `${cursor.m}월` : `${cursor.y}년 ${cursor.m}월`}</h1>
        </div>
        <div className="month-arrows">
          <IconBtn icon="left" label="이전 달" onClick={() => move(-1)} />
          <IconBtn icon="right" label="다음 달" onClick={() => move(1)} />
        </div>
      </div>

      {isDemo && <p className="demo-note">미리보기예요. 예시 데이터라 고친 내용은 이 기기에만 남아요.</p>}

      {anniversaries.length > 0 && <AnniversaryTicker items={anniversaries} />}

      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>
            {w}
          </span>
        ))}
      </div>

      <div className="month-grid" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onKeyDown={onGridKey}>
        {Array.from({ length: weeks }, (_, w) => {
          const ws = addDays(gridStart, w * 7);
          const { bars, more } = layoutWeek(occs, ws, LANES, first, last);
          return (
            <div className="week" key={ws}>
              {Array.from({ length: 7 }, (_, c) => {
                const date = addDays(ws, c);
                if (date < first || date > last) return <div key={date} className="day blank" aria-hidden="true" />;
                const dayHol = holidays[date];
                const count = onDay(occs, date).length;
                const lists = todoByDate.get(date) ?? [];
                const items = lists.flatMap((e) => e.checklist);
                const left = items.filter((x) => !x.done).length;
                const cls = [
                  'day',
                  date === cursor.selected ? 'selected' : '',
                  date === today ? 'today' : '',
                  dayHol || c === 0 ? 'red' : c === 6 ? 'sat' : '',
                ].join(' ');
                const label = [
                  formatDay(date),
                  dayHol?.join(', '),
                  count ? `일정 ${count}개` : '',
                  items.length ? (left ? `할 일 ${left}개 남음` : '할 일 다 함') : '',
                ]
                  .filter(Boolean)
                  .join(', ');
                return (
                  <button
                    type="button"
                    key={date}
                    data-date={date}
                    className={cls}
                    tabIndex={date === cursor.selected ? 0 : -1}
                    aria-pressed={date === cursor.selected}
                    aria-label={label}
                    onClick={() => select(date)}
                    onDoubleClick={() => go(`/new?date=${date}`)}
                  >
                    <span className="num">{parts(date).d}</span>
                    {todoCategory && items.length > 0 && (
                      <span className={`todo-badge c-${todoCategory.color} ${left ? '' : 'all-done'}`} aria-hidden="true">
                        <Icon name={left ? 'checklist' : 'check'} size={10} weight={2.4} />
                        {left > 0 && left}
                      </span>
                    )}
                    {more[c] > 0 && <span className="day-more">+{more[c]}</span>}
                  </button>
                );
              })}
              <div className="bars" aria-hidden="true">
                {bars.map((b) => {
                  const cat = catOf(b.occ.event);
                  const l = b.contLeft ? 0 : 2;
                  const r = b.contRight ? 0 : 2;
                  return (
                    <span
                      key={b.occ.key}
                      className={`bar c-${cat.color} ${b.contLeft ? 'cont-left' : ''} ${b.contRight ? 'cont-right' : ''}`}
                      style={{ left: `calc(${(b.col * 100) / 7}% + ${l}px)`, width: `calc(${(b.span * 100) / 7}% - ${l + r}px)`, top: 33 + b.lane * 17 }}
                    >
                      {b.occ.event.title}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <section className="agenda" aria-label={`${formatDay(cursor.selected)} 일정`}>
        <div className="agenda-head">
          <span>{formatDay(cursor.selected, cursor.selected.slice(0, 4) !== today.slice(0, 4))}</span>
          {hol && <span className="hol">{hol.join(' · ')}</span>}
        </div>
        {showTodoCard && <TodoCard date={cursor.selected} lists={selectedTodos} />}
        {dayOccs.length === 0 ? (
          !showTodoCard && <p className="empty-day">일정 없음</p>
        ) : (
          <ul className="rows">
            {dayOccs.map((o) => (
              <EventRow key={o.key} o={o} day={cursor.selected} />
            ))}
          </ul>
        )}
      </section>

      {showCats && <CategoryFilterSheet onClose={() => setShowCats(false)} />}
    </div>
  );
}

/** 기념일 한 줄: 가까운 순으로 4초마다 넘어가고, 오늘이 기념일이면 그것만 고정 */
function AnniversaryTicker({ items }: { items: AnniversaryInfo[] }) {
  const count = items.length;
  const pinned = items[0].dday === 0;
  const [s, setS] = useState({ cur: 0, prev: -1, n: 0 });
  const held = useRef(false);

  useEffect(() => {
    setS({ cur: 0, prev: -1, n: 0 });
  }, [count]);

  useEffect(() => {
    if (count < 2 || pinned || reduceMotion) return;
    const t = window.setInterval(() => {
      if (document.hidden || held.current) return;
      setS((x) => ({ cur: (x.cur + 1) % count, prev: x.cur, n: x.n + 1 }));
    }, 4000);
    return () => window.clearInterval(t);
  }, [count, pinned]);

  const cur = items[s.cur % count];
  const prev = s.n > 0 && s.prev >= 0 ? items[s.prev % count] : null;
  const text = (a: AnniversaryInfo) => `${a.event.title}${a.years > 0 ? ` ${a.years}주년` : ''}`;

  return (
    <button
      type="button"
      className="ticker"
      onClick={() => go(`/event/${cur.event.id}?d=${cur.date}`)}
      onPointerDown={() => (held.current = true)}
      onPointerUp={() => (held.current = false)}
      onPointerLeave={() => (held.current = false)}
      aria-label={`기념일: ${text(cur)}, ${ddayLabel(cur.dday)}${count > 1 && !pinned ? `, ${count}개 중 ${(s.cur % count) + 1}번째` : ''}`}
    >
      <span className="ticker-heart">
        <Icon name="heart" size={16} filled />
      </span>
      <span className="ticker-window">
        {prev && (
          <span key={`out-${s.n}`} className="ticker-item out">
            <span className="t">{text(prev)}</span>
            <span className="d">{ddayLabel(prev.dday)}</span>
          </span>
        )}
        <span key={`in-${s.n}`} className={`ticker-item ${s.n > 0 ? 'in' : ''}`}>
          <span className="t">{text(cur)}</span>
          <span className="d">{ddayLabel(cur.dday)}</span>
        </span>
      </span>
      {count > 1 && !pinned && (
        <span className="ticker-dots" aria-hidden="true">
          {items.map((a, i) => (
            <i key={a.event.id} className={i === s.cur % count ? 'on' : ''} />
          ))}
        </span>
      )}
    </button>
  );
}

function EventRow({ o, day }: { o: Occurrence; day: string }) {
  const { catOf } = useStore();
  const e = o.event;
  const cat = catOf(e);
  const multi = o.date !== o.endDate;
  let top = '하루 종일';
  let bottom = '';
  if (e.startTime) {
    if (!multi) {
      top = formatTime(e.startTime);
      bottom = formatTime(e.endTime);
    } else if (day === o.date) {
      top = '시작';
      bottom = formatTime(e.startTime);
    } else if (day === o.endDate) {
      top = '종료';
      bottom = formatTime(e.endTime);
    }
  }
  const years = e.isAnniversary ? yearsAt(e, o.date) : 0;
  const repeat =
    e.repeat === 'lunar_yearly' && e.lunarMonth && e.lunarDay
      ? `${formatLunar(e.lunarMonth, e.lunarDay, e.lunarLeap)} 매년`
      : e.repeat !== 'none'
        ? REPEAT_LABEL[e.repeat]
        : '';
  const checks = e.checklist.length ? `준비물 ${e.checklist.filter((c) => c.done).length}/${e.checklist.length}` : '';
  const sub = [years > 0 ? `${years}주년` : '', cat.name, repeat, checks].filter(Boolean).join(' · ');
  return (
    <li>
      <button type="button" className={`ev-row c-${cat.color}`} onClick={() => go(`/event/${e.id}?d=${o.date}`)}>
        <span className="stripe" aria-hidden="true" />
        <span className="main">
          <span className="title">
            {e.isAnniversary && (
              <span className="heart-mini">
                <Icon name="heart" size={13} filled />
              </span>
            )}
            {e.title}
          </span>
          <span className="sub">{sub}</span>
        </span>
        <span className="times">
          <span>{top}</span>
          {bottom && <span className="end">{bottom}</span>}
        </span>
      </button>
    </li>
  );
}

/** 아내의 그날 할 일: 미리 알림 앱처럼 동그라미를 눌러 체크하고, 바로 아래 줄에 이어서 적는다 */
function TodoCard({ date, lists }: { date: string; lists: CalEvent[] }) {
  const { todoCategory, canWriteTodo, saveEvent, addTodo, showToast, user, partner } = useStore();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  if (!todoCategory) return null;
  const items = lists.flatMap((e) => e.checklist.map((c) => ({ e, c })));
  const done = items.filter((x) => x.c.done).length;

  const toggle = async (e: CalEvent, id: string) => {
    const list = e.checklist.map((c) => (c.id === id ? { ...c, done: !c.done, doneBy: !c.done ? (user?.id ?? null) : null } : c));
    try {
      await saveEvent({ ...e, checklist: list }, false);
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const add = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setText('');
    try {
      await addTodo(date, t);
    } catch (err) {
      showToast((err as Error).message);
      setText(t);
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // 한글 조합 중 엔터는 글자 확정용이라 넘긴다
    if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      void add();
    }
  };

  return (
    <div className={`todo-card c-${todoCategory.color}`}>
      <button type="button" className="todo-head" disabled={!lists[0]} onClick={() => lists[0] && go(`/event/${lists[0].id}?d=${date}`)}>
        <span>
          <Icon name="checklist" size={16} weight={2.2} />
          {todoCategory.name}
          {!canWriteTodo && partner && <small className="owner">· {partner.name}</small>}
        </span>
        {items.length > 0 && (
          <span className="count">
            {done}/{items.length}
            <Icon name="right" size={14} />
          </span>
        )}
      </button>
      {items.map(({ e, c }) => (
        <div key={c.id} className={`todo-item ${c.done ? 'done' : ''}`}>
          {canWriteTodo ? (
            <button type="button" className={`circle-check ${c.done ? 'on' : ''}`} role="checkbox" aria-checked={c.done} aria-label={c.text} onClick={() => toggle(e, c.id)}>
              {c.done && <Icon name="check" size={13} weight={2.6} />}
            </button>
          ) : (
            <span className={`circle-check ${c.done ? 'on' : ''}`} role="img" aria-label={c.done ? '했어요' : '아직'}>
              {c.done && <Icon name="check" size={13} weight={2.6} />}
            </span>
          )}
          <span className="txt">{c.text}</span>
        </div>
      ))}
      {canWriteTodo && (
        <label className="todo-add">
          <span className="plus" aria-hidden="true">
            <Icon name="plus" size={18} weight={2.2} />
          </span>
          <input
            value={text}
            placeholder="새로운 할 일"
            enterKeyHint="done"
            aria-label={`${formatDay(date)} 할 일 추가`}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            onBlur={() => void add()}
          />
        </label>
      )}
    </div>
  );
}
