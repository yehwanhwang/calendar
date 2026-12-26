// 일정 대화에 올리는 동영상. 서버(server/couple.js·video-upload.js)와 화면이 같이 쓰고, 앱 domain/VideoFile.kt 와 같게 둔다.
// 동영상 말은 첫 장면 사진 한 장(photos[0])과 video 를 같이 가진다. 동영상을 모르는 옛 앱에는 그 사진만 보인다.

/** 한 개 최대 크기 */
export const VIDEO_MAX = 300 * 1024 * 1024;
/** 나눠 올리는 한 조각(마지막 것만 작다). R2 는 조각이 5MB 이상이고 크기가 모두 같아야 한다 */
export const VIDEO_PART = 8 * 1024 * 1024;
/** 저장소 전체(사진·PDF·동영상)가 이만큼 차면 동영상을 받지 않는다. 무료 10GB 를 넘겨 요금이 나오지 않게 */
export const VIDEO_STORE_MAX = 9_000_000_000;

export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;
export type VideoType = (typeof VIDEO_TYPES)[number];

export interface VideoFile {
  /** 저장소 파일 id */
  id: string;
  type: VideoType;
  /** 바이트 */
  size: number;
  /** 길이(밀리초) */
  ms: number;
}

/** 파일 앞부분으로 종류를 알아낸다. 동영상이 아니면 null */
export function videoType(head: Uint8Array): VideoType | null {
  if (head.length < 12) return null;
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'video/webm';
  const s = String.fromCharCode(...head.subarray(4, 12));
  if (!s.startsWith('ftyp')) return null;
  const brand = s.slice(4);
  // 같은 상자를 쓰는 사진(HEIC·AVIF)은 동영상이 아니다
  if (/^(hei|hev|mif|msf|avi)/.test(brand)) return null;
  return brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
}

/** 0:42, 1:05:09 */
export function videoTime(ms: number): string {
  const s = Math.max(ms > 0 ? 1 : 0, Math.round(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** 알림·기록·AI 가 읽는 글 */
export const videoText = (v: Pick<VideoFile, 'ms'>) => `동영상 ${videoTime(v.ms)}`;

/** n 번째(1부터) 조각의 바이트 범위 */
export function videoPart(size: number, n: number): [start: number, end: number] {
  return [(n - 1) * VIDEO_PART, Math.min(size, n * VIDEO_PART)];
}
export const videoParts = (size: number) => Math.max(1, Math.ceil(size / VIDEO_PART));

/** calendar-20261226-185312.mp4 */
export function videoFileName(at: Date, type: VideoType): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const ext = type === 'video/webm' ? 'webm' : type === 'video/quicktime' ? 'mov' : 'mp4';
  return `calendar-${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.${ext}`;
}
