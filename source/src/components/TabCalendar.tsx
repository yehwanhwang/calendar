// 탭 달력(직접 만드는 달력)의 탭 줄·달력 목록·아래 칸·만들기 창, 그리고 날짜 스티커 창.
// 달력 종류는 셋: 기본 달력(일정 달력과 똑같이 쓴다 = tab 표시가 붙은 카테고리) · 체크 달력 · 생리 주기. 달력 칸은 CalendarView 가 그린다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ITEM_MAX, ITEM_NAME_MAX, PERIOD_TAB, TAB_MAX, TAB_NAME_MAX, allTabDays, cleanTab, dayGap, isTogether, itemKey, newItemId, shownTabs, tabRecord, tabSlots, tabSummary } from '../lib/calTabs';
import { addDays, daysInMonth, diffDays, formatDay, newId, parts, todayKST } from '../lib/dates';
import { expandAll } from '../lib/recurrence';
import { STICKER_MAX, dayStickers, stickersOf } from '../lib/marks';
import { clearPeriod, endPeriod, extendable, periodDay, periodDayText, periodHistory, periodRuns, periodSummary, startPeriod } from '../lib/period';
import type { CalTab } from '../lib/types';
import { useStore } from '../store';
import { Dot, Icon, Segmented, Sheet, Switch, TintButton } from './ui';
import { CategoryEditorSheet, blankTabCategory } from './CategoryViews';

/**
 * 달력 위 탭 줄: 일정 · (직접 만든 달력들). 칸을 나누지 않고 글자 너비만큼 왼쪽부터 놓아 달력이 하나든 열이든 같은 모양이다.
 * 넘치면 옆으로 밀고, 오른쪽 끝 목록 단추는 늘 그 자리에 있다(모든 달력 보기·새 달력·순서와 숨기기).
 */
