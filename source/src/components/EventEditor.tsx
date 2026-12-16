import { useEffect, useMemo, useRef, useState } from 'react';
import { back, goHome, returnToCalendar, useStore } from '../store';
import type { CalEvent, Category, ChecklistItem, Repeat } from '../lib/types';
import { REPEAT_LABEL } from '../lib/types';
import { WEEKDAYS, addDays, diffDays, formatDay, newId, nowTimeKST, pad, todayKST, weekday } from '../lib/dates';
import { lunarToSolar, solarToLunar, withLunar } from '../lib/lunar';
import { Dot, Icon, Switch } from './ui';
import { useBackClose } from '../lib/backstack';
import { CaptureSheet } from './CaptureSheet';
import type { EventDraft } from '../lib/ai';

/** 칸 어디를 눌러도 날짜·시간 고르는 창이 뜨게 (지원하는 브라우저에서) */
function openPicker(e: { currentTarget: HTMLInputElement }) {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    /* 이미 열려 있거나 지원하지 않으면 그냥 둔다 */
  }
}

/** 오전 10:00 — 편집 화면은 삼성 캘린더처럼 오전·오후로 크게 보여 준다 */
function ampm(t: string | null): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}:${pad(m)}`;
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMin = (n: number) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;

/** 글을 쓰는 만큼 메모 칸이 늘어난다 */
function useAutoGrow(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return ref;
}

function plusHour(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return `${pad(Math.min(23, h + 1))}:${pad(m)}`;
}

function blankEvent(date: string, title: string, memo: string, categoryId: string | null): CalEvent {
  const start = date === todayKST() ? `${pad(Math.min(22, Number(nowTimeKST().slice(0, 2)) + 1))}:00` : '10:00';
  const now = new Date().toISOString();
  return {
    id: newId(),
    title,
    categoryId,
    startDate: date,
    endDate: date,
    startTime: start,
    endTime: plusHour(start),
    repeat: 'none',
    repeatDays: [],
    lunarMonth: null,
    lunarDay: null,
    lunarLeap: false,
    isAnniversary: false,
    memo,
    checklist: [],
    sourceUid: null,
    createdBy: null,
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** 일정 복사: 내용은 그대로, 새 id·새 날짜로 (준비물·할 일 체크는 풀어 둔다) */
function copyEvent(src: CalEvent, date: string): CalEvent {
  const span = Math.max(0, diffDays(src.endDate, src.startDate));
  const now = new Date().toISOString();
  return withLunar({
    ...src,
    id: newId(),
    startDate: date,
    endDate: addDays(date, span),
    lunarMonth: null,
    lunarDay: null,
    lunarLeap: false,
    checklist: src.checklist.map((c) => ({ ...c, id: newId(), done: false, doneBy: null })),
    sourceUid: null,
    createdBy: null,
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
  });
}

export function EventEditor({ id, query }: { id?: string; query: URLSearchParams }) {
  const { events, saveEvent, deleteEvent, showToast, confirm, catOf, defaultCategoryId, categories, canWriteTodo } = useStore();
  const existing = id ? events.find((e) => e.id === id) : undefined;
  const isNew = !existing;
  const copyId = isNew ? query.get('copy') : null;
  const [copied] = useState(() => (copyId ? events.find((e) => e.id === copyId) : undefined));
  const [draft, setDraft] = useState<CalEvent>(() => {
    if (existing) return existing;
    if (copied) return copyEvent(copied, query.get('date') ?? copied.startDate);
    const wanted = query.get('cat');
    const cat = wanted && categories.some((c) => c.id === wanted) ? wanted : defaultCategoryId();
    return blankEvent(query.get('date') ?? todayKST(), query.get('title') ?? '', query.get('memo') ?? '', cat);
  });
  const [lastTimes, setLastTimes] = useState({ start: draft.startTime ?? '10:00', end: draft.endTime ?? '11:00' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [titleFocus, setTitleFocus] = useState(false);
  const [initial] = useState(() => JSON.stringify(draft));
  // 자동 입력: 문자·캡처를 AI 로 읽어 채운다 (새 일정에서만). /new?capture=1 이면 바로 연다
  const [capOpen, setCapOpen] = useState(() => isNew && !copied && query.get('capture') === '1');
  const [aiNote, setAiNote] = useState('');
  const fillFromDraft = (d: EventDraft, note: string) => {
    setCapOpen(false);
    setError('');
    setDraft((old) =>
      withLunar({
        ...old,
        title: d.title,
        startDate: d.startDate,
        endDate: d.endDate,
        startTime: d.startTime,
        endTime: d.startTime ? d.endTime ?? plusHour(d.startTime) : null,
        categoryId: d.categoryId && categories.some((c) => c.id === d.categoryId) ? d.categoryId : old.categoryId,
        memo: d.memo,
        checklist: d.checklist.map((text) => ({ id: newId(), text, done: false, doneBy: null })),
      }),
    );
    if (d.startTime) setLastTimes({ start: d.startTime, end: d.endTime ?? plusHour(d.startTime) });
    setAiNote(note ? `자동으로 채웠어요. ${note}` : '자동으로 채웠어요. 확인하고 저장해 주세요.');
  };
  const memoRef = useAutoGrow(draft.memo);
  // 고른 카테고리가 옆으로 가려져 있으면 보이게 밀어 둔다
  const chipsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = chipsRef.current;
    const on = box?.querySelector<HTMLElement>('.chip.on');
    if (box && on && on.offsetLeft + on.offsetWidth > box.clientWidth) box.scrollLeft = on.offsetLeft - 16;
  }, [draft.categoryId]);

  const cat = catOf(draft);
  const isTodo = cat.kind === 'todo';

  const set = (p: Partial<CalEvent>) => {
    setError('');
    setDraft((d) => ({ ...d, ...p }));
  };

  // 지난 일정 제목 추천 (최근에 쓴 순) — 고르면 카테고리·시간도 따라온다
  const suggestions = useMemo(() => {
    const q = draft.title.trim();
    if (!q) return [];
    const seen = new Map<string, CalEvent>();
    const sorted = [...events].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    for (const e of sorted) {
      if (e.id === draft.id || !e.title.includes(q) || e.title === q) continue;
      if (catOf(e).kind === 'todo') continue;
      if (!seen.has(e.title)) seen.set(e.title, e);
      if (seen.size >= 4) break;
    }
    return Array.from(seen.values());
  }, [draft.title, draft.id, events, catOf]);

  const pickSuggestion = (e: CalEvent) => {
    set({ title: e.title, categoryId: e.categoryId, startTime: e.startTime, endTime: e.endTime });
    if (e.startTime) setLastTimes({ start: e.startTime, end: e.endTime ?? plusHour(e.startTime) });
    setTitleFocus(false);
  };

  const pickableCats = categories.filter((c) => c.kind !== 'todo' || canWriteTodo || c.id === draft.categoryId);

  const pickCategory = (c: Category) => {
    if (c.id === draft.categoryId) return;
    if (c.kind === 'todo') {
      set({
        categoryId: c.id,
        title: c.name,
        endDate: draft.startDate,
        startTime: null,
        endTime: null,
        repeat: 'none',
        repeatDays: [],
        isAnniversary: false,
        lunarMonth: null,
        lunarDay: null,
        checklist: draft.checklist.length ? draft.checklist : [{ id: newId(), text: '', done: false, doneBy: null }],
      });
    } else {
      set({ categoryId: c.id, ...(isTodo ? { title: '', startTime: lastTimes.start, endTime: lastTimes.end } : {}) });
    }
  };

  const allDay = !draft.startTime;
  const setAllDay = (v: boolean) => {
    if (v) {
      setLastTimes({ start: draft.startTime ?? lastTimes.start, end: draft.endTime ?? lastTimes.end });
      set({ startTime: null, endTime: null });
    } else {
      set({ startTime: lastTimes.start, endTime: lastTimes.end });
    }
  };

  const setStartDate = (v: string) => {
    if (!v) return;
    const span = Math.max(0, diffDays(draft.endDate, draft.startDate));
    set({ startDate: v, endDate: isTodo ? v : addDays(v, span), lunarMonth: null, lunarDay: null });
  };

  // 시작 시간을 옮기면 끝 시간도 같은 길이만큼 따라간다 (삼성 캘린더처럼)
  const setStartTime = (v: string) => {
    if (!v) return;
    if (!draft.startTime || !draft.endTime) return set({ startTime: v });
    const len = draft.endDate === draft.startDate ? Math.max(0, toMin(draft.endTime) - toMin(draft.startTime)) : 0;
    const end = draft.endDate === draft.startDate ? fromMin(Math.min(23 * 60 + 59, toMin(v) + len)) : draft.endTime;
    set({ startTime: v, endTime: end });
  };

  const setRepeat = (r: Repeat) => {
    const next = withLunar({ ...draft, repeat: r, lunarMonth: null, lunarDay: null, lunarLeap: false });
    set({
      repeat: r,
      repeatDays: r === 'weekly' ? (draft.repeatDays.length ? draft.repeatDays : [weekday(draft.startDate)]) : [],
      lunarMonth: next.lunarMonth,
      lunarDay: next.lunarDay,
      lunarLeap: next.lunarLeap,
    });
  };

  const toggleDay = (d: number) => {
    const has = draft.repeatDays.includes(d);
    const days = has ? draft.repeatDays.filter((x) => x !== d) : [...draft.repeatDays, d].sort();
    set({ repeatDays: days.length ? days : [d] });
  };

  const lunar = draft.repeat === 'lunar_yearly' ? solarToLunar(draft.startDate) : null;
  const setLunar = (month: number, day: number, leap: boolean) => {
    const year = lunar?.year ?? Number(draft.startDate.slice(0, 4));
    const solar = lunarToSolar(year, month, day, leap);
    if (!solar) {
      setError('그 음력 날짜를 양력으로 바꿀 수 없어요.');
      return;
    }
    const span = Math.max(0, diffDays(draft.endDate, draft.startDate));
    set({ lunarMonth: month, lunarDay: day, lunarLeap: leap, startDate: solar, endDate: addDays(solar, span) });
  };

  // D-day: 안 함 / 기다리는 날(★, 알림 없음) / 기념일(♥). 기념일은 보통 매년 돌아와서 반복이 없으면 매년으로, 다시 바꾸면 되돌린다
  const dday: 'none' | 'star' | 'ann' = draft.isAnniversary ? 'ann' : draft.starred ? 'star' : 'none';
  const autoYearly = useRef(false);
  const setDday = (k: 'none' | 'star' | 'ann') => {
    if (k === dday) return;
    if (k === 'ann') {
      autoYearly.current = draft.repeat === 'none';
      set({ isAnniversary: true, starred: false, repeat: draft.repeat === 'none' ? 'yearly' : draft.repeat });
    } else {
      const back = autoYearly.current && draft.repeat === 'yearly';
      autoYearly.current = false;
      set({ isAnniversary: false, starred: k === 'star', ...(back ? { repeat: 'none' as Repeat } : {}) });
    }
  };

  const setItem = (i: number, p: Partial<ChecklistItem>) => {
    const list = draft.checklist.slice();
    list[i] = { ...list[i], ...p };
    set({ checklist: list });
  };
  const addItem = () => set({ checklist: [...draft.checklist, { id: newId(), text: '', done: false, doneBy: null }] });

  // 새로 만들면 달력의 그 날짜로 돌아간다. 복사는 원래 일정 화면을 거쳐 왔으니 달력까지 한 번에
  const finishNew = (date: string) => (copied ? goHome(date) : returnToCalendar(date));

  const save = async () => {
    const items = draft.checklist.filter((c) => c.text.trim()).map((c) => ({ ...c, text: c.text.trim() }));
    if (isTodo) {
      if (items.length === 0) {
        setError('할 일을 하나 이상 적어 주세요.');
        return;
      }
      setBusy(true);
      try {
        // 그날 목록이 이미 있으면 거기에 이어 붙인다
        const other = events.find((e) => e.id !== draft.id && e.categoryId === draft.categoryId && e.startDate === draft.startDate);
        if (other) {
          await saveEvent({ ...other, checklist: [...other.checklist, ...items] }, false);
          if (existing) await deleteEvent(existing);
          if (existing) returnToCalendar(other.startDate);
          else finishNew(other.startDate);
          return;
        }
        const saved = await saveEvent({ ...draft, title: cat.name, endDate: draft.startDate, checklist: items }, isNew);
        if (isNew) finishNew(saved.startDate);
        else back(`/event/${saved.id}`);
      } catch (e) {
        showToast((e as Error).message);
        setBusy(false);
      }
      return;
    }

    const title = draft.title.trim();
    if (!title) {
      setError('제목을 적어 주세요.');
      return;
    }
    if (draft.endDate < draft.startDate) {
      setError('끝나는 날이 시작보다 빨라요.');
      return;
    }
    if (draft.startTime && draft.endTime && draft.endDate === draft.startDate && draft.endTime < draft.startTime) {
      setError('끝나는 시간이 시작보다 빨라요.');
      return;
    }
    setBusy(true);
    try {
      const clean: CalEvent = withLunar({
        ...draft,
        title,
        checklist: items,
        repeatDays: draft.repeat === 'weekly' ? draft.repeatDays : [],
        lunarMonth: draft.repeat === 'lunar_yearly' ? draft.lunarMonth : null,
        lunarDay: draft.repeat === 'lunar_yearly' ? draft.lunarDay : null,
      });
      const saved = await saveEvent(clean, isNew);
      if (isNew) finishNew(saved.startDate);
      else back(`/event/${saved.id}`);
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };

  // 취소·뒤로 버튼: 고친 게 있으면 버릴지 한 번 묻고, 이 화면만 닫는다 (앱은 그대로)
  const dirty = JSON.stringify(draft) !== initial;
  const cancel = async () => {
    if (busy) return;
    if (dirty && !(await confirm(isNew ? '작성 중인 일정을 버릴까요?' : '고친 내용을 버릴까요?', '버리기'))) return;
    back(existing ? `/event/${existing.id}` : '/');
  };
  useBackClose(true, () => void cancel());

  const remove = async () => {
    if (!existing) return;
    const msg = isTodo ? '이 날의 할 일 목록을 지울까요?' : existing.repeat === 'none' ? '이 일정을 지울까요?' : '반복되는 일정 전체가 지워져요. 지울까요?';
    if (!(await confirm(msg))) return;
    setBusy(true);
    try {
      await deleteEvent(existing);
      goHome(existing.startDate);
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };

  const dateField = (label: string, value: string, onPick: (v: string) => void, min?: string) => (
    <label className="ed-pick">
      <span>{formatDay(value)}</span>
      <input type="date" className="ed-native" onClick={openPicker} aria-label={label} value={value} min={min} onChange={(e) => onPick(e.target.value)} />
    </label>
  );
  const timeField = (label: string, value: string | null, onPick: (v: string) => void) => (
    <label className="ed-pick big">
      <span>{ampm(value)}</span>
      <input type="time" className="ed-native" onClick={openPicker} aria-label={label} value={value ?? ''} onChange={(e) => e.target.value && onPick(e.target.value)} />
    </label>
  );

  return (
    <div className="screen editor">
      <h1 className="sr-only">{isTodo ? cat.name : copied ? '일정 복사' : isNew ? '새 일정' : '일정 편집'}</h1>

      <div className="ed-body">
        {copied && <p className="ed-copy-note">복사한 일정이에요. 날짜를 바꾸고 저장해 주세요.</p>}
        {/* 제목: 크게, 맨 위 */}
        {isTodo ? (
          <p className="ed-title todo">{cat.name}</p>
        ) : (
          <div className="ed-title-wrap">
            <div className="ed-title-line">
              <input
                className="ed-title title-input"
                placeholder="제목"
                aria-label="제목"
                value={draft.title}
                autoFocus={isNew && !draft.title}
                enterKeyHint="done"
                onFocus={() => setTitleFocus(true)}
                onBlur={() => window.setTimeout(() => setTitleFocus(false), 150)}
                onChange={(e) => set({ title: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) e.currentTarget.blur();
                }}
              />
              {/* 자동 입력: 새 일정이고 아직 제목을 안 썼을 때만 제목 줄 오른쪽에 */}
              {isNew && !copied && !draft.title && (
                <button type="button" className="ed-auto" aria-label="자동 입력" title="자동 입력" onMouseDown={(e) => e.preventDefault()} onClick={() => setCapOpen(true)}>
                  <Icon name="sparkle" size={20} />
                </button>
              )}
            </div>
            {aiNote && <p className="ed-auto-note">{aiNote}</p>}
            {titleFocus && suggestions.length > 0 && (
              <div className="suggest" role="listbox" aria-label="지난 일정 제목">
                {suggestions.map((s) => (
                  <button type="button" role="option" aria-selected={false} key={s.id} className={`c-${catOf(s).color}`} onMouseDown={(e) => e.preventDefault()} onClick={() => pickSuggestion(s)}>
                    <Dot color={catOf(s).color} small />
                    {s.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 카테고리: 한 번 눌러 바로 고른다 */}
        <div className="ed-row ed-cats">
          <span className="ed-ic" aria-hidden="true">
            <Icon name="layers" size={22} />
          </span>
          <div className="chips" ref={chipsRef} role="radiogroup" aria-label="카테고리">
            {pickableCats.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={c.id === draft.categoryId} className={`chip c-${c.color} ${c.id === draft.categoryId ? 'on' : ''}`} onClick={() => pickCategory(c)}>
                <Dot color={c.color} small />
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {isTodo ? (
          <div className="ed-row ed-line">
            <span className="ed-ic" aria-hidden="true">
              <Icon name="calendar" size={22} />
            </span>
            <span className="ed-k">날짜</span>
            {dateField('날짜', draft.startDate, setStartDate)}
          </div>
        ) : (
          <>
            {/* 시간 */}
            <label className="ed-row ed-line">
              <span className="ed-ic" aria-hidden="true">
                <Icon name="clock" size={22} />
              </span>
              <span className="ed-k">하루 종일</span>
              <Switch label="하루 종일" checked={allDay} onChange={setAllDay} />
            </label>
            <div className="ed-when">
              <div className="ed-end" aria-label="시작">
                <span className="ed-cap">시작</span>
                {dateField('시작 날짜', draft.startDate, setStartDate)}
                {!allDay && timeField('시작 시간', draft.startTime, setStartTime)}
              </div>
              <span className="ed-arrow" aria-hidden="true">
                <Icon name="right" size={20} />
              </span>
              <div className="ed-end" aria-label="종료">
                <span className="ed-cap">종료</span>
                {dateField('끝 날짜', draft.endDate, (v) => v && set({ endDate: v }), draft.startDate)}
                {!allDay && timeField('끝 시간', draft.endTime, (v) => set({ endTime: v }))}
              </div>
            </div>

            {/* 반복 */}
            <label className="ed-row ed-line">
              <span className="ed-ic" aria-hidden="true">
                <Icon name="repeat" size={22} />
              </span>
              <span className="ed-k">반복</span>
              <select className="repeat-select ed-v" aria-label="반복" value={draft.repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
                {(Object.keys(REPEAT_LABEL) as Repeat[]).map((r) => (
                  <option key={r} value={r}>
                    {REPEAT_LABEL[r]}
                  </option>
                ))}
              </select>
              <span className="ed-chev" aria-hidden="true">
                <Icon name="right" size={16} />
              </span>
            </label>
            {draft.repeat === 'weekly' && (
              <div className="ed-sub">
                <div className="days-pick" role="group" aria-label="반복할 요일">
                  {WEEKDAYS.map((w, i) => (
                    <button key={w} type="button" aria-pressed={draft.repeatDays.includes(i)} className={draft.repeatDays.includes(i) ? 'on' : ''} onClick={() => toggleDay(i)}>
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {draft.repeat === 'lunar_yearly' && lunar && (
              <div className="ed-sub lunar-row">
                <span className="ed-k small">
                  <Icon name="moon" size={16} /> 음력
                </span>
                <span className="pills">
                  <span className="pill">
                    <select aria-label="음력 월" value={draft.lunarMonth ?? lunar.month} onChange={(e) => setLunar(Number(e.target.value), draft.lunarDay ?? lunar.day, draft.lunarLeap)}>
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>
                          {m}월
                        </option>
                      ))}
                    </select>
                  </span>
                  <span className="pill">
                    <select aria-label="음력 일" value={draft.lunarDay ?? lunar.day} onChange={(e) => setLunar(draft.lunarMonth ?? lunar.month, Number(e.target.value), draft.lunarLeap)}>
                      {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>
                          {d}일
                        </option>
                      ))}
                    </select>
                  </span>
                  <label className="pill leap">
                    <input type="checkbox" checked={draft.lunarLeap} onChange={(e) => setLunar(draft.lunarMonth ?? lunar.month, draft.lunarDay ?? lunar.day, e.target.checked)} />
                    윤달
                  </label>
                </span>
                <p className="ed-hint">올해는 양력 {formatDay(draft.startDate)}이에요.</p>
              </div>
            )}

            {/* D-day: 기다리는 날(★)과 기념일(♥)을 한 줄에서 고른다. 달력 위 띠에 남은 날이 보인다 */}
            <div className="ed-row">
              <span className="ed-ic" aria-hidden="true">
                <Icon name="star" size={22} />
              </span>
              <span className="ed-k">
                D-day
                <small>{draft.isAnniversary ? '기념일은 2주 전과 당일에 알림이 와요' : '달력 위에 남은 날이 보여요'}</small>
              </span>
            </div>
            <div className="ed-sub">
              <div className="chips dday-pick" role="radiogroup" aria-label="D-day">
                {(
                  [
                    ['none', null, '안 함'],
                    ['star', 'star', '기다리는 날'],
                    ['ann', 'heart', '기념일'],
                  ] as const
                ).map(([k, icon, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={dday === k} className={`chip ${dday === k ? 'on' : ''}`} onClick={() => setDday(k)}>
                    {icon && <Icon name={icon} size={13} filled />}
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* 체크리스트 */}
        <div className="ed-row ed-line ed-top">
          <span className="ed-ic" aria-hidden="true">
            <Icon name="checklist" size={22} />
          </span>
          <div className="ed-list">
            <span className="ed-k">{isTodo ? '할 일' : '준비물'}</span>
            {draft.checklist.map((c, i) => (
              <div key={c.id} className="ed-item">
                <span className={`circle-check ${c.done ? 'on' : ''}`} aria-hidden="true">
                  {c.done && <Icon name="check" size={13} weight={2.6} />}
                </span>
                <input
                  value={c.text}
                  placeholder={isTodo ? '할 일' : '항목'}
                  aria-label={`${i + 1}번째 ${isTodo ? '할 일' : '항목'}`}
                  autoFocus={isTodo && !c.text && i === draft.checklist.length - 1}
                  enterKeyHint="next"
                  onChange={(e) => setItem(i, { text: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                      e.preventDefault();
                      if (c.text.trim()) addItem();
                    }
                  }}
                />
                <button type="button" className="icon-btn plain small" aria-label="항목 지우기" onClick={() => set({ checklist: draft.checklist.filter((x) => x.id !== c.id) })}>
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
            <button type="button" className="ed-add" onClick={addItem}>
              <Icon name="plus" size={18} weight={2.2} /> {isTodo ? '할 일 추가' : '항목 추가'}
            </button>
          </div>
        </div>

        {/* 메모 */}
        {!isTodo && (
          <label className="ed-row ed-line ed-top">
            <span className="ed-ic" aria-hidden="true">
              <Icon name="note" size={22} />
            </span>
            <textarea ref={memoRef} className="ed-memo" rows={1} placeholder="메모 (링크, 예약 번호 등)" aria-label="메모" value={draft.memo} onChange={(e) => set({ memo: e.target.value })} />
          </label>
        )}

        {error && (
          <p className="error ed-error" role="alert">
            {error}
          </p>
        )}

        {!isNew && (
          <button type="button" className="ed-delete" disabled={busy} onClick={remove}>
            <Icon name="trash" size={20} /> {isTodo ? '할 일 목록 삭제' : '일정 삭제'}
          </button>
        )}
      </div>

      {capOpen && <CaptureSheet onPick={fillFromDraft} onClose={() => setCapOpen(false)} />}

      {/* 아래 막대: 엄지가 닿는 곳에 취소·저장 (삼성 캘린더처럼) */}
      <div className="ed-bar">
        <button type="button" onClick={() => void cancel()}>
          취소
        </button>
        <button type="button" className="save" disabled={busy} onClick={save}>
          저장
        </button>
      </div>
    </div>
  );
}
