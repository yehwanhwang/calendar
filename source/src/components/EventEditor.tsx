import { useMemo, useState } from 'react';
import { back, goHome, returnToCalendar, useStore } from '../store';
import type { CalEvent, Category, ChecklistItem, Repeat } from '../lib/types';
import { REPEAT_LABEL } from '../lib/types';
import { WEEKDAYS, addDays, diffDays, formatDay, newId, nowTimeKST, pad, todayKST, weekday } from '../lib/dates';
import { lunarToSolar, solarToLunar, withLunar } from '../lib/lunar';
import { Dot, Icon, Nav, Switch, TintButton } from './ui';
import { CategoryPickerSheet } from './CategoryViews';

/** 칸 어디를 눌러도 날짜·시간 고르는 창이 뜨게 (지원하는 브라우저에서) */
function openPicker(e: { currentTarget: HTMLInputElement }) {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    /* 이미 열려 있거나 지원하지 않으면 그냥 둔다 */
  }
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

export function EventEditor({ id, query }: { id?: string; query: URLSearchParams }) {
  const { events, saveEvent, deleteEvent, showToast, confirm, catOf, defaultCategoryId, categories } = useStore();
  const existing = id ? events.find((e) => e.id === id) : undefined;
  const isNew = !existing;
  const [draft, setDraft] = useState<CalEvent>(() => {
    if (existing) return existing;
    const wanted = query.get('cat');
    const cat = wanted && categories.some((c) => c.id === wanted) ? wanted : defaultCategoryId();
    return blankEvent(query.get('date') ?? todayKST(), query.get('title') ?? '', query.get('memo') ?? '', cat);
  });
  const [lastTimes, setLastTimes] = useState({ start: draft.startTime ?? '10:00', end: draft.endTime ?? '11:00' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [titleFocus, setTitleFocus] = useState(false);
  const [picking, setPicking] = useState(false);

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

  const pickCategory = (c: Category) => {
    setPicking(false);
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

  const setAnniversary = (v: boolean) => set({ isAnniversary: v, repeat: v && draft.repeat === 'none' ? 'yearly' : draft.repeat });

  const setItem = (i: number, p: Partial<ChecklistItem>) => {
    const list = draft.checklist.slice();
    list[i] = { ...list[i], ...p };
    set({ checklist: list });
  };
  const addItem = () => set({ checklist: [...draft.checklist, { id: newId(), text: '', done: false, doneBy: null }] });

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
          returnToCalendar(other.startDate);
          return;
        }
        const saved = await saveEvent({ ...draft, title: cat.name, endDate: draft.startDate, checklist: items }, isNew);
        if (isNew) returnToCalendar(saved.startDate);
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
      if (isNew) returnToCalendar(saved.startDate);
      else back(`/event/${saved.id}`);
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };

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

  return (
    <div className="screen grouped editor">
      <Nav
        left={<TintButton onClick={() => back('/')}>취소</TintButton>}
        title={isTodo ? cat.name : isNew ? '새 일정' : '일정 편집'}
        right={
          <TintButton bold disabled={busy} onClick={save}>
            {isNew ? '추가' : '완료'}
          </TintButton>
        }
      />

      <div className="group-wrap">
        {!isTodo && (
          <div className="group title-group">
            <input
              className="row title-input"
              placeholder="제목"
              aria-label="제목"
              value={draft.title}
              autoFocus={isNew && !draft.title}
              enterKeyHint="done"
              onFocus={() => setTitleFocus(true)}
              onBlur={() => window.setTimeout(() => setTitleFocus(false), 150)}
              onChange={(e) => set({ title: e.target.value })}
            />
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

        <div className="group">
          <button type="button" className="row" onClick={() => setPicking(true)}>
            <span className="k">카테고리</span>
            <span className="v">
              <Dot color={cat.color} small />
              {cat.name}
            </span>
            <span className="chev">
              <Icon name="right" size={16} />
            </span>
          </button>
        </div>

        {isTodo ? (
          <div className="group">
            <label className="row">
              <span className="k">날짜</span>
              <span className="pill">
                <input type="date" onClick={openPicker} aria-label="날짜" value={draft.startDate} onChange={(e) => setStartDate(e.target.value)} />
              </span>
            </label>
          </div>
        ) : (
          <>
            <div className="group">
              <label className="row">
                <span className="k">하루 종일</span>
                <Switch label="하루 종일" checked={allDay} onChange={setAllDay} />
              </label>
              <div className="row">
                <span className="k">시작</span>
                <span className="pills">
                  <span className="pill">
                    <input type="date" onClick={openPicker} aria-label="시작 날짜" value={draft.startDate} onChange={(e) => setStartDate(e.target.value)} />
                  </span>
                  {!allDay && (
                    <span className="pill">
                      <input type="time" onClick={openPicker} aria-label="시작 시간" value={draft.startTime ?? ''} onChange={(e) => set({ startTime: e.target.value })} />
                    </span>
                  )}
                </span>
              </div>
              <div className="row">
                <span className="k">종료</span>
                <span className="pills">
                  <span className="pill">
                    <input type="date" onClick={openPicker} aria-label="끝 날짜" value={draft.endDate} min={draft.startDate} onChange={(e) => e.target.value && set({ endDate: e.target.value })} />
                  </span>
                  {!allDay && (
                    <span className="pill">
                      <input type="time" onClick={openPicker} aria-label="끝 시간" value={draft.endTime ?? ''} onChange={(e) => set({ endTime: e.target.value })} />
                    </span>
                  )}
                </span>
              </div>
            </div>

            <div className="group">
              <label className="row">
                <span className="k">반복</span>
                <select className="repeat-select" aria-label="반복" value={draft.repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
                  {(Object.keys(REPEAT_LABEL) as Repeat[]).map((r) => (
                    <option key={r} value={r}>
                      {REPEAT_LABEL[r]}
                    </option>
                  ))}
                </select>
                <span className="chev">
                  <Icon name="right" size={16} />
                </span>
              </label>
              {draft.repeat === 'weekly' && (
                <div className="row-block">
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
                <div className="row lunar-row">
                  <span className="k">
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
                      <input
                        type="checkbox"
                        checked={draft.lunarLeap}
                        onChange={(e) => setLunar(draft.lunarMonth ?? lunar.month, draft.lunarDay ?? lunar.day, e.target.checked)}
                      />
                      윤달
                    </label>
                  </span>
                </div>
              )}
              <label className="row">
                <span className="k">기념일</span>
                <Switch label="기념일" checked={draft.isAnniversary} onChange={setAnniversary} />
              </label>
            </div>
            <p className="group-foot">
              {draft.repeat === 'lunar_yearly' ? `올해는 양력 ${formatDay(draft.startDate)}이에요. ` : ''}
              기념일은 달력 위 한 줄에 가까운 순으로 돌아가며 D-day를 보여 줘요.
            </p>
          </>
        )}

        <p className="group-label">{isTodo ? '할 일' : '준비물 체크리스트'}</p>
        <div className="group">
          {draft.checklist.map((c, i) => (
            <div key={c.id} className="row check-edit">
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
          <button type="button" className="row blue" onClick={addItem}>
            <Icon name="plus" size={18} weight={2.2} /> {isTodo ? '할 일 추가' : '항목 추가'}
          </button>
        </div>

        {!isTodo && (
          <div className="group">
            <div className="row-block">
              <textarea rows={3} placeholder="메모 (링크, 예약 번호 등)" aria-label="메모" value={draft.memo} onChange={(e) => set({ memo: e.target.value })} />
            </div>
          </div>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {!isNew && (
          <div className="group">
            <button type="button" className="row tint" disabled={busy} onClick={remove}>
              {isTodo ? '할 일 목록 삭제' : '일정 삭제'}
            </button>
          </div>
        )}
      </div>

      {picking && <CategoryPickerSheet value={draft.categoryId} onPick={pickCategory} onClose={() => setPicking(false)} />}
    </div>
  );
}
