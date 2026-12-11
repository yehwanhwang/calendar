// 캡처·문자로 일정 채우기: 문자를 붙여 넣거나 캡처 사진을 골라 AI 로 읽고, 고른 초안을 일정 편집 화면에 채운다(저장은 사람이).
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { AI_CONSENT_TEXT, aiImage, type EventDraft, type EventDraftResult } from '../lib/ai';
import { formatDay } from '../lib/dates';
import { Sheet, TintButton } from './ui';

const MAX_IMAGES = 4;

function when(d: EventDraft) {
  const day = d.endDate !== d.startDate ? `${formatDay(d.startDate)} ~ ${formatDay(d.endDate)}` : formatDay(d.startDate);
  return d.startTime ? `${day} ${d.startTime}${d.endTime ? `~${d.endTime}` : ''}` : `${day} 하루 종일`;
}

export function CaptureSheet({ onPick, onClose, initialText = '' }: { onPick: (d: EventDraft, note: string) => void; onClose: () => void; initialText?: string }) {
  const { repo } = useStore();
  const [text, setText] = useState(initialText);
  const [files, setFiles] = useState<{ file: Blob; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needConsent, setNeedConsent] = useState(false);
  const [result, setResult] = useState<EventDraftResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => files.forEach((f) => URL.revokeObjectURL(f.url)), [files]);

  const addFiles = (list: FileList | File[] | null) => {
    const imgs = Array.from(list ?? []).filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return;
    setError('');
    setResult(null);
    setFiles((old) => [...old, ...imgs.map((f) => ({ file: f, url: URL.createObjectURL(f) }))].slice(0, MAX_IMAGES));
  };

  const read = async (consentFirst = false) => {
    if (busy) return;
    if (!text.trim() && !files.length) {
      setError('문자를 붙여 넣거나 캡처 사진을 골라 주세요.');
      return;
    }
    setBusy(true);
    setError('');
    setResult(null);
    try {
      if (consentFirst) {
        await repo.ai('setAiConsent', { on: true });
        setNeedConsent(false);
      }
      const images = await Promise.all(files.map((f) => aiImage(f.file)));
      const r = await repo.ai<EventDraftResult>('parseEventDraft', { text: text.trim(), images });
      if (r.events.length === 1) {
        onPick(r.events[0], r.note);
        return;
      }
      setResult(r);
      if (!r.events.length) setError(r.note || '일정으로 바꿀 내용을 찾지 못했어요.');
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'ai_consent_required') setNeedConsent(true);
      else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="캡처·문자로 채우기" onClose={onClose} right={<TintButton bold disabled={busy} onClick={() => void read()}>{busy ? '읽는 중' : '읽기'}</TintButton>}>
      <div className="cap-body">
        <textarea
          className="cap-text"
          placeholder={'예약 문자나 카톡 내용을 붙여 넣어요.\n예) 12월 20일(토) 오후 7시 강남 OO식당 2명 예약 확정'}
          aria-label="붙여 넣을 문자"
          value={text}
          rows={5}
          onChange={(e) => {
            setText(e.target.value);
            setResult(null);
          }}
          onPaste={(e) => {
            const imgs = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
            if (imgs.length) {
              e.preventDefault();
              addFiles(imgs);
            }
          }}
        />
        <div className="cap-photos">
          {files.map((f, i) => (
            <button key={f.url} className="cap-thumb" aria-label={`사진 ${i + 1} 빼기`} onClick={() => setFiles((old) => old.filter((x) => x !== f))}>
              <img src={f.url} alt="" />
              <span aria-hidden>×</span>
            </button>
          ))}
          {files.length < MAX_IMAGES && (
            <button className="cap-add" onClick={() => fileRef.current?.click()}>
              캡처 사진 고르기
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
        <p className="cap-hint">청첩장, 항공권, 예약 화면 캡처도 돼요. 읽은 내용은 바로 저장하지 않고 일정 화면에 채워 드려요.</p>

        {needConsent && (
          <div className="cap-consent">
            <p>{AI_CONSENT_TEXT}</p>
            <button className="cap-primary" disabled={busy} onClick={() => void read(true)}>
              AI 도우미 켜고 읽기
            </button>
          </div>
        )}
        {error && <p className="cap-error">{error}</p>}
        {busy && <p className="cap-hint">AI 가 읽고 있어요. 몇 초 걸려요.</p>}

        {result && result.events.length > 1 && (
          <div className="cap-list">
            <p className="cap-hint">일정 {result.events.length}개를 찾았어요. 먼저 넣을 것을 골라요.</p>
            {result.events.map((d, i) => (
              <button key={i} className="cap-row" onClick={() => onPick(d, result.note)}>
                <b>{d.title}</b>
                <span>{when(d)}</span>
                {d.location && <span>{d.location}</span>}
              </button>
            ))}
            {result.note && <p className="cap-hint">{result.note}</p>}
          </div>
        )}
      </div>
    </Sheet>
  );
}
