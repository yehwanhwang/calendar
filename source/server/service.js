// 요청 나누기: 로그인·커플 연결은 디렉터리로, 나머지는 세션을 확인한 뒤 그 사람의 커플 저장소로.
// 클라우드플레어(worker.js)와 테스트가 같은 규칙을 쓴다.
import { DIRECTORY_FNS } from './directory.js';
import { AppError } from './errors.js';

/**
 * @param {{ directory: { handle(body): Promise, resolve(token): Promise<{ok:true, who}|{ok:false, error}> },
 *           couple(id): { handle(body, who): Promise } }} parts
 */
export function createService(parts) {
  return {
    async handle(body) {
      if (!body || typeof body.fn !== 'string') return { ok: false, error: 'bad_request' };
      if (DIRECTORY_FNS.includes(body.fn)) return parts.directory.handle(body);
      const r = await parts.directory.resolve(body.token);
      if (!r.ok) return r;
      return parts.couple(r.who.coupleId).handle({ fn: body.fn, p: body.p }, r.who);
    },
  };
}

/** directory.resolve 의 오류를 { ok:false } 로 바꾼다(클라우드플레어 RPC 너머로 오류 종류가 사라지지 않게) */
export function safeResolve(dir, token) {
  try {
    return { ok: true, who: dir.resolve(token) };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.code };
    throw e;
  }
}
