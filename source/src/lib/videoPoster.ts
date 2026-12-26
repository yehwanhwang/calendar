// 고른 동영상의 첫 장면·길이·크기를 브라우저로 읽는다. 읽지 못하면 이 브라우저가 열 수 없는 동영상이다.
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

export async function videoPoster(file: File): Promise<VideoPoster> {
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
    // 녹화가 막 시작된 첫 장면은 까맣게 나올 때가 있어 조금 뒤를 쓴다
    if (v.duration > 0.6) {
      const sought = once(v, 'seeked', 10_000);
      v.currentTime = 0.3;
      await sought;
    }
    if (!v.videoWidth) throw new Error('video'); // 소리만 읽히는 동영상
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.92));
    if (!blob) throw new Error('video');
    const photo = await preparePhoto(new File([blob], 'poster.jpg', { type: 'image/jpeg' }));
    return { ...photo, ms: Number.isFinite(v.duration) ? Math.round(v.duration * 1000) : 0 };
  } finally {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  }
}
