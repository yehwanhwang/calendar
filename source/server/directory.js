// 디렉터리: 로그인·세션, 사용자, 커플 목록, 초대 코드. 커플 데이터는 들고 있지 않고 커플 저장소(couple.js)에 일을 시킨다.
//
// env = {
//   store: { rows(t), get(t, id), put(t, id, data, summary), remove(t, id), rev(), flush() },
//   lock(fn), now(), random(n), prop(name), fetch(req) → Promise<{code, text}>, log(msg),
//   couple(coupleId) → { call(op, args) → Promise }    // couple.js 의 internal
// }
// 규칙: 결정과 저장은 await 없이 한 번에 끝내고(다른 요청이 끼어들 틈이 없게), 바깥 일(카카오·커플 저장소)은 그 앞이나 뒤에 한다.
import { b64url, sha256hex } from './util.js';
import { makeVapidKeys } from './webpush.js';
import { AppError, fail } from './errors.js';
import { ROLES } from './couple.js';
import { givenName } from '../src/lib/names.ts';

const DAY = 86400000;
const SESSION_DAYS = 365;
/** 쓰고 있으면 로그인 기한을 다시 1년으로 늘린다(하루에 한 번쯤만 적게, 이만큼 지났을 때) */
const RENEW_DAYS = 7;
/** 짝 해제·계정 삭제 뒤 내보내기·복구할 수 있는 기간 */
export const GRACE_DAYS = 30;
export const INVITE_DAYS = 7;
const INVITE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const JOIN_TRIES = 10;
const JOIN_WINDOW = 3600000;
/** 카카오 개발자 앱의 앱 ID. 설정 KAKAO_APP_ID 로 바꿀 수 있다. */
const DEFAULT_KAKAO_APP_ID = '1683142';
export const DIRECTORY_FNS = [
  'login',
  'loginKakaoToken',
  'logout',
  'me',
  'createCouple',
  'joinCouple',
  'newInviteCode',
  'leaveCouple',
  'restoreCouple',
  'exportData',
  'exportPhotos',
  'deleteAccount',
  'saveName',
];

const text = (v, max, name) => {
  if (v == null) return '';
  if (typeof v !== 'string' || v.length > max) fail(`bad_input:${name}`);
  return v.trim();
};
const sessionKey = (token) => sha256hex(token).slice(0, 40);

