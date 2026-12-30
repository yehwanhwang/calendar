import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Outbox, jobId, localJobs, waitAfter, type Job } from './outbox';

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() } as Storage;
};
const job = (fn: string, keys = [`events:${fn}`], userId = 'me'): Job => ({ id: jobId(), userId, fn, keys, p: {} });

function make(ls = memoryStorage()) {
  const log: string[] = [];
  let answer: (j: Job) => unknown = () => 'ok';
  const box = new Outbox({
    store: localJobs(() => ls),
    run: async (j) => answer(j),
    codeOf: (e) => (e as Error).message,
    done: (j, _d, last) => log.push(`done ${j.fn}${last ? '' : ' (뒤에 또)'}`),
    failed: (j, c) => log.push(`failed ${j.fn} ${c}`),
    waiting: (on) => log.push(on ? 'waiting' : 'caught up'),
  });
  return { box, log, ls, set: (f: (j: Job) => unknown) => (answer = f) };
}
const no = (code: string) => () => {
  throw new Error(code);
};

describe('보낼 것 줄 세우기', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it('차례대로 보내고, 같은 줄이 뒤에 또 있으면 답으로 사본을 바꾸지 않게 알린다', async () => {
    const t = make();
    t.box.add(job('a', ['events:1']));
    t.box.add(job('b', ['events:1']));
    await settle();
    expect(t.log).toEqual(['done a (뒤에 또)', 'done b']);
    expect(t.ls.length).toBe(0);
  });
  it('끊기면 기다렸다가 저절로 보내고, 그동안 그 줄은 보내는 중으로 남는다', async () => {
    const t = make();
    t.set(no('network'));
    t.box.add(job('a'));
    t.box.add(job('b'));
    await settle();
    expect(t.log).toEqual(['waiting']);
    expect(t.box.has('events:a')).toBe(true);
    t.set(() => 'ok');
    await vi.advanceTimersByTimeAsync(waitAfter(1));
    expect(t.log).toEqual(['waiting', 'done a', 'done b', 'caught up']);
  });
  it('창을 닫았다 열어도 이어서 보낸다. 다른 사람 것은 버린다', async () => {
    const ls = memoryStorage();
    const t = make(ls);
    t.set(no('network'));
    t.box.add(job('a'));
    await settle();
    localJobs(() => ls).put(job('남의 것', ['events:x'], 'other'));
    const again = make(ls);
    again.box.resume('me');
    await settle();
    expect(again.log).toEqual(['done a']);
    expect(ls.length).toBe(0);
  });
  it('다시 보내도 같은 오류는 버리고 다음 것을 보낸다. 서버 오류는 몇 번 해 보고', async () => {
    const t = make();
    t.set((j) => (j.fn === 'a' ? no('event_gone')() : 'ok'));
    t.box.add(job('a'));
    t.box.add(job('b'));
    await settle();
    expect(t.log).toEqual(['failed a event_gone', 'done b']);
    t.set(no('server_error'));
    t.box.add(job('c'));
    await vi.advanceTimersByTimeAsync(200_000);
    expect(t.log.slice(2)).toEqual(['waiting', 'failed c server_error', 'caught up']);
  });
  it('연결되면(kick) 기다리지 않고 바로', async () => {
    const t = make();
    t.set(no('timeout'));
    t.box.add(job('a'));
    await settle();
    t.set(() => 'ok');
    t.box.kick();
    await settle();
    expect(t.log).toContain('done a');
  });
});
