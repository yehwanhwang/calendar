// 자동 입력: 문자를 붙여 넣거나 캡처 사진을 넣으면 AI 가 읽어 일정 초안을 만든다. 고른 초안은 일정 편집 화면에 채운다(저장은 사람이).
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { AI_CONSENT_TEXT, aiImage, type EventDraft, type EventDraftResult } from '../lib/ai';
import { formatDay } from '../lib/dates';
import { Icon, Sheet } from './ui';

const MAX_IMAGES = 4;

function when(d: EventDraft) {
  const day = d.endDate !== d.startDate ? `${formatDay(d.startDate)} ~ ${formatDay(d.endDate)}` : formatDay(d.startDate);
  return d.startTime ? `${day} ${d.startTime}${d.endTime ? `~${d.endTime}` : ''}` : `${day} 하루 종일`;
}

export function CaptureSheet({ onPick, onAddAll, onClose, initialText = '' }: { onPick: (d: EventDraft, note: string) => void; onAddAll: (list: EventDraft[]) => Promise<void>; onClose: () => void; initialText?: string }) {
  const { repo } = useStore();
  const [text, setText] = useState(initialText);
  const [files, setFiles] = useState<{ file: Blob; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needConsent, setNeedConsent] = useState(false);
  const [result, setResult] = useState<EventDraftResult | null>(null);
  /** 여러 개를 찾았을 때 빼기로 한 것 */
  const [off, setOff] = useState<Set<number>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => files.forEach((f) => URL.revokeObjectURL(f.url)), [files]);

  const addFiles = (list: FileList | File[] | null) => {
    const imgs = Array.from(list ?? []).filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return;
    setError('');
    setResult(null);
    setFiles((old) => [...old, ...imgs.map((f) => ({ file: f, url: URL.createObjectURL(f) }))].slice(0, MAX_IMAGES));
  };

  /** 붙여넣기 버튼: 클립보드를 읽을 수 있으면 바로 넣고, 막혀 있으면 글 칸에 커서만 둔다(길게 눌러 붙여넣기) */
  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t.trim()) {
        setText((old) => (old ? `${old}\n${t}` : t).slice(0, 8000));
        setResult(null);
        setError('');
        return;
      }
    } catch {
      /* 아래로 */
    }
    textRef.current?.focus();
  };

  const empty = !text.trim() && !files.length;
  const read = async () => {
    if (busy || empty) return;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      if (needConsent) {
        await repo.ai('setAiConsent', { on: true });
        setNeedConsent(false);
      }
      const images = await Promise.all(files.map((f) => aiImage(f.file)));
      const r = await repo.ai<EventDraftResult>('parseEventDraft', { text: text.trim(), images, place: true });
      if (r.events.length === 1) {
        onPick(r.events[0], r.note);
        return;
      }
      setResult(r);
      setOff(new Set());
      if (!r.events.length) setError(r.note || '일정으로 바꿀 내용을 찾지 못했어요.');
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'ai_consent_required') setNeedConsent(true);
      else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const many = result && result.events.length > 1 ? result : null;
  const chosen = many ? many.events.filter((_, i) => !off.has(i)) : [];
  const addChosen = async () => {
    if (!many) return;
    if (chosen.length === 1) return onPick(chosen[0], many.note);
    setBusy(true);
    try {
      await onAddAll(chosen);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Sheet title="자동 입력" onClose={onClose}>
      <div className="auto-body">
        <p className="auto-lead">예약 문자나 캡처를 넣으면 일정으로 바꿔 드려요.</p>

        {/* 글과 사진을 한 상자에 (메신저 입력 칸처럼) */}
        <div className="auto-box">
          <textarea
            ref={textRef}
            placeholder="문자, 카톡 내용 붙여넣기"
            aria-label="붙여 넣을 글"
            value={text}
            rows={4}
            onChange={(e) => {
              setText(e.target.value.slice(0, 8000));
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
          {files.length > 0 && (
            <div className="auto-thumbs">
              {files.map((f, i) => (
                <button key={f.url} type="button" className="auto-thumb" aria-label={`사진 ${i + 1} 빼기`} onClick={() => setFiles((old) => old.filter((x) => x !== f))}>
                  <img src={f.url} alt="" />
                  <span aria-hidden>
                    <Icon name="close" size={12} weight={2.4} />
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="auto-tools">
            <button type="button" disabled={busy || files.length >= MAX_IMAGES} onClick={() => fileRef.current?.click()}>
              <Icon name="photo" size={20} />
              사진
            </button>
            <button type="button" disabled={busy} onClick={() => void paste()}>
              <Icon name="clipboard" size={20} />
              붙여넣기
            </button>
          </div>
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

        {many && (
          <div className="auto-list">
            <p className="auto-hint">일정 {many.events.length}개를 찾았어요. 넣지 않을 것은 눌러서 빼 주세요.</p>
            {many.events.map((d, i) => (
              <button
                key={i}
                type="button"
                role="checkbox"
                aria-checked={!off.has(i)}
                className="auto-row pick"
                onClick={() =>
                  setOff((old) => {
                    const next = new Set(old);
                    if (!next.delete(i)) next.add(i);
                    return next;
                  })
                }
              >
                <span className={`circle-check ${off.has(i) ? '' : 'on'}`}>{!off.has(i) && <Icon name="check" size={13} weight={2.6} />}</span>
                <b>{d.title}</b>
                <span>{when(d)}</span>
                {d.location && <span>{d.location}</span>}
              </button>
            ))}
            {many.note && <p className="auto-hint">{many.note}</p>}
          </div>
        )}

        {needConsent && <p className="auto-consent">{AI_CONSENT_TEXT}</p>}
        {error && <p className="auto-error">{error}</p>}

        {many && (
          <button type="button" className="auto-go" disabled={busy || !chosen.length} onClick={() => void addChosen()}>
            {chosen.length === 1 ? '확인하고 저장하기' : `${chosen.length}개 모두 넣기`}
          </button>
        )}
        {!many && (
          <button type="button" className="auto-go" disabled={busy || empty} onClick={() => void read()}>
            {busy ? '읽고 있어요…' : needConsent ? '동의하고 일정으로 바꾸기' : '일정으로 바꾸기'}
          </button>
        )}
        <p className="auto-foot">{many && chosen.length > 1 ? '확인 화면 없이 바로 달력에 들어가요.' : '바로 저장되지 않아요. 채워진 내용을 확인하고 저장해요.'}</p>
      </div>
    </Sheet>
  );
}
