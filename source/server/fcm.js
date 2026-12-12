// 안드로이드 앱 알림(FCM HTTP v1)에 쓸 구글 액세스 토큰.
// 파이어베이스 서비스 계정 JSON(스크립트 속성 FCM_SERVICE_ACCOUNT)으로 JWT 를 서명해 바꾼다. 50분 동안 캐시한다.
import { b64url, utf8 } from './util.js';

const CACHE_KEY = 'fcm_access_token';

export function fcmAccessToken({ serviceAccount, cache, now, sign, fetch, log }) {
  if (!serviceAccount) return null;
  let sa;
  try {
    sa = JSON.parse(serviceAccount);
  } catch {
    log('FCM_SERVICE_ACCOUNT 가 JSON 이 아니에요');
    return null;
  }
  if (!sa.client_email || !sa.private_key || !sa.project_id) return null;
  const cached = cache && cache.get(CACHE_KEY);
  if (cached) return { accessToken: cached, projectId: sa.project_id };
  const iat = Math.floor(now / 1000);
  const head = b64url(utf8(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = b64url(
    utf8(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 })),
  );
  const jwt = `${head}.${claims}.${b64url(sign(`${head}.${claims}`, sa.private_key))}`;
  const r = fetch({
    url: 'https://oauth2.googleapis.com/token',
    method: 'post',
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt },
  });
  let token = null;
  try {
    token = JSON.parse(r.text).access_token;
  } catch {
    /* 아래 */
  }
  if (r.code !== 200 || !token) {
    log(`FCM 토큰 실패 ${r.code} ${String(r.text).slice(0, 200)}`);
    return null;
  }
  if (cache) cache.put(CACHE_KEY, token, 50 * 60);
  return { accessToken: token, projectId: sa.project_id };
}

/** 클라우드플레어용: 서명과 인터넷이 비동기다. cache = { get(), put(token, sec) } */
export async function fcmAccessTokenAsync({ serviceAccount, cache, now, sign, fetch, log }) {
  if (!serviceAccount) return null;
  let sa;
  try {
    sa = JSON.parse(serviceAccount);
  } catch {
    log('FCM_SERVICE_ACCOUNT 가 JSON 이 아니에요');
    return null;
  }
  if (!sa.client_email || !sa.private_key || !sa.project_id) return null;
  const cached = cache && cache.get();
  if (cached) return { accessToken: cached, projectId: sa.project_id };
  const iat = Math.floor(now / 1000);
  const head = b64url(utf8(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = b64url(
    utf8(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 })),
  );
  const jwt = `${head}.${claims}.${b64url(await sign(`${head}.${claims}`, sa.private_key))}`;
  const r = await fetch({ url: 'https://oauth2.googleapis.com/token', method: 'post', payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt } });
  let token = null;
  try {
    token = JSON.parse(r.text).access_token;
  } catch {
    /* 아래 */
  }
  if (r.code !== 200 || !token) {
    log(`FCM 토큰 실패 ${r.code} ${String(r.text).slice(0, 200)}`);
    return null;
  }
  if (cache) cache.put(token, 50 * 60);
  return { accessToken: token, projectId: sa.project_id };
}
