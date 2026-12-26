import { describe, expect, it } from 'vitest';
import { failedText, lanes, withRetry } from './uploads';

const err = (code: string, message = '') => Object.assign(new Error(message), { code });

describe('사진 올리기', () => {
  it('먼저 끝난 순서와 상관없이 고른 순서로, 한꺼번에 셋까지만', async () => {
    const lane = lanes(3);
    let now = 0;
    let most = 0;
    const out = await Promise.all(
      [30, 5, 20, 1, 10].map((ms, i) =>
        lane(async () => {
          most = Math.max(most, ++now);
          await new Promise((ok) => setTimeout(ok, ms));
          now--;
          return i;
        }),
      ),
    );
    expect(out).toEqual([0, 1, 2, 3, 4]);
    expect(most).toBe(3);
  });
  it('하나가 실패해도 자리가 막히지 않는다', async () => {
    const lane = lanes(1);
    const r = await Promise.allSettled([lane(async () => Promise.reject(err('network'))), lane(async () => 2)]);
    expect(r.map((x) => x.status)).toEqual(['rejected', 'fulfilled']);
  });
  it('끊긴 것은 다시 하고, 다시 해도 소용없는 것은 바로 알린다', async () => {
    let n = 0;
    expect(await withRetry(async () => (++n < 3 ? Promise.reject(err('network')) : 'ok'), [0, 0])).toBe('ok');
    n = 0;
    await expect(withRetry(async () => (n++, Promise.reject(err('bad_input'))), [0, 0])).rejects.toMatchObject({ code: 'bad_input' });
    expect(n).toBe(1);
    n = 0;
    await expect(withRetry(async () => (n++, Promise.reject(err('network'))), [0, 0])).rejects.toMatchObject({ code: 'network' });
    expect(n).toBe(3);
  });
  it('안내 문구', () => {
    expect(failedText(2, err('network', 'x'))).toBe('사진 2장을 못 올렸어요. 연결이 자꾸 끊겨요.');
    expect(failedText(1, err('not_authenticated', '로그인이 풀렸어요.'))).toBe('사진 1장을 못 올렸어요. 로그인이 풀렸어요.');
  });
});
