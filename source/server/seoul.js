// 사진을 서울에서 받기: 폰·웹 → Supabase Storage 서울(가까워서 빠름) → 일꾼이 R2 로 옮기고 서울 쪽은 비운다.
// *.workers.dev 는 한국에서 보내도 미국(LAX, 왕복 약 150ms)으로 들어가서, 큰 파일은 서울(약 20ms)에서 먼저 받는다.
//   POST /photo/seoul?n=6              → { tickets: [{ id, url }] }  url 로 JPEG 을 PUT 한다(두 시간 안). 못 쓰면 tickets 가 빈 배열
//   POST /photo/seoul/done { ids }     → 답을 먼저 주고 뒤에서 R2 로 옮긴다
//   GET  /photo/seoul                  → { ready, why } 설정이 맞는지(비밀 값은 내보내지 않는다)
// 파일 id 는 여기서 정하므로 옮기기 전에도 일기·대화에 붙일 수 있다. 옮기기 전에 누가 보면 r2Photos.read 가 서울에서 꺼내 온다.
// 비밀 값이 없거나, 무료 프로젝트가 멈췄거나, 한도를 넘으면 화면은 지금의 POST /photo 로 올린다.
import { PHOTO_MAX_BYTES, isJpeg, tokenOf } from './photo-upload.js';

export const SEOUL_PATH = '/photo/seoul';
export const TICKETS_MAX = 20;
const BUCKET = 'calendar-inbox';
const ID = /^[A-Za-z0-9_-]{10,100}$/;
const no = (error) => ({ ok: false, error });

/** 프로젝트 주소. 대시보드 주소창의 주소나 프로젝트 id 만 넣어도 알아듣는다. */
export function projectUrl(text) {
  const s = String(text ?? '').trim();
  const ref = /([a-z0-9]{16,40})\.supabase\.(?:co|in)/.exec(s)?.[1] ?? /\/project\/([a-z0-9]{16,40})/.exec(s)?.[1] ?? /^([a-z0-9]{16,40})$/.exec(s)?.[1];
  return ref ? `https://${ref}.supabase.co` : null;
}

/**
 * Supabase Storage 에 말 거는 부분. 비밀 값이 없으면 null.
 * @param {{ url?: string|null, key?: string|null, fetch: typeof fetch, log?(m: string): void }} o  url 은 projectUrl() 을 거친 것
 */
