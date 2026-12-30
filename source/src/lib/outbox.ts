// 서버로 보낼 저장을 줄 세워 두는 곳(앱은 domain/Outbox.kt 와 같은 규칙).
// 인터넷이 끊겨도 버리지 않는다: 이 기기에 적어 두고 연결되면 차례대로 보낸다. 창을 닫았다 열어도 이어서 보낸다.
// 다시 보내도 괜찮은 것은 서버가 맡는다(같은 id·base·on).

export interface Job {
  id: string;
  userId: string;
  fn: string;
  p: Record<string, unknown>;
  /** 이 저장이 바꾸는 줄('events:…'). 보내는 동안 서버 사본이 덮지 않는다 */
  keys: string[];
}
export interface JobStore {
  all(): Job[];
  put(j: Job): void;
  del(id: string): void;
  has(id: string): boolean;
}

/** 잠깐 안 되는 것: 그대로 두고 조금 뒤 다시 보낸다. 나머지 오류는 다시 보내도 같아서 버리고 알린다 */
const SOON = new Set(['network', 'timeout', 'too_many_requests', 'server_error', 'server_not_ready']);
/** 서버가 이 저장만 계속 못 받을 때 뒤의 것까지 막히지 않게 */
const SERVER_TRIES = 6;
export const waitAfter = (tries: number) => Math.min(60_000, 2_000 * 2 ** Math.max(0, tries - 1));

export interface OutboxOptions {
  store: JobStore;
  run(j: Job): Promise<unknown>;
  codeOf(e: unknown): string;
  /** last = 같은 줄을 바꾸는 저장이 뒤에 없다(답으로 사본을 바꿔도 된다) */
  done(j: Job, data: unknown, last: boolean): void;
  failed(j: Job, code: string): void;
  /** 기다리기 시작했다(true) / 밀린 것을 다 보냈다(false) */
  waiting?(on: boolean): void;
  settled?(): void;
  /** 여러 창이 같은 것을 두 번 보내지 않게 */
  lock?<T>(fn: () => Promise<T>): Promise<T>;
}

export class Outbox {
  private queue: Job[] = [];
  private keys = new Map<string, number>();
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private tries = 0;
  private late = false;
  constructor(private o: OutboxOptions) {}

  has = (key: string) => this.keys.has(key);
  get size() {
    return this.queue.length;
  }

  add(j: Job) {
    this.o.store.put(j);
    this.push(j);
    void this.drain();
  }

  /** 지난번에 못 보낸 것(이 사람 것만)을 이어서 */
  resume(userId: string) {
    const have = new Set(this.queue.map((j) => j.id));
    for (const j of this.o.store.all()) {
      if (j.userId !== userId) this.o.store.del(j.id);
      else if (!have.has(j.id)) this.push(j);
    }
    void this.drain();
  }

  /** 인터넷이 다시 연결됐다: 기다리지 않고 바로 */
  kick() {
    if (!this.queue.length) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    void this.drain();
  }

  /** 다 보냈거나, 못 보내 기다리기 시작할 때까지 */
  idle(): Promise<void> {
    return this.running ?? Promise.resolve();
  }

  clear() {
    clearTimeout(this.timer);
    this.timer = undefined;
    for (const j of this.queue) this.o.store.del(j.id);
    this.forget();
  }
  /** 화면에서만 내려놓는다(다시 로그인하면 resume 이 이어서 보낸다) */
  forget() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.queue = [];
    this.keys.clear();
    this.tries = 0;
    this.late = false;
  }

  private push(j: Job) {
    this.queue.push(j);
    for (const k of j.keys) this.keys.set(k, (this.keys.get(k) ?? 0) + 1);
  }
  private drop(j: Job) {
    this.o.store.del(j.id);
    const i = this.queue.indexOf(j);
    if (i < 0) return;
    this.queue.splice(i, 1);
    for (const k of j.keys) {
      const n = (this.keys.get(k) ?? 1) - 1;
      if (n <= 0) this.keys.delete(k);
      else this.keys.set(k, n);
    }
  }

  private drain(): Promise<void> {
    if (this.running) return this.running;
    if (this.timer !== undefined || !this.queue.length) return Promise.resolve();
    const lock = this.o.lock ?? ((fn) => fn());
    this.running = lock(() => this.loop()).finally(() => {
      this.running = null;
      // 다 비운 순간에 새로 들어온 것
      if (this.queue.length && this.timer === undefined) void this.drain();
    });
    return this.running;
  }

  private async loop() {
    while (this.queue.length) {
      const j = this.queue[0];
      if (!this.o.store.has(j.id)) {
        // 다른 창이 이미 보냈다
        this.drop(j);
        continue;
      }
      try {
        const data = await this.o.run(j);
        const last = j.keys.every((k) => (this.keys.get(k) ?? 0) <= 1);
        const mine = this.queue.includes(j); // 보내는 사이 로그아웃했으면 답을 쓰지 않는다
        this.drop(j);
        this.tries = 0;
        if (mine) this.o.done(j, data, last);
      } catch (e) {
        const code = this.o.codeOf(e);
        if (!this.queue.includes(j)) return;
        this.tries++;
        if (SOON.has(code) && !(code === 'server_error' && this.tries >= SERVER_TRIES)) {
          if (!this.late) this.o.waiting?.((this.late = true));
          this.timer = setTimeout(() => {
            this.timer = undefined;
            void this.drain();
          }, waitAfter(this.tries));
          return;
        }
        this.drop(j);
        this.tries = 0;
        this.o.failed(j, code);
      }
    }
    if (this.late) this.o.waiting?.((this.late = false));
    this.o.settled?.();
  }
}

const PRE = 'couple.out.';
/** 저장 하나에 localStorage 한 칸. 이름에 순서가 들어 있어 넣은 차례대로 읽힌다 */
export function localJobs(ls: () => Storage | null): JobStore {
  const mem = new Map<string, Job>(); // 저장소를 못 쓰면 이번 방문 동안만
  const safe = <T>(fn: (s: Storage) => T, or: T): T => {
    try {
      const s = ls();
      return s ? fn(s) : or;
    } catch {
      return or;
    }
  };
  return {
    all: () =>
      safe((s) => {
        const names = Array.from({ length: s.length }, (_, i) => s.key(i) ?? '').filter((k) => k.startsWith(PRE)).sort();
        return names.flatMap((k) => {
          try {
            return [JSON.parse(s.getItem(k) ?? '') as Job];
          } catch {
            s.removeItem(k);
            return [];
          }
        });
      }, []),
    put: (j) => {
      if (!safe((s) => (s.setItem(PRE + j.id, JSON.stringify(j)), true), false)) mem.set(j.id, j);
    },
    del: (id) => {
      mem.delete(id);
      safe((s) => s.removeItem(PRE + id), undefined);
    },
    has: (id) => mem.has(id) || safe((s) => s.getItem(PRE + id) !== null, false),
  };
}

let seq = 0;
/** 시각 + 순번: 이름순 = 넣은 순서 */
export const jobId = (now = Date.now()) => `${String(now).padStart(15, '0')}-${String(seq++ % 100000).padStart(5, '0')}-${Math.random().toString(36).slice(2, 8)}`;
