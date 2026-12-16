import { describe, expect, it } from 'vitest';
import { givenName } from './names';

describe('givenName: 성 빼고 부르기', () => {
  it('흔한 성 + 두 글자, 두 글자 성 + 두 글자', () => {
    expect(givenName('황예환')).toBe('예환');
    expect(givenName(' 김지수 ')).toBe('지수');
    expect(givenName('남궁민수')).toBe('민수');
  });
  it('두 글자·별명·영문·빈 이름은 그대로, 여러 번 해도 같다', () => {
    expect(givenName('예환')).toBe('예환');
    expect(givenName('예빵')).toBe('예빵');
    expect(givenName('곰돌이')).toBe('곰돌이');
    expect(givenName('Yehwan')).toBe('Yehwan');
    expect(givenName('사용자1')).toBe('사용자1');
    expect(givenName(null)).toBe('');
    expect(givenName(givenName('황예환'))).toBe('예환');
  });
});
