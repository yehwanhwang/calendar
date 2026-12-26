import { describe, expect, it } from 'vitest';
import { OFF_LONG, OFF_SHORT, TICKETS_ASK, TICKETS_TTL, Tickets } from './tickets';

function setup(answer: (n: number) => Promise<Array<{ id: string; url: string }>>) {
  let now = 1000;
  let made = 0;
  const asked: number[] = [];
  const box = new Tickets(
    (n) => (asked.push(n), answer(n)),
    () => now,
  );
  return { box, asked, tick: (ms: number) => (now += ms), make: (n: number) => Array.from({ length: n }, () => ({ id: `t${++made}`, url: 'u' })) };
}

describe('서울 올리기 주소 모아 두기', () => {
  it('여럿이 한꺼번에 꺼내도 한 번만 받아 오고 서로 다른 것을 준다', async () => {
    const x = setup(async (n) => x.make(n));
    const got = await Promise.all(Array.from({ length: 6 }, () => x.box.take()));
    expect(new Set(got.map((t) => t?.id)).size).toBe(6);
    expect(x.asked).toEqual([TICKETS_ASK]);
    await Promise.all(Array.from({ length: 5 }, () => x.box.take())); // 적게 남으면 미리 더
    expect(x.asked).toHaveLength(2);
  });
  it('오래된 것은 버린다', async () => {
    const x = setup(async (n) => x.make(n));
    x.box.warm();
    await Promise.resolve();
    x.tick(TICKETS_TTL);
    expect((await x.box.take())?.id).toBe(`t${TICKETS_ASK + 1}`);
  });
  it('서버가 못 준다고 하면 한동안 묻지 않고, 실패하면 잠깐만 쉰다', async () => {
    const none = setup(async () => []);
    expect(await none.box.take()).toBe(null);
    none.tick(OFF_LONG - 1);
    expect(await none.box.take()).toBe(null);
    expect(none.asked).toHaveLength(1);
    none.tick(1);
    await none.box.take();
    expect(none.asked).toHaveLength(2);

    const x = setup(async (n) => x.make(n));
    await x.box.take();
    x.box.failed();
    expect(await x.box.take()).toBe(null);
    x.tick(OFF_SHORT);
    expect(await x.box.take()).not.toBe(null);

    const err = setup(() => Promise.reject(new Error('x')));
    expect(await err.box.take()).toBe(null);
  });
});
