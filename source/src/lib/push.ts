import { isDemo } from './config';
import { b64urlToBytes } from './b64';
import type { Repo } from './repo';
import { enableNativePush, isNativeApp } from './native';

export type PushResult = 'ok' | 'demo' | 'no-key' | 'ios-home' | 'unsupported' | 'denied' | 'not-ready';

export function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent);
}

export function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  // 앱에서는 알림을 앱이 받으니 서비스 워커를 쓰지 않는다
  if (isDemo || isNativeApp() || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('./sw.js');
  } catch {
    return null;
  }
}

export function pushState(): 'on' | 'off' | 'unsupported' {
  if (isNativeApp()) return 'on'; // 앱은 로그인하면 알아서 켠다(설정에서 다시 켤 수도 있다)
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  return Notification.permission === 'granted' ? 'on' : 'off';
}

/** 이 기기에서 알림을 켜고 구독 정보를 저장한다 */
export async function enablePush(repo: Repo): Promise<PushResult> {
  if (isDemo) return 'demo';
  if (isNativeApp()) return enableNativePush((fcmToken) => repo.savePushSubscription({ fcmToken }));
  const key = repo.vapidPublicKey?.();
  if (!key) return 'no-key';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isIOS() && !isStandalone() ? 'ios-home' : 'unsupported';
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';
  const reg = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64urlToBytes(key),
    });
  }
  await repo.savePushSubscription(sub.toJSON());
  return 'ok';
}
