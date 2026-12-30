// 이 기기에 두는 큰 사본(IndexedDB). localStorage 는 5MB 에서 막히고 쓸 때마다 화면이 멈춰서 옮겼다(2026-12-30).
// IndexedDB 를 못 쓰면 예전처럼 localStorage 에 둔다.
const DB = 'couple';
const STORE = 'kv';

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => {
      r.result.onclose = r.result.onversionchange = () => {
        r.result.close();
        opening = null;
      };
      resolve(r.result);
    };
    r.onerror = r.onblocked = () => reject(r.error ?? new Error('idb'));
  }).catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r.result);
    t.onerror = t.onabort = () => reject(t.error ?? new Error('idb'));
  });
}

export const disk = {
  async get<T>(key: string): Promise<T | null> {
    try {
      const v = await run('readonly', (s) => s.get(key));
      if (v !== undefined) return v as T;
    } catch {
      /* 아래 */
    }
    // 예전 자리(localStorage)에 있던 사본
    try {
      return JSON.parse(localStorage.getItem(key) || 'null') as T | null;
    } catch {
      return null;
    }
  },
  async set(key: string, value: unknown): Promise<void> {
    try {
      await run('readwrite', (s) => s.put(value, key));
      localStorage.removeItem(key);
    } catch {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* 저장소를 못 쓰면 이번 방문 동안만 */
      }
    }
  },
  async del(key: string): Promise<void> {
    try {
      localStorage.removeItem(key);
      await run('readwrite', (s) => s.delete(key));
    } catch {
      /* 무시 */
    }
  },
};
