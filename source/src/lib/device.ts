// 카카오톡 같은 앱 안 화면에서 열렸으면 폰의 브라우저로 넘긴다 (비상연락망과 같은 방식).
// 앱 안 화면은 홈 화면에 추가와 알림이 안 되고, 로그인도 따로 남는다.
import { isNativeApp } from './native';

const ua = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent || '');

export const isKakaoInApp = () => /KAKAOTALK/i.test(ua());
export const isAndroid = () => /Android/i.test(ua());
// 우리 안드로이드 앱도 안쪽 화면(wv)이지만, 그건 넘기지 않는다
export const isInApp = () =>
  !isNativeApp() &&
  (isKakaoInApp() ||
  /; wv\)/.test(ua()) ||
  /NAVER\(inapp|Instagram|FBAN|FBAV|FB_IAB|Line\/|DaumApps|BAND\//i.test(ua()) ||
  (/iPhone|iPad|iPod/.test(ua()) && !/Safari\//.test(ua())));

/** 앱 안 화면에서 폰의 브라우저로 나가는 주소들(앞에서부터 해 본다). 나갈 길이 없으면 []. */
export function waysOut(url = location.href): string[] {
  const kakao = `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
  if (isAndroid() && isInApp()) {
    const chrome = `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end`;
    return isKakaoInApp() ? [chrome, kakao] : [chrome];
  }
  if (isKakaoInApp() && !isNativeApp()) return [kakao];
  return [];
}

const LEFT_KEY = 'couple.left';

/** 이 탭에서 한 번만 넘어가 본다. @returns 넘어가는 중이면 true */
export function leaveInApp(): boolean {
  const ways = waysOut();
  if (!ways.length) return false;
  try {
    const s = sessionStorage.getItem(LEFT_KEY);
    if (s === 'stay' || s === 'left') return false;
    sessionStorage.setItem(LEFT_KEY, 'left');
  } catch {
    return false;
  }
  openWays(ways);
  return true;
}

export function openWays(ways = waysOut()) {
  ways.forEach((href, i) =>
    window.setTimeout(() => {
      if (i === 0 || !document.hidden) location.href = href;
    }, i * 1500),
  );
}

export function stayInApp() {
  try {
    sessionStorage.setItem(LEFT_KEY, 'stay');
  } catch {
    /* 무시 */
  }
}
