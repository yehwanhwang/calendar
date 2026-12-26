// 사진 한 장을 원본(JPEG) 그대로 받는 길: POST /photo, Authorization: Bearer 로그인 토큰, 본문 = 사진 바이트 → { ok, data: { id } }
// 예전 길(uploadPhoto)은 두 벌을 base64 글자로 바꿔(용량 +33%) JSON 하나로 보내고 커플 저장소까지 거쳐 느렸다.
// 여기서는 세션만 확인하고 바로 저장한다. 클라우드플레어(worker.js)·개발 서버·테스트가 같은 규칙을 쓴다.

export const PHOTO_PATH = '/photo';
export const PHOTO_MAX_BYTES = 9 * 1024 * 1024;

/**
 * @param {{ authorization: string|null, length: number, read(): Promise<Uint8Array>,
 *           resolve(token): Promise<{ok:true, who}|{ok:false, error}>, save(coupleId, bytes): Promise<string> }} o
 */
export async function receivePhoto({ authorization, length, read, resolve, save }) {
  const token = /^Bearer (.+)$/.exec(authorization ?? '')?.[1];
  if (!token) return { ok: false, error: 'not_authenticated' };
  if (length > PHOTO_MAX_BYTES) return { ok: false, error: 'bad_input:photo' };
  // 사진이 올라오는 동안 세션을 같이 확인한다(기다리는 시간을 겹친다)
  const [r, bytes] = await Promise.all([resolve(token), read()]);
  if (!r.ok) return r;
  if (bytes.length < 100 || bytes.length > PHOTO_MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { ok: false, error: 'bad_input:photo' };
  return { ok: true, data: { id: await save(r.who.coupleId, bytes) } };
}
