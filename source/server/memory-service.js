// 서버 전체를 메모리에서 돌린다(테스트·개발 서버용). 클라우드플레어의 디렉터리 하나 + 커플마다 저장소 하나를 흉내 낸다.
import crypto from 'node:crypto';
import { createDirectory } from './directory.js';
import { createCoupleApp } from './couple.js';
import { createService, safeResolve } from './service.js';
import { memoryStore } from './store-memory.js';
import { b64url } from './util.js';
import { withSharedKey } from './ai.js';
import { receivePhoto, sendFile } from './photo-upload.js';
import { SEOUL_PATH, createSeoul, moveFromSeoul, seoulRequest, withSeoul } from './seoul.js';
import { memoryVideos, receiveVideo, sendVideo, videoRoute } from './video-upload.js';
import { VIDEO_STORE_MAX } from '../src/lib/videoFile.ts';

/**
 * @param {{ fetch?(req): {code, text} | Promise, props?: Record<string,string>, now?(): number, random?(n): Uint8Array,
 *           fcmAccess?(): Promise, log?(m): void, sharedAi?(coupleId): boolean, stored?: number(이미 찬 바이트),
 *           supabase?: { url, key, fetch }(서울 받기 흉내, fake-supabase.js) }} o  sharedAi: 공용 AI 키를 쓸 커플(없으면 모두, 일꾼은 옛 서버에서 옮긴 커플만)
 */
