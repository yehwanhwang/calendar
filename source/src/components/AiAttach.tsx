// 대화 탭에서 AI 에게 사진·동영상·PDF 보내기. 일정 방 대화와 달리 바로 보내지 않고 입력 칸 위에 모아 두었다가 부탁하는 말과 함께 보낸다.
// 고르면 바로 올리기 시작하고, 빼거나 화면을 나가면 올린 것을 치운다. 동영상은 장면 몇 장만 뽑아 올린다(lib/aiAttach.ts).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { AI_PDFS, AI_PDF_BYTES, AI_PHOTOS, attachIds, attachText, type AiAttached } from '../lib/aiAttach';
import { looksPdf, pdfName, pdfSize, type PdfFile } from '../lib/pdfFile';
import { videoTime } from '../lib/videoFile';
import { videoScenes } from '../lib/videoPoster';
import { preparePhoto, type PreparedPhoto } from '../lib/photos';
import { failedText, lanes, UPLOAD_LANES } from '../lib/uploads';
import { todayLocal } from '../lib/dates';
import type { DiaryPhoto } from '../lib/types';
import { PhotoImg } from './DiaryView';
import { PdfCard } from './PdfCard';
import { Icon, Sheet } from './ui';

interface Draft {
  key: string;
  kind: 'photo' | 'video' | 'pdf';
  name: string;
  size: number;
  preview?: string;
  ms?: number;
  /** 다 올린 것. 아직이면 올리는 중 */
  done?: AiAttached;
}

/** 모아 둔 것을 한 말에 붙일 모양으로(고른 순서대로) */
function gather(list: Draft[]): AiAttached {
  const photos = list.flatMap((d) => d.done?.photos ?? []);
  const files = list.flatMap((d) => d.done?.files ?? []);
  const clip = list.find((d) => d.done?.clip)?.done?.clip;
  return { ...(photos.length ? { photos } : {}), ...(clip ? { clip } : {}), ...(files.length ? { files } : {}) };
}