export function createDirectory(env) {
  const { store } = env;
  const iso = (ms) => new Date(ms).toISOString();
  const nowIso = () => iso(env.now());
  const data = (t, id) => {
    const r = store.get(t, id);
    return r && !r.deleted ? r.data : null;
  };
  const newKey = (n = 16) => b64url(env.random(n));
  const lock = (fn) => {
    let out;
    env.lock(() => {
      out = fn();
      store.flush();
    });
    return out;
  };

  // ---- 세션 ----
  function auth(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) fail('not_authenticated');
    const s = data('sessions', sessionKey(token));
    if (!s || Date.parse(s.expiresAt) < env.now()) fail('not_authenticated');
    return s;
  }

  /** 앱을 열 때마다(me) 로그인 기한을 늘린다: 쓰는 동안에는 1년이 지나도 풀리지 않는다 */
  function renew(token, s) {
    if (Date.parse(s.expiresAt) - env.now() > (SESSION_DAYS - RENEW_DAYS) * DAY) return;
    lock(() => store.put('sessions', sessionKey(token), { ...s, expiresAt: iso(env.now() + SESSION_DAYS * DAY) }, s.name ?? ''));
  }

  /** 사용자 정보. 옛 서버에서 옮겨 온 세션처럼 아직 없으면 만든다(저장은 부르는 쪽이). */
  const userOf = (s) => data('users', s.userId) ?? { userId: s.userId, name: s.name || '', coupleId: null, ended: null, sessions: [], createdAt: nowIso() };
  const saveUser = (u) => store.put('users', u.userId, u, `${u.name} ${u.coupleId ?? ''}`);
  const saveCouple = (c) => store.put('couples', c.id, c, `${c.state} ${c.members.map((m) => m.name).join(', ')}`);

  function startSession(kakaoUser) {
    const nickname = String(kakaoUser.kakao_account?.profile?.nickname ?? kakaoUser.properties?.nickname ?? '').slice(0, 20);
    const userId = `k${kakaoUser.id}`;
    const token = newKey(32);
    const key = sessionKey(token);
    const expiresAt = iso(env.now() + SESSION_DAYS * DAY);
    lock(() => {
      store.put('sessions', key, { userId, name: nickname, expiresAt }, nickname);
      const u = userOf({ userId, name: nickname });
      // 오래된 세션은 정리한다(사용자별 목록은 계정 삭제 때 쓴다)
      const keep = (u.sessions ?? []).filter((k) => {
        const s = data('sessions', k);
        if (s && Date.parse(s.expiresAt) > env.now()) return true;
        if (s) store.remove('sessions', k);
        return false;
      });
      const all = [...keep, key];
      // 기기가 스물을 넘으면 가장 오래된 로그인부터 끝낸다(목록에서만 빼면 계정 삭제 때 남는다)
      for (const k of all.slice(0, -20)) store.remove('sessions', k);
      saveUser({ ...u, name: u.name || nickname, sessions: all.slice(-20) });
    });
    return { token, expires_at: expiresAt, user: { id: userId, name: nickname } };
  }

  const json = (r) => {
    try {
      return JSON.parse(r.text);
    } catch {
      return null;
    }
  };

  async function kakaoLogin(p) {
    const key = env.prop('KAKAO_REST_KEY');
    if (!key) fail('server_not_ready');
    const code = text(p.code, 1000, 'code') || fail('bad_input:code');
    const redirect = text(p.redirect_uri, 500, 'redirect_uri') || fail('bad_input:redirect_uri');
    const site = env.prop('SITE_URL');
    if (site && site !== redirect) fail('bad_input:redirect_uri');
    const form = { grant_type: 'authorization_code', client_id: key, redirect_uri: redirect, code };
    const secret = env.prop('KAKAO_CLIENT_SECRET');
    if (secret) form.client_secret = secret;
    const tok = await env.fetch({ url: 'https://kauth.kakao.com/oauth/token', method: 'post', payload: form });
    const access = json(tok)?.access_token;
    if (tok.code !== 200 || !access) {
      env.log(`카카오 로그인 실패 ${tok.code} ${(/"error_code"\s*:\s*"([^"]+)"/.exec(tok.text) || [])[1] || ''}`);
      fail('login_failed');
    }
    const me = await env.fetch({ url: 'https://kapi.kakao.com/v2/user/me', method: 'get', headers: { Authorization: `Bearer ${access}` } });
    const user = json(me);
    if (me.code !== 200 || !user?.id) fail('login_failed');
    return startSession(user);
  }

  /** 안드로이드 앱: 카카오톡으로 받은 액세스 토큰이 우리 카카오 앱 것인지 확인한다 */
  async function kakaoTokenLogin(p) {
    const access = text(p.accessToken, 400, 'accessToken') || fail('bad_input:accessToken');
    const headers = { Authorization: `Bearer ${access}` };
    const info = await env.fetch({ url: 'https://kapi.kakao.com/v1/user/access_token_info', method: 'get', headers });
    const appId = String(json(info)?.app_id ?? '');
    const want = env.prop('KAKAO_APP_ID') || DEFAULT_KAKAO_APP_ID;
    if (info.code !== 200 || appId !== want) {
      env.log(`앱 로그인 실패 ${info.code} app_id=${appId}`);
      fail('login_failed');
    }
    const me = await env.fetch({ url: 'https://kapi.kakao.com/v2/user/me', method: 'get', headers });
    const user = json(me);
    if (me.code !== 200 || !user?.id) fail('login_failed');
    return startSession(user);
  }

  // ---- 초대 코드 ----
  function newCode() {
    for (let i = 0; i < 20; i++) {
      const code = Array.from(env.random(6), (b) => INVITE_ABC[b & 31]).join('');
      if (!data('invites', code)) return code;
    }
    throw new Error('no_code');
  }
  const cleanCode = (v) => (typeof v === 'string' ? v.toUpperCase().replace(/[\s-]/g, '') : '');

  /** 커플에 새 초대 코드를 붙인다(예전 코드는 끝). 잠금 안에서 부른다. */
  function issueInvite(c) {
    if (c.inviteCode) store.remove('invites', c.inviteCode);
    const code = newCode();
    const expiresAt = iso(env.now() + INVITE_DAYS * DAY);
    store.put('invites', code, { code, coupleId: c.id, expiresAt }, c.id);
    return { ...c, inviteCode: code, inviteExpiresAt: expiresAt };
  }

  function coupleView(c) {
    const full = c.members.length >= 2;
    return {
      id: c.id,
      full,
      inviteCode: full ? null : c.inviteCode,
      inviteExpiresAt: full ? null : c.inviteExpiresAt,
      members: c.members.map((m) => ({ userId: m.userId, role: m.role, name: m.name })),
    };
  }

  /**
   * 들어올 때의 이름. 화면에서 따로 적은 이름이면 그대로(nameSet), 카카오 이름이면 성을 뺀다('황예환' → '예환').
   */
  function joinName(p, s) {
    const typed = text(p.name, 20, 'name');
    if (typed && typed !== s.name) return { name: typed, nameSet: true };
    return { name: givenName(typed || s.name) || '나' };
  }

  /**
   * 예전에 카카오 이름 그대로 들어온 사람을 성 뺀 이름으로 바꾼다(직접 정한 이름은 그대로).
   * 커플 저장소의 사람 줄·그 사람 이름을 딴 카테고리도 같이 바꿔, 옛 앱도 다음 동기화에 받는다.
   */
  async function shortenNames(c) {
    const todo = c.members.filter((m) => !m.nameSet && givenName(m.name) && givenName(m.name) !== m.name);
    if (todo.length === 0) return c;
    const next = lock(() => {
      const fresh = data('couples', c.id);
      const out = { ...fresh, members: fresh.members.map((m) => (todo.some((t) => t.userId === m.userId) && !m.nameSet ? { ...m, name: givenName(m.name) } : m)) };
      saveCouple(out);
      return out;
    });
    for (const m of todo) await env.couple(c.id).call('rename', { userId: m.userId, name: givenName(m.name) });
    return next;
  }

  /** 짝 해제 뒤 기다리는 중인 커플(내보내기·복구 가능) */
  function endedOf(u) {
    if (!u.ended) return null;
    const c = data('couples', u.ended.coupleId);
    if (!c) return null;
    // 상대가 먼저 되살려 두었다: restoreCouple 로 바로 들어갈 수 있다
    if (c.state === 'active' && c.restoredFrom && c.members.length < 2 && (c.formerMembers ?? []).some((f) => f.userId === u.userId)) {
      return { ...u.ended, restorable: true, partnerRestored: true };
    }
    if (c.state !== 'ended' || Date.parse(c.purgeAt) < env.now()) return null;
    return { ...u.ended, purgeAt: c.purgeAt, restorable: c.restorable === true, partnerRestored: false };
  }

  const activeCouple = (u) => {
    const c = u.coupleId ? data('couples', u.coupleId) : null;
    return c && c.state === 'active' && c.members.some((m) => m.userId === u.userId) ? c : null;
  };

  /** 커플을 끝낸다(잠금 안에서). 두 사람 모두 접근이 끊기고 GRACE_DAYS 뒤 지운다. */
  function endCouple(c, by, reason) {
    const endedAt = nowIso();
    const purgeAt = iso(env.now() + GRACE_DAYS * DAY);
    if (c.inviteCode) store.remove('invites', c.inviteCode);
    const former = [...(c.formerMembers ?? []).filter((f) => !c.members.some((m) => m.userId === f.userId)), ...c.members];
    for (const m of c.members) {
      const u = data('users', m.userId);
      if (!u) continue;
      saveUser({ ...u, coupleId: null, ended: { coupleId: c.id, endedAt, purgeAt, byMe: m.userId === by.userId } });
    }
    const next = { ...c, state: 'ended', members: [], formerMembers: former, inviteCode: null, inviteExpiresAt: null, endedAt, purgeAt, restorable: reason === 'left' };
    saveCouple(next);
    return next;
  }

  /**
   * 혼자 쓰던 캘린더를 접어 둔다(초대 코드로 다른 캘린더에 들어갈 때). 지우지 않고 그대로 두어,
   * 나중에 연결을 해제하고 '새 캘린더 만들기'를 누르면 이 캘린더로 돌아온다. 접어 둔 동안은 cron 이 건너뛴다.
   */
  function park(c) {
    if (c.inviteCode) store.remove('invites', c.inviteCode);
    saveCouple({ ...c, state: 'parked', inviteCode: null, inviteExpiresAt: null });
    return c.id;
  }
  const parkedOf = (u) => {
    const c = u.parked ? data('couples', u.parked) : null;
    return c && c.state === 'parked' && c.members.some((m) => m.userId === u.userId) ? c : null;
  };

  /** 커플 기록을 지운다(잠금 안에서). 데이터는 부르는 쪽이 purge 한다. */
  function dropCouple(c) {
    if (c.inviteCode) store.remove('invites', c.inviteCode);
    for (const m of [...c.members, ...(c.formerMembers ?? [])]) {
      const u = data('users', m.userId);
      if (!u) continue;
      const next = { ...u };
      if (next.coupleId === c.id) next.coupleId = null;
      if (next.ended?.coupleId === c.id) next.ended = null;
      saveUser(next);
    }
    store.remove('couples', c.id);
  }

  async function vapidKeys() {
    let v = data('config', 'vapid');
    if (!v) {
      v = lock(() => {
        const again = data('config', 'vapid');
        if (again) return again;
        const k = makeVapidKeys(env.random);
        store.put('config', 'vapid', k, '웹 알림 키');
        return k;
      });
    }
    return { ...v, subject: env.prop('VAPID_SUBJECT') || env.prop('SITE_URL') || 'https://github.com' };
  }

  async function kakaoUnlink(userId) {
    const admin = env.prop('KAKAO_ADMIN_KEY');
    if (!admin || !/^k\d+$/.test(userId)) {
      env.log(`카카오 연결 끊기 건너뜀(${admin ? 'id' : 'KAKAO_ADMIN_KEY 없음'})`);
      return false;
    }
    try {
      const r = await env.fetch({
        url: 'https://kapi.kakao.com/v1/user/unlink',
        method: 'post',
        headers: { Authorization: `KakaoAK ${admin}` },
        payload: { target_id_type: 'user_id', target_id: userId.slice(1) },
      });
      if (r.code !== 200) env.log(`카카오 연결 끊기 실패 ${r.code} ${String(r.text).slice(0, 200)}`);
      return r.code === 200;
    } catch (e) {
      env.log(`카카오 연결 끊기 오류 ${e && e.message}`);
      return false;
    }
  }

  const fns = {
    login: (p) => kakaoLogin(p),
    loginKakaoToken: (p) => kakaoTokenLogin(p),

    logout: (p, token) => {
      const s = auth(token);
      lock(() => {
        const key = sessionKey(token);
        store.remove('sessions', key);
        const u = data('users', s.userId);
        if (u) saveUser({ ...u, sessions: (u.sessions ?? []).filter((k) => k !== key) });
      });
      return { userId: s.userId };
    },

    me: async (p, token) => {
      const s = auth(token);
      renew(token, s);
      let u = userOf(s);
      let c = activeCouple(u);
      // 초대 코드가 끝났으면 새로 붙인다
      if (c && c.members.length < 2 && (!c.inviteCode || Date.parse(c.inviteExpiresAt) < env.now())) {
        c = lock(() => {
          const fresh = data('couples', c.id);
          if (fresh.state !== 'active' || fresh.members.length >= 2) return fresh;
          const next = issueInvite(fresh);
          saveCouple(next);
          return next;
        });
      }
      if (c) c = await shortenNames(c);
      const member = c ? await env.couple(c.id).call('member', { userId: u.userId }) : null;
      const v = await vapidKeys();
      return {
        user: { id: s.userId, name: s.name },
        member,
        couple: c ? coupleView(c) : null,
        ended: c ? null : endedOf(u),
        // 혼자 쓰던 캘린더를 접어 두었는지('새 캘린더 만들기'가 그리로 돌아간다)
        parked: !c && !!parkedOf(u),
        vapidPublicKey: v.publicKey,
      };
    },

    createCouple: async (p, token) => {
      const s = auth(token);
      const { name, nameSet } = joinName(p, s);
      const c = lock(() => {
        const u = userOf(s);
        if (activeCouple(u)) fail('already_in_couple');
        const old = parkedOf(u);
        if (old) {
          const back = issueInvite({ ...old, state: 'active' });
          saveCouple(back);
          saveUser({ ...u, coupleId: old.id, parked: null });
          return back;
        }
        const id = `c${newKey(12)}`;
        const fresh = issueInvite({ id, state: 'active', members: [{ userId: u.userId, role: 'a', name, ...(nameSet ? { nameSet } : {}) }], formerMembers: [], createdAt: nowIso() });
        saveCouple(fresh);
        saveUser({ ...u, coupleId: id, ended: null });
        return fresh;
      });
      const member = await env.couple(c.id).call('init', { userId: s.userId, name });
      return { member, couple: coupleView(c) };
    },

    /**
     * 초대 코드로 들어간다. 이미 혼자 쓰던 캘린더가 있으면 solo 로 어떻게 할지 알려 줘야 한다(없으면 solo_exists):
     * 'bring' = 일정·메모·일기를 새 캘린더로 복사해 간다, 'leave' = 두고 간다. 어느 쪽이든 혼자 쓰던 캘린더는 접어 둔다(park).
     */
    joinCouple: async (p, token) => {
      const s = auth(token);
      const { name, nameSet } = joinName(p, s);
      const code = cleanCode(p.code);
      let role;
      let from = null;
      const c = lock(() => {
        const u = userOf(s);
        const now = activeCouple(u);
        if (now && now.members.length >= 2) fail('already_in_couple');
        const tries = u.joinFails && env.now() - Date.parse(u.joinFails.since) < JOIN_WINDOW ? u.joinFails : { count: 0, since: nowIso() };
        if (tries.count >= JOIN_TRIES) fail('too_many_attempts');
        const bad = (err) => {
          saveUser({ ...u, joinFails: { ...tries, count: tries.count + 1 } });
          return err;
        };
        const inv = /^[A-Z0-9]{6}$/.test(code) ? data('invites', code) : null;
        const cp = inv && data('couples', inv.coupleId);
        // 실패해도 시도 횟수는 남겨야 해서 fail 대신 오류 코드를 돌려준다
        let err = null;
        if (!inv || !cp || cp.state !== 'active') err = bad('invite_invalid');
        else if (Date.parse(inv.expiresAt) < env.now()) err = bad('invite_expired');
        else if (cp.id === now?.id) err = 'invite_own';
        else if (cp.members.length >= 2) err = 'couple_full';
        else if (cp.restoredFrom && !(cp.formerMembers ?? []).some((f) => f.userId === u.userId)) err = bad('invite_invalid');
        if (!err && now && p.solo !== 'bring' && p.solo !== 'leave') err = 'solo_exists';
        if (err) return { err };
        if (now) from = park(now);
        const former = (cp.formerMembers ?? []).find((f) => f.userId === u.userId);
        role = former?.role ?? ROLES.find((r) => !cp.members.some((m) => m.role === r));
        store.remove('invites', code);
        const next = { ...cp, members: [...cp.members, former ? { ...former, role } : { userId: u.userId, role, name, ...(nameSet ? { nameSet } : {}) }], inviteCode: null, inviteExpiresAt: null, restoredFrom: null };
        saveCouple(next);
        saveUser({ ...u, coupleId: cp.id, ended: null, joinFails: null, ...(from ? { parked: from } : {}) });
        return next;
      });
      if (c.err) fail(c.err);
      const member = await env.couple(c.id).call('addMember', { userId: s.userId, name: c.members.find((m) => m.userId === s.userId)?.name ?? name, role });
      if (from) {
        // 이 사람 것(알림 주소·AI 키·알림 받을 범위)은 늘 따라간다. 일정·메모·일기는 가져가기를 골랐을 때만
        const pack = await env.couple(from).call('pack', { userId: s.userId, all: p.solo === 'bring' });
        await env.couple(c.id).call('unpack', { userId: s.userId, from, pack });
        return { member: await env.couple(c.id).call('member', { userId: s.userId }), couple: coupleView(c) };
      }
      return { member, couple: coupleView(c) };
    },

    newInviteCode: (p, token) => {
      const s = auth(token);
      const c = lock(() => {
        const cp = activeCouple(userOf(s)) ?? fail('not_member');
        if (cp.members.length >= 2) fail('couple_full');
        const next = issueInvite(cp);
        saveCouple(next);
        return next;
      });
      return { inviteCode: c.inviteCode, inviteExpiresAt: c.inviteExpiresAt };
    },

    leaveCouple: async (p, token) => {
      const s = auth(token);
      const me = { userId: s.userId, name: s.name };
      const c = lock(() => {
        const cp = activeCouple(userOf(s)) ?? fail('not_member');
        me.name = cp.members.find((m) => m.userId === s.userId)?.name || me.name;
        return endCouple(cp, me, 'left');
      });
      await env.couple(c.id).call('end', { ...me, reason: 'left' });
      return { ok: true, purgeAt: c.purgeAt };
    },

    /** 짝 해제 뒤 30일 안: 먼저 부른 사람이 커플을 되살리고 초대 코드를 받는다. 상대는 그 코드로 들어오거나 restoreCouple 로 바로 들어온다. */
    restoreCouple: async (p, token) => {
      const s = auth(token);
      let joined = false;
      const c = lock(() => {
        const u = userOf(s);
        if (activeCouple(u)) fail('already_in_couple');
        const e = endedOf(u);
        const cp = e && data('couples', e.coupleId);
        const former = cp && (cp.formerMembers ?? []).find((f) => f.userId === u.userId);
        if (cp && cp.state === 'active' && cp.restoredFrom && former && cp.members.length < 2) {
          // 상대가 먼저 되살렸다: 바로 들어간다
          joined = true;
          if (cp.inviteCode) store.remove('invites', cp.inviteCode);
          const next = { ...cp, members: [...cp.members, former], inviteCode: null, inviteExpiresAt: null, restoredFrom: null };
          saveCouple(next);
          saveUser({ ...u, coupleId: cp.id, ended: null });
          return next;
        }
        if (!e || !e.restorable || !former) fail('not_restorable');
        const next = issueInvite({ ...cp, state: 'active', members: [former], endedAt: null, purgeAt: null, restoredFrom: cp.endedAt });
        saveCouple(next);
        saveUser({ ...u, coupleId: cp.id, ended: null });
        return next;
      });
      const member = await env.couple(c.id).call('member', { userId: s.userId });
      return { member, couple: coupleView(c), joined };
    },

    /** 부르는 이름(애칭) 바꾸기: 짝과 내 화면·알림에 이 이름으로 보인다. 그 뒤로는 성을 저절로 빼지 않는다. */
    saveName: async (p, token) => {
      const s = auth(token);
      const name = text(p.name, 20, 'name');
      if (!name) fail('bad_input:name');
      const c = lock(() => {
        const cp = activeCouple(userOf(s)) ?? fail('not_member');
        const next = { ...cp, members: cp.members.map((m) => (m.userId === s.userId ? { ...m, name, nameSet: true } : m)) };
        saveCouple(next);
        return next;
      });
      const member = await env.couple(c.id).call('rename', { userId: s.userId, name });
      return { member, couple: coupleView(c) };
    },

    exportData: async (p, token) => {
      const s = auth(token);
      const u = userOf(s);
      const id = activeCouple(u)?.id ?? endedOf(u)?.coupleId ?? fail('not_member');
      return env.couple(id).call('export');
    },

    exportPhotos: async (p, token) => {
      const s = auth(token);
      const u = userOf(s);
      const id = activeCouple(u)?.id ?? endedOf(u)?.coupleId ?? fail('not_member');
      return env.couple(id).call('readPhotos', { ids: p.ids });
    },

    /** 계정 삭제: 내 정보·세션은 바로, 커플은 끝내고(상대가 있으면 30일 내보내기 기간) 혼자면 바로 지운다. */
    deleteAccount: async (p, token) => {
      const s = auth(token);
      const purgeNow = [];
      let ended = null;
      const me = { userId: s.userId, name: s.name };
      lock(() => {
        const u = userOf(s);
        const cp = activeCouple(u);
        if (cp) {
          me.name = cp.members.find((m) => m.userId === s.userId)?.name || me.name;
          if (cp.members.length >= 2) ended = endCouple(cp, me, 'deleted');
          else {
            dropCouple(cp);
            purgeNow.push(cp.id);
          }
        }
        // 짝 해제 뒤 기다리던 커플: 다른 사람도 떠났으면 바로 지우고, 아니면 되살릴 수 없게만 한다
        const e = u.ended && data('couples', u.ended.coupleId);
        if (e && e.state === 'ended') {
          const others = (e.formerMembers ?? []).filter((f) => f.userId !== u.userId && data('users', f.userId)?.ended?.coupleId === e.id);
          if (others.length === 0) {
            dropCouple(e);
            purgeNow.push(e.id);
          } else saveCouple({ ...e, restorable: false });
        } else if (e && e.state === 'active' && e.restoredFrom) {
          // 내가 아니라 상대가 되살려 둔 커플: 나는 다시 못 들어오게
          saveCouple({ ...e, formerMembers: (e.formerMembers ?? []).filter((f) => f.userId !== u.userId) });
        }
        // 접어 둔 혼자 쓰던 캘린더도 바로
        const parked = parkedOf(u);
        if (parked) {
          dropCouple(parked);
          purgeNow.push(parked.id);
        }
        for (const k of u.sessions ?? []) store.remove('sessions', k);
        store.remove('sessions', sessionKey(token));
        store.remove('users', u.userId);
      });
      if (ended) await env.couple(ended.id).call('end', { ...me, reason: 'deleted' });
      for (const id of purgeNow) await env.couple(id).call('purge');
      const unlinked = await kakaoUnlink(s.userId);
      return { ok: true, kakaoUnlinked: unlinked };
    },
  };

  /** 커플 기능 요청: 세션을 확인하고 누가 어느 커플인지 돌려준다 */
  function resolve(token) {
    const s = auth(token);
    const u = data('users', s.userId);
    const c = u && activeCouple(u);
    if (!c) fail('not_member');
    const m = c.members.find((x) => x.userId === s.userId);
    return { userId: s.userId, name: m.name, coupleId: c.id };
  }

  /** 하루 한 번: 기간이 지난 커플을 지우고, 끝난 초대 코드를 치운다 */
  async function sweep() {
    const now = env.now();
    const due = [];
    lock(() => {
      for (const r of store.rows('couples')) {
        if (r.deleted || !r.data) continue;
        const c = r.data;
        if (c.state === 'ended' && Date.parse(c.purgeAt) < now) {
          dropCouple(c);
          due.push(c.id);
        }
      }
      for (const r of store.rows('invites')) if (!r.deleted && r.data && Date.parse(r.data.expiresAt) < now - DAY) store.remove('invites', r.id);
    });
    for (const id of due) await env.couple(id).call('purge');
    return { purged: due.length };
  }

  async function handle(body) {
    try {
      const fn = Object.hasOwn(fns, body?.fn) ? fns[body.fn] : null;
      if (!fn) fail('unknown_function');
      return { ok: true, data: await fn(body.p || {}, body.token) };
    } catch (e) {
      if (e instanceof AppError) return { ok: false, error: e.code };
      env.log(`오류 ${body?.fn}: ${e && e.stack}`);
      return { ok: false, error: 'server_error' };
    }
  }

  /** 활성 커플 id 목록(cron 용) */
  const listCouples = () => store.rows('couples').filter((r) => !r.deleted && r.data?.state === 'active').map((r) => r.id);

  return { handle, resolve, sweep, vapidKeys, listCouples, hasCouple: (id) => !!data('couples', id), legacyCoupleId: () => data('config', 'legacyCouple')?.coupleId ?? null };
}
