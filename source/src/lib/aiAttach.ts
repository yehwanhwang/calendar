// 대화 탭에서 AI 에게 보내는 것(사진·동영상·PDF). 서버(server/features/ai-chat.js)와 화면이 같이 쓰고, 앱 domain/AiAttach.kt 와 같게 둔다.
// AI 는 동영상을 볼 수 없어서 고르게 뽑은 장면 몇 장만 올린다(소리는 읽지 못한다). 동영상 파일 자체는 올리지 않는다.
import type { DiaryPhoto } from './types';
import type { PdfFile } from './pdfFile';
import { videoTime } from './videoFile';

/** 한 번에 보내는 사진 수 */
export const AI_PHOTOS = 10;
/** 한 번에 보내는 PDF 수와 모두 합친 크기(AI 에게 한 번에 보낼 수 있는 만큼) */
export const AI_PDFS = 3;
export const AI_PDF_BYTES = 10 * 1024 * 1024;
/** 동영상 하나에서 뽑는 장면 수 */
export const AI_SCENES = 6;

/** 동영상에서 뽑은 장면들(시간 순)과 길이 */
export interface AiClip {
  ms: number;
  photos: DiaryPhoto[];
}
export interface AiAttached {
  photos?: DiaryPhoto[];
  clip?: AiClip;
  files?: PdfFile[];
}

/** 장면을 뽑을 때(밀리초): 길이를 똑같이 나눈 칸의 한가운데. 아주 짧으면 덜 뽑는다 */
export function sceneTimes(ms: number, n = AI_SCENES): number[] {
  const count = Math.max(1, Math.min(n, Math.floor(ms / 500)));
  return Array.from({ length: count }, (_, i) => Math.round((ms * (i + 0.5)) / count));
}

/** '사진 2장 · 동영상 0:42 · PDF: 예약확인서.pdf'. 지난 대화로 AI 가 읽고, 첨부를 모르는 옛 앱에 글 대신 보인다 */
export function attachText(a: AiAttached): string {
  return [
    ...(a.photos?.length ? [`사진 ${a.photos.length}장`] : []),
    ...(a.clip ? [`동영상 ${videoTime(a.clip.ms)}`] : []),
    ...(a.files ?? []).map((f) => `PDF: ${f.name}`),
  ].join(' · ');
}

/** 붙어 있는 저장소 파일 id 전부 */
export function attachIds(a: AiAttached): string[] {
  return [...(a.photos ?? []), ...(a.clip?.photos ?? [])].flatMap((p) => [p.f, p.t]).concat((a.files ?? []).map((f) => f.id));
}
