// 사진 한 장을 원본(JPEG) 그대로 받는 길: POST /photo, Authorization: Bearer 로그인 토큰, 본문 = 사진 바이트 → { ok, data: { id } }
// 예전 길(uploadPhoto)은 두 벌을 base64 글자로 바꿔(용량 +33%) JSON 하나로 보내고 커플 저장소까지 거쳐 느렸다.
// 여기서는 세션만 확인하고 바로 저장한다. 클라우드플레어(worker.js)·개발 서버·테스트가 같은 규칙을 쓴다.
// 일정 대화의 PDF 도 이 길로 올린다(Content-Type: application/pdf). 무엇인지는 헤더가 아니라 파일 앞부분으로 확인한다.
// 받는 길(Authorization 같음): GET /file/{id} = 살아 있는 대화에 붙은 PDF(couple.js 의 fileInfo), GET /photo/{id} = 붙어 있는 사진 한 장(photoInfo).
// 사진은 같은 id 의 내용이 바뀌지 않아 기기가 계속 두고 쓰게 한다. 예전 길(photos)은 base64 여러 장을 한 답에 담아 한 장이 늦으면 다 늦었다.
import { PDF_MAX, looksPdf } from '../src/lib/pdfFile.ts';

export const PHOTO_PATH = '/photo';
export const PHOTO_MAX_BYTES = 9 * 1024 * 1024;
export const FILE_PATH = '/file/';
export const PHOTO_GET = '/photo/';
export const PHOTO_CACHE = 'private, max-age=31536000, immutable';
const PDF = 'application/pdf';
const JPEG = 'image/jpeg';

export const tokenOf = (authorization) => /^Bearer (.+)$/.exec(authorization ?? '')?.[1];
export const isJpeg = (b) => b.length >= 100 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/**
 * @param {{ authorization: string|null, type?: string|null, length: number, read(): Promise<Uint8Array>,
 *           resolve(token): Promise<{ok:true, who}|{ok:false, error}>, save(coupleId, bytes, contentType): Promise<string> }} o
 */
export async function receivePhoto({ authorization, type, length, read, resolve, save }) {
  const token = tokenOf(authorization);
  if (!token) return { ok: false, error: 'not_authenticated' };
  const pdf = (type ?? '').startsWith(PDF);
  const max = pdf ? PDF_MAX : PHOTO_MAX_BYTES;
  const bad = { ok: false, error: pdf ? 'bad_input:file' : 'bad_input:photo' };
  if (length > max) return bad;
  // 사진이 올라오는 동안 세션을 같이 확인한다(기다리는 시간을 겹친다)
  const [r, bytes] = await Promise.all([resolve(token), read()]);
  if (!r.ok) return r;
  if (bytes.length > max || !(pdf ? looksPdf(bytes) : isJpeg(bytes))) return bad;
  return { ok: true, data: { id: await save(r.who.coupleId, bytes, pdf ? PDF : JPEG) } };
}

/**
 * 대화에 붙은 PDF 나 사진 한 장을 꺼낸다. 답은 { ok: true, body, size } 또는 { ok: false, error }.
 * @param {{ authorization: string|null, id: string, resolve(token): Promise, info(who, id): Promise<{ok, data|error}>,
 *           open(coupleId, id): Promise<{ body, size: number } | null> }} o
 */
export async function sendFile({ authorization, id, resolve, info, open }) {
  const token = tokenOf(authorization);
  if (!token) return { ok: false, error: 'not_authenticated' };
  const r = await resolve(token);
  if (!r.ok) return r;
  const f = await info(r.who, id);
  if (!f.ok) return f;
  const got = await open(r.who.coupleId, id);
  return got ? { ok: true, ...got } : { ok: false, error: 'not_found' };
}
