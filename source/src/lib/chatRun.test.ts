import { describe, expect, it } from 'vitest';
import { sameRun } from './chatRun';

const at = (h: number, d = 17) => `2026-12-${d}T${String(h).padStart(2, '0')}:00:00.000Z`;

describe('sameRun', () => {
  it('첫 말은 늘 새 묶음', () => {
    expect(sameRun(undefined, { authorId: 'a', authorName: '지우', createdAt: at(1) })).toBe(false);
  });
  it('같은 사람이 같은 날 이어 말하면 이어짐', () => {
    expect(sameRun({ authorId: 'a', authorName: '지우', createdAt: at(1) }, { authorId: 'a', authorName: '지우', createdAt: at(2) })).toBe(true);
  });
  it('다른 사람이면 새 묶음', () => {
    expect(sameRun({ authorId: 'b', createdAt: at(1) }, { authorId: 'a', createdAt: at(2) })).toBe(false);
  });
  it('AI 는 AI 끼리 이어지고, 사람 말과는 나뉨', () => {
    expect(sameRun({ authorId: null, authorName: '미리 챙겨요', bot: true, createdAt: at(1) }, { authorId: null, authorName: '미리 챙겨요', bot: true, createdAt: at(2) })).toBe(true);
    expect(sameRun({ authorId: 'a', createdAt: at(1) }, { authorId: null, authorName: '미리 챙겨요', bot: true, createdAt: at(2) })).toBe(false);
    expect(sameRun({ authorId: null, bot: true, createdAt: at(1) }, { authorId: 'a', createdAt: at(2) })).toBe(false);
  });
  it('한국 시간으로 날이 바뀌면 새 묶음', () => {
    // 12-17 14:00Z = 12-17 23시 KST, 12-17 16:00Z = 12-18 1시 KST
    expect(sameRun({ authorId: 'a', createdAt: at(14) }, { authorId: 'a', createdAt: at(16) })).toBe(false);
    expect(sameRun({ authorId: 'a', createdAt: at(1) }, { authorId: 'a', createdAt: at(14) })).toBe(true);
  });
  it('가져온 말(작성자 id 없음)은 이름으로 가름', () => {
    expect(sameRun({ authorId: null, authorName: '예환', createdAt: at(1) }, { authorId: null, authorName: '지우', createdAt: at(2) })).toBe(false);
  });
});
