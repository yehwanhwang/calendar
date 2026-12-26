// 일정 대화의 동영상을 나눠 받고(R2 멀티파트) 이어서 내준다. 클라우드플레어(worker.js)·개발 서버·테스트가 같은 규칙을 쓴다.
//   POST /video?size=바이트            → { id, upload }      자리를 잡는다(저장소가 거의 찼으면 video_full)
//   POST /video/{id}/part?upload=&n=1  본문 = 그 조각 바이트   → { etag }
//   POST /video/{id}/done?upload=      본문 = { etags: [...] } → { id, size, type }
//   POST /video/{id}/drop?upload=      그만두기
//   GET  /video/{id}                   Authorization 또는 ?t={커플 id}.{표}, Range → 바이트. &save=이름 이면 내려받기
// 폰과 웹은 조각마다 따로 다시 보낼 수 있어서 잠깐 끊겨도 처음부터 올리지 않는다.
// 웹의 <video> 는 Authorization 을 못 붙여서 videoTicket(couple.js)이 준 표를 주소에 단다.
import { VIDEO_MAX, VIDEO_PART, videoPart, videoParts, videoType } from '../src/lib/videoFile.ts';

export const VIDEO_PATH = '/video';
const ID = /^[A-Za-z0-9_-]{10,100}$/;
const no = (error) => ({ ok: false, error });
const tokenOf = (authorization) => /^Bearer (.+)$/.exec(authorization ?? '')?.[1];

/** /video/{id}/part → { id, step } */
export function videoRoute(pathname) {
  if (pathname === VIDEO_PATH) return { id: null, step: 'open' };
  const m = /^\/video\/([^/]+)(?:\/(part|done|drop))?$/.exec(pathname);
  return m ? { id: m[1], step: m[2] ?? 'get' } : null;
}

/**
 * 올리기 네 단계.
 * @param {{ authorization: string|null, route: { id: string|null, step: string }, query: URLSearchParams, length: number,
 *           bytes(): Promise<Uint8Array>, resolve(token): Promise, reserve(size): Promise<boolean>, store(coupleId): VideoStore }} o
 */
export async function receiveVideo({ authorization, route, query, length, bytes, resolve, reserve, store }) {
  const token = tokenOf(authorization);
  if (!token) return no('not_authenticated');
  const r = await resolve(token);
  if (!r.ok) return r;
  const files = store(r.who.coupleId);
  if (route.step === 'open') {
    const size = Number(query.get('size'));
    if (!Number.isInteger(size) || size < 12 || size > VIDEO_MAX) return no('bad_input:video');
    if (!(await reserve(size))) return no('video_full');
    return { ok: true, data: await files.start() };
  }
  const upload = query.get('upload') ?? '';
  if (!ID.test(route.id ?? '') || !upload || upload.length > 2000) return no('bad_input:video');
  if (route.step === 'drop') {
    await files.abort(route.id, upload);
    return { ok: true, data: {} };
  }
  if (route.step === 'part') {
    const n = Number(query.get('n'));
    if (!Number.isInteger(n) || n < 1 || n > videoParts(VIDEO_MAX) || length > VIDEO_PART) return no('bad_input:video');
    const b = await bytes();
    if (!b.length || b.length > VIDEO_PART || (n === 1 && !videoType(b))) return no('bad_input:video');
    return { ok: true, data: { etag: await files.part(route.id, upload, n, b) } };
  }
  if (route.step === 'done') {
    if (length > 64 * 1024) return no('bad_input:video');
    let etags;
    try {
      etags = JSON.parse(new TextDecoder().decode(await bytes())).etags;
    } catch {
      /* 아래 */
    }
    if (!Array.isArray(etags) || !etags.length || etags.length > videoParts(VIDEO_MAX) || etags.some((x) => typeof x !== 'string' || !x)) return no('bad_input:video');
    // 답을 못 받고 다시 부른 것이면 이미 합쳐져 있다
    const size = (await files.size(route.id)) ?? (await files.finish(route.id, upload, etags));
    const type = size <= VIDEO_MAX ? videoType(await files.head(route.id)) : null;
    if (!type) {
      await files.remove([route.id]);
      return no('bad_input:video');
    }
    return { ok: true, data: { id: route.id, size, type } };
  }
  return no('bad_request');
}

