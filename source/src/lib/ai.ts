// AI 도우미 공통(화면). 서버 규칙은 server/ai.js, 문구는 서버의 AI_CONSENT_TEXT 와 같게 둔다.
import { FULL_EDGE } from './photos';

export const AI_CONSENT_TEXT =
  'AI 도우미를 켜면, 요청한 내용(붙여 넣은 문자·캡처 사진)과 일정 요약·메모·일정 대화가 답을 만들기 위해 Anthropic의 Claude로 보내지고, 날씨·길 상황은 웹에서 찾아봐요. 보낸 내용은 답을 만드는 데만 쓰이고 학습에 쓰이지 않아요. 설정에서 언제든 끌 수 있어요.';

export const AI_ERRORS: Record<string, string> = {
  ai_not_configured: 'AI 도우미를 아직 쓸 수 없어요. 잠시 뒤에 다시 해 주세요.',
  ai_consent_required: 'AI 도우미를 먼저 켜 주세요.',
  ai_limit: '오늘 AI 도우미를 많이 써서 내일 다시 쓸 수 있어요.',
  ai_busy: 'AI 도우미가 바빠요. 잠시 뒤에 다시 해 주세요.',
  ai_refused: '이 내용은 AI 도우미가 읽지 못했어요.',
  ai_failed: 'AI 도우미가 답을 만들지 못했어요. 다시 해 주세요.',
  'bad_input:images': '사진은 4장까지, 한 장에 5MB 까지 보낼 수 있어요.',
  'bad_input:text': '글이 너무 길어요. 필요한 부분만 붙여 넣어 주세요.',
  'bad_input:empty': '문자를 붙여 넣거나 캡처 사진을 골라 주세요.',
};

/** parseEventDraft 가 돌려주는 일정 초안 */
export interface EventDraft {
  title: string;
  startDate: string;
  endDate: string;
  startTime: string | null;
  endTime: string | null;
  location: string;
  categoryId: string | null;
  memo: string;
  checklist: string[];
}
export interface EventDraftResult {
  events: EventDraft[];
  note: string;
}

/** Claude 로 보낼 사진: 긴 변 2000px 까지 줄인 JPEG(base64). 캡처 글씨가 읽힐 만큼 크게 둔다 */
export const AI_IMAGE_EDGE = Math.min(2000, FULL_EDGE);
export async function aiImage(file: Blob): Promise<{ mediaType: 'image/jpeg'; data: string }> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions).catch(async () => {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  });
  const w = 'naturalWidth' in bmp ? bmp.naturalWidth : bmp.width;
  const h = 'naturalHeight' in bmp ? bmp.naturalHeight : bmp.height;
  const scale = Math.min(1, AI_IMAGE_EDGE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.85);
  return { mediaType: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) };
}
