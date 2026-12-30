// AI 에는 사람 이름을 보내지 않는다(동의 문구의 약속). 보낼 때 이름을 [A]·[B] 로 바꾸고, 받은 답에서는 다시 이름으로 되돌린다.
import { givenName } from '../src/lib/names.ts';

export const AI_LABELS = { a: '[A]', b: '[B]' };
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 한 사람을 부르는 이름들(긴 것부터): '황예환', '예환' */
const callsOf = (name) => {
  const n = String(name ?? '').replace(/님$/, '').trim();
  return [...new Set([n, givenName(n)])].filter((x) => x && x.length >= 2).sort((x, y) => y.length - x.length);
};

/** 글 속 두 사람 이름 → [A]·[B]. names = { a, b } */
export function hideNames(t, names) {
  let out = String(t ?? '');
  for (const k of ['a', 'b']) for (const n of callsOf(names?.[k])) out = out.replace(new RegExp(esc(n), 'g'), AI_LABELS[k]);
  return out;
}

const PAIRS = [['은', '는'], ['이', '가'], ['을', '를'], ['과', '와']];
const hasFinal = (w) => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 !== 0;
};

/** 답 속 [A]·[B] → 이름(뒤 조사도 이름에 맞게) */
export function showNames(t, names) {
  return String(t ?? '').replace(/\[([ABab])\](님?)([은는이가을를과와](?![가-힣]))?/g, (_, who, nim, josa) => {
    const name = names?.[who.toLowerCase()] || (who.toLowerCase() === 'a' ? '나' : '상대방');
    const call = name + nim;
    if (!josa) return call;
    const pair = PAIRS.find((p) => p.includes(josa));
    return call + pair[hasFinal(call) ? 0 : 1];
  });
}

/** 구조화된 답 전체에서 되돌리기 */
export const showNamesIn = (v, names) =>
  typeof v === 'string' ? showNames(v, names) : Array.isArray(v) ? v.map((x) => showNamesIn(x, names)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, showNamesIn(x, names)])) : v;
