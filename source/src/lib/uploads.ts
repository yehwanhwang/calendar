// 사진 올리기의 공통 규칙(앱 native-app/.../domain/Uploads.kt 와 같게)
//   여러 장을 나란히 올리되 결과는 고른 순서대로, 잠깐 끊긴 것은 알아서 다시.

/** 한꺼번에 올리는 사진 수 */
export const UPLOAD_LANES = 3;
/** 끊겼을 때 다시 해 보기 전에 쉬는 시간 */
export const RETRY_WAITS = [800, 2500];
/** 다시 하면 될 수도 있는 오류 */
export const canRetry = (code: string | undefined) => code === 'network' || code === 'server_error' || code === 'too_many_requests';

const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export async function withRetry<T>(run: () => Promise<T>, waits: number[] = RETRY_WAITS): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await run();
    } catch (e) {
      if (i >= waits.length || !canRetry((e as { code?: string }).code)) throw e;
      await sleep(waits[i]);
    }
  }
}

/** 동시에 n 개까지만 돌린다 */
export function lanes(n: number) {
  let free = n;
  const waiting: Array<() => void> = [];
  return async <T>(run: () => Promise<T>): Promise<T> => {
    if (free > 0) free--;
    else await new Promise<void>((ok) => waiting.push(ok));
    try {
      return await run();
    } finally {
      const next = waiting.shift();
      if (next) next(); // 자리를 바로 넘긴다
      else free++;
    }
  };
}

/** 몇 장이 안 올라갔을 때 보여 줄 말. 이유가 연결 말고 따로 있으면 그것을 앞에. */
export function failedText(count: number, e: unknown): string {
  const { code, message } = (e ?? {}) as { code?: string; message?: string };
  const why = code && !canRetry(code) && message ? message : '연결이 자꾸 끊겨요.';
  return `사진 ${count}장을 못 올렸어요. ${why}`;
}
