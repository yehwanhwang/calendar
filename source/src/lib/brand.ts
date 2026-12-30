// 서비스 이름과 소개 문구를 한 곳에 둔다. 이름을 바꾸면 여기와 앱(native-app/app/build.gradle.kts 의 brandName)만 고친다.
// index.html 제목, manifest, 알림(sw.js) 기본 제목은 vite.config.ts 가 빌드할 때 BRAND_NAME 으로 채운다.
export const BRAND_NAME = '캘린더';
export const BRAND_TAGLINE = '일정·할 일·메모·사진 일기를 한 곳에. 원하면 한 사람과 같이 써요.';

export const WEB_URL = 'https://calendar.vizney.com/';
export const PRIVACY_URL = 'https://calendar.vizney.com/privacy/';
export const TERMS_URL = 'https://calendar.vizney.com/terms/';
/** 이용약관·개인정보처리방침 페이지가 사이트에 올라갔는지. 올라가기 전에는 동의 문구와 링크를 보이지 않는다(release-legal 을 합칠 때 true 로). */
export const LEGAL_PAGES_LIVE = false;

const STORE_URL = 'https://play.google.com/store/apps/details?id=com.vizney.calendar';
const APK_URL = 'https://github.com/yehwanhwang/calendar/releases/latest/download/calendar.apk';
/** 플레이 스토어에 공개됐는지. 공개 전에는 '앱 받기'가 지금처럼 APK 로 간다(공개하면 true 로). */
export const STORE_LIVE = false;
export const APP_DOWNLOAD_URL = STORE_LIVE ? STORE_URL : APK_URL;

/** 초대 코드: 6자리, 헷갈리는 0·O·1·I 는 뺀 글자 (서버와 같게) */
export const INVITE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INVITE_LENGTH = 6;

/** 넣은 코드 다듬기: 띄어쓰기·하이픈은 빼고 대문자로, 쓰지 않는 글자는 버린다 */
export const normalizeInvite = (code: string) =>
  [...code.toUpperCase()].filter((c) => INVITE_CHARS.includes(c)).join('').slice(0, INVITE_LENGTH);

/** 초대 링크: 앱이 깔린 폰은 앱이 바로 열고(앱 AndroidManifest), 아니면 웹이 코드를 채워 연다(public/invite/). # 뒤가 아니라 ? 뒤에 둬 카카오톡 안 화면에서 크롬으로 넘어가도 남는다. */
export const inviteLink = (code: string) => `${WEB_URL}invite/?invite=${code}`;

/** 함께 쓸 사람에게 보낼 초대 문구 */
export const inviteMessage = (code: string, from: string) =>
  `${from.trim() ? `${from.trim()}님이` : '함께 쓰자고'} ${BRAND_NAME}에 초대했어요.\n` +
  `아래 주소를 열어 카카오로 로그인하면 같은 캘린더를 써요.\n` +
  `${inviteLink(code)}\n` +
  `초대 코드: ${code}`;

const INVITE_KEY = 'couple.invite';
const INVITE_KEEP_MS = 24 * 60 * 60 * 1000;

/**
 * 초대 링크(?invite=코드)로 들어왔으면 코드를 이 기기에 적어 두고 주소에서는 뗀다.
 * 카카오 로그인으로 주소가 바뀌어도 남는다. 하루가 지난 것은 버린다.
 */
export function pendingInvite(): string {
  try {
    const url = new URL(window.location.href);
    const fromLink = normalizeInvite(url.searchParams.get('invite') ?? '');
    if (fromLink.length === INVITE_LENGTH) {
      localStorage.setItem(INVITE_KEY, JSON.stringify({ code: fromLink, at: Date.now() }));
      url.searchParams.delete('invite');
      window.history.replaceState(window.history.state, '', url.toString());
      return fromLink;
    }
    const saved = JSON.parse(localStorage.getItem(INVITE_KEY) || 'null');
    if (saved && typeof saved.code === 'string' && Date.now() - saved.at < INVITE_KEEP_MS) return normalizeInvite(saved.code);
  } catch {
    /* 저장소를 못 쓰면 링크의 코드 없이 */
  }
  return '';
}

export function clearPendingInvite() {
  try {
    localStorage.removeItem(INVITE_KEY);
  } catch {
    /* 무시 */
  }
}

/** 이름 뒤에 '님'을 붙인다. 아직 함께 쓰는 사람이 없으면 '상대방'(받침이 있어 '이·과·은'이 그대로 붙는다). */
export const partnerCall = (name: string | null | undefined) => (name?.trim() ? `${name.trim()}님` : '상대방');

/** '12월 18일' (ISO 시각 → 이 기기 시간대 날짜) */
export function dayLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
