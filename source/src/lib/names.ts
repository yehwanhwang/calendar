// 사람 이름: 카카오 이름이 '황예환'처럼 성까지 붙어 오면 '예환'으로 부른다(2026-12-16 사용자 요청).
// 웹·서버 공용(server/directory.js 가 가져다 쓴다). 앱은 서버가 바꾼 이름을 그대로 받는다.

/** 흔한 한 글자 성. 세 글자 한글 이름의 첫 글자가 이 중 하나면 성으로 본다('곰돌이' 같은 별명은 그대로). */
const SURNAMES = new Set(
  '김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예경봉사부가복태목형피두감음빈동온호범좌'.split(''),
);
/** 두 글자 성. 네 글자 한글 이름이 이것으로 시작하면 앞 두 글자를 뺀다. */
const DOUBLE_SURNAMES = ['남궁', '제갈', '선우', '독고', '황보', '사공', '서문', '동방'];

/**
 * 성을 뺀 부르는 이름. 한글 세 글자(흔한 성으로 시작)나 두 글자 성 + 두 글자만 줄인다.
 * 두 글자·영문·별명은 그대로. 여러 번 불러도 같다.
 */
export function givenName(name: string | null | undefined): string {
  const n = String(name ?? '').trim();
  if (!/^[가-힣]+$/.test(n)) return n;
  if (n.length === 4 && DOUBLE_SURNAMES.includes(n.slice(0, 2))) return n.slice(2);
  if (n.length === 3 && SURNAMES.has(n[0])) return n.slice(1);
  return n;
}
