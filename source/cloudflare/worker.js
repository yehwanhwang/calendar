// 클라우드플레어 서버: 요청을 받아 디렉터리(로그인·커플 목록, 하나)와 커플 저장소(커플마다 하나)에 나눠 준다.
// 사진은 R2 버킷(PHOTOS)의 c/{커플 id}/{파일 id}. 규칙은 server/ 의 directory.js · couple.js 그대로.
import { DurableObject } from 'cloudflare:workers';
import { Buffer } from 'node:buffer';
import { createDirectory } from '../server/directory.js';
import { createCoupleApp } from '../server/couple.js';
import { createService, safeResolve } from '../server/service.js';
import { fcmAccessTokenAsync } from '../server/fcm.js';
import { b64url } from '../server/util.js';
import { withSharedKey } from '../server/ai.js';
import { FILE_PATH, PHOTO_PATH, receivePhoto, sendFile } from '../server/photo-upload.js';
import { SEOUL_PATH, createSeoul, moveFromSeoul, projectUrl, seoulRequest, seoulStatus, withSeoul } from '../server/seoul.js';
import { VIDEO_PATH, receiveVideo, sendVideo, videoRoute } from '../server/video-upload.js';
import { VIDEO_STORE_MAX } from '../src/lib/videoFile.ts';
import { sqlStore } from './sql-store.js';

const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const log = (m) => console.log(m);
/** 공개 설정(vars)과 비밀 값(secrets)을 같은 이름으로 읽는다 */
const propsOf = (env) => (k) => (typeof env[k] === 'string' && env[k] ? env[k] : null);

/** server/ 규칙이 쓰는 요청 모양 → fetch */
async function doFetch(req) {
  const init = { method: (req.method || 'get').toUpperCase(), headers: { ...(req.headers || {}) } };
  if (req.payload !== undefined) {
    if (req.payload instanceof Uint8Array || typeof req.payload === 'string') {
      init.body = req.payload;
      if (req.contentType) init.headers['Content-Type'] = req.contentType;
    } else {
      init.body = new URLSearchParams(req.payload).toString();
      init.headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=utf-8';
    }
  } else if (req.contentType) init.headers['Content-Type'] = req.contentType;
  try {
    const r = await fetch(req.url, init);
    return { code: r.status, text: await r.text() };
  } catch (e) {
    log(`요청 실패 ${req.url.split('?')[0]} ${e && e.message}`);
    return { code: 599, text: '' };
  }
}

// ---- 앱 알림(FCM) 토큰: 같은 일꾼 안에서 50분 동안 다시 쓴다 ----
let fcmCache = null;
async function rsaSign(input, pem) {
  const der = Buffer.from(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''), 'base64');
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(input)));
}
function fcmAccess(env) {
  return fcmAccessTokenAsync({
    serviceAccount: env.FCM_SERVICE_ACCOUNT,
    cache: { get: () => (fcmCache && fcmCache.exp > Date.now() ? fcmCache.token : null), put: (token, sec) => (fcmCache = { token, exp: Date.now() + sec * 1000 }) },
    now: Date.now(),
    sign: rsaSign,
    fetch: doFetch,
    log,
  });
}

// ---- 사진(R2) ----
function r2Photos(bucket, coupleId) {
  const key = (id) => `c/${coupleId}/${id}`;
  return {
    save(b64) {
      return this.saveBytes(Buffer.from(b64, 'base64'));
    },
    async saveBytes(bytes, contentType = 'image/jpeg') {
      const id = b64url(random(18));
      await this.put(id, bytes, contentType);
      return id;
    },
    async put(id, bytes, contentType = 'image/jpeg') {
      await bucket.put(key(id), bytes, { httpMetadata: { contentType } });
    },
    async has(id) {
      return !!(await bucket.head(key(id)));
    },
    /** 파일 하나를 통째로 읽지 않고 흘려보낸다 */
    async open(id) {
      const o = await bucket.get(key(id));
      return o ? { body: o.body, size: o.size } : null;
    },
    async read(ids) {
      const out = {};
      await Promise.all(
        ids.map(async (id) => {
          const o = await bucket.get(key(id));
          if (o) out[id] = Buffer.from(await o.arrayBuffer()).toString('base64');
        }),
      );
      return out;
    },
    async remove(ids) {
      for (let i = 0; i < ids.length; i += 1000) await bucket.delete(ids.slice(i, i + 1000).map(key));
    },
    async removeAll() {
      let cursor;
      do {
        const list = await bucket.list({ prefix: `c/${coupleId}/`, cursor });
        if (list.objects.length) await bucket.delete(list.objects.map((o) => o.key));
        cursor = list.truncated ? list.cursor : undefined;
      } while (cursor);
    },
  };
}

