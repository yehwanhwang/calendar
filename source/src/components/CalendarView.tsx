import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type TouchEvent } from 'react';
import { useBackClose } from '../lib/backstack';
import { go, useStore } from '../store';
import { expandAll, onDay } from '../lib/recurrence';
import { layoutWeek } from '../lib/layout';
import { BAND_DAYS, ddayLabel, isHearted, upcomingDays, yearsAt, type AnniversaryInfo } from '../lib/anniversary';
import { WEEKDAYS, addDays, addMonths, daysInMonth, formatDay, formatTime, parts, weekday, ymd } from '../lib/dates';
import { useToday } from '../lib/useToday';
import type { CalEvent, CalTab, ChecklistItem, Occurrence } from '../lib/types';
import { REPEAT_LABEL } from '../lib/types';
import { formatLunar } from '../lib/lunar';
import { dayStickers, stickersOf } from '../lib/marks';
import { nextLabel, nextWeek, postponeTo } from '../lib/todoMove';
import { PARTNER_TODOS, prepTodos, type PrepTodo } from '../lib/prepTodos';
import { periodBand, periodLabel, periodView, togglePeriod } from '../lib/period';
import { isDemo } from '../lib/config';
import { Icon, IconBtn, SettingsButton, Sheet, openPicker } from './ui';
import { PERIOD_TAB, allTabDays, tabDayLabel, tabDots, tabRecord, tabSlots } from '../lib/calTabs';
import { CategoryFilterSheet } from './CategoryViews';
import { CalListSheet, CalTabBar, CalTabSheet, MarkPanel, PeriodPanel, StickerSheet } from './TabCalendar';

export interface CalCursor {
  y: number;
  m: number;
  selected: string;
  /** 보고 있는 탭 달력 id. 없으면 일정 */
  tab?: string;
}

const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

// 그날 목록을 펼쳐 둔 채 일정 화면에 다녀와도 그대로 두려고 밖에 적어 둔다
let sheetWasOpen = false;
const openListeners = new Set<(v: boolean) => void>();
/** 일정을 저장·삭제하고 돌아왔을 때처럼 그날 목록을 펼쳐 보여 준다 */
export function openDaySheet() {
  sheetWasOpen = true;
  openListeners.forEach((fn) => fn(true));
}
/** 탭 달력에서 쓰는 빈 목록(매번 새 배열을 만들어 다시 그리지 않게) */
const NO_OCCS: Occurrence[] = [];
const NO_EVENTS: CalEvent[] = [];
const NO_PREPS: PrepTodo[] = [];
/** 체크 달력: 같은 날을 이 시간 안에 두 번 누르면 체크 */
const DOUBLE_TAP_MS = 1000;
const BAR_TOP = 31;
const BAR_H = 17;
// 넓은 화면: 칸이 커서 막대도 크게, 숫자는 왼쪽 위
const WIDE_BAR_TOP = 36;
const WIDE_BAR_H = 22;

