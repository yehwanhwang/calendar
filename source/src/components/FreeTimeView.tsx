// 둘 다 쉬는 날 찾기(앱 ui/FreeTimeScreen.kt 와 같은 화면, 서버 features/freetime.js)
import { useCallback, useEffect, useState } from 'react';
import { back, go, useStore } from '../store';
import { WEEKDAYS, addMonths, daysInMonth, formatDay, parts, weekday, ymd } from '../lib/dates';
import { useToday } from '../lib/useToday';
import { useAiCall } from './useAiCall';
import { openDaySheet } from './CalendarView';
import { BackButton, Nav, Segmented, Sheet, Switch, TintButton } from './ui';

interface OffPattern {
  weekdays: number[];
  cycle: { start: string; work: number; off: number } | null;
  holidays: boolean;
  markedOnly?: boolean;
  source?: string;
}
interface FreeDay {
  date: string;
  reasons: Record<string, string | null>;
  planned: string[];
  busy: Array<{ who: string; title: string; startTime?: string | null }>;
  free: 'all' | 'partial' | 'planned';
}
interface FreeDays {
  days: FreeDay[];
  missing: string[];
  patterns: Record<string, OffPattern | null>;
  profile: { likes: Array<{ what: string; count: number }>; ideas: string[]; summary: string } | null;
}
interface FreeAnswer {
  answer: string;
  picks: Array<{ date: string; idea: string }>;
  ai: boolean;
  reason?: string | null;
}

const QUICK = ['이번 달 둘 다 쉬는 날 언제야?', '다음 주에 같이 놀 날 언제야?', '이번 달 주말에 둘 다 쉬는 날 있어?'];
const newOn = (date: string, title = '') => go(`/new?date=${date}${title ? `&title=${encodeURIComponent(title)}` : ''}`);
const noWeek = (d: string) => formatDay(d).replace(/ \(.\)$/, '');

/** '월·화요일 쉼 (일정에서)' 같은 한 줄 */
function describe(pt: OffPattern | null | undefined): string {
  if (!pt) return '아직 모르겠어요';
  const what =
    pt.source === 'marks'
      ? '탭 달력에 넣은 바쁜 날 말고는 쉼'
      : pt.markedOnly
        ? '출근 일정이 없는 날 쉼'
        : pt.cycle
          ? `${pt.cycle.work}일 일하고 ${pt.cycle.off}일 쉼`
          : pt.weekdays.length
            ? `${[...pt.weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAYS[d]).join('·')}요일 쉼`
            : '정해진 쉬는 요일 없음';
  const from = pt.source === 'ai' ? 'AI 가 일정을 보고' : pt.source === 'events' ? '일정에서' : pt.source === 'marks' ? '탭 달력으로 계산' : '직접 고친 값';
  return `${what}${pt.holidays && !pt.markedOnly ? ', 공휴일 쉼' : ''} (${from})`;
}