// ---- 사진을 서울에서 받기(server/seoul.js). 비밀 값 SUPABASE_URL·SUPABASE_SECRET_KEY 가 없으면 null ----
const seoulUrl = (env) => (env.SUPABASE_URL === undefined ? null : (projectUrl(env.SUPABASE_URL) ?? (/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(env.SUPABASE_URL) ? env.SUPABASE_URL : null)));
const seoulOf = (env) => createSeoul({ url: seoulUrl(env), key: env.SUPABASE_SECRET_KEY, fetch: (u, init) => fetch(u, init), log });

/** 서울에 남은 사진(옮기다 끊긴 것)을 마저 옮긴다. 매일 말을 거는 것만으로 무료 프로젝트가 쉬지 않게도 한다. */
async function sweepSeoul(env) {
  const seoul = seoulOf(env);
  if (!seoul) return;
  try {
    for (const { coupleId, ids } of await seoul.leftovers(20)) {
      if (await directoryStub(env).hasCouple(coupleId)) await moveFromSeoul(seoul, coupleId, ids, r2Photos(env.PHOTOS, coupleId));
      else await seoul.remove(coupleId, ids);
    }
  } catch (e) {
    log(`서울 정리 실패 ${e && e.message}`);
  }
}

/** 동영상(video-upload.js 의 저장소 모양): 조각은 R2 멀티파트로 받는다. 끝내지 않은 올리기는 R2 가 7일 뒤 스스로 지운다 */
function r2Videos(bucket, coupleId) {
  const key = (id) => `c/${coupleId}/${id}`;
  return {
    async start() {
      const id = b64url(random(18));
      const m = await bucket.createMultipartUpload(key(id), { httpMetadata: { contentType: 'application/octet-stream' } });
      return { id, upload: m.uploadId };
    },
    async part(id, upload, n, bytes) {
      return (await bucket.resumeMultipartUpload(key(id), upload).uploadPart(n, bytes)).etag;
    },
    async finish(id, upload, etags) {
      return (await bucket.resumeMultipartUpload(key(id), upload).complete(etags.map((etag, i) => ({ partNumber: i + 1, etag })))).size;
    },
    async abort(id, upload) {
      await bucket.resumeMultipartUpload(key(id), upload).abort();
    },
    async size(id) {
      return (await bucket.head(key(id)))?.size ?? null;
    },
    async head(id) {
      return new Uint8Array(await (await bucket.get(key(id), { range: { offset: 0, length: 16 } })).arrayBuffer());
    },
    async read(id, offset, length) {
      return (await bucket.get(key(id), { range: { offset, length } }))?.body ?? null;
    },
    async remove(ids) {
      await bucket.delete(ids.map(key));
    },
  };
}

const coupleStub = (env, id) => env.COUPLE.get(env.COUPLE.idFromName(id));
const directoryStub = (env) => env.DIRECTORY.get(env.DIRECTORY.idFromName('main'));

/** 로그인·세션·사용자·커플 목록·초대 코드. 하나만 있다. */
export class Directory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.dir = createDirectory({
      store: sqlStore(ctx.storage.sql, { tombstones: false }),
      lock: (fn) => ctx.storage.transactionSync(fn),
      now: () => Date.now(),
      random,
      prop: propsOf(env),
      fetch: doFetch,
      log,
      couple: (id) => ({ call: (op, args) => coupleStub(env, id).internal(id, op, args ?? {}) }),
    });
  }
  handle(body) {
    return this.dir.handle(body);
  }
  resolve(token) {
    return safeResolve(this.dir, token);
  }
  sweep() {
    return this.dir.sweep();
  }
  /** 동영상을 더 받아도 되는지. 버킷 전체를 한 시간에 한 번 세고 그 사이에 받은 것은 더해 둔다(무료 10GB 를 넘지 않게) */
  async reserveVideo(size) {
    if (!this.stored || this.stored.until < Date.now()) {
      let bytes = 0;
      let cursor;
      do {
        const list = await this.env.PHOTOS.list({ cursor });
        for (const o of list.objects) bytes += o.size;
        cursor = list.truncated ? list.cursor : undefined;
      } while (cursor);
      this.stored = { bytes, until: Date.now() + 3600_000 };
    }
    if (this.stored.bytes + size > VIDEO_STORE_MAX) return false;
    this.stored.bytes += size;
    return true;
  }
  async importLegacy(legacy) {
    try {
      return { ok: true, data: await this.dir.importLegacy(legacy) };
    } catch (e) {
      if (e && e.code) return { ok: false, error: e.code };
      throw e;
    }
  }
  async importMissing(legacy) {
    try {
      return { ok: true, data: await this.dir.importMissing(legacy) };
    } catch (e) {
      if (e && e.code) return { ok: false, error: e.code };
      throw e;
    }
  }
  vapidKeys() {
    return this.dir.vapidKeys();
  }
  legacyCoupleId() {
    return this.dir.legacyCoupleId();
  }
  hasCouple(id) {
    return this.dir.hasCouple(id);
  }
  listCouples() {
    return this.dir.listCouples();
  }
}