export function CalTabBar({ tabs, value, onChange, onList }: { tabs: CalTab[]; value: string; onChange: (id: string) => void; onList: () => void }) {
  const on = useRef<HTMLButtonElement>(null);
  // 목록에서 고른 달력이 탭 줄 밖에 있으면 보이는 자리로(scrollIntoView 가 Promise 를 돌려주는 브라우저가 있어 중괄호로 감싼다)
  useEffect(() => {
    on.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [value]);
  return (
    <div className="cal-tabs">
      <div className="cal-tabs-scroll" role="tablist" aria-label="달력 고르기">
        {[{ id: '', name: '일정' }, ...shownTabs(tabs, value)].map((t) => (
          <button key={t.id} ref={value === t.id ? on : undefined} type="button" role="tab" aria-selected={value === t.id} className={value === t.id ? 'on' : ''} onClick={() => onChange(t.id)}>
            {t.name}
          </button>
        ))}
      </div>
      <button type="button" className="cal-tabs-list" aria-label="달력 목록" title="달력 목록" onClick={onList}>
        <Icon name="list" size={20} />
      </button>
    </div>
  );
}

/** 달력 목록: 모든 달력과 이 달 한 줄 요약. 고르기 · 새 달력 · 순서 바꾸기와 탭 줄에서 숨기기 */
export function CalListSheet({ value, ym, onPick, onEdit, onClose }: { value: string; ym: string; onPick: (id: string) => void; onEdit: (tab: CalTab | null) => void; onClose: () => void }) {
  const { calTabs, members, me, events, saveCalTab, orderCalTabs } = useStore();
  const [manage, setManage] = useState(false);
  const today = todayKST();
  /** 이 달 한 줄: 기본 달력은 이 달 일정 수, 나머지는 lib/calTabs 의 요약 */
  const summary = (t: CalTab) => {
    if (t.kind !== 'events') return tabSummary(t, members, me?.userId ?? null, ym, today);
    const p = parts(`${ym}-01`);
    const n = expandAll(events.filter((e) => e.categoryId === t.id), `${ym}-01`, addDays(`${ym}-01`, daysInMonth(p.y, p.m) - 1)).length;
    return n ? `이 달 일정 ${n}개` : '';
  };
  const move = (i: number, by: number) => {
    const ids = calTabs.map((t) => t.id);
    const [id] = ids.splice(i, 1);
    ids.splice(i + by, 0, id);
    orderCalTabs(ids);
  };
  return (
    <Sheet
      title="달력"
      onClose={onClose}
      right={
        calTabs.length > 0 ? (
          <TintButton bold={manage} onClick={() => setManage(!manage)}>
            {manage ? '완료' : '순서·숨기기'}
          </TintButton>
        ) : undefined
      }
    >
      <div className="group-wrap cal-list">
        <div className="group">
          {!manage && (
            <button type="button" className="row" aria-current={value === ''} onClick={() => onPick('')}>
              <span className="dot none" aria-hidden="true" />
              <span className="k">일정</span>
              {value === '' && <Icon name="check" size={18} weight={2.4} />}
            </button>
          )}
          {calTabs.map((t, i) =>
            manage ? (
              <div key={t.id} className="row cal-list-manage">
                <button type="button" className="mv" aria-label={`${t.name} 위로`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <Icon name="up" size={18} weight={2.2} />
                </button>
                <button type="button" className="mv" aria-label={`${t.name} 아래로`} disabled={i === calTabs.length - 1} onClick={() => move(i, 1)}>
                  <Icon name="down" size={18} weight={2.2} />
                </button>
                <button type="button" className="k name" aria-label={`${t.name} 고치기`} onClick={() => onEdit(t)}>
                  <Dot color={t.color} />
                  {t.name}
                  <Icon name="pencil" size={14} />
                </button>
                <Switch label={`${t.name} 탭 줄에 보이기`} checked={!t.hidden} onChange={(show) => saveCalTab({ ...t, hidden: !show })} />
              </div>
            ) : (
              <button key={t.id} type="button" className={`row ${t.hidden ? 'dim' : ''}`} aria-current={value === t.id} onClick={() => onPick(t.id)}>
                <Dot color={t.color} />
                <span className="k">{t.name}</span>
                <span className="v">{t.hidden ? '숨김' : summary(t)}</span>
                {value === t.id && <Icon name="check" size={18} weight={2.4} />}
              </button>
            ),
          )}
          {!manage && calTabs.length < TAB_MAX && (
            <button type="button" className="row blue" onClick={() => onEdit(null)}>
              <Icon name="plus" size={18} weight={2.2} /> 새 달력
            </button>
          )}
        </div>
        <p className="group-foot">{manage ? '스위치를 끄면 탭 줄에서만 빠지고 이 목록에서는 계속 열 수 있어요.' : '되풀이되는 일을 일정과 따로 모아 보는 달력이에요. 일정 달력에는 섞이지 않아요.'}</p>
      </div>
    </Sheet>
  );
}

const md = (d: string) => `${parts(d).m}월 ${parts(d).d}일`;
const range = (a: string, b: string) => (a === b ? md(a) : a.slice(0, 7) === b.slice(0, 7) ? `${md(a)}~${parts(b).d}일` : `${md(a)}~${md(b)}`);

/**
 * 체크 달력의 아래 칸. 날짜는 한 번 누르면 고르기만 하고 두 번 누르면 원이 찍힌다(다시 두 번 누르면 지워진다).
 * 고른 날은 여기 칩으로도 넣고 뺀다. 각자 쓰는 달력을 둘이 쓰면 사람마다 칩이 있어 상대 것도 넣고 뺀다.
 * (찍을 것을 여러 개 둔 예전 달력은 고르는 칩 줄이 하나 더 보인다.)
 */
export function MarkPanel({ tab, date, ym, brush, onBrush, onEdit }: { tab: CalTab; date: string; ym: string; brush: string | null; onBrush: (item: string) => void; onEdit: () => void }) {
  const { me, partner, members, alone, setCalDays } = useStore();
  const slots = tabSlots(tab);
  const multi = !!slots[0].item;
  const each = !isTogether(tab) && !alone;
  const people = each ? [me, partner].filter((m) => !!m) : [me].filter((m) => !!m);
  const sub = tabSummary(tab, members, me?.userId ?? null, ym, todayKST());
  return (
    <section className="tab-panel" aria-label={`${formatDay(date)} ${tab.name}`}>
      <header>
        <h2>{formatDay(date)}</h2>
        <span className="tp-sub">{sub && (multi ? `이 달 ${sub}` : sub)}</span>
        <button type="button" className="tp-edit" aria-label={`${tab.name} 달력 고치기`} onClick={onEdit}>
          <Icon name="pencil" size={17} />
        </button>
      </header>
      {multi && (
        <div className="tp-acts" role="radiogroup" aria-label="찍을 것">
          {slots.map((s) => (
            <button key={s.key} type="button" role="radio" aria-checked={brush === s.item?.id} className={`tp-chip ${brush === s.item?.id ? 'on' : ''}`} onClick={() => s.item && onBrush(s.item.id)}>
              {s.item && <Dot color={s.item.color} small />}
              {s.item?.name}
            </button>
          ))}
        </div>
      )}
      <div className="tp-acts">
        {people.map((m) => {
          const slot = tabRecord(tab, members, m.userId).get(date);
          const name = each ? m.name : tab.name;
          const label = slot?.item && each ? `${name} ${slot.item.name}` : name;
          return (
            <button
              key={m.userId}
              type="button"
              className={`tp-chip ${slot ? 'on' : ''}`}
              aria-pressed={!!slot}
              aria-label={`${label} ${slot ? '지우기' : '찍기'}`}
              onClick={() => setCalDays({ id: tab.id, partner: m !== me, ...(slot ? { remove: [date] } : { item: brush, add: [date] }) })}
            >
              {!slot && <Icon name="plus" size={14} weight={2.4} />}
              {label}
              {slot && <Icon name="close" size={13} weight={2.4} />}
            </button>
          );
        })}
      </div>
      <p className="tp-hint">날짜를 두 번 누르면 체크돼요. 다시 두 번 누르면 지워져요.</p>
    </section>
  );
}

/** 생리 달력 아래 칸: 고른 날이 주기의 어디인지, 기록 단추, 다음 예정 세 칸 */
export function PeriodPanel({ date, wide, onPick }: { date: string; wide: boolean; onPick: (date: string) => void }) {
  const { members, setCalDays } = useStore();
  const [showLog, setShowLog] = useState(false);
  const today = todayKST();
  const days = useMemo(() => allTabDays(members, PERIOD_TAB), [members]);
  const sum = useMemo(() => periodSummary(days, today), [days, today]);
  const run = periodRuns(days).find((r) => r.start <= date && date <= r.end);
  const before = run ? null : extendable(days, date);
  /** 바뀐 기록을 넣을 날·뺄 날로 나눠 보낸다 */
  const change = (next: string[]) => {
    const had = new Set(days);
    const has = new Set(next);
    setCalDays({ id: PERIOD_TAB, add: next.filter((d) => !had.has(d)), remove: days.filter((d) => !has.has(d)) });
  };
  const text = periodDayText(periodDay(days, date, today));
  const tiles = sum && [
    { k: '다음 생리', v: sum.late ? `${sum.late}일 지남` : dayGap(sum.next, today), s: md(sum.next) },
    { k: '배란 예정일', v: sum.ovulation ? dayGap(sum.ovulation, today) : '-', s: sum.ovulation ? md(sum.ovulation) : '' },
    { k: '가임기', v: sum.fertile ? (sum.fertile.start <= today ? '지금' : dayGap(sum.fertile.start, today)) : '-', s: sum.fertile ? range(sum.fertile.start, sum.fertile.end) : '' },
  ];
  return (
    <section className="tab-panel period" aria-label={`${formatDay(date)} 생리 기록`}>
      <header>
        <h2>{formatDay(date)}</h2>
        <span className="tp-sub">{text}</span>
      </header>
      <div className="tp-acts">
        {run ? (
          <>
            {date < run.end && (
              <button type="button" className="tp-chip" onClick={() => change(endPeriod(days, date))}>
                이 날 끝났어요
              </button>
            )}
            <button type="button" className="tp-chip danger" onClick={() => change(clearPeriod(days, date))}>
              기록 지우기
            </button>
          </>
        ) : date <= today ? (
          <>
            <button type="button" className="tp-chip on" onClick={() => change(startPeriod(days, date))}>
              이 날 시작했어요
            </button>
            {before && (
              <button type="button" className="tp-chip" onClick={() => change(endPeriod(days, date))}>
                이 날까지 했어요
              </button>
            )}
          </>
        ) : (
          <span className="tp-hint">오늘이나 지난 날을 고르면 기록할 수 있어요.</span>
        )}
      </div>
      {sum && <p className="tp-hint">날짜를 두 번 눌러도 넣고 뺄 수 있어요.</p>}
      <p className="tp-legend" aria-hidden="true">
        <span><i className="pdot rec" />생리</span>
        <span><i className="pdot pred" />예정</span>
        <span><i className="pdot fertile" />가임기</span>
        <span><i className="pdot ovul" />배란일</span>
      </p>
      {tiles ? (
        <div className="tp-tiles">
          {tiles.map((t) => (
            <div key={t.k}>
              <small>{t.k}</small>
              <b>{t.v}</b>
              <small>{t.s}</small>
            </div>
          ))}
        </div>
      ) : (
        <p className="tp-hint">시작한 날을 두 번 누르면 끝나는 날까지 채워져요. 지난 기록도 넣을수록 예정일이 잘 맞아요.</p>
      )}
      {sum &&
        (wide ? (
          <PeriodLog days={days} onPick={onPick} />
        ) : (
          <button type="button" className="tp-log" onClick={() => setShowLog(true)}>
            평균 주기 {sum.cycle}일 · 기간 {sum.length}일
            <span>
              지난 기록
              <Icon name="right" size={14} weight={2.2} />
            </span>
          </button>
        ))}
      {showLog && (
        <Sheet title="지난 기록" onClose={() => setShowLog(false)} left={<span />} right={<TintButton bold onClick={() => setShowLog(false)}>완료</TintButton>}>
          <PeriodLog
            days={days}
            onPick={(d) => {
              setShowLog(false);
              onPick(d);
            }}
          />
        </Sheet>
      )}
    </section>
  );
}

function PeriodLog({ days, onPick }: { days: string[]; onPick: (date: string) => void }) {
  const list = periodHistory(days);
  const sum = periodSummary(days, todayKST());
  const year = todayKST().slice(0, 4);
  return (
    <div className="group-wrap period-log">
      {sum && (
        <p className="group-label">
          평균 주기 {sum.cycle}일 · 기간 {sum.length}일
        </p>
      )}
      <div className="group">
        {list.map((r) => (
          <button key={r.start} type="button" className="row" onClick={() => onPick(r.start)}>
            <span className="k">
              {r.start.slice(0, 4) !== year ? `${r.start.slice(0, 4)}년 ` : ''}
              {range(r.start, r.end)}
            </span>
            <span className="v">{[`${r.days}일`, r.cycle ? `주기 ${r.cycle}일` : ''].filter(Boolean).join(' · ')}</span>
          </button>
        ))}
      </div>
      <p className="group-foot">예정일·배란일·가임기는 최근 기록의 평균으로 셈한 예상이라 실제와 다를 수 있어요. 피임을 정하는 데에는 쓰지 마세요.</p>
    </div>
  );
}

interface DraftItem {
  id: string;
  name: string;
  rest: boolean;
}

/**
 * 새 달력의 틀(템플릿) 셋(2026-12-23 사용자: "템플릿에 기본 달력이랑 생리 주기, 원 하나 찍는 달력으로").
 * 기본 달력 = 일정 달력과 똑같이 쓰는 달력, 체크 달력 = 날짜를 두 번 눌러 원 하나, 생리 주기 = 하나뿐이라 이미 있으면 빠진다.
 */
const TEMPLATES = [
  { key: 'events', name: '기본 달력', note: '일정 달력과 똑같이 써요. 제목·시간·반복·메모까지', color: 'blue' },
  { key: 'mark', name: '체크 달력', note: '날짜를 두 번 눌러 체크해요. 출근·운동·약처럼', color: 'green' },
  { key: 'period', name: '생리 주기', note: '생리·예정일·가임기·배란일을 원으로 보여 줘요', color: 'pink' },
] as const;
type TemplateKey = (typeof TEMPLATES)[number]['key'];

/**
 * 달력 만들기·고치기·지우기. 새 달력(tab = null)은 틀을 먼저 고른다.
 * 기본 달력은 카테고리 창(CategoryEditorSheet)을 그대로 쓰고(이름·색·누구 일정·상대 알림), 체크 달력은 이름 · 누구 기록 · 쉬는 날 찾기에 쓰기.
 */
export function CalTabSheet({ tab, onClose, onSaved }: { tab: CalTab | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const { calTabs, categories, alone, me, saveCalTab } = useStore();
  const [picked, setPicked] = useState<TemplateKey | null>(null);
  const [blank] = useState(() => blankTabCategory(categories, alone && me ? me.role : 'both'));
  if (tab?.kind === 'events' || picked === 'events') {
    const cat = tab ? categories.find((c) => c.id === tab.id) : blank;
    return cat ? <CategoryEditorSheet category={cat} onClose={onClose} onSaved={tab ? undefined : onSaved} /> : null;
  }
  if (tab || picked === 'mark') return <CalTabForm tab={tab} onClose={onClose} onSaved={onSaved} />;
  const pick = (key: TemplateKey) => {
    if (key !== 'period') return setPicked(key);
    saveCalTab({ id: PERIOD_TAB, name: '생리', kind: 'period' });
    onSaved?.(PERIOD_TAB);
    onClose();
  };
  return (
    <Sheet title="새 달력" onClose={onClose}>
      <div className="group-wrap cal-tpl">
        <div className="group">
          {TEMPLATES.filter((t) => t.key !== 'period' || !calTabs.some((x) => x.kind === 'period')).map((t) => (
            <button key={t.key} type="button" className="row" onClick={() => pick(t.key)}>
              <span className={`tpl-ic ${t.key}`} aria-hidden="true">
                {t.key === 'events' ? (
                  <Icon name="calendar" size={18} />
                ) : t.key === 'period' ? (
                  <i className="pdot rec" />
                ) : (
                  <i className="pcheck mine c-green">
                    <Icon name="check" size={20} weight={3} />
                  </i>
                )}
              </span>
              <span className="k two-line">
                {t.name}
                <span className="sub">{t.note}</span>
              </span>
              <span className="chev">
                <Icon name="right" size={16} />
              </span>
            </button>
          ))}
        </div>
        <p className="group-foot">만든 달력은 달력 위 탭에서 따로 보이고, 일정 달력에는 섞이지 않아요.</p>
      </div>
    </Sheet>
  );
}

/** 체크 달력(과 생리 달력의 이름·지우기) 만들기·고치기. 색은 저절로 정한다. 혼자 쓰면 '누구 기록'과 '쉬는 날 찾기'는 보이지 않는다 */
function CalTabForm({ tab, onClose, onSaved }: { tab: CalTab | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const { calTabs, members, alone, saveCalTab, deleteCalTab, confirm } = useStore();
  const [name, setName] = useState(tab?.name ?? '');
  const kind: CalTab['kind'] = tab?.kind ?? 'mark';
  // 찍을 것을 여러 개 둔 예전 달력만 그 줄이 보인다(새 달력은 원 하나)
  const [items, setItems] = useState<DraftItem[]>(() => (tab?.items ?? []).map((x) => ({ id: x.id, name: x.name, rest: !!x.rest })));
  const [who, setWho] = useState<NonNullable<CalTab['who']>>(tab?.who ?? 'each');
  const [busy, setBusy] = useState(!!tab?.busy);
  const [id] = useState(() => tab?.id ?? newId());
  const draft = { id, name: name.trim() || (kind === 'period' ? '생리' : ''), kind, items, who, busy, hidden: tab?.hidden };
  const clean = cleanTab(calTabs, draft);
  const gone = (tab?.items ?? []).filter((x) => !items.some((y) => y.id === x.id && y.name.trim()));
  const save = async () => {
    if (!clean) return;
    const lost = tab ? gone.reduce((n, x) => n + allTabDays(members, itemKey(tab.id, x.id)).length, 0) : 0;
    if (lost && !(await confirm(`없애는 ${gone.map((x) => `'${x.name}'`).join('·')}에 찍어 둔 ${lost}일도 같이 지워져요.`, '저장', true))) return;
    saveCalTab(draft);
    onSaved?.(draft.id);
    onClose();
  };
  const remove = async () => {
    if (!tab) return;
    const n = new Set(tabSlots(tab).flatMap((s) => allTabDays(members, s.key))).size;
    if (!(await confirm(`'${tab.name}' 달력을 지울까요?${n ? ` 넣어 둔 ${n}일도 모두 지워지고 되돌릴 수 없어요.` : ''}`))) return;
    deleteCalTab(tab.id);
    onClose();
  };
  const setItem = (i: number, over: Partial<DraftItem>) => setItems(items.map((x, j) => (j === i ? { ...x, ...over } : x)));
  return (
    <Sheet
      title={tab ? '달력 고치기' : '체크 달력'}
      onClose={onClose}
      left={<TintButton onClick={onClose}>취소</TintButton>}
      right={
        <TintButton bold disabled={!clean} onClick={() => void save()}>
          {tab ? '완료' : '추가'}
        </TintButton>
      }
    >
      <div className="group-wrap cal-edit">
        <div className="group">
          <label className="row">
            <Dot color={clean?.color ?? tab?.color ?? 'gray'} />
            <input value={name} maxLength={TAB_NAME_MAX} placeholder={kind === 'period' ? '생리' : '달력 이름 (예: 출근, 운동, 약)'} autoFocus={!tab} aria-label="달력 이름" onChange={(e) => setName(e.target.value)} />
          </label>
        </div>
        {kind === 'period' ? (
          <p className="group-foot">시작한 날을 넣으면 다음 예정일과 배란일·가임기를 보여 줘요. 두 사람이 한 기록을 같이 봐요.</p>
        ) : (
          <>
            {items.length > 0 ? (
              <>
                <p className="group-label">찍을 것</p>
                <div className="group">
                  {items.map((x, i) => (
                    <div key={x.id} className="row cal-item">
                      <Dot color={clean?.items?.find((y) => y.id === x.id)?.color ?? 'gray'} small />
                      <input value={x.name} maxLength={ITEM_NAME_MAX} placeholder="이름" aria-label={`찍을 것 ${i + 1}`} onChange={(e) => setItem(i, { name: e.target.value })} />
                      {busy && !alone && (
                        <button type="button" className={`rest ${x.rest ? 'on' : ''}`} aria-pressed={x.rest} onClick={() => setItem(i, { rest: !x.rest })}>
                          쉬는 날
                        </button>
                      )}
                      <button type="button" className="del" aria-label={`${x.name || '찍을 것'} 없애기`} onClick={() => setItems(items.filter((_, j) => j !== i))}>
                        <Icon name="close" size={15} weight={2.2} />
                      </button>
                    </div>
                  ))}
                  {items.length < ITEM_MAX && (
                    <button type="button" className="row blue" onClick={() => setItems([...items, { id: newItemId(items), name: '', rest: false }])}>
                      <Icon name="plus" size={18} weight={2.2} /> 찍을 것 추가
                    </button>
                  )}
                </div>
                <p className="group-foot">하루에 하나씩, 색이 다른 원으로 찍혀요.</p>
              </>
            ) : (
              <p className="group-foot">날짜를 두 번 누르면 날짜 아래에 원 하나가 찍혀요. 제목이나 시간까지 적으려면 기본 달력을 만들어 주세요.</p>
            )}
            {!alone && (
              <>
                <p className="group-label">누구 기록</p>
                <div className="group">
                  <div className="row-block">
                    <Segmented<NonNullable<CalTab['who']>>
                      label="누구 기록"
                      value={who}
                      onChange={setWho}
                      options={[
                        { value: 'each', label: '각자' },
                        { value: 'together', label: '함께' },
                      ]}
                    />
                  </div>
                </div>
                <p className="group-foot">{who === 'each' ? '각자는 내 원과 상대 원(회색)이 따로 찍혀요. 상대 것도 넣고 뺄 수 있어요.' : '함께는 누가 찍든 한 기록을 같이 써요.'}</p>
                <div className="group">
                  <label className="row">
                    <span className="k two-line">
                      쉬는 날 찾기에 쓰기
                      <span className="sub">찍은 날을 바쁜 날로 봐요</span>
                    </span>
                    <Switch label="쉬는 날 찾기에 쓰기" checked={busy} onChange={setBusy} />
                  </label>
                </div>
                {busy && items.length > 0 && <p className="group-foot">찍을 것 가운데 비번처럼 쉬는 날이 있으면 '쉬는 날'을 눌러 주세요.</p>}
              </>
            )}
          </>
        )}
        {tab && (
          <div className="group">
            <button type="button" className="row danger" onClick={() => void remove()}>
              달력 지우기
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** 설정의 '탭 달력' 묶음: 만든 달력과 새 달력. 순서·숨기기는 달력 위 목록 단추에서 */
export function CalTabsGroup() {
  const { calTabs } = useStore();
  const [editing, setEditing] = useState<CalTab | null | undefined>(undefined);
  const about = (t: CalTab) => [t.kind === 'period' ? '생리 주기' : t.kind === 'events' ? '기본 달력' : '체크', t.kind === 'mark' && t.who === 'together' ? '함께' : '', t.hidden ? '숨김' : ''].filter(Boolean).join(' · ');
  return (
    <>
      <p className="group-label">탭 달력</p>
      <div className="group">
        {calTabs.map((t) => (
          <button key={t.id} type="button" className="row" onClick={() => setEditing(t)}>
            <Dot color={t.color} />
            <span className="k">{t.name}</span>
            <span className="v">{about(t)}</span>
            <span className="chev">
              <Icon name="right" size={16} />
            </span>
          </button>
        ))}
        {calTabs.length < TAB_MAX && (
          <button type="button" className="row blue" onClick={() => setEditing(null)}>
            <Icon name="plus" size={18} weight={2.2} /> 새 달력
          </button>
        )}
      </div>
      <p className="group-foot">되풀이되는 일을 일정과 따로 모아 보는 달력을 직접 만들어요. 일정 달력과 똑같이 쓰는 기본 달력, 날짜만 체크하는 체크 달력, 생리 주기 가운데 골라요. 달력 위에 탭으로 보여요.</p>
      {editing !== undefined && <CalTabSheet tab={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}

const STICKER_PRESETS = ['🎂', '❤️', '✈️', '🏃', '🏕️', '🍞', '💊', '🎬', '📚', '🧺'];

/** 이모지 하나(글자 묶음 하나)만 남긴다 */
function firstEmoji(s: string): string {
  const t = s.trim();
  if (!t || typeof Intl === 'undefined' || !('Segmenter' in Intl)) return [...t][0] ?? '';
  for (const g of new Intl.Segmenter().segment(t)) return g.segment;
  return '';
}

/** 그날 스티커: 붙어 있는 것을 누르면 떨어지고(상대가 붙인 것도), 아래에서 고르면 붙는다 */
export function StickerSheet({ date, onClose }: { date: string; onClose: () => void }) {
  const { me, partner, members, setSticker } = useStore();
  const [typed, setTyped] = useState('');
  const mine = stickersOf(me?.prefs.marks);
  const theirs = stickersOf(partner?.prefs.marks);
  const on = dayStickers(mine, theirs, date);
  // 고르기 줄: 최근에 붙인 것 먼저, 그다음 기본
  const used = members
    .flatMap((m) => Object.entries(stickersOf(m.prefs.marks)))
    .sort((a, b) => Math.abs(diffDays(a[0], date)) - Math.abs(diffDays(b[0], date)))
    .flatMap(([, l]) => l);
  const picks = [...new Set([...used, ...STICKER_PRESETS])].filter((e) => !on.includes(e)).slice(0, 14);
  const full = on.length >= STICKER_MAX;
  const add = (e: string) => {
    if (e && !full) setSticker({ date, emoji: e, on: true });
    setTyped('');
  };
  return (
    <Sheet title={`${formatDay(date)} 스티커`} onClose={onClose} left={<span />} right={<TintButton bold onClick={onClose}>완료</TintButton>}>
      <div className="group-wrap sticker-sheet">
        <div className="sticker-on">
          {on.map((e) => (
            <button key={e} type="button" aria-label={`${e} 떼기`} onClick={() => setSticker({ date, emoji: e, on: false })}>
              <span>{e}</span>
              <Icon name="close" size={14} weight={2.4} />
            </button>
          ))}
          {on.length === 0 && <p className="hint">붙인 스티커가 없어요. 아래에서 골라 주세요.</p>}
        </div>
        <div className="sticker-picks" aria-label="붙일 스티커">
          {picks.map((e) => (
            <button key={e} type="button" disabled={full} aria-label={`${e} 붙이기`} onClick={() => add(e)}>
              {e}
            </button>
          ))}
        </div>
        <form
          className="group"
          onSubmit={(e) => {
            e.preventDefault();
            add(firstEmoji(typed));
          }}
        >
          <label className="row">
            <input value={typed} disabled={full} placeholder="이모지 직접 입력" aria-label="이모지 직접 입력" onChange={(e) => setTyped(e.target.value)} />
            <TintButton bold disabled={full || !typed.trim()} onClick={() => add(firstEmoji(typed))}>
              붙이기
            </TintButton>
          </label>
        </form>
        <p className="group-foot">{full ? `하루에 ${STICKER_MAX}개까지 붙일 수 있어요.` : '붙어 있는 스티커를 누르면 떨어져요.'}</p>
      </div>
    </Sheet>
  );
}
