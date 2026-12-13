import { describe, expect, it } from 'vitest';
import { chatScales } from './photos';

// 앱 PhotoSizeTest 와 같은 값
describe('일정 대화 사진 크기', () => {
  it('보통 사진은 일기와 같은 크기', () => {
    const [f, t] = chatScales(4032, 3024);
    expect(Math.round(4032 * f)).toBe(2560);
    expect(Math.round(4032 * t)).toBe(1080);
  });
  it('폰 캡처는 큰 것 그대로, 작은 것은 짧은 변 720', () => {
    const [f, t] = chatScales(1080, 2400);
    expect(f).toBe(1);
    expect(Math.round(1080 * t)).toBe(720);
  });
  it('길게 이어 찍은 캡처는 긴 변 6144 까지', () => {
    const [f] = chatScales(1080, 9000);
    expect(Math.round(9000 * f)).toBe(6144);
    expect(Math.round(1080 * f)).toBe(737);
  });
  it('작은 사진은 키우지 않는다', () => {
    expect(chatScales(800, 600)).toEqual([1, 1]);
  });
});
