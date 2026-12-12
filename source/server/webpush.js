// 웹 푸시 한 건 만들기 (RFC 8291 aes128gcm + RFC 8292 VAPID).
// Apps Script 에는 WebCrypto 가 없어서 순수 자바스크립트(noble)로 한다. 무작위 바이트는 부르는 쪽이 준다.
import { p256 } from '@noble/curves/nist.js';
import { gcm } from '@noble/ciphers/aes.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { b64url, concat, fromB64url, utf8 } from './util.js';

const hm = (key, data) => hmac(sha256, key, data);

function secretKey(random) {
  for (let i = 0; i < 10; i++) {
    const k = random(32);
    if (p256.utils.isValidSecretKey(k)) return k;
  }
  throw new Error('no_key');
}

/** 받는 쪽 키로 암호화한 본문 */
export function encrypt(sub, payloadBytes, random, fixed = {}) {
  const uaPublic = fromB64url(sub.keys.p256dh);
  const auth = fromB64url(sub.keys.auth);
  const salt = fixed.salt ?? random(16);
  const asPrivate = fixed.asPrivate ?? secretKey(random);
  const asPublic = p256.getPublicKey(asPrivate, false);
  const shared = p256.getSharedSecret(asPrivate, uaPublic, true).slice(1);

  const prkKey = hm(auth, shared);
  const ikm = hm(prkKey, concat(utf8('WebPush: info'), Uint8Array.of(0), uaPublic, asPublic, Uint8Array.of(1)));
  const prk = hm(salt, ikm);
  const cek = hm(prk, concat(utf8('Content-Encoding: aes128gcm'), Uint8Array.of(0, 1))).slice(0, 16);
  const nonce = hm(prk, concat(utf8('Content-Encoding: nonce'), Uint8Array.of(0, 1))).slice(0, 12);
  const cipher = gcm(cek, nonce).encrypt(concat(payloadBytes, Uint8Array.of(2)));
  const header = concat(salt, Uint8Array.of(0, 0, 16, 0), Uint8Array.of(65), asPublic);
  return concat(header, cipher);
}

/** VAPID 서명 (Authorization 헤더 값) */
export function vapidHeader(endpoint, vapid, nowSec) {
  const aud = /^(https?:\/\/[^/]+)/.exec(endpoint)[1];
  const head = b64url(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url(utf8(JSON.stringify({ aud, exp: nowSec + 12 * 3600, sub: vapid.subject })));
  const sig = p256.sign(utf8(`${head}.${claims}`), fromB64url(vapid.privateKey), { prehash: true, lowS: true, extraEntropy: false });
  return `vapid t=${head}.${claims}.${b64url(sig)}, k=${vapid.publicKey}`;
}

/** UrlFetchApp 로 보낼 요청 하나 */
export function pushRequest(sub, message, vapid, random, nowSec) {
  const body = encrypt(sub, utf8(JSON.stringify(message)), random);
  return {
    url: sub.endpoint,
    method: 'post',
    headers: {
      Authorization: vapidHeader(sub.endpoint, vapid, nowSec),
      TTL: '86400',
      Urgency: 'normal',
      'Content-Encoding': 'aes128gcm',
    },
    contentType: 'application/octet-stream',
    payload: body,
  };
}

/** 공개 키가 비밀 키와 짝이 맞는지 (설정 점검용) */
export function vapidPairOk(vapid) {
  try {
    return b64url(p256.getPublicKey(fromB64url(vapid.privateKey), false)) === vapid.publicKey;
  } catch {
    return false;
  }
}

/** 새 알림 키 한 쌍 */
export function makeVapidKeys(random) {
  const d = secretKey(random);
  return { privateKey: b64url(d), publicKey: b64url(p256.getPublicKey(d, false)) };
}
