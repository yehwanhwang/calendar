import { describe, expect, it } from 'vitest';
import { attachIds, attachText, sceneTimes } from './aiAttach';

const ph = (n: number) => ({ f: `f${n}`, t: `t${n}`, w: 1, h: 1 });

describe('AI 에게 보내는 사진·동영상·PDF', () => {
  it('장면은 길이를 똑같이 나눈 칸의 한가운데에서, 짧으면 덜', () => {
    expect(sceneTimes(60_000)).toEqual([5000, 15000, 25000, 35000, 45000, 55000]);
    expect(sceneTimes(1200)).toEqual([300, 900]);
    expect(sceneTimes(300)).toEqual([150]);
    expect(sceneTimes(0)).toEqual([0]);
  });
  it('무엇을 붙였는지 글로, 파일 id 는 빠짐없이', () => {
    const a = { photos: [ph(1), ph(2)], clip: { ms: 42_000, photos: [ph(3)] }, files: [{ id: 'p1', name: '항공권.pdf', size: 1 }] };
    expect(attachText(a)).toBe('사진 2장 · 동영상 0:42 · PDF: 항공권.pdf');
    expect(attachIds(a)).toEqual(['f1', 't1', 'f2', 't2', 'f3', 't3', 'p1']);
    expect(attachText({})).toBe('');
    expect(attachIds({})).toEqual([]);
  });
});
