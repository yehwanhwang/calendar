// 안드로이드 앱(Capacitor)으로 열렸을 때만 쓰는 것들.
// 앱은 calendar.vizney.com 을 그대로 열고, 화면 안에 앱 기능(window.Capacitor)을 넣어 준다.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/** 안드로이드 앱 안에서 열렸나 */
export const isNativeApp = (): boolean => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

/** 앱 받는 주소 (GitHub Releases 의 최신 APK) */
export const APK_URL = 'https://github.com/yehwanhwang/calendar/releases/latest/download/calendar.apk';

/** 뒤로 버튼을 화면이 다루는 기능(@capacitor/app)이 없는 옛 앱인가 — 이 앱에서는 뒤로 버튼이 앱을 그냥 닫는다 */
export const needsAppUpdate = (): boolean => {
  try {
    return isNativeApp() && !Capacitor.isPluginAvailable('App');
  } catch {
    return false;
  }
};

interface KakaoLoginPlugin {
  login(): Promise<{ accessToken: string }>;
  logout(): Promise<void>;
}
interface AppInfoPlugin {
  get(): Promise<{ pushReady: boolean; version: string }>;
}

const KakaoLogin = registerPlugin<KakaoLoginPlugin>('KakaoLogin');
const AppInfo = registerPlugin<AppInfoPlugin>('AppInfo');

let info: Promise<{ pushReady: boolean; version: string }> | null = null;
export const appInfo = () => (info ??= AppInfo.get().catch(() => ({ pushReady: false, version: '' })));

/** 카카오톡(없으면 카카오계정)으로 로그인하고 카카오 액세스 토큰을 받는다. 취소하면 'cancelled' 오류. */
export async function kakaoLogin(): Promise<string> {
  try {
    const r = await KakaoLogin.login();
    if (!r?.accessToken) throw new Error('login_failed');
    return r.accessToken;
  } catch (e) {
    const err = e as { code?: string; message?: string };
    // 취소가 아니면 카카오 SDK 가 준 까닭을 그대로 넘겨 화면에 보여 준다
    throw new Error(err?.code === 'cancelled' ? 'cancelled' : String(err?.message || 'login_failed').slice(0, 160));
  }
}

export async function kakaoLogout(): Promise<void> {
  try {
    await KakaoLogin.logout();
  } catch {
    /* 카카오 쪽 로그아웃이 안 돼도 이 앱에서는 로그아웃 */
  }
}

export type NativePushResult = 'ok' | 'denied' | 'not-ready';

/** 앱 알림 켜기: 권한을 묻고, 이 폰의 알림 주소(FCM 토큰)를 받아 save 로 넘긴다 */
export async function enableNativePush(save: (fcmToken: string) => Promise<void>): Promise<NativePushResult> {
  if (!(await appInfo()).pushReady) return 'not-ready';
  const { PushNotifications } = await import('@capacitor/push-notifications');
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive !== 'granted' && perm.receive !== 'denied') perm = await PushNotifications.requestPermissions();
  if (perm.receive !== 'granted') return 'denied';
  await PushNotifications.createChannel({
    id: 'updates',
    name: '일정·댓글',
    description: '상대방이 일정을 바꾸거나 댓글을 달면 알려 줘요.',
    importance: 4,
    visibility: 1,
    vibration: true,
  }).catch(() => undefined);

  const handles: PluginListenerHandle[] = [];
  let timer = 0;
  try {
    let got!: (token: string) => void;
    let failed!: (e: Error) => void;
    const token = new Promise<string>((resolve, reject) => {
      got = resolve;
      failed = reject;
    });
    // 받을 곳을 먼저 붙이고 나서 등록한다
    handles.push(await PushNotifications.addListener('registration', (t) => got(t.value)));
    handles.push(await PushNotifications.addListener('registrationError', (e) => failed(new Error(e.error || 'push_failed'))));
    timer = window.setTimeout(() => failed(new Error('push_timeout')), 20_000);
    await PushNotifications.register();
    await save(await token);
    return 'ok';
  } finally {
    window.clearTimeout(timer);
    handles.forEach((h) => void h.remove());
  }
}

interface AppPlugin {
  addListener(event: 'backButton', cb: () => void): Promise<PluginListenerHandle>;
  minimizeApp(): Promise<void>;
  exitApp(): Promise<void>;
}
const AppPlugin = registerPlugin<AppPlugin>('App');

/**
 * 안드로이드 뒤로 버튼을 화면이 직접 다룬다(@capacitor/app 이 들어간 앱부터).
 * 예전 앱에는 이 기능이 없어 조용히 넘어간다.
 */
export async function onBackButton(handler: () => void): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await AppPlugin.addListener('backButton', handler);
  } catch {
    /* 예전 앱 */
  }
}

/** 앱을 끄지 않고 뒤로 보낸다(다시 열 때 바로 뜬다) */
export async function minimizeApp(): Promise<void> {
  try {
    await AppPlugin.minimizeApp();
  } catch {
    await AppPlugin.exitApp().catch(() => undefined);
  }
}

/** 알림을 눌러 앱이 열리면 그 일정으로 간다. data.url 은 './#/event/…' 꼴 */
export async function onNotificationTap(open: (path: string) => void): Promise<void> {
  if (!(await appInfo()).pushReady) return;
  const { PushNotifications } = await import('@capacitor/push-notifications');
  await PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
    const url = String((a.notification?.data as { url?: string } | undefined)?.url ?? '');
    const path = url.includes('#') ? url.slice(url.indexOf('#') + 1) : '/';
    open(path.startsWith('/') ? path : '/');
  });
}