/** 'bytes=100-199' → [100, 200). 못 읽는 모양이면 null(전부 준다), 밖이면 false */
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(size, Number(m[2]) + 1) : size;
  return start < end ? [start, end] : false;
}

/**
 * 재생·내려받기. 답은 { status, headers, body } 또는 { error }.
 * @param {{ authorization: string|null, id: string, query: URLSearchParams, range: string|null, resolve(token): Promise,
 *           info(coupleId, who, id): Promise, ticket(coupleId, id, t): Promise, store(coupleId): VideoStore }} o
 */
export async function sendVideo({ authorization, id, query, range, resolve, info, ticket, store }) {
  let coupleId;
  let f;
  const t = /^([A-Za-z0-9_-]{1,100})\.([A-Za-z0-9_-]{20,100})$/.exec(query.get('t') ?? '');
  if (!ID.test(id)) return no('not_found');
  if (t) {
    coupleId = t[1];
    f = await ticket(coupleId, id, t[2]);
  } else {
    const token = tokenOf(authorization);
    if (!token) return no('not_authenticated');
    const r = await resolve(token);
    if (!r.ok) return r;
    coupleId = r.who.coupleId;
    f = await info(coupleId, r.who, id);
  }
  if (!f.ok) return f;
  const { size, type } = f.data;
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' };
  const save = query.get('save');
  if (save) headers['Content-Disposition'] = `attachment; filename="${save.replace(/[^A-Za-z0-9._-]/g, '')}"`;
  const part = parseRange(range, size);
  if (part === false) return { ok: true, status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` }, body: null };
  const [start, end] = part ?? [0, size];
  const body = await store(coupleId).read(id, start, end - start);
  if (!body) return no('not_found');
  headers['Content-Length'] = String(end - start);
  if (part) headers['Content-Range'] = `bytes ${start}-${end - 1}/${size}`;
  return { ok: true, status: part ? 206 : 200, headers, body };
}

/** 테스트·개발 서버용 저장소. files: Map<id, base64>(사진과 같은 곳) */
export function memoryVideos(files, newId, uploads = new Map()) {
  return {
    async start() {
      const id = newId();
      const upload = newId();
      uploads.set(`${id}/${upload}`, []);
      return { id, upload };
    },
    async part(id, upload, n, bytes) {
      const parts = uploads.get(`${id}/${upload}`);
      if (!parts) throw new Error('no upload');
      parts[n - 1] = Buffer.from(bytes);
      return `etag-${n}`;
    },
    async finish(id, upload, etags) {
      const parts = uploads.get(`${id}/${upload}`);
      if (!parts || parts.length !== etags.length) throw new Error('no upload');
      const total = parts.reduce((s, b) => s + b.length, 0);
      // R2 처럼 마지막 것 말고는 크기가 같아야 한다
      parts.forEach((b, i) => {
        const [s, e] = videoPart(total, i + 1);
        if (b.length !== e - s) throw new Error('part size');
      });
      files.set(id, Buffer.concat(parts).toString('base64'));
      uploads.delete(`${id}/${upload}`);
      return total;
    },
    async abort(id, upload) {
      uploads.delete(`${id}/${upload}`);
    },
    async size(id) {
      return files.has(id) ? Buffer.from(files.get(id), 'base64').length : null;
    },
    async head(id) {
      return new Uint8Array(Buffer.from(files.get(id).slice(0, 32), 'base64'));
    },
    async read(id, offset, length) {
      return files.has(id) ? Buffer.from(files.get(id), 'base64').subarray(offset, offset + length) : null;
    },
    async remove(ids) {
      for (const x of ids) files.delete(x);
    },
    uploads,
  };
}
