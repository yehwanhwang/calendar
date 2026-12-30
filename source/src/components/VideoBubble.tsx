import { useEffect, useRef, useState } from 'react';
import { useBackClose } from '../lib/backstack';
import { todayLocal } from '../lib/dates';
import { pdfSize } from '../lib/pdfFile';
import type { Repo } from '../lib/repo';
import type { CalEvent, Comment } from '../lib/types';
import { VIDEO_MAX, videoFileName, videoTime, videoType, type VideoFile } from '../lib/videoFile';
import { videoPoster } from '../lib/videoPoster';
import { useStore } from '../store';
import { Icon } from './ui';

/** 한 번에 고르는 동영상 수(하나마다 말 하나) */
const PER_PICK = 5;

/** 첫 장면 위의 재생 표시와 길이 */
export function PlayMark({ ms }: { ms: number }) {
  return (
    <span className="play-mark">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M8 5v14l11-7z" />
      </svg>
      {ms > 0 && <small>{videoTime(ms)}</small>}
    </span>
  );
}

interface Job {
  key: string;
  preview: string;
  ratio: number;
  /** 0~1 */
  done: number;
}

/** 올리는 중: 흐린 첫 장면 + 막대 */
export function VideoSending({ job }: { job: Job }) {
  const pct = Math.floor(job.done * 100);
  return (
    <li className="mine">
      <div className="bubble-photos one video-up">
        <button type="button" disabled style={{ aspectRatio: String(Math.min(1.6, Math.max(0.6, job.ratio))) }}>
          {job.preview && <img src={job.preview} alt="" />}
          <i>
            <b style={{ width: `${pct}%` }} />
          </i>
        </button>
      </div>
      <span className="stamp">{pct ? `올리는 중 ${pct}%` : '올리는 중'}</span>
    </li>
  );
}

/** 고르기 → 첫 장면 뽑기 → 나눠 올리기 → 하나마다 말 하나로 */
export function useVideos(event: CalEvent | undefined, onSent: (c: Comment) => void) {
  const { repo, addComment, showToast } = useStore();
  const [sending, setSending] = useState<Job[]>([]);
  const seq = useRef(0);

  const send = async (picked: File[]) => {
    if (!event || !picked.length) return;
    if (picked.length > PER_PICK) showToast(`동영상은 한 번에 ${PER_PICK}개까지 보내요.`);
    const jobs: Array<{ key: string; file: File }> = [];
    for (const file of picked.slice(0, PER_PICK)) {
      const head = await file
        .slice(0, 16)
        .arrayBuffer()
        .then((b) => new Uint8Array(b))
        .catch(() => new Uint8Array(0));
      if (file.size > VIDEO_MAX) showToast(`동영상은 ${pdfSize(VIDEO_MAX)}까지 올릴 수 있어요. 앱에서 올리면 용량을 줄여 줘요.`);
      else if (!videoType(head)) showToast('이 동영상은 올릴 수 없는 형식이에요.');
      else jobs.push({ key: `video${seq.current++}`, file });
    }
    setSending((l) => [...l, ...jobs.map((j) => ({ key: j.key, preview: '', ratio: 1, done: 0 }))]);
    // 용량이 커서 하나씩 차례로(조각은 나란히 올라간다)
    for (const { key, file } of jobs) {
      const patch = (p: Partial<Job>) => setSending((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
      const made: string[] = [];
      let preview = '';
      try {
        const poster = await videoPoster(file).catch(() => null);
        if (!poster) throw new Error('이 브라우저가 열 수 없는 동영상이에요. 앱에서 올려 주세요.');
        preview = poster.preview;
        patch({ preview, ratio: poster.w / poster.h });
        const photo = await repo.uploadPhoto(poster.full, poster.thumb, todayLocal());
        made.push(photo.f, photo.t);
        const up = await repo.uploadVideo(file, (done) => patch({ done }));
        made.push(up.id);
        onSent(await addComment(event, '', [{ ...photo, w: poster.w, h: poster.h }], undefined, { ...up, ms: poster.ms }));
      } catch (e) {
        void repo.dropPhotos(made);
        showToast((e as Error).message || '동영상을 올리지 못했어요. 다시 해 주세요.');
      } finally {
        setSending((l) => l.filter((x) => x.key !== key));
        if (preview) URL.revokeObjectURL(preview);
      }
    }
  };

  return { sending, send };
}

/** 이 기기에 내려받고, 보여 줄 안내 문구를 돌려준다 */
export async function saveVideo(repo: Repo, video: VideoFile): Promise<string> {
  const name = videoFileName(new Date(), video.type);
  try {
    const a = document.createElement('a');
    a.href = await repo.videoUrl(video.id, name);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    return '동영상을 내려받고 있어요.';
  } catch {
    return '동영상을 저장하지 못했어요. 다시 해 주세요.';
  }
}

/** 검은 바탕에서 재생. 다 받기를 기다리지 않고 바로 나오고, 원하는 곳으로 건너뛸 수 있다 */
export function VideoViewer({ video, onClose }: { video: VideoFile; onClose: () => void }) {
  const { repo, showToast } = useStore();
  useBackClose(true, onClose);
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    repo
      .videoUrl(video.id)
      .then((u) => alive && setSrc(u))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [repo, video.id]);
  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label="동영상 보기">
      <div className="viewer-top">
        <span />
        <span className="viewer-acts">
          <button type="button" onClick={() => void saveVideo(repo, video).then(showToast)} aria-label="동영상 저장">
            <Icon name="download" size={25} />
          </button>
          <button type="button" onClick={onClose} aria-label="닫기">
            <Icon name="close" size={26} />
          </button>
        </span>
      </div>
      <div className="viewer-video">
        {error ? (
          <p>{error}</p>
        ) : (
          src && <video src={src} controls autoPlay playsInline controlsList="nodownload" onError={() => setError('이 동영상을 재생하지 못했어요. 내려받아서 열어 주세요.')} />
        )}
      </div>
    </div>
  );
}