export function createSeoul({ url, key, fetch, log = () => {} }) {
  if (!url || !key) return null;
  const secret = String(key).trim();
  const api = (method, path, body) =>
    fetch(`${url}/storage/v1/${path}`, {
      method,
      headers: { apikey: secret, Authorization: `Bearer ${secret}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const need = async (method, path, body) => {
    const r = await api(method, path, body);
    if (!r.ok) throw new Error(`supabase ${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}`);
    return r.json();
  };
  const at = (coupleId, id) => `${coupleId}/${id}`;
  const sign = async (coupleId, id) => {
    const d = await need('POST', `object/upload/sign/${BUCKET}/${at(coupleId, id)}`, {});
    return { id, url: `${url}/storage/v1${d.url}` };
  };
  const list = (prefix, limit) => need('POST', `object/list/${BUCKET}`, { prefix, limit, offset: 0, sortBy: { column: 'name', order: 'asc' } });

  return {
    /** 올리기 주소들. 처음이라 버킷이 없으면 만들고 다시 한다. */
    async tickets(coupleId, ids) {
      const [first, ...rest] = ids;
      const head = await sign(coupleId, first).catch(async () => {
        await api('POST', 'bucket', { id: BUCKET, name: BUCKET, public: false, file_size_limit: PHOTO_MAX_BYTES, allowed_mime_types: ['image/jpeg'] });
        return sign(coupleId, first);
      });
      return [head, ...(await Promise.all(rest.map((id) => sign(coupleId, id))))];
    },
    /** 아직 서울에 있는 파일. 없으면 null */
    async read(coupleId, id) {
      const r = await api('GET', `object/${BUCKET}/${at(coupleId, id)}`);
      return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
    },
    async remove(coupleId, ids) {
      if (ids.length) await need('DELETE', `object/${BUCKET}`, { prefixes: ids.map((id) => at(coupleId, id)) });
    },
    /** 남아 있는 것: [{ coupleId, ids }] (모두 합쳐 max 개까지) */
    async leftovers(max) {
      const out = [];
      let room = max;
      for (const folder of await list('', 100)) {
        if (room <= 0) break;
        const ids = (await list(folder.name, room)).filter((f) => f.id && ID.test(f.name)).map((f) => f.name);
        if (ids.length) out.push({ coupleId: folder.name, ids });
        room -= ids.length;
      }
      return out;
    },
    /** 커플 데이터를 영구 삭제할 때 */
    async removeAll(coupleId) {
      const ids = (await list(coupleId, 1000)).map((f) => f.name);
      await this.remove(coupleId, ids);
    },
    log,
  };
}

/**
 * 서울에서 저장소로 옮기고 서울 쪽은 지운다. 사진이 아니면 버린다. 옮긴 수를 돌려준다.
 * 이미 옮긴 id 는 덮어쓰지 않는다(올리기 주소를 다시 써도 저장된 사진이 바뀌지 않는다).
 * @param {{ has(id): Promise<boolean>, put(id, bytes): Promise<void> }} files
 */
export async function moveFromSeoul(seoul, coupleId, ids, files) {
  const done = [];
  let moved = 0;
  const queue = [...new Set(ids)].filter((id) => typeof id === 'string' && ID.test(id));
  const lane = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      try {
        if (!(await files.has(id))) {
          const bytes = await seoul.read(coupleId, id);
          if (!bytes) continue;
          if (isJpeg(bytes) && bytes.length <= PHOTO_MAX_BYTES) {
            await files.put(id, bytes);
            moved++;
          }
        }
        done.push(id);
      } catch (e) {
        seoul.log(`서울 사진 옮기기 실패 ${e && e.message}`); // 남겨 두면 다음 cron 이 다시 옮긴다
      }
    }
  };
  await Promise.all([lane(), lane(), lane()]);
  await seoul.remove(coupleId, done).catch((e) => seoul.log(`서울 사진 지우기 실패 ${e && e.message}`));
  return moved;
}

/**
 * 저장소(r2Photos 모양)에 서울을 덧댄다: 아직 안 옮긴 사진도 보이고, 지울 때 서울 쪽도 지운다.
 * @param {{ read(ids), remove(ids), removeAll(), has(id), put(id, bytes) }} files
 */
export function withSeoul(files, seoul, coupleId) {
  if (!seoul) return files;
  const quiet = (p) => p.catch((e) => seoul.log(`서울 저장소 ${e && e.message}`));
  return {
    ...files,
    async read(ids) {
      const out = await files.read(ids);
      const rest = ids.filter((id) => !out[id]);
      if (!rest.length) return out;
      await quiet(moveFromSeoul(seoul, coupleId, rest, files));
      return { ...out, ...(await files.read(rest)) };
    },
    async open(id) {
      const hit = await files.open(id);
      if (hit) return hit;
      await quiet(moveFromSeoul(seoul, coupleId, [id], files));
      return files.open(id);
    },
    async remove(ids) {
      await Promise.all([files.remove(ids), quiet(seoul.remove(coupleId, ids))]);
    },
    async removeAll() {
      await Promise.all([files.removeAll(), quiet(seoul.removeAll(coupleId))]);
    },
  };
}

/**
 * POST /photo/seoul, /photo/seoul/done
 * @param {{ authorization: string|null, done: boolean, n: number, body(): Promise<any>, resolve(token): Promise, seoul, newId(): string,
 *           move(coupleId, ids): void }} o  move 는 기다리지 않고 뒤에서 한다
 */
export async function seoulRequest({ authorization, done, n, body, resolve, seoul, newId, move }) {
  const token = tokenOf(authorization);
  if (!token) return no('not_authenticated');
  const r = await resolve(token);
  if (!r.ok) return r;
  if (done) {
    const ids = (await body().catch(() => null))?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > TICKETS_MAX || ids.some((x) => typeof x !== 'string' || !ID.test(x))) return no('bad_input:ids');
    if (seoul) move(r.who.coupleId, ids);
    return { ok: true, data: {} };
  }
  if (!seoul) return { ok: true, data: { tickets: [] } };
  const count = Math.min(TICKETS_MAX, Math.max(1, Number.isInteger(n) ? n : 2));
  try {
    return { ok: true, data: { tickets: await seoul.tickets(r.who.coupleId, Array.from({ length: count }, newId)) } };
  } catch (e) {
    seoul.log(`서울 올리기 주소 실패 ${e && e.message}`);
    return { ok: true, data: { tickets: [] } };
  }
}

/** 설정이 맞는지: 올리기 주소가 나오는지 본다. 비밀 값·자세한 오류는 내보내지 않는다. */
export async function seoulStatus({ url, key, seoul }) {
  if (!url && !key) return { ready: false, why: 'SUPABASE_URL 과 SUPABASE_SECRET_KEY 가 아직 없어요.' };
  if (!key) return { ready: false, why: 'SUPABASE_SECRET_KEY 가 아직 없어요.' };
  if (!seoul) return { ready: false, why: 'SUPABASE_URL 이 Supabase 프로젝트 주소가 아니에요.' };
  try {
    await seoul.tickets('check', ['check-check-check']);
    return { ready: true, why: '서울에서 사진을 받을 준비가 됐어요.' };
  } catch (e) {
    seoul.log(`서울 확인 실패 ${e && e.message}`);
    const code = /supabase (\d+)/.exec(e?.message)?.[1];
    return { ready: false, why: `Supabase 가 거절했어요(${code ?? '연결 안 됨'}). 키를 다시 복사해 넣거나, 프로젝트가 멈췄는지 봐 주세요.` };
  }
}
