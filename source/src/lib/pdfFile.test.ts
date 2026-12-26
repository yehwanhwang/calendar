import { describe, expect, it } from 'vitest';
import { PDF_NAME_MAX, looksPdf, pdfName, pdfSize } from './pdfFile';

describe('PDF 이름·크기 (앱 PdfFileTest 와 같은 값)', () => {
  it('이름: 폴더·제어 문자를 빼고 끝은 .pdf', () => {
    expect(pdfName('제주 항공권.pdf')).toBe('제주 항공권.pdf');
    expect(pdfName('예약.PDF')).toBe('예약.pdf');
    expect(pdfName('../../etc/영수증')).toBe('영수증.pdf');
    expect(pdfName('C:\\문서\\표.pdf')).toBe('표.pdf');
    expect(pdfName('a\u202efdp.exe\n.pdf')).toBe('afdp.exe.pdf');
    expect(pdfName(' .pdf ')).toBe('PDF.pdf');
    expect(pdfName('가'.repeat(300))).toHaveLength(PDF_NAME_MAX);
  });
  it('크기', () => {
    expect(pdfSize(10)).toBe('1KB');
    expect(pdfSize(340 * 1024)).toBe('340KB');
    expect(pdfSize(1.2 * 1024 * 1024)).toBe('1.2MB');
    expect(pdfSize(20 * 1024 * 1024)).toBe('20MB');
  });
  it('앞부분에 %PDF- 가 있어야 PDF', () => {
    const b = (s: string) => new TextEncoder().encode(s);
    expect(looksPdf(b('%PDF-1.7\n'))).toBe(true);
    expect(looksPdf(b('\ufeff%PDF-1.4'))).toBe(true);
    expect(looksPdf(b('<html>'))).toBe(false);
    expect(looksPdf(new Uint8Array(0))).toBe(false);
  });
});
