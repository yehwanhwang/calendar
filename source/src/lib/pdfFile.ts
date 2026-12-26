// 일정 대화에 올리는 PDF(예약 확인서·항공권 등). 서버(server/couple.js)와 화면이 같이 쓰고, 앱 domain/PdfFile.kt 와 같게 둔다.

/** 한 개 최대 크기 */
export const PDF_MAX = 20 * 1024 * 1024;
/** 한 번에 고르는 수(하나마다 말 하나) */
export const PDF_PER_PICK = 5;
/** 폰에 저장할 때 파일 이름 한도(255바이트) 안에 드는 길이 */
export const PDF_NAME_MAX = 64;

export interface PdfFile {
  /** 저장소 파일 id */
  id: string;
  name: string;
  /** 바이트 */
  size: number;
}

/** 이름에서 폴더·제어 문자를 빼고 너무 길면 줄인다. 끝은 늘 .pdf */
export function pdfName(raw: string): string {
  const base = (raw.split(/[\\/]/).pop() ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .replace(/\.pdf$/i, '')
    .trim();
  return `${Array.from(base || 'PDF').slice(0, PDF_NAME_MAX - 4).join('')}.pdf`;
}

/** 카드에 적는 크기: 340KB, 1.2MB */
export function pdfSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  return `${(Math.round((bytes / 1024 / 1024) * 10) / 10).toString()}MB`;
}

/** 앞부분에 %PDF- 가 있는지(이름만 .pdf 인 다른 파일을 거른다) */
export function looksPdf(head: Uint8Array): boolean {
  const s = String.fromCharCode(...head.subarray(0, 1024));
  return s.includes('%PDF-');
}

/** 알림·검색·AI 가 읽는 글이자 PDF 를 모르는 옛 앱에 보이는 글. 새 화면은 이 글 대신 카드를 보인다 */
export const pdfBody = (f: Pick<PdfFile, 'name'>) => `PDF: ${f.name}`;