export function useAiAttach() {
  const { repo, showToast } = useStore();
  const [list, setList] = useState<Draft[]>([]);
  const now = useRef<Draft[]>([]);
  const seq = useRef(0);
  const lane = useRef(lanes(UPLOAD_LANES));
  const put = useCallback((fn: (l: Draft[]) => Draft[]) => {
    now.current = fn(now.current);
    setList(now.current);
  }, []);

  // 보내지 않고 화면을 나가면 올린 것을 치운다. 올리는 중이던 것은 다 올라온 뒤 목록에 없으면 치운다(아래 run)
  useEffect(
    () => () => {
      void repo.dropPhotos(now.current.flatMap((d) => attachIds(d.done ?? {})));
      now.current.forEach((d) => d.preview && URL.revokeObjectURL(d.preview));
      now.current = [];
    },
    [repo],
  );

  const uploadPrepared = async (p: PreparedPhoto): Promise<DiaryPhoto> => {
    URL.revokeObjectURL(p.preview);
    return { ...(await repo.uploadPhoto(p.full, p.thumb, todayLocal())), w: p.w, h: p.h };
  };

  const run = async (d: Draft, job: () => Promise<AiAttached>, failed: (e: unknown) => string) => {
    put((l) => [...l, d]);
    try {
      const done = await job();
      if (now.current.some((x) => x.key === d.key)) put((l) => l.map((x) => (x.key === d.key ? { ...x, done } : x)));
      else void repo.dropPhotos(attachIds(done));
    } catch (e) {
      if (!now.current.some((x) => x.key === d.key)) return;
      remove(d.key);
      showToast(failed(e));
    }
  };

  const remove = (key: string) => {
    const d = now.current.find((x) => x.key === key);
    if (!d) return;
    put((l) => l.filter((x) => x.key !== key));
    if (d.preview) URL.revokeObjectURL(d.preview);
    if (d.done) void repo.dropPhotos(attachIds(d.done));
  };

  const addMedia = (files: File[]) => {
    const videos = files.filter((f) => f.type.startsWith('video/'));
    const photos = files.filter((f) => !videos.includes(f));
    const room = Math.max(0, AI_PHOTOS - now.current.filter((d) => d.kind === 'photo').length);
    if (photos.length > room) showToast(`사진은 한 번에 ${AI_PHOTOS}장까지 보내요.`);
    for (const f of photos.slice(0, room))
      void run({ key: `a${seq.current++}`, kind: 'photo', name: f.name, size: f.size, preview: URL.createObjectURL(f) }, () => lane.current(async () => ({ photos: [await uploadPrepared(await preparePhoto(f, { chat: true }))] })), (e) => failedText(1, e));
    if (!videos.length) return;
    if (videos.length > 1 || now.current.some((d) => d.kind === 'video')) showToast('동영상은 한 번에 하나만 보내요.');
    if (now.current.some((d) => d.kind === 'video')) return;
    const f = videos[0];
    const key = `a${seq.current++}`;
    void run(
      { key, kind: 'video', name: f.name, size: f.size },
      async () => {
        const { ms, scenes } = await videoScenes(f);
        const preview = URL.createObjectURL(scenes[0].thumb);
        if (now.current.some((x) => x.key === key)) put((l) => l.map((x) => (x.key === key ? { ...x, ms, preview } : x)));
        else URL.revokeObjectURL(preview);
        return { clip: { ms, photos: await Promise.all(scenes.map((s) => lane.current(() => uploadPrepared(s)))) } };
      },
      (e) => ((e as { code?: string }).code ? '동영상 장면을 올리지 못했어요. 다시 해 주세요.' : '이 동영상은 여기서 열 수 없어요.'),
    );
  };

  const addPdfs = async (files: File[]) => {
    for (const f of files) {
      const have = now.current.filter((d) => d.kind === 'pdf');
      const head = await f
        .slice(0, 1024)
        .arrayBuffer()
        .then((b) => new Uint8Array(b))
        .catch(() => new Uint8Array(0));
      if (have.length >= AI_PDFS) return showToast(`PDF 는 한 번에 ${AI_PDFS}개까지 보내요.`);
      if (!looksPdf(head)) showToast('PDF 파일만 올릴 수 있어요.');
      else if (have.reduce((n, d) => n + d.size, f.size) > AI_PDF_BYTES) showToast(`AI 에게는 PDF 를 모두 합쳐 ${pdfSize(AI_PDF_BYTES)}까지 보낼 수 있어요.`);
      else void run({ key: `a${seq.current++}`, kind: 'pdf', name: pdfName(f.name), size: f.size }, async () => ({ files: [await repo.uploadPdf(f)] }), () => 'PDF 를 올리지 못했어요. 다시 해 주세요.');
    }
  };

  /** 보낼 것을 꺼내고 비운다(올린 파일은 그대로 둔다) */
  const take = (): AiAttached => {
    const out = gather(now.current);
    now.current.forEach((d) => d.preview && URL.revokeObjectURL(d.preview));
    put(() => []);
    return out;
  };

  return { list, busy: list.some((d) => !d.done), addMedia, addPdfs, remove, take };
}

/** 입력 칸 위에 모아 둔 것. 누르면 뺀다 */
export function AttachTray({ list, onRemove }: { list: Draft[]; onRemove: (key: string) => void }) {
  if (!list.length) return null;
  return (
    <div className="ask-tray">
      {list.map((d) => (
        <button key={d.key} type="button" className={`ask-item ${d.kind} ${d.done ? '' : 'busy'}`} onClick={() => onRemove(d.key)} aria-label={`${d.kind === 'pdf' ? d.name : d.kind === 'video' ? '동영상' : '사진'} 빼기`}>
          {d.kind === 'pdf' ? (
            <>
              <Icon name="file" size={20} />
              <span className="ask-name">
                <b>{d.name}</b>
                <small>{d.done ? pdfSize(d.size) : '올리는 중'}</small>
              </span>
            </>
          ) : (
            <>
              {d.preview && <img src={d.preview} alt="" />}
              {d.kind === 'video' && <span className="ask-clip">{d.ms ? videoTime(d.ms) : '동영상'}</span>}
              {!d.done && <span className="ask-busy">•••</span>}
            </>
          )}
          <span className="ask-x" aria-hidden="true">
            <Icon name="close" size={12} weight={2.4} />
          </span>
        </button>
      ))}
    </div>
  );
}

