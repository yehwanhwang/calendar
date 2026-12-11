// 서비스 이름과 소개 문구를 한 곳에 둔다. 이름을 바꾸면 여기와 앱(native-app/app/build.gradle.kts 의 brandName)만 고친다.
// index.html 제목, manifest, 알림(sw.js) 기본 제목은 vite.config.ts 가 빌드할 때 BRAND_NAME 으로 채운다.
export const BRAND_NAME = '커플 캘린더';
export const BRAND_TAGLINE = '둘이 함께 쓰는 일정, 대화, 사진 일기';

export const WEB_URL = 'https://calendar.vizney.com/';
export const STORE_URL = 'https://play.google.com/store/apps/details?id=com.vizney.calendar';
export const PRIVACY_URL = 'https://calendar.vizney.com/privacy/';
export const TERMS_URL = 'https://calendar.vizney.com/terms/';

/** 초대 코드: 6자리, 헷갈리는 0·O·1·I 는 뺀 글자 (서버와 같게) */
export const INVITE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INVITE_LENGTH = 6;

/** 넣은 코드 다듬기: 띄어쓰기·하이픈은 빼고 대문자로, 쓰지 않는 글자는 버린다 */
export const normalizeInvite = (code: string) =>
  [...code.toUpperCase()].filter((c) => INVITE_CHARS.includes(c)).join('').slice(0, INVITE_LENGTH);

/** 짝에게 보낼 초대 문구 */
export const inviteMessage = (code: string, from: string) =>
  `${from.trim() || '짝'}님이 ${BRAND_NAME}에 초대했어요.\n` +
  `앱을 설치하고 카카오로 로그인한 뒤 초대 코드 ${code} 를 넣어 주세요.\n` +
  `앱: ${STORE_URL}\n` +
  `컴퓨터: ${WEB_URL}#/join?code=${code}`;

/** '12월 18일' (ISO 시각 → 이 기기 시간대 날짜) */
export function dayLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