/** 지금 주소가 달력('/')인지 (넓은 화면에서 오른쪽에 일정 방이 열려 있으면 아니다) */
const onCalendarRoute = () => (window.location.hash.replace(/^#/, '').split('?')[0] || '/') === '/';

export function CalendarView({
  cursor,
  setCursor: setCursorRaw,
  wide = false,
  panel,
}: {
  cursor: CalCursor;
  setCursor: (c: CalCursor) => void;
  /** 넓은 화면: 아래 시트 대신 오른쪽 패널(그날 목록, 또는 panel 로 받은 일정 방·편집) */
  wide?: boolean;
  panel?: ReactNode;
}) {
  const { events, holidays, ensureHolidays, catOf, hidden, todoCategory, canWriteTodo, me, partner, members, categories, oneCategory, calTabs, setCalDays, showToast } = useStore();
  const [showCats, setShowCats] = useState(false);
  const [showAnns, setShowAnns] = useState(false);
  const [open, setOpenState] = useState(sheetWasOpen);
  const setOpen = (v: boolean) => {
    sheetWasOpen = v;
    setOpenState(v);
  };
  // 탭 달력(직접 만든 달력들). 기본 달력(evTab)은 일정 달력과 같은 화면에 그 달력의 일정만 보이고,
  // 체크 달력·생리 달력(calTab)은 같은 달력 칸의 날짜 아래에 원을 그리고 아래 칸이 바뀐다(오른쪽에 일정을 열어 두었으면 일정 달력).
  const curTab = calTabs.find((t) => t.id === cursor.tab);
  const evTab = curTab?.kind === 'events' ? curTab : undefined;
  const calTab = panel || evTab ? undefined : curTab;
  /** 일정 달력이 아닌 탭: 할 일·스티커·카테고리 가리기가 없다 */
  const inTab = !!(calTab || evTab);
  const newUrl = (date: string) => `/new?date=${date}${evTab ? `&cat=${evTab.id}` : ''}`;
  const setCursor = (c: CalCursor) => setCursorRaw({ ...c, tab: c.tab ?? cursor.tab });
  const setTab = (id: string) => {
    setPeriodEdit(false);
    setCursor({ ...cursor, tab: id });
    setOpen(false);
    if (wide && !onCalendarRoute()) go('/');
  };
  useBackClose(inTab && !wide && !open, () => setTab(''));
  // 생리일 입력 중(뒤로 버튼·Esc 로도 끝난다)
  const [periodEdit, setPeriodEdit] = useState(false);
  const editing = periodEdit && calTab?.kind === 'period';
  useBackClose(editing, () => setPeriodEdit(false));
  const [stickerDate, setStickerDate] = useState<string | null>(null);
  // 달력 목록 시트와 달력 만들기·고치기 창(null = 새 달력)
  const [showList, setShowList] = useState(false);
  const [editTab, setEditTab] = useState<CalTab | null | undefined>(undefined);
  // 찍을 것이 여럿인 달력에서 지금 고른 것(달력마다 기억, 없으면 첫 번째)
  const [brush, setBrush] = useState<Record<string, string>>({});
  const brushOf = (t: CalTab): string | null => {
    const items = tabSlots(t).map((x) => x.item?.id ?? null);
    return items.includes(brush[t.id] ?? null) ? (brush[t.id] ?? null) : items[0];
  };
  useBackClose(open && !wide && !calTab, () => setOpen(false));
  useEffect(() => {
    openListeners.add(setOpenState);
    return () => void openListeners.delete(setOpenState);
  }, []);
  const today = useToday();

  // 일정 달력 칸에는 스티커(이모지)만 보인다. 탭 달력에 넣은 것은 탭에서 보고, 여기서는 고른 날 한 줄에 말로만 알린다
  const myMarks = me?.prefs.marks;
  const theirMarks = partner?.prefs.marks;
  const mine = useMemo(() => stickersOf(myMarks), [myMarks]);
  const theirs = useMemo(() => stickersOf(theirMarks), [theirMarks]);
  const periodDays = useMemo(() => (calTabs.some((t) => t.kind === 'period') ? allTabDays(members, PERIOD_TAB) : []), [members, calTabs]);
  const period = useMemo(() => periodView([periodDays], today), [periodDays, today]);

  const first = ymd(cursor.y, cursor.m, 1);
  const last = ymd(cursor.y, cursor.m, daysInMonth(cursor.y, cursor.m));
  const gridStart = addDays(first, -weekday(first));
  const weeks = Math.ceil((weekday(first) + daysInMonth(cursor.y, cursor.m)) / 7);

  // 한 주 칸 높이에 맞춰 막대를 몇 줄까지 보일지 정한다 (좁으면 점으로)
  const gridRef = useRef<HTMLDivElement>(null);
  const [weekH, setWeekH] = useState(0);
  useEffect(() => {
    const el = gridRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setWeekH(el.clientHeight / weeks));
    ro.observe(el);
    return () => ro.disconnect();
  }, [weeks]);
  const barTop = wide ? WIDE_BAR_TOP : BAR_TOP;
  const barH = wide ? WIDE_BAR_H : BAR_H;
  const lanes = weekH ? Math.max(0, Math.min(wide ? 8 : 6, Math.floor((weekH - barTop - (wide ? 6 : 13)) / barH))) : 2;

  useEffect(() => {
    ensureHolidays([cursor.y]);
  }, [cursor.y, ensureHolidays]);

  const todoId = todoCategory?.id ?? null;
  // 기본 달력(탭으로 따로 쓰는 카테고리)의 일정은 일정 달력에서 빠지고 제 탭에서만 보인다
  const tabCats = useMemo(() => new Set(categories.filter((c) => c.tab).map((c) => c.id)), [categories]);
  const shown = useMemo(() => events.filter((e) => !(e.categoryId && hidden.has(e.categoryId))), [events, hidden]);
  const evTabId = evTab?.id;
  const visible = useMemo(() => (evTabId ? events.filter((e) => e.categoryId === evTabId) : shown.filter((e) => !(e.categoryId && tabCats.has(e.categoryId)))), [events, shown, tabCats, evTabId]);
  const calEvents = useMemo(() => (todoId ? visible.filter((e) => e.categoryId !== todoId) : visible), [visible, todoId]);
  // 할 일은 각자 자기 목록만(앱·위젯과 같게). 상대 것은 카테고리 창의 '상대 할 일도 보기'를 켰을 때만 읽기로 보인다
  const showPartnerTodos = hidden.has(PARTNER_TODOS);
  const todoLists = useMemo(
    () => (todoId ? visible.filter((e) => e.categoryId === todoId && (!e.createdBy || e.createdBy === me?.userId || showPartnerTodos)) : []),
    [visible, todoId, me?.userId, showPartnerTodos],
  );

  const eventOccs = useMemo(() => expandAll(calEvents, first, last), [calEvents, first, last]);
  // 체크 달력·생리 달력은 막대 없이 날짜 아래 원만 그린다
  const dots = useMemo(() => (calTab ? tabDots(calTab, members, me?.userId ?? null, today) : null), [calTab, members, me, today]);
  const occs: Occurrence[] = calTab ? NO_OCCS : eventOccs;
  // 일정 달력의 고른 날 한 줄에 말로 알릴 것: 탭 달력에 넣은 것(숨긴 달력은 빼고)과 스티커
  const tabEvents = useMemo(() => expandAll(shown.filter((e) => e.categoryId && tabCats.has(e.categoryId)), first, last), [shown, tabCats, first, last]);
  const evLabel = (t: CalTab, date: string) => {
    const titles = [...new Set(onDay(tabEvents, date).filter((o) => o.event.categoryId === t.id).map((o) => o.event.title))];
    return !titles.length ? '' : titles.every((x) => x === t.name) ? t.name : `${t.name} ${titles.slice(0, 2).join('·')}${titles.length > 2 ? ` 외 ${titles.length - 2}` : ''}`;
  };
  const tabLabel = (date: string) => calTabs.filter((t) => !t.hidden).map((t) => (t.kind === 'period' ? periodLabel(period, date) : t.kind === 'events' ? evLabel(t, date) : tabDayLabel(t, members, me?.userId ?? null, date)));
  const markLabel = (date: string) => [...tabLabel(date), dayStickers(mine, theirs, date).join(' ')].filter(Boolean).join(' · ');
  const todoByDate = useMemo(() => {
    const m = new Map<string, CalEvent[]>();
    for (const e of todoLists) m.set(e.startDate, [...(m.get(e.startDate) ?? []), e]);
    return m;
  }, [todoLists]);
  // 일정 준비물도 그날 할 일로 같이 센다(2026-12-22 사용자 '준비물도 할 일에 포함돼서 밖에서 같이 보여야')
  const prepByDate = useMemo(() => prepTodos(calEvents, catOf, me?.role ?? null, showPartnerTodos, today), [calEvents, catOf, me?.role, showPartnerTodos, today]);
  // 날짜마다 그날 일정 (칸마다 다시 세지 않게 한 번에)
  const byDate = useMemo(() => {
    const m = new Map<string, Occurrence[]>();
    for (let d = first; d <= last; d = addDays(d, 1)) {
      const list = onDay(occs, d);
      if (list.length) m.set(d, list);
    }
    return m;
  }, [occs, first, last]);
  // 스티커가 붙은 주는 맨 아래 한 줄을 스티커 자리로 비운다
  const weekLayouts = useMemo(
    () =>
      Array.from({ length: weeks }, (_, w) => {
        const ws = addDays(gridStart, w * 7);
        const sticker = !inTab && Array.from({ length: 7 }, (_, c) => addDays(ws, c)).some((d) => d >= first && d <= last && dayStickers(mine, theirs, d).length > 0);
        return layoutWeek(occs, ws, Math.max(sticker ? lanes - 1 : lanes, 1), first, last);
      }),
    [occs, inTab, weeks, gridStart, lanes, first, last, mine, theirs],
  );
  const dayOccs = useMemo(() => onDay(expandAll(calEvents, cursor.selected, cursor.selected), cursor.selected), [calEvents, cursor.selected]);
  const anniversaries = useMemo(() => {
    const list = upcomingDays(shown, today, BAND_DAYS);
    // 생리 예정일이 일주일 안이면 띠에 같이(하트 대신 물방울)
    const pb = periodBand([periodDays], today);
    if (pb) list.push({ event: { id: '~period', title: '생리 예정' } as CalEvent, date: pb.date, dday: pb.dday, years: 0, days: 0, kind: 'other', label: '생리 예정', key: `~period:${pb.date}`, period: true });
    return list.sort((a, b) => a.dday - b.dday || Number(!!a.period) - Number(!!b.period)).slice(0, 5);
  }, [shown, today, periodDays]);

  // 체크 달력: 한 번 누르면 고르기만 하고, 같은 날을 두 번 누르면 찍는다(2026-12-23 사용자 "찍는 액션은 더블 탭으로". 다른 날로 옮기려다 찍히지 않게)
  // 0.35초는 너무 짧아 안 먹었고(2026-12-24 사용자 "날짜 두번 누르는 기능도 동작 안해"), 제한이 없으면 1분 뒤에 눌러도 찍혀서 1초로 둔다
  const lastTap = useRef({ key: '', at: 0 });
  /** 바뀐 생리 기록을 넣을 날·뺄 날로 나눠 보낸다 */
  const tapPeriod = (date: string) => {
    const next = togglePeriod(periodDays, date, today);
    const add = next.filter((d) => !periodDays.includes(d));
    const remove = periodDays.filter((d) => !next.includes(d));
    if (add.length || remove.length) setCalDays({ id: PERIOD_TAB, add, remove });
    else showToast('아직 오지 않은 날이에요. 시작한 날을 눌러 주세요.');
  };
  const select = (date: string) => {
    if (calTab) {
      setCursor({ y: cursor.y, m: cursor.m, selected: date });
      // 생리 달력: '생리일 입력'을 누른 동안에만 날짜를 누를 때마다 넣고 뺀다. 평소에는 고르기만
      if (calTab.kind === 'period') {
        if (editing) tapPeriod(date);
        return;
      }
      const key = `${calTab.id}:${date}`;
      const now = Date.now();
      const twice = lastTap.current.key === key && now - lastTap.current.at <= DOUBLE_TAP_MS;
      lastTap.current = twice ? { key: '', at: 0 } : { key, at: now };
      if (!twice) return;
      // 내 것(함께 쓰는 달력이면 둘의 것)이 찍혀 있으면 지우고 없으면 찍는다. 찍을 것을 여러 개 둔 예전 달력은 고른 것으로 바꾼다
      const cur = tabRecord(calTab, members, me?.userId ?? null).get(date);
      const want = brushOf(calTab);
      if (cur && (cur.item?.id ?? null) === want) setCalDays({ id: calTab.id, remove: [date] });
      else setCalDays({ id: calTab.id, item: want, add: [date] });
      return;
    }
    // 넓은 화면: 누르면 고르기만 하고 오른쪽에 그날 목록 (빈 날도). 일정 방이 열려 있었으면 그날 목록으로
    if (wide) {
      if (date !== cursor.selected) setCursor({ y: cursor.y, m: cursor.m, selected: date });
      if (!onCalendarRoute()) go('/');
      return;
    }
    // 앱과 같게: 처음 누르면 고르기만 하고, 고른 빈 날을 한 번 더 누르면 그 날짜로 일정 만들기, 일정이 있는 날이면 시트 펼치기·접기
    const empty = !byDate.has(date) && !(prepByDate.get(date) ?? []).length && (todoByDate.get(date) ?? []).every((e) => e.checklist.length === 0);
    if (date !== cursor.selected) {
      setCursor({ y: cursor.y, m: cursor.m, selected: date });
      if (empty && open) setOpen(false);
      return;
    }
    if (empty && !open) go(newUrl(date));
    else setOpen(!open);
  };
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

  const selectedTodos = todoByDate.get(cursor.selected) ?? [];
  const selectedPreps = prepByDate.get(cursor.selected) ?? [];
  const showTodoCard = !inTab && (selectedTodos.length > 0 || selectedPreps.length > 0 || canWriteTodo);
  const isThisYear = cursor.y === parts(today).y;

  const tabPanel =
    calTab &&
    (calTab.kind === 'period' ? (
      <PeriodPanel days={periodDays} date={cursor.selected} editing={editing} onEdit={setPeriodEdit} />
    ) : (
      <MarkPanel tab={calTab} date={cursor.selected} ym={first.slice(0, 7)} onPick={(item) => {
          lastTap.current = { key: '', at: 0 };
          setBrush({ ...brush, [calTab.id]: item });
        }} />
    ));

  return (
    <div className={wide ? 'cal-wide' : 'cal-narrow'}>
    <div className={`screen calendar ${wide ? 'wide' : !calTab && open ? 'sheet-open' : ''} ${calTab ? `dotted ${calTab.kind}` : ''}`}>
      <header className="cal-head">
        <h1 className="month">{isThisYear ? `${cursor.m}월` : `${cursor.y}년 ${cursor.m}월`}</h1>
        <div className="month-arrows">
          <IconBtn icon="left" label="이전 달" onClick={() => move(-1)} />
          <IconBtn icon="right" label="다음 달" onClick={() => move(1)} />
        </div>
        {wide && (
          <button type="button" className="today-pill" onClick={goToday}>
            오늘
          </button>
        )}
        {wide && calTabs.length > 0 && <CalTabBar tabs={calTabs} value={curTab && !(panel && !evTab) ? curTab.id : ''} onChange={setTab} onList={() => setShowList(true)} />}
        {wide && anniversaries.length > 0 && <AnniversaryTicker items={anniversaries} onOpen={(a) => (a.period ? setTab(PERIOD_TAB) : setShowAnns(true))} />}
        <div className="cal-actions">
          {!wide && (
            <button type="button" className="icon-btn today-btn" aria-label="오늘로" title="오늘" onClick={goToday}>
              <span>{parts(today).d}</span>
            </button>
          )}
          {/* 일정 카테고리가 하나뿐이면 가릴 것이 없어 단추를 두지 않는다(가려 둔 게 남아 있으면 풀 수 있게 둔다) */}
          {!inTab && (!oneCategory || [...hidden].some((id) => !id.startsWith('~'))) && <IconBtn icon="layers" label="카테고리" onClick={() => setShowCats(true)} />}
          {!wide && <IconBtn icon="search" label="검색" onClick={() => go('/search')} />}
          {!wide && <SettingsButton />}
        </div>
      </header>

      {isDemo && <p className="demo-note">미리보기예요. 예시 데이터라 고친 내용은 이 기기에만 남아요.</p>}

      {/* 띠는 탭 줄 위에 두어 어느 달력에서나 같다(2026-12-24 사용자 "디데이 바는 탭 위로 해서 공통으로"). 달력 칸 크기도 모두 같아진다 */}
      {!wide && anniversaries.length > 0 && <AnniversaryTicker items={anniversaries} onOpen={(a) => (a.period ? setTab(PERIOD_TAB) : setShowAnns(true))} />}

      {!wide && calTabs.length > 0 && <CalTabBar tabs={calTabs} value={curTab && !(panel && !evTab) ? curTab.id : ''} onChange={setTab} onList={() => setShowList(true)} />}

      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>
            {w}
          </span>
        ))}
      </div>

      <div className={`month-grid ${lanes === 0 ? 'compact' : ''}`} ref={gridRef} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onKeyDown={onGridKey}>
        {weekLayouts.map(({ bars, more }, w) => {
          const ws = addDays(gridStart, w * 7);
          return (
            <div className="week" key={ws}>
              {Array.from({ length: 7 }, (_, c) => {
                const date = addDays(ws, c);
                if (date < first || date > last) return <div key={date} className="day blank" aria-hidden="true" />;
                const dayHol = holidays[date];
                const list = byDate.get(date) ?? [];
                const count = list.length;
                const lists = inTab ? [] : (todoByDate.get(date) ?? []);
                const items = inTab ? [] : [...lists.flatMap((e) => e.checklist), ...(prepByDate.get(date) ?? []).map((x) => x.c)];
                const left = items.filter((x) => !x.done).length;
                const stickers = inTab ? [] : dayStickers(mine, theirs, date);
                const dayDots = dots?.get(date);
                const cls = [
                  stickers.length ? 'has-sticker' : '',
                  'day',
                  date === cursor.selected ? 'selected' : '',
                  date === today ? 'today' : '',
                  dayHol || c === 0 ? 'red' : c === 6 ? 'sat' : '',
                ].join(' ');
                const label = [
                  formatDay(date),
                  dayHol?.join(', '),
                  markLabel(date),
                  count && !calTab ? `일정 ${count}개` : '',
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
                    onContextMenu={
                      inTab
                        ? undefined
                        : (e) => {
                            // 길게 누르기(폰)·오른쪽 클릭: 그날 스티커 붙이고 떼기
                            e.preventDefault();
                            setStickerDate(date);
                          }
                    }
                    onDoubleClick={wide && !calTab ? () => go(newUrl(date)) : undefined}
                  >
                    <span className="num">
                      <span className="n">{parts(date).d}</span>
                    </span>
                    {wide && dayHol && <span className="hol-name">{dayHol.join(' · ')}</span>}
                    {dayDots && (
                      <span className={`tab-dots ${calTab?.kind === 'mark' ? 'checks' : ''}`} aria-hidden="true">
                        {dayDots.map((d, i) =>
                          calTab?.kind === 'mark' ? (
                            <i key={i} className={`pcheck ${d.kind} c-${d.color}`}>
                              <Icon name="check" size={wide ? 24 : 21} weight={3} />
                            </i>
                          ) : (
                            <i key={i} className={`pdot ${d.kind}`} />
                          ),
                        )}
                      </span>
                    )}
                    {lanes > 0 && stickers.length > 0 && (
                      <span className={`day-sticker n${stickers.length}`} aria-hidden="true">
                        {stickers.map((e, i) => (
                          <i key={i}>{e}</i>
                        ))}
                      </span>
                    )}
                    {items.length > 0 && (
                      <span className={`todo-badge ${left ? '' : 'all-done'}`} aria-hidden="true">
                        {left > 0 ? (left > 9 ? '9+' : left) : <Icon name="check" size={8} weight={2.6} />}
                      </span>
                    )}
                    {lanes === 0
                      ? (count > 0 || stickers.length > 0) && (
                          <span className="dots" aria-hidden="true">
                            {stickers.slice(0, 2).map((e, i) => (
                              <b key={i}>{e}</b>
                            ))}
                            {list.slice(0, stickers.length ? 2 : 3).map((o) => (
                              <i key={o.key} className={`c-${catOf(o.event).color}`} />
                            ))}
                          </span>
                        )
                      : more[c] > 0 && <span className="day-more">+{more[c]}</span>}
                  </button>
                );
              })}
              {lanes > 0 && (
                <div className="bars" aria-hidden="true">
                  {bars.map((b) => {
                    const color = catOf(b.occ.event).color;
                    const gap = wide ? 4 : 2;
                    const l = b.contLeft ? 0 : gap;
                    const r = b.contRight ? 0 : gap;
                    // 넓은 화면: 하루짜리 시간 일정은 막대 대신 점 + 시각 (구글·애플 캘린더처럼)
                    const ev = b.occ.event;
                    const timed = wide && ev.startTime && b.occ.date === b.occ.endDate;
                    return (
                      <span
                        key={b.occ.key}
                        className={`bar c-${color} ${timed ? 'timed' : ''} ${b.contLeft ? 'cont-left' : ''} ${b.contRight ? 'cont-right' : ''}`}
                        style={{ left: `calc(${(b.col * 100) / 7}% + ${l}px)`, width: `calc(${(b.span * 100) / 7}% - ${l + r}px)`, top: barTop + b.lane * barH }}
                      >
                        {timed && <i className="bar-dot" />}
                        {timed && <small>{formatTime(ev.startTime)}</small>}
                        {ev.title}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!wide && calTab && tabPanel}
      {!wide && !calTab && (
      <DaySheet
        open={open}
        setOpen={setOpen}
        date={cursor.selected}
        withYear={cursor.selected.slice(0, 4) !== today.slice(0, 4)}
        hol={holidays[cursor.selected]}
        mark={evTab ? '' : markLabel(cursor.selected)}
        onSticker={() => setStickerDate(cursor.selected)}
        newUrl={newUrl(cursor.selected)}
        occs={dayOccs}
        todos={evTab ? NO_EVENTS : selectedTodos}
        preps={evTab ? NO_PREPS : selectedPreps}
        showTodoCard={showTodoCard}
      />
      )}

      {showCats && <CategoryFilterSheet onClose={() => setShowCats(false)} />}
      {showAnns && <AnniversaryListSheet events={shown} today={today} onClose={() => setShowAnns(false)} />}
      {stickerDate && <StickerSheet date={stickerDate} onClose={() => setStickerDate(null)} />}
      {showList && (
        <CalListSheet
          value={calTab?.id ?? ''}
          ym={first.slice(0, 7)}
          onPick={(id) => {
            setShowList(false);
            setTab(id);
          }}
          onEdit={setEditTab}
          onClose={() => setShowList(false)}
        />
      )}
      {editTab !== undefined && (
        <CalTabSheet
          tab={editTab}
          onClose={() => setEditTab(undefined)}
          onSaved={(id) => {
            // 새로 만든 달력은 바로 연다
            if (editTab === null) {
              setShowList(false);
              setTab(id);
            }
          }}
        />
      )}
    </div>
    {wide && (
      <aside className="wide-panel" aria-label={panel ? '일정' : `${formatDay(cursor.selected)} 일정`}>
        <div className="wide-panel-in">
          {panel ?? (calTab ? tabPanel : (
            <DayPanel
              date={cursor.selected}
              withYear={cursor.selected.slice(0, 4) !== today.slice(0, 4)}
              hol={holidays[cursor.selected]}
              mark={evTab ? '' : markLabel(cursor.selected)}
              onSticker={evTab ? undefined : () => setStickerDate(cursor.selected)}
              newUrl={newUrl(cursor.selected)}
              occs={dayOccs}
              todos={evTab ? NO_EVENTS : selectedTodos}
              preps={evTab ? NO_PREPS : selectedPreps}
              showTodoCard={showTodoCard}
            />
          ))}
        </div>
      </aside>
    )}
    </div>
  );
}

/** 넓은 화면 오른쪽: 고른 날의 일정·할 일 (폰의 펼친 그날 시트와 같은 내용) */
function DayPanel({
  date,
  withYear,
  hol,
  mark,
  onSticker,
  newUrl,
  occs,
  todos,
  preps,
  showTodoCard,
}: {
  date: string;
  withYear: boolean;
  hol?: string[];
  mark?: string;
  /** 없으면 스티커 단추를 두지 않는다(탭 달력) */
  onSticker?: () => void;
  /** 새 일정 주소(탭 달력이면 그 달력으로) */
  newUrl: string;
  occs: Occurrence[];
  todos: CalEvent[];
  /** 그날 시작하는 일정의 준비물 */
  preps: PrepTodo[];
  showTodoCard: boolean;
}) {
  const items = [...todos.flatMap((e) => e.checklist), ...preps.map((x) => x.c)];
  const sub = [hol?.join(' · '), mark, occs.length ? `일정 ${occs.length}개` : '', items.length ? `할 일 ${items.filter((x) => x.done).length}/${items.length}` : '']
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="day-panel">
      <header className="dp-head">
        <h2>{formatDay(date, withYear)}</h2>
        {sub && <p>{sub}</p>}
        {onSticker && <IconBtn icon="smile" label="스티커 붙이기" onClick={onSticker} />}
      </header>
      <div className="dp-body">
        {showTodoCard && <TodoCard date={date} lists={todos} preps={preps} />}
        {occs.length === 0 ? (
          !showTodoCard && <p className="empty-day">일정 없음</p>
        ) : (
          <ul className="rows">
            {occs.map((o) => (
              <EventRow key={o.key} o={o} day={date} />
            ))}
          </ul>
        )}
      </div>
      <button type="button" className="dp-add" onClick={() => go(newUrl)}>
        <Icon name="plus" size={18} weight={2} />
        이 날에 일정 추가
      </button>
    </div>
  );
}

/**
 * 고른 날의 일정: 평소에는 아래에 한 줄(날짜·요약)만 보이고,
 * 누르거나 위로 끌어올리면 펼쳐진다. 펼치면 달력은 점으로 줄어든다(삼성 캘린더처럼).
 */
function DaySheet({
  open,
  setOpen,
  date,
  withYear,
  hol,
  mark,
  onSticker,
  newUrl,
  occs,
  todos,
  preps,
  showTodoCard,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  date: string;
  withYear: boolean;
  hol?: string[];
  /** 그날 한 마디: '지우 출근 · 🍞 ❤️'. 누르면 스티커 창 */
  mark?: string;
  onSticker: () => void;
  /** 새 일정 주소(탭 달력이면 그 달력으로) */
  newUrl: string;
  occs: Occurrence[];
  todos: CalEvent[];
  /** 그날 시작하는 일정의 준비물 */
  preps: PrepTodo[];
  showTodoCard: boolean;
}) {
  const sheetRef = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; t: number; dy: number; h: number; moved: boolean } | null>(null);
  const [dy, setDy] = useState<number | null>(null);

  const items = [...todos.flatMap((e) => e.checklist), ...preps.map((x) => x.c)];
  const doneText = items.length > 0 ? `할 일 ${items.filter((x) => x.done).length}/${items.length}` : '';
  const left = items.filter((x) => !x.done).length;
  const summary = open
    ? [occs.length ? `일정 ${occs.length}개` : '일정 없음', doneText].filter(Boolean).join(' · ')
    : occs.length > 0
      ? [occs.map((o) => o.event.title).join(', '), left ? `할 일 ${left}개` : ''].filter(Boolean).join(' · ')
      : doneText || '일정 없음';
  const countText = !open && occs.length > 1 ? `${occs.length}개` : '';

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.sheet-add, .mark')) return;
    const el = sheetRef.current;
    if (!el) return;
    drag.current = { y: e.clientY, t: e.timeStamp, dy: 0, h: el.offsetHeight, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    d.dy = e.clientY - d.y;
    if (Math.abs(d.dy) > 6) d.moved = true;
    if (!d.moved) return;
    const closedAt = d.h - PEEK;
    const base = open ? 0 : closedAt;
    setDy(Math.max(0, Math.min(closedAt, base + d.dy)));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    setDy(null);
    if (!d) return;
    if (!d.moved) {
      setOpen(!open);
      return;
    }
    const v = d.dy / Math.max(1, e.timeStamp - d.t); // px/ms
    if (open && (d.dy > 60 || v > 0.5)) setOpen(false);
    else if (!open && (d.dy < -40 || v < -0.5)) setOpen(true);
  };

  const style = dy === null ? undefined : { transform: `translateY(${dy}px)`, transition: 'none' };

  return (
    <section ref={sheetRef} className={`day-sheet ${open ? 'open' : ''}`} style={style} aria-label={`${formatDay(date)} 일정`}>
      <div
        className="sheet-grip"
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={open ? '그날 일정 접기' : '그날 일정 펼치기'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null;
          setDy(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen(!open);
          }
        }}
      >
        <span className="handle" aria-hidden="true" />
        <div className="grip-row">
          <div className="grip-text">
            <span className="grip-date">
              {formatDay(date, withYear)}
              {hol && <span className="hol">{hol.join(' · ')}</span>}
              {mark && (
                <button type="button" className="mark" onClick={onSticker}>
                  {mark}
                </button>
              )}
            </span>
            <span className="grip-sum">
              {countText && <b>{countText}</b>}
              {summary}
            </span>
          </div>
          <button type="button" className="icon-btn sheet-add" aria-label="이 날에 일정 추가" onClick={() => go(newUrl)}>
            <Icon name="plus" />
          </button>
        </div>
      </div>
      <div className="sheet-body">
        {showTodoCard && <TodoCard date={date} lists={todos} preps={preps} />}
        {occs.length === 0 ? (
          !showTodoCard && <p className="empty-day">일정 없음</p>
        ) : (
          <ul className="rows">
            {occs.map((o) => (
              <EventRow key={o.key} o={o} day={date} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const PEEK = 64;

/** 띠·목록 앞 아이콘: 하트 하나로 통일 */
function DayIcon({ a }: { a?: AnniversaryInfo }) {
  return (
    <span className="ticker-heart">
      <Icon name={a?.period ? 'drop' : 'heart'} size={13} filled />
    </span>
  );
}

/** 하트 띠(기념일 + 하트 켠 일정): 가까운 순으로 4초마다 넘어가고, 오늘이 기념일이면 그것만 고정. 누르면 기념일 목록(생리 예정이면 생리 달력) */
function AnniversaryTicker({ items, onOpen }: { items: AnniversaryInfo[]; onOpen: (a: AnniversaryInfo) => void }) {
  const count = items.length;
  const pinned = items[0].dday === 0 && !items[0].period;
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
  const text = (a: AnniversaryInfo) => a.label;

  return (
    <button
      type="button"
      className="ticker"
      onClick={() => onOpen(cur)}
      onPointerDown={() => (held.current = true)}
      onPointerUp={() => (held.current = false)}
      onPointerLeave={() => (held.current = false)}
      aria-label={`다가오는 날: ${text(cur)}, ${ddayLabel(cur.dday)}${count > 1 && !pinned ? `, ${count}개 중 ${(s.cur % count) + 1}번째` : ''}`}
    >
      <span className="ticker-window">
        {prev && (
          <span key={`out-${s.n}`} className="ticker-item out">
            <DayIcon a={prev} />
            <span className="tw">
              <span className="t">{text(prev)}</span>
              <span className="w">{formatDay(prev.date)}</span>
            </span>
            <span className="d">{ddayLabel(prev.dday)}</span>
          </span>
        )}
        <span key={`in-${s.n}`} className={`ticker-item ${s.n > 0 ? 'in' : ''}`}>
          <DayIcon a={cur} />
          <span className="tw">
            <span className="t">{text(cur)}</span>
            <span className="w">{formatDay(cur.date)}</span>
          </span>
          <span className="d">{ddayLabel(cur.dday)}</span>
        </span>
      </span>
      {count > 1 && !pinned && (
        <span className="ticker-dots" aria-hidden="true">
          {items.map((a, i) => (
            <i key={a.key} className={i === s.cur % count ? 'on' : ''} />
          ))}
        </span>
      )}
    </button>
  );
}

/** 다가오는 날 전체 목록(띠를 누르면): 하트 켠 일정. 하나를 누르면 그 일정 */
function AnniversaryListSheet({ events, today, onClose }: { events: CalEvent[]; today: string; onClose: () => void }) {
  const list = useMemo(() => upcomingDays(events, today, 400).slice(0, 30), [events, today]);
  const thisYear = today.slice(0, 4);
  return (
    <Sheet title="다가오는 날" onClose={onClose}>
      <div className="group-wrap">
        <div className="group">
          {list.map((a) => (
            <button
              key={a.key}
              type="button"
              className="row ann-row"
              onClick={() => {
                onClose();
                // 매년 돌아오는 기념일은 제안 화면, 그 밖은 그 일정으로(앱과 같게)
                go(a.event.isAnniversary ? `/anniversary?e=${a.event.id}&d=${a.date}` : `/event/${a.event.id}?d=${a.date}`);
              }}
            >
              <DayIcon />
              <span className="k">
                {a.label}
                <small>{formatDay(a.date, a.date.slice(0, 4) !== thisYear)}</small>
              </span>
              <span className="v d">{ddayLabel(a.dday)}</span>
            </button>
          ))}
        </div>
        <p className="group-foot">일정 제목 옆 하트를 켜면 여기에 보여요. 매년 돌아오는 날은 2주 전에 일정 제안, 당일에 축하 한마디를 보내요.</p>
      </div>
    </Sheet>
  );
}

function EventRow({ o, day }: { o: Occurrence; day: string }) {
  const { catOf, oneCategory } = useStore();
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
  const sub = [years > 0 ? `${years}주년` : '', oneCategory ? '' : cat.name, repeat, checks].filter(Boolean).join(' · ');
  return (
    <li>
      <button type="button" className={`ev-row c-${cat.color}`} onClick={() => go(`/event/${e.id}?d=${o.date}`)}>
        <span className="stripe" aria-hidden="true" />
        <span className="main">
          <span className="title">
            {isHearted(e) && (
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

/** 그날 할 일: 미리 알림 앱처럼 동그라미를 눌러 체크하고, 바로 아래 줄에 이어서 적는다. 그날 일정의 준비물도 일정 이름을 달고 같이 보인다 */
function TodoCard({ date, lists, preps }: { date: string; lists: CalEvent[]; preps: PrepTodo[] }) {
  const { todoCategory, canWriteTodo, saveEvent, deleteEvent, addTodo, moveTodo, showToast, user, nameOf } = useStore();
  const today = useToday();
  /** 눌러서 미루기 단추를 펼친 할 일 */
  const [openId, setOpenId] = useState<string | null>(null);
  /** 고치는 중인 글 */
  const [draft, setDraft] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const items: Array<{ e: CalEvent; c: ChecklistItem; occ?: Occurrence }> = [...lists.flatMap((e) => e.checklist.map((c) => ({ e, c }))), ...preps];
  const done = items.filter((x) => x.c.done).length;
  const mine = (e: CalEvent) => canWriteTodo && (!e.createdBy || e.createdBy === user?.id);
  const myList = lists.find(mine);

  const toggle = async (e: CalEvent, id: string) => {
    const list = e.checklist.map((c) => (c.id === id ? { ...c, done: !c.done, doneBy: !c.done ? (user?.id ?? null) : null } : c));
    try {
      await saveEvent({ ...e, checklist: list }, false, e);
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  /** 고친 글 저장. 비우면 그 할 일을 지운다(목록이 비면 목록째) */
  const saveText = async (e: CalEvent, c: ChecklistItem, value: string) => {
    const t = value.trim();
    if (t === c.text) return;
    const list = t ? e.checklist.map((x) => (x.id === c.id ? { ...x, text: t } : x)) : e.checklist.filter((x) => x.id !== c.id);
    try {
      if (list.length) await saveEvent({ ...e, checklist: list }, false, e);
      else await deleteEvent(e);
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const postpone = async (c: ChecklistItem, to: string) => {
    if (busy) return;
    setBusy(true);
    setOpenId(null);
    try {
      // 고치던 글 그대로 옮긴다
      await moveTodo(c.id, to, draft.trim() || undefined);
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusy(false);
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
    <div className={`todo-card c-${todoCategory?.color ?? 'gray'}`}>
      <button type="button" className="todo-head" disabled={!myList} onClick={() => myList && go(`/event/${myList.id}?d=${date}`)}>
        <span>
          <Icon name="checklist" size={16} weight={2.2} />
          {todoCategory?.name ?? '할 일'}
        </span>
        {items.length > 0 && (
          <span className="count">
            {done}/{items.length}
            {myList && <Icon name="right" size={14} />}
          </span>
        )}
      </button>
      {items.map(({ e, c, occ }) => {
        // 내 할 일은 글을 눌러 고치고(비우거나 X 면 지움), 아직 안 했으면 아래에서 미룬다
        const editable = !occ && mine(e);
        const open = editable && openId === c.id;
        const close = () => setOpenId((x) => (x === c.id ? null : x));
        return (
          <div
            key={c.id}
            className="todo-row"
            onBlur={(ev) => {
              // 미루기 단추로 옮겨 간 것이 아니면 저장하고 접는다
              if (!open || ev.currentTarget.contains(ev.relatedTarget as Node | null)) return;
              close();
              void saveText(e, c, draft);
            }}
          >
            <div className={`todo-item ${c.done ? 'done' : ''}`}>
              {editable || occ ? (
                <button type="button" className={`circle-check ${c.done ? 'on' : ''}`} role="checkbox" aria-checked={c.done} aria-label={c.text} onClick={() => toggle(e, c.id)}>
                  {c.done && <Icon name="check" size={13} weight={2.6} />}
                </button>
              ) : (
                <span className={`circle-check ${c.done ? 'on' : ''}`} role="img" aria-label={c.done ? '했어요' : '아직'}>
                  {c.done && <Icon name="check" size={13} weight={2.6} />}
                </span>
              )}
              {open ? (
                <>
                  <input
                    className="txt"
                    autoFocus
                    value={draft}
                    maxLength={200}
                    enterKeyHint="done"
                    aria-label={`${c.text} 고치기`}
                    onChange={(ev) => setDraft(ev.target.value)}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' && !ev.nativeEvent.isComposing && ev.keyCode !== 229) ev.currentTarget.blur();
                    }}
                  />
                  <button
                    type="button"
                    className="txt-x"
                    aria-label={`${c.text} 지우기`}
                    onMouseDown={(ev) => ev.preventDefault()}
                    onClick={() => {
                      close();
                      void saveText(e, c, '');
                    }}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </>
              ) : editable ? (
                <button
                  type="button"
                  className="txt"
                  aria-label={`${c.text} 고치기`}
                  onClick={() => {
                    setDraft(c.text);
                    setOpenId(c.id);
                  }}
                >
                  {c.text}
                </button>
              ) : (
                <span className="txt">{c.text}</span>
              )}
              {!occ && !editable && <span className="by">{nameOf(e.createdBy)}</span>}
              {occ && (
                <button type="button" className="todo-from" aria-label={`${e.title} 일정 열기`} onClick={() => go(`/event/${e.id}?d=${occ.date}`)}>
                  {e.title}
                </button>
              )}
            </div>
            {open && !c.done && (
              <div className="todo-move" role="group" aria-label={`${c.text} 미루기`} onMouseDown={(ev) => (ev.target as HTMLElement).closest('button') && ev.preventDefault()}>
                <small>미루기</small>
                <button type="button" className="on" onClick={() => void postpone(c, postponeTo(date, today))}>
                  {nextLabel(date, today)}
                </button>
                <button type="button" onClick={() => void postpone(c, nextWeek(date, today))}>
                  다음 주
                </button>
                <label>
                  날짜 고르기
                  <input type="date" className="ed-native" aria-label="미룰 날짜 고르기" value={postponeTo(date, today)} onClick={openPicker} onChange={(ev) => ev.target.value && void postpone(c, ev.target.value)} />
                </label>
              </div>
            )}
          </div>
        );
      })}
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