/** 입력 칸 왼쪽 + 와 고르는 창 */
export function AttachButton({ onMedia, onPdfs }: { onMedia: (f: File[]) => void; onPdfs: (f: File[]) => void }) {
  const { repo } = useStore();
  const [open, setOpen] = useState(false);
  const media = useRef<HTMLInputElement>(null);
  const pdf = useRef<HTMLInputElement>(null);
  const pick = (then: (f: File[]) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length) then(files);
  };
  const choose = (input: HTMLInputElement | null) => {
    setOpen(false);
    input?.click();
  };
  return (
    <>
      <button type="button" className="attach" onClick={() => (repo.warmUploads(), setOpen(true))} aria-label="사진·동영상·PDF 붙이기" aria-haspopup="dialog">
        <Icon name="plus" size={20} />
      </button>
      <input ref={media} type="file" accept="image/*,video/*" multiple hidden onChange={pick(onMedia)} />
      <input ref={pdf} type="file" accept="application/pdf,.pdf" multiple hidden onChange={pick(onPdfs)} />
      {open && (
        <Sheet title="AI 에게 보여 주기" onClose={() => setOpen(false)}>
          <div className="group-wrap">
            <div className="group">
              <button type="button" className="row" onClick={() => choose(media.current)}>
                <Icon name="photo" size={20} />
                <span className="k">사진·동영상</span>
              </button>
              <button type="button" className="row" onClick={() => choose(pdf.current)}>
                <Icon name="file" size={20} />
                <span className="k">PDF</span>
              </button>
            </div>
            <p className="group-foot">동영상은 장면만 읽어요. 소리는 듣지 못해요.</p>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** 보낸 말에 붙은 것(사진, 동영상 장면, PDF) */
export function AttachedView({ m, opening, onPhotos, onPdf }: { m: AiAttached; opening: string | null; onPhotos: (photos: DiaryPhoto[], start: number) => void; onPdf: (f: PdfFile) => void }) {
  if (!attachText(m)) return null;
  return (
    <>
      {m.photos && (
        <div className={`bubble-photos ${m.photos.length === 1 ? 'one' : ''}`}>
          {m.photos.map((p, k) => (
            <button type="button" key={p.f} style={m.photos!.length === 1 ? { aspectRatio: String(Math.min(1.6, Math.max(0.6, p.w / p.h))) } : undefined} onClick={() => onPhotos(m.photos!, k)} aria-label={`사진 ${k + 1} 크게 보기`}>
              <PhotoImg photo={p} alt="" />
            </button>
          ))}
        </div>
      )}
      {m.clip && (
        <div className="bubble-photos one">
          <button type="button" style={{ aspectRatio: String(Math.min(1.6, Math.max(0.6, m.clip.photos[0].w / m.clip.photos[0].h))) }} onClick={() => onPhotos(m.clip!.photos, 0)} aria-label="동영상 장면 크게 보기">
            <PhotoImg photo={m.clip.photos[0]} alt="" />
            <span className="ask-clip">
              동영상 {videoTime(m.clip.ms)} · 장면 {m.clip.photos.length}장
            </span>
          </button>
        </div>
      )}
      {m.files?.map((f) => <PdfCard key={f.id} file={f} state={opening === f.id ? '여는 중' : undefined} onOpen={() => onPdf(f)} />)}
    </>
  );
}