/** 커플 하나의 데이터. 커플마다 하나씩 따로 있어서 서로 섞일 수 없다. */
export class Couple extends DurableObject {
  /**
   * 공용 AI 키를 쓸 수 있는 커플인지: 옛 서버에서 옮겨 온 첫 커플(만든 두 사람)과 일꾼 변수 AI_SHARED_COUPLES(쉼표로 나눈 커플 id)만.
   * 다른 커플은 설정 → 내 AI 키에 넣은 자기 키로만 AI 를 쓴다. 디렉터리에 한 번 물어 기억한다.
   */
  async sharedAi(coupleId) {
    if (this.shared && this.shared.id === coupleId) return this.shared.ok;
    const extra = String(this.env.AI_SHARED_COUPLES ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    let ok = extra.includes(coupleId);
    if (!ok) {
      try {
        ok = (await directoryStub(this.env).legacyCoupleId()) === coupleId;
      } catch (e) {
        log(`공용 키 확인 실패 ${e && e.message}`);
        return false; // 다음 요청 때 다시 묻는다
      }
    }
    this.shared = { id: coupleId, ok };
    return ok;
  }
  async app(coupleId) {
    if (this.cached && this.cached.id === coupleId) return this.cached.app;
    const { ctx, env } = this;
    const shared = await this.sharedAi(coupleId);
    // 기다리는 사이 다른 요청이 먼저 만들었으면 그것을 쓴다(커플 규칙은 하나만)
    if (this.cached && this.cached.id === coupleId) return this.cached.app;
    const app = createCoupleApp({
      store: sqlStore(ctx.storage.sql),
      lock: (fn) => ctx.storage.transactionSync(fn),
      now: () => Date.now(),
      random,
      prop: withSharedKey(propsOf(env), shared),
      fetch: doFetch,
      fetchAll: (reqs) => Promise.all(reqs.map(doFetch)),
      log,
      vapid: async () => {
        if (!this.vapid) this.vapid = await directoryStub(env).vapidKeys();
        return this.vapid;
      },
      fcmAccess: () => fcmAccess(env),
      photos: withSeoul(r2Photos(env.PHOTOS, coupleId), seoulOf(env), coupleId),
      // 답을 돌려준 뒤에도 끝까지 하게 맡긴다(도우미 답처럼 오래 걸리는 일)
      defer: (p) => ctx.waitUntil(p),
    });
    this.cached = { id: coupleId, app };
    return app;
  }
  async handle(coupleId, body, who) {
    return (await this.app(coupleId)).handle(body, who);
  }
  async internal(coupleId, op, args) {
    const fn = (await this.app(coupleId)).internal[op];
    if (!fn) throw new Error(`unknown internal ${op}`);
    return fn(args);
  }
}

/** cron 식(UTC) → 할 일 */
const CRONS = {
  // 매일 새벽 3시(한국): 기간이 지난 커플을 지우고, 휴지통에서 30일 지난 것을 비운다(features/trash.js)
  '0 18 * * *': async (env) => {
    await directoryStub(env).sweep();
    await forEachCouple(env, 'sweepTrash');
    await sweepSeoul(env);
  },
  // 매주 목요일 저녁 8시(한국): 다음 주 둘 다 쉬는 날 알림(server/features/freetime.js)
  // 클라우드플레어 요일은 1=일 … 7=토 라서 목요일은 5(보통 cron 의 4 가 아님)
  '0 11 * * 5': (env) => forEachCouple(env, 'weeklyDateSuggest'),
  // 매일 아침 9시(한국): 기념일 미리 알림(features/anniversary.js), 아침 브리핑·다가오는 일정 미리 챙기기(features/prep.js)
  '0 0 * * *': async (env) => {
    await sweepSeoul(env);
    await forEachCouple(env, 'annReminders');
    await forEachCouple(env, 'dailyBrief');
    await forEachCouple(env, 'prepTips');
  },
};

/** 모든 활성 커플에 internal 일을 시킨다(cron 용). 예: CRONS 안에서 (env) => forEachCouple(env, 'weeklyDigest') */
async function forEachCouple(env, op, args) {
  const ids = await directoryStub(env).listCouples();
  for (const id of ids) {
    try {
      await coupleStub(env, id).internal(id, op, args ?? {});
    } catch (e) {
      log(`커플 ${id} ${op} 실패 ${e && e.message}`);
    }
  }
  return ids.length;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Migrate-Key',
  'Access-Control-Max-Age': '86400',
};
const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

/** 서울 설정이 맞는지. 누구나 열 수 있는 주소라 1분에 한 번만 실제로 물어본다. */
let seoulChecked = null;
async function seoulCheck(env) {
  if (!seoulChecked || Date.now() - seoulChecked.at > 60_000) seoulChecked = { at: Date.now(), data: await seoulStatus({ url: env.SUPABASE_URL, key: env.SUPABASE_SECRET_KEY, seoul: seoulOf(env) }) };
  return { ok: true, data: seoulChecked.data };
}

/** 옛 서버에서 옮기기: 비밀 값 MIGRATE_KEY 가 맞을 때만 */
function migrateAllowed(request, env) {
  const want = env.MIGRATE_KEY;
  const got = request.headers.get('X-Migrate-Key') || '';
  if (!want || want.length < 20 || got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method === 'GET' && url.pathname === '/') return new Response('캘린더 서버가 동작 중이에요.', { headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' } });
    if (request.method === 'GET' && url.pathname === SEOUL_PATH) return reply(await seoulCheck(env));
    if (request.method === 'GET' && url.pathname.startsWith(FILE_PATH)) {
      try {
        const out = await sendFile({
          authorization: request.headers.get('Authorization'),
          id: url.pathname.slice(FILE_PATH.length),
          resolve: (t) => directoryStub(env).resolve(t),
          info: (who, id) => coupleStub(env, who.coupleId).handle(who.coupleId, { fn: 'fileInfo', p: { id } }, who),
          open: (coupleId, id) => r2Photos(env.PHOTOS, coupleId).open(id),
        });
        if (!out.ok) return reply(out);
        return new Response(out.body, { headers: { ...CORS, 'Content-Type': 'application/pdf', 'Content-Length': String(out.size), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' } });
      } catch (e) {
        log(`파일 받기 오류 ${e && e.stack}`);
        return reply({ ok: false, error: 'server_error' }, 500);
      }
    }
    const video = url.pathname.startsWith(VIDEO_PATH) ? videoRoute(url.pathname) : null;
    if (video && request.method === 'GET' && video.step === 'get') {
      try {
        const out = await sendVideo({
          authorization: request.headers.get('Authorization'),
          id: video.id,
          query: url.searchParams,
          range: request.headers.get('Range'),
          resolve: (t) => directoryStub(env).resolve(t),
          info: (coupleId, who, id) => coupleStub(env, coupleId).handle(coupleId, { fn: 'videoInfo', p: { id } }, who),
          // 로그인 없이 오는 주소라, 있는 커플인지 먼저 본다(아무 id 로 빈 저장소가 생기지 않게)
          ticket: async (coupleId, id, t) =>
            (await directoryStub(env).hasCouple(coupleId)) ? coupleStub(env, coupleId).internal(coupleId, 'checkVideoTicket', { id, t }) : { ok: false, error: 'not_authenticated' },
          store: (coupleId) => r2Videos(env.PHOTOS, coupleId),
        });
        if (!out.ok) return reply(out, out.error === 'not_found' ? 404 : 403);
        return new Response(out.body, { status: out.status, headers: { ...CORS, ...out.headers } });
      } catch (e) {
        log(`동영상 받기 오류 ${e && e.stack}`);
        return reply({ ok: false, error: 'server_error' }, 500);
      }
    }
    if (request.method !== 'POST') return reply({ ok: false, error: 'bad_request' }, 405);
    if (Number(request.headers.get('Content-Length') || 0) > 40 * 1024 * 1024) return reply({ ok: false, error: 'bad_input:too_large' }, 413);
    if (video) {
      try {
        return reply(
          await receiveVideo({
            authorization: request.headers.get('Authorization'),
            route: video,
            query: url.searchParams,
            length: Number(request.headers.get('Content-Length') || 0),
            bytes: async () => new Uint8Array(await request.arrayBuffer()),
            resolve: (t) => directoryStub(env).resolve(t),
            reserve: (size) => directoryStub(env).reserveVideo(size),
            store: (coupleId) => r2Videos(env.PHOTOS, coupleId),
          }),
        );
      } catch (e) {
        log(`동영상 올리기 오류 ${e && e.stack}`);
        return reply({ ok: false, error: 'server_error' }, 500);
      }
    }
    if (url.pathname === SEOUL_PATH || url.pathname === `${SEOUL_PATH}/done`) {
      try {
        const seoul = seoulOf(env);
        return reply(
          await seoulRequest({
            authorization: request.headers.get('Authorization'),
            done: url.pathname !== SEOUL_PATH,
            n: Number(url.searchParams.get('n')),
            body: () => request.json(),
            resolve: (t) => directoryStub(env).resolve(t),
            seoul,
            newId: () => b64url(random(18)),
            move: (coupleId, ids) => ctx.waitUntil(moveFromSeoul(seoul, coupleId, ids, r2Photos(env.PHOTOS, coupleId))),
          }),
        );
      } catch (e) {
        log(`서울 올리기 오류 ${e && e.stack}`);
        return reply({ ok: false, error: 'server_error' }, 500);
      }
    }
    if (url.pathname === PHOTO_PATH) {
      try {
        const out = await receivePhoto({
          authorization: request.headers.get('Authorization'),
          type: request.headers.get('Content-Type'),
          length: Number(request.headers.get('Content-Length') || 0),
          read: async () => new Uint8Array(await request.arrayBuffer()),
          resolve: (t) => directoryStub(env).resolve(t),
          save: (coupleId, bytes, type) => r2Photos(env.PHOTOS, coupleId).saveBytes(bytes, type),
        });
        return reply(out);
      } catch (e) {
        log(`사진 올리기 오류 ${e && e.stack}`);
        return reply({ ok: false, error: 'server_error' }, 500);
      }
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return reply({ ok: false, error: 'bad_request' }, 400);
    }

    if (url.pathname.startsWith('/admin/')) {
      if (!migrateAllowed(request, env)) return reply({ ok: false, error: 'forbidden' }, 403);
      const dir = directoryStub(env);
      try {
        if (url.pathname === '/admin/import') return reply(await dir.importLegacy(body));
        if (url.pathname === '/admin/import-missing') return reply(await dir.importMissing(body));
        if (url.pathname === '/admin/photos') {
          // 옛 드라이브 사진을 같은 id 로 넣는다: { photos: { id: base64 } }
          const coupleId = await dir.legacyCoupleId();
          if (!coupleId) return reply({ ok: false, error: 'import_first' }, 409);
          let n = 0;
          for (const [id, b64] of Object.entries(body.photos ?? {})) {
            if (!/^[A-Za-z0-9_-]{10,100}$/.test(id) || typeof b64 !== 'string') continue;
            await env.PHOTOS.put(`c/${coupleId}/${id}`, Buffer.from(b64, 'base64'), { httpMetadata: { contentType: 'image/jpeg' } });
            n++;
          }
          return reply({ ok: true, data: { saved: n } });
        }
        if (url.pathname === '/admin/photos/have') {
          // 이미 옮긴 사진 id (다시 실행할 때 건너뛰기)
          const coupleId = await dir.legacyCoupleId();
          const ids = (body.ids ?? []).filter((id) => typeof id === 'string');
          const have = [];
          for (const id of ids) if (coupleId && (await env.PHOTOS.head(`c/${coupleId}/${id}`))) have.push(id);
          return reply({ ok: true, data: { have } });
        }
      } catch (e) {
        log(`옮기기 오류 ${e && e.stack}`);
        return reply({ ok: false, error: 'server_error' }, 500);
      }
      return reply({ ok: false, error: 'not_found' }, 404);
    }

    const dir = directoryStub(env);
    const service = createService({
      directory: { handle: (b) => dir.handle(b), resolve: (t) => dir.resolve(t) },
      couple: (id) => ({ handle: (b, who) => coupleStub(env, id).handle(id, b, who) }),
    });
    try {
      return reply(await service.handle(body));
    } catch (e) {
      log(`오류 ${body?.fn}: ${e && e.stack}`);
      return reply({ ok: false, error: 'server_error' });
    }
  },

  /** 정해진 시각에 도는 일. 새 일은 CRONS 에 넣고 wrangler.jsonc 의 triggers.crons 에도 같은 식을 넣는다. */
  async scheduled(event, env, ctx) {
    const job = CRONS[event.cron];
    if (!job) return log(`모르는 cron ${event.cron}`);
    ctx.waitUntil(job(env));
  },
};
