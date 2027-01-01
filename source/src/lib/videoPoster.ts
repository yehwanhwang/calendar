// 고른 동영상의 첫 장면·길이·크기를 브라우저로 읽는다. 읽지 못하면 이 브라우저가 열 수 없는 동영상이다.
import { sceneTimes } from './aiAttach';
import { preparePhoto, type PreparedPhoto } from './photos';

export interface VideoPoster extends PreparedPhoto {
  ms: number;
}

const once = (v: HTMLVideoElement, event: string, ms: number) =>
  new Promise<void>((ok, no) => {
    const timer = window.setTimeout(() => no(new Error(event)), ms);
    v.addEventListener(event, () => (window.clearTimeout(timer), ok()), { once: true });
    v.addEventListener('error', () => (window.clearTimeout(timer), no(new Error('video'))), { once: true });
  });

/** 동영상을 열어 run 에 준다. at(초)은 그 장면을 사진으로 뽑는다(0 이면 지금 장면) */
async function withVideo<T>(file: File, run: (ms: number, at: (sec: number, chat?: boolean) => Promise<PreparedPhoto>) => Promise<T>): Promise<T> {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  try {
    const loaded = once(v, 'loadeddata', 20_000);
    v.src = url;
    v.load(); // 아이폰은 이것이 없으면 읽지 않는다
    await loaded;
    if (!v.videoWidth) throw new Error('video'); // 소리만 읽히는 동영상
    const at = async (sec: number, chat = false) => {
      if (sec > 0) {
        const sought = once(v, 'seeked', 10_000);
        v.currentTime = sec;
        await sought;
      }
      const canvas = document.createElement('canvas');
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      canvas.getContext('2d')!.drawImage(v, 0, 0);
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.92));
      if (!blob) throw new Error('video');
      return preparePhoto(new File([blob], 'poster.jpg', { type: 'image/jpeg' }), { chat });
    };
    return await run(Number.isFinite(v.duration) ? Math.round(v.duration * 1000) : 0, at);
  } finally {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  }
}

export const videoPoster = (file: File): Promise<VideoPoster> =>
  // 녹화가 막 시작된 첫 장면은 까맣게 나올 때가 있어 조금 뒤를 쓴다
  withVideo(file, async (ms, at) => ({ ...(await at(ms > 600 ? 0.3 : 0)), ms }));

/** AI 에게 보일 장면 몇 장(시간 순). 화면 녹화의 글씨가 읽히게 캡처처럼 줄인다 */
export const videoScenes = (file: File): Promise<{ ms: number; scenes: PreparedPhoto[] }> =>
  withVideo(file, async (ms, at) => {
    const scenes: PreparedPhoto[] = [];
    for (const t of sceneTimes(ms)) scenes.push(await at(ms ? t / 1000 : 0, true));
    return { ms, scenes };
  });
