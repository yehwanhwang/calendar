import { describe, expect, it } from 'vitest';
import { BRAND_NAME, inviteLink, inviteMessage, normalizeInvite, partnerCall } from './brand';
import { ownerLabel, type Member } from './types';

const member = (userId: string, role: string, name: string): Member => ({ userId, role, name, prefs: {} });

describe('커플 누구나 맞는 표시', () => {
  it('초대 코드는 대문자로, 띄어쓰기·하이픈·헷갈리는 글자는 뺀다', () => {
    expect(normalizeInvite(' k7p-2qx ')).toBe('K7P2QX');
    expect(normalizeInvite('a0b1cIO')).toBe('ABC');
    expect(normalizeInvite('ABCDEFGHJK')).toHaveLength(6);
  });

  it('초대 문구에는 서비스 이름·링크·코드가 들어간다', () => {
    const text = inviteMessage('K7P2QX', '지우');
    expect(text).toContain(`지우님이 ${BRAND_NAME}에 초대했어요`);
    expect(text).toContain(inviteLink('K7P2QX'));
    expect(inviteLink('K7P2QX')).toMatch(/\?invite=K7P2QX$/);
    expect(inviteMessage('K7P2QX', ' ')).toContain('함께 쓰자고 ');
  });

  it("짝은 이름+님, 아직 없으면 '상대방'", () => {
    expect(partnerCall('하늘')).toBe('하늘님');
    expect(partnerCall('')).toBe('상대방');
    expect(partnerCall(null)).toBe('상대방');
  });

  it('누구 일정인지는 자리 값이 아니라 이름으로 (새 a/b, 예전 husband/wife 모두)', () => {
    const me = member('1', 'a', '지우');
    const you = member('2', 'b', '하늘');
    expect(ownerLabel('both', me, you)).toBe('함께');
    expect(ownerLabel('a', me, you)).toBe('지우');
    expect(ownerLabel('a', member('1', 'a', ' '), you)).toBe('나');
    expect(ownerLabel('b', me, you)).toBe('하늘');
    expect(ownerLabel('b', me, null)).toBe('상대방');
    expect(ownerLabel('husband', member('1', 'wife', '지우'), member('2', 'husband', '하늘'))).toBe('하늘');
  });
});
