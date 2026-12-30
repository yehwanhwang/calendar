import { useMemo, useState } from 'react';
import { useStore } from '../store';
import type { CalEvent } from '../lib/types';
import { copyEvent } from '../lib/copyEvent';
import { WEEKDAYS, addDays, addMonths, daysInMonth, formatDay, parts, weekday, ymd } from '../lib/dates';
import { useToday } from '../lib/useToday';
import { IconBtn, Sheet, TintButton } from './ui';

/** 일정 복사: 달력에서 여러 날을 골라 한 번에(앱과 같게). 내용을 바꿔 넣으려면 아래 '내용 바꿔서 복사' */
export function CopySheet({ event, date, onClose, onEdit }: { event: CalEvent; date: string; onClose: () => void; onEdit: () => void }) {
  const { saveEvent, showToast, events } = useStore();
  const today = useToday();
  const [ym, setYm] = useState(() => ({ y: parts(date).y, m: parts(date).m }));
  const [picks, setPicks] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const cells = useMemo(() => {
    const first = ymd(ym.y, ym.m, 1);
    return [...Array.from({ length: weekday(first) }, () => ''), ...Array.from({ length: daysInMonth(ym.y, ym.m) }, (_, i) => addDays(first, i))];
  }, [ym]);
  const copy = async () => {
    if (!picks.length || busy) return;
    setBusy(true);
    try {
      const src = events.find((e) => e.id === event.id) ?? event;
      for (const d of [...picks].sort()) await saveEvent(copyEvent(src, d), true);
      showToast(`${picks.length}일에 복사했어요.`);
      onClose();
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Sheet
      title="일정 복사"
      onClose={onClose}
      left={<TintButton onClick={onClose}>취소</TintButton>}
      right={
        <TintButton bold disabled={!picks.length || busy} onClick={() => void copy()}>
          {picks.length ? `${picks.length}일에 복사` : '복사'}
        </TintButton>
      }
    >
      <div className="copy-sheet">
        <p className="group-foot">‘{event.title}’ 을(를) 넣을 날을 모두 골라 주세요.</p>
        <div className="copy-head">
          <IconBtn icon="left" label="이전 달" onClick={() => setYm(addMonths(ym.y, ym.m, -1))} />
          <b>{ym.y === parts(today).y ? `${ym.m}월` : `${ym.y}년 ${ym.m}월`}</b>
          <IconBtn icon="right" label="다음 달" onClick={() => setYm(addMonths(ym.y, ym.m, 1))} />
        </div>
        <div className="copy-grid">
          {WEEKDAYS.map((w, i) => (
            <span key={w} className={`w ${i === 0 ? 'sun' : ''}`} aria-hidden="true">
              {w}
            </span>
          ))}
          {cells.map((d, i) =>
            d ? (
              <button
                key={d}
                type="button"
                className={`${picks.includes(d) ? 'on' : ''} ${i % 7 === 0 ? 'sun' : ''} ${d === date ? 'src' : ''}`}
                aria-pressed={picks.includes(d)}
                aria-label={formatDay(d)}
                onClick={() => setPicks((old) => (old.includes(d) ? old.filter((x) => x !== d) : [...old, d]))}
              >
                {parts(d).d}
              </button>
            ) : (
              <span key={`b${i}`} />
            ),
          )}
        </div>
        <button type="button" className="tint-btn wide" onClick={onEdit}>
          내용 바꿔서 복사
        </button>
      </div>
    </Sheet>
  );
}
