import { expect, test } from 'vitest';
import { photoFileName, savedText } from './savePhoto';

test('저장하는 이름: 여러 장이면 번호를 붙인다', () => {
  const at = new Date(2026, 11, 26, 18, 3, 9);
  expect(photoFileName(at, 0, 1)).toBe('calendar-20261226-180309.jpg');
  expect(photoFileName(at, 1, 3)).toBe('calendar-20261226-180309-2.jpg');
});

test('안내 문구', () => {
  expect(savedText(1, 1)).toBe('사진을 저장했어요.');
  expect(savedText(2, 3)).toBe('사진 3장 중 2장만 저장했어요.');
  expect(savedText(0, 3)).toContain('저장하지 못했어요');
});