export function memoryService(o = {}) {
  const props = o.props ?? {};
  const now = o.now ?? (() => Date.now());
  const random = o.random ?? ((n) => new Uint8Array(crypto.randomBytes(n)));
  const log = o.log ?? (() => {});
  const fetch = async (req) => (o.fetch ? o.fetch(req) : { code: 404, text: '' });
  const fetchAll = async (reqs) => Promise.all(reqs.map(fetch));
  // 뒤 작업(물음 아래 AI 한 줄 답 등): 테스트가 settle() 로 끝날 때까지 기다릴 수 있게 모아 둔다
  const deferred = new Set();
  const defer = (p) => {
    deferred.add(p);
    p.finally(() => deferred.delete(p));
  };
  const settle = async () => {
    while (deferred.size) await Promise.all([...deferred]);
  };
  const base = { lock: (fn) => fn(), now, random, log, prop: (k) => props[k] ?? null, fetch, fetchAll, defer };

  const seoul = o.supabase ? createSeoul({ ...o.supabase, log }) : null;
  const couples = new Map();
  const photoStores = new Map();
  const photoAt = new Map();
  /** 저장소 알람 흉내: 캘린더 id → 울릴 때. 테스트·개발 서버가 ring() 으로 울린다 */
  const alarms = new Map();
  let directory;

  function photosFor(id, raw = false) {
    if (!photoStores.has(id)) photoStores.set(id, new Map());
    const m = photoStores.get(id);
    const files = {
      async save(b64) {
        const fid = b64url(random(16));
        m.set(fid, b64);
        photoAt.set(fid, now());
        return fid;
      },
      async read(ids) {
        const out = {};
        for (const x of ids) if (m.has(x)) out[x] = m.get(x);
        return out;
      },
      async remove(ids) {
        for (const x of ids) m.delete(x);
      },
      async removeAll() {
        m.clear();
      },
      list: async () => [...m.keys()].map((fid) => ({ id: fid, at: photoAt.get(fid) ?? 0 })),
      copyFrom: async (other, ids) => {
        const from = photosFor(other, true).map;
        for (const x of ids) if (from.has(x)) m.set(x, from.get(x));
      },
      has: async (fid) => m.has(fid),
      open: async (fid) => {
        const body = m.has(fid) ? Buffer.from(m.get(fid), 'base64') : null;
        return body ? { body, size: body.length } : null;
      },
      put: (fid, b) => m.set(fid, typeof b === 'string' ? b : Buffer.from(b).toString('base64')),
      map: m,
    };
    return raw ? files : withSeoul(files, seoul, id);
  }

  function coupleApp(id) {
    if (!couples.has(id)) {
      const store = memoryStore();
      const app = createCoupleApp({
        ...base,
        prop: withSharedKey(base.prop, o.sharedAi ? o.sharedAi(id) : true),
        store,
        photos: photosFor(id),
        vapid: () => directory.vapidKeys(),
        fcmAccess: o.fcmAccess ?? (async () => null),
        alarm: (at) => (at == null ? alarms.delete(id) : alarms.set(id, at)),
      });
      couples.set(id, { store, app });
    }
    return couples.get(id).app;
  }

  const dirStore = memoryStore();
  directory = createDirectory({
    ...base,
    store: dirStore,
    couple: (id) => ({ call: async (op, args) => coupleApp(id).internal[op](args ?? {}) }),
  });

  const service = createService({
    directory: { handle: (b) => directory.handle(b), resolve: async (t) => safeResolve(directory, t) },
    couple: (id) => ({ handle: (b, who) => coupleApp(id).handle(b, who) }),
  });

  /** 때가 된 알람을 울린다 */
  const ring = async () => {
    for (const [id, at] of [...alarms]) if (at <= now()) (alarms.delete(id), await coupleApp(id).internal.fireReminds());
  };

  /** POST /photo 흉내: 사진 바이트를 그대로 받는다 */
  const upload = (authorization, bytes, type = 'image/jpeg') =>
    receivePhoto({
      authorization,
      type,
      length: bytes.length,
      read: async () => new Uint8Array(bytes),
      resolve: async (t) => safeResolve(directory, t),
      save: (id, b) => photosFor(id).save(Buffer.from(b).toString('base64')),
    });

  /** POST /photo/seoul, /photo/seoul/done 흉내. 옮기기는 settle() 로 기다린다 */
  const seoulPost = (authorization, url, body) => {
    const u = new URL(url, 'http://x');
    return seoulRequest({
      authorization,
      done: u.pathname !== SEOUL_PATH,
      n: Number(u.searchParams.get('n')),
      body: async () => body,
      resolve: async (t) => safeResolve(directory, t),
      seoul,
      newId: () => b64url(random(18)),
      move: (id, ids) => defer(moveFromSeoul(seoul, id, ids, photosFor(id, true))),
    });
  };

  /** GET /file/{id} 흉내: 대화에 붙은 PDF 를 꺼낸다. fn = 'photoInfo' 면 GET /photo/{id} */
  const download = (authorization, id, fn = 'fileInfo') =>
    sendFile({
      authorization,
      id,
      resolve: async (t) => safeResolve(directory, t),
      info: (who, x) => coupleApp(who.coupleId).handle({ fn, p: { id: x } }, who),
      open: (coupleId, x) => photosFor(coupleId).open(x),
    });

  // 동영상(video-upload.js): 파일은 사진과 같은 곳에
  const uploads = new Map();
  const videosFor = (id) => memoryVideos(photosFor(id).map, () => b64url(random(16)), uploads);
  const resolve = async (t) => safeResolve(directory, t);
  /** POST /video… 흉내. url 은 '/video/…?…' */
  const uploadVideo = (authorization, url, bytes = new Uint8Array(0)) => {
    const u = new URL(url, 'http://x');
    return receiveVideo({
      authorization,
      route: videoRoute(u.pathname),
      query: u.searchParams,
      length: bytes.length,
      bytes: async () => new Uint8Array(bytes),
      resolve,
      reserve: async (size) => (o.stored ?? 0) + size <= VIDEO_STORE_MAX,
      store: videosFor,
    });
  };
  /** GET /video/{id} 흉내 */
  const playVideo = (authorization, url, range = null) => {
    const u = new URL(url, 'http://x');
    return sendVideo({
      authorization,
      id: videoRoute(u.pathname).id,
      query: u.searchParams,
      range,
      resolve,
      info: (id, who, x) => coupleApp(id).handle({ fn: 'videoInfo', p: { id: x } }, who),
      ticket: async (id, x, t) => (couples.has(id) ? coupleApp(id).internal.checkVideoTicket({ id: x, t }) : { ok: false, error: 'not_authenticated' }),
      store: videosFor,
    });
  };

  return { alarms, ring, upload, seoulPost, seoul, download, uploadVideo, playVideo, service, call: (body) => service.handle(body), directory, dirStore, couples, photos: photosFor, coupleApp, props, settle };
}