export function FreeTimeView() {
  const { me, partner, repo, showToast } = useStore();
  const call = useAiCall();
  const today = useToday();
  const mine = me?.role ?? 'a';
  const theirs = mine === 'a' ? 'b' : 'a';
  const names: Record<string, string> = { [mine]: me?.name || '나', [theirs]: partner?.name || '상대방' };
  const [data, setData] = useState<FreeDays | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<FreeAnswer | null>(null);
  const [fixing, setFixing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    const t = parts(today);
    const n = addMonths(t.y, t.m, 1);
    try {
      setData(await repo.ai<FreeDays>('freeDays', { from: today, to: ymd(n.y, n.m, daysInMonth(n.y, n.m)) }));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [repo, today]);
  useEffect(() => void load(), [load]);

  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || asking) return;
    setAsking(true);
    try {
      const r = await call<FreeAnswer>('askFreeTime', { q: question });
      if (r) {
        setAnswer(r);
        setQ('');
      }
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setAsking(false);
    }
  };
  const next = data?.days.find((d) => d.free !== 'planned');
  const months = data ? [...new Set(data.days.map((d) => d.date.slice(0, 7)))] : [];

  const why = (d: FreeDay) => {
    const a = d.reasons[mine];
    const b = d.reasons[theirs];
    if (a && a === b) return `둘 다 ${a}`;
    return [a && `${names[mine]} ${a}`, b && `${names[theirs]} ${b}`].filter(Boolean).join(' · ') || '둘 다 쉬어요';
  };
  const note = (d: FreeDay) => (d.free === 'planned' ? `이미 함께: ${d.planned.join(', ')}` : d.free === 'partial' ? d.busy.map((b) => [names[b.who], b.startTime, b.title].filter(Boolean).join(' ')).join(', ') || '일정이 조금 있어요' : '');

  return (
    <div className="screen grouped free-time">
      <Nav left={<BackButton onClick={() => back('/settings')} />} title="둘 다 쉬는 날" />
      <div className="group-wrap">
        {data && (
          <>
            <p className="group-label">일정을 보고 이렇게 파악했어요</p>
            <div className="group">
              {[mine, theirs].map((seat) => (
                <div key={seat} className="row">
                  <span className="k two-line">
                    {names[seat]}
                    <span className="sub">{describe(data.patterns[seat])}</span>
                  </span>
                </div>
              ))}
              {!!data.profile?.likes.length && (
                <div className="row">
                  <span className="k two-line">
                    둘이 자주 한 것
                    <span className="sub">{data.profile.likes.slice(0, 4).map((x) => `${x.what} ${x.count}번`).join(', ')}</span>
                  </span>
                </div>
              )}
              <button type="button" className="row blue" onClick={() => setFixing(true)}>
                내 쉬는 날 고치기
              </button>
            </div>
            {data.profile?.summary && <p className="group-foot">{data.profile.summary}</p>}
            {data.missing.length > 0 && <p className="group-foot">아직 일정이 적어서 {data.missing.map((x) => `${names[x]}님`).join('·')}이 쉬는 날을 모르겠어요. ‘휴무’·‘연차’ 같은 일정이 쌓이면 알아서 파악해요.</p>}
            {!!data.profile?.ideas.length && (
              <>
                <p className="group-label">둘에게 맞춘 제안</p>
                <div className="group">
                  {data.profile.ideas.map((idea) => (
                    <div key={idea} className="row">
                      <span className="k">{idea}</span>
                      {next && (
                        <button type="button" className="tint-btn" onClick={() => newOn(next.date, idea)}>
                          {noWeek(next.date)} 잡기
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        <p className="group-label">물어보기</p>
        <div className="group">
          <label className="row">
            <input value={q} maxLength={300} placeholder={QUICK[0]} aria-label="쉬는 날 물어보기" enterKeyHint="send" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && void ask(q || QUICK[0])} />
            <TintButton bold disabled={asking} onClick={() => void ask(q || QUICK[0])}>
              {asking ? '찾는 중…' : '묻기'}
            </TintButton>
          </label>
        </div>
        <div className="chips free-quick">
          {QUICK.map((x) => (
            <button key={x} type="button" className="chip" disabled={asking} onClick={() => void ask(x)}>
              {x}
            </button>
          ))}
        </div>
        {answer && (
          <div className="group">
            <div className="row-block">{answer.answer}</div>
            {answer.picks.map((x) => (
              <div key={x.date + x.idea} className="row">
                <span className="k two-line">
                  {formatDay(x.date)}
                  <span className="sub">{x.idea}</span>
                </span>
                <button type="button" className="tint-btn" onClick={() => newOn(x.date, x.idea)}>
                  일정 만들기
                </button>
              </div>
            ))}
          </div>
        )}

        {error ? (
          <div className="empty">
            {error}
            <br />
            <TintButton onClick={() => void load()}>다시 해 보기</TintButton>
          </div>
        ) : !data ? (
          <p className="empty">불러오는 중…</p>
        ) : data.missing.length ? (
          <p className="empty">두 사람이 쉬는 날을 알게 되면 여기에 보여 드려요.</p>
        ) : !data.days.length ? (
          <p className="empty">다음 달까지 둘 다 쉬는 날이 없어요.</p>
        ) : (
          months.map((m) => (
            <div key={m}>
              <p className="group-label">{Number(m.slice(5))}월</p>
              <div className="group">
                {data.days
                  .filter((d) => d.date.startsWith(m))
                  .map((d) => (
                    <div key={d.date} className="row">
                      <button
                        type="button"
                        className="k two-line free-day"
                        onClick={() => {
                          openDaySheet();
                          go(`/?d=${d.date}`);
                        }}
                      >
                        <b className={weekday(d.date) === 0 ? 'sun' : ''}>{formatDay(d.date)}</b>
                        <span className="sub">{[why(d), note(d)].filter(Boolean).join(' · ')}</span>
                      </button>
                      {d.free !== 'planned' && (
                        <button type="button" className="tint-btn" onClick={() => newOn(d.date)}>
                          약속 잡기
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          ))
        )}
      </div>
      {fixing && (
        <OffPatternSheet
          now={data?.patterns[mine] ?? null}
          onClose={() => setFixing(false)}
          onSaved={() => {
            setFixing(false);
            void load();
          }}
        />
      )}
    </div>
  );
}

const clamp = (v: string) => Math.min(28, Math.max(1, Number(v) || 1));

/** 짐작이 틀렸을 때만 고치는 내 쉬는 날 */
function OffPatternSheet({ now, onClose, onSaved }: { now: OffPattern | null; onClose: () => void; onSaved: () => void }) {
  const { me, repo, reload, showToast } = useStore();
  const today = useToday();
  const prefs = (me?.prefs ?? {}) as { dateRegion?: string | null; weeklyNudge?: boolean };
  const [shift, setShift] = useState(!!now?.cycle);
  const [days, setDays] = useState<number[]>(now?.weekdays ?? []);
  const [cycle, setCycle] = useState(now?.cycle ?? { start: today, work: 4, off: 2 });
  const [holidays, setHolidays] = useState(now?.holidays ?? true);
  const [weekly, setWeekly] = useState(prefs.weeklyNudge ?? true);
  const [region, setRegion] = useState(prefs.dateRegion ?? '');
  const [busy, setBusy] = useState(false);
  const send = async (pattern: unknown) => {
    setBusy(true);
    try {
      await repo.ai('setOffPattern', { pattern, region: region.trim() || null, weekly });
      await reload('members');
      showToast(pattern ? '쉬는 날을 고쳤어요.' : '다시 일정을 보고 알아서 파악할게요.');
      onSaved();
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };
  const ready = !busy && (shift || days.length > 0 || holidays);
  return (
    <Sheet
      title="쉬는 날 고치기"
      onClose={onClose}
      left={<TintButton onClick={onClose}>취소</TintButton>}
      right={
        <TintButton bold disabled={!ready} onClick={() => void send({ weekdays: shift ? [] : [...days].sort(), cycle: shift ? cycle : null, holidays, extraOff: [], extraWork: [] })}>
          저장
        </TintButton>
      }
    >
      <div className="group-wrap">
        <p className="group-foot">보통은 일정을 보고 알아서 파악해요. 짐작이 틀렸을 때만 고쳐 주세요.</p>
        <div className="group">
          <div className="row-block">
            <Segmented
              label="쉬는 방식"
              value={shift ? 'shift' : 'week'}
              onChange={(v) => setShift(v === 'shift')}
              options={[
                { value: 'week', label: '요일마다' },
                { value: 'shift', label: '교대 근무' },
              ]}
            />
          </div>
          {shift ? (
            <>
              <label className="row">
                <span className="k">일하는 날</span>
                <input className="num-in" type="number" min={1} max={28} value={cycle.work} onChange={(e) => setCycle({ ...cycle, work: clamp(e.target.value) })} />일
              </label>
              <label className="row">
                <span className="k">쉬는 날</span>
                <input className="num-in" type="number" min={1} max={28} value={cycle.off} onChange={(e) => setCycle({ ...cycle, off: clamp(e.target.value) })} />일
              </label>
              <label className="row">
                <span className="k">첫 출근일</span>
                <span className="pill">
                  <input type="date" value={cycle.start} onChange={(e) => e.target.value && setCycle({ ...cycle, start: e.target.value })} />
                </span>
              </label>
            </>
          ) : (
            <div className="row-block week-picks" role="group" aria-label="쉬는 요일">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <button key={d} type="button" className={`${days.includes(d) ? 'on' : ''} ${d === 0 ? 'sun' : ''}`} aria-pressed={days.includes(d)} onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>
                  {WEEKDAYS[d]}
                </button>
              ))}
            </div>
          )}
          <label className="row">
            <span className="k">공휴일에도 쉬어요</span>
            <Switch label="공휴일에도 쉬어요" checked={holidays} onChange={setHolidays} />
          </label>
          <label className="row">
            <span className="k two-line">
              다음 주 쉬는 날 알림
              <span className="sub">목요일 저녁에 알려 줘요</span>
            </span>
            <Switch label="다음 주 쉬는 날 알림" checked={weekly} onChange={setWeekly} />
          </label>
          <label className="row">
            <input value={region} maxLength={40} placeholder="함께 갈 동네 (선택) 예: 서울 마포" aria-label="함께 갈 동네" onChange={(e) => setRegion(e.target.value)} />
          </label>
        </div>
        {now?.source === 'set' && (
          <div className="group">
            <button type="button" className="row blue" disabled={busy} onClick={() => void send(null)}>
              고친 값 지우고 다시 알아서 파악하기
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
