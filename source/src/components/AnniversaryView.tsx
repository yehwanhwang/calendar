// 기념일 한 회차: D-day 와 평소 하는 일에 맞춘 일정 제안(앱 ui/AnniversaryScreen.kt 와 같은 화면, 서버 anniversaryIdeas)
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { back, go, useStore } from '../store';
import { ddayLabel, upcomingAnniversaries } from '../lib/anniversary';
import { formatDay } from '../lib/dates';
import { useToday } from '../lib/useToday';
import { useAiCall } from './useAiCall';
import { BackButton, Nav, TintButton } from './ui';

interface Ideas {
  offDays: string[];
  basis: string[];
  ideas: { plans: Array<{ date: string; title: string; why: string; steps: string[] }>; message: string };
  refreshLeft: number;
}

export function AnniversaryView({ id, date }: { id: string; date: string | null }) {
  const { events, alone } = useStore();
  const today = useToday();
  const call = useAiCall();
  const item = useMemo(() => {
    const list = upcomingAnniversaries(events, today, 400).filter((a) => a.event.id === id);
    return list.find((a) => a.date === date) ?? list[0];
  }, [events, today, id, date]);
  const [ideas, setIdeas] = useState<Ideas | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = item ? `${item.event.id}|${item.date}` : '';
  const callRef = useRef(call);
  callRef.current = call;
  const load = useCallback(
    async (refresh: boolean) => {
      if (!key) return;
      const [eventId, d] = key.split('|');
      setBusy(true);
      setError('');
      try {
        const r = await callRef.current<Ideas>('anniversaryIdeas', { eventId, date: d, refresh });
        if (r) setIdeas(r);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [key],
  );
  useEffect(() => void load(false), [load]);

  if (!item)
    return (
      <div className="screen grouped">
        <Nav left={<BackButton onClick={() => back('/')} />} title="기념일" />
        <p className="empty">지나갔거나 지워진 기념일이에요.</p>
      </div>
    );
  return (
    <div className="screen grouped ann-view">
      <Nav left={<BackButton onClick={() => back('/')} />} title="기념일" right={<TintButton onClick={() => go(`/event/${item.event.id}?d=${item.date}`)}>일정 보기</TintButton>} />
      <div className="group-wrap">
        <div className="ann-top">
          <b className="dday">{ddayLabel(item.dday)}</b>
          <h1>{item.label}</h1>
          <p>{formatDay(item.date, item.date.slice(0, 4) !== today.slice(0, 4))}</p>
          {!!ideas?.basis.length && <small>자주 한 일: {ideas.basis.join(' · ')}</small>}
          {!!ideas?.offDays.length && (
            <small>
              {alone ? '쉬는 날' : '둘 다 쉬는 날'}: {ideas.offDays.map((d) => formatDay(d)).join(', ')}
            </small>
          )}
        </div>
        {!ideas ? (
          <div className="empty">
            {busy ? '일정을 보고 제안을 만드는 중이에요…' : error || 'AI 를 켜면 평소 하는 일에 맞춘 일정을 제안해요.'}
            {!busy && (
              <>
                <br />
                <TintButton onClick={() => void load(false)}>{error ? '다시 해 보기' : '일정 제안 받기'}</TintButton>
              </>
            )}
          </div>
        ) : (
          <>
            {ideas.ideas.message && <p className="group-foot">{ideas.ideas.message}</p>}
            <p className="group-label">이런 일정은 어때요?</p>
            {ideas.ideas.plans.map((p, i) => {
              const d = /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : item.date;
              const q = new URLSearchParams({ date: d, title: p.title || item.label, memo: p.steps.map((x, n) => `${n + 1}. ${x}`).join('\n') });
              return (
                <div key={i} className="group ann-plan">
                  <div className="row-block">
                    <small>{formatDay(d)}</small>
                    <b>{p.title}</b>
                    {p.why && <small>{p.why}</small>}
                    <ol>
                      {p.steps.map((x, n) => (
                        <li key={n}>{x}</li>
                      ))}
                    </ol>
                  </div>
                  <button type="button" className="row blue" onClick={() => go(`/new?${q}`)}>
                    이 일정으로 만들기
                  </button>
                </div>
              );
            })}
            {error && <p className="group-foot">{error}</p>}
            {ideas.refreshLeft > 0 && (
              <TintButton disabled={busy} onClick={() => void load(true)}>
                {busy ? '만드는 중…' : `다른 제안 (${ideas.refreshLeft})`}
              </TintButton>
            )}
          </>
        )}
      </div>
    </div>
  );
}
