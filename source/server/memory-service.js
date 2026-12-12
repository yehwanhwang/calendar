// 서버 전체를 메모리에서 돌린다(테스트·개발 서버용). 클라우드플레어의 디렉터리 하나 + 커플마다 저장소 하나를 흉내 낸다.
import crypto from 'node:crypto';
import { createDirectory } from './directory.js';
import { createCoupleApp } from './couple.js';
import { createService, safeResolve } from './service.js';
import { memoryStore } from './store-memory.js';
import { b64url } from './util.js';

/**
 * @param {{ fetch?(req): {code, text} | Promise, props?: Record<string,string>, now?(): number, random?(n): Uint8Array,
 *           fcmAccess?(): Promise, log?(m): void }} o
 */
export function memoryService(o = {}) {
  const props = o.props ?? {};
  const now = o.now ?? (() => Date.now());
  const random = o.random ?? ((n) => new Uint8Array(crypto.randomBytes(n)));
  const log = o.log ?? (() => {});
  const fetch = async (req) => (o.fetch ? o.fetch(req) : { code: 404, text: '' });
  const fetchAll = async (reqs) => Promise.all(reqs.map(fetch));
  const base = { lock: (fn) => fn(), now, random, log, prop: (k) => props[k] ?? null, fetch, fetchAll };

  const couples = new Map();
  const photoStores = new Map();
  let directory;

  function photosFor(id) {
    if (!photoStores.has(id)) photoStores.set(id, new Map());
    const m = photoStores.get(id);
    return {
      async save(b64) {
        const fid = b64url(random(16));
        m.set(fid, b64);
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
      put: (fid, b64) => m.set(fid, b64),
      map: m,
    };
  }

  function coupleApp(id) {
    if (!couples.has(id)) {
      const store = memoryStore();
      const app = createCoupleApp({
        ...base,
        store,
        photos: photosFor(id),
        vapid: () => directory.vapidKeys(),
        fcmAccess: o.fcmAccess ?? (async () => null),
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

  return { service, call: (body) => service.handle(body), directory, dirStore, couples, photos: photosFor, coupleApp, props };
}
