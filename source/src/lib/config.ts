export interface AppConfig {
  /** Apps Script 웹 앱 주소 (…/exec) */
  apiUrl: string;
  /** 카카오 REST API 키 (로그인 주소에 그대로 보이는 공개 값) */
  kakaoRestKey: string;
  /** 개발용: 카카오 대신 쓸 로그인 화면 주소 */
  kakaoAuthUrl?: string;
}

declare global {
  interface Window {
    APP_CONFIG?: Partial<AppConfig>;
  }
}

const fromWindow: Partial<AppConfig> = (typeof window !== 'undefined' && window.APP_CONFIG) || {};
const env = import.meta.env;
const filled = (v: string | undefined) => (v && !/YOUR[_-]/.test(v) ? v : '');

export const config: AppConfig = {
  apiUrl: filled(fromWindow.apiUrl) || env.VITE_API_URL || '',
  kakaoRestKey: filled(fromWindow.kakaoRestKey) || env.VITE_KAKAO_REST_KEY || '',
  kakaoAuthUrl: fromWindow.kakaoAuthUrl,
};

/** 서버 주소나 카카오 키가 없으면 예시 데이터로 도는 미리보기 */
export const isDemo = !config.apiUrl || !config.kakaoRestKey;
