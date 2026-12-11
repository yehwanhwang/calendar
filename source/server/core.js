// 서버 규칙. 저장소·시계·무작위·인터넷은 env 로 받는다 (Apps Script 와 테스트가 같은 규칙을 쓴다).
//
// env = {
//   store: { rows(t), get(t, id), put(t, id, data, summary), remove(t, id), rev(), flush() },
//   lock(fn), now(), random(n), prop(name), fetch(req), fetchAll(reqs), log(msg),
//   photos?: { save(b64, name) → 파일 id, read(ids) → { id: b64 }, trash(ids) }   // 사진 일기 사진(구글 드라이브)
// }
import { b64url, sha256hex, utf8 } from './util.js';
import { pushRequest, vapidPairOk } from './webpush.js';
import { p256 } from '@noble/curves/nist.js';

export class AppError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const fail = (code) => {
  throw new AppError(code);
};

const DAY = 86400000;
/** 카카오 개발자 앱 '부부 캘린더'의 앱 ID. 스크립트 속성 KAKAO_APP_ID 로 바꿀 수 있다. */
const DEFAULT_KAKAO_APP_ID = '1683142';
const SESSION_DAYS = 365;
const COLLAPSE_MS = 10 * 60000;
const REPEATS = ['none', 'daily', 'weekly', 'monthly', 'yearly', 'lunar_yearly'];
const COLORS = ['red', 'orange', 'yellow', 'green', 'mint', 'teal', 'blue', 'indigo', 'purple', 'pink', 'brown', 'gray'];
const WHO = ['both', 'husband', 'wife'];
const EMOJI = ['❤️', '👍', '😂', '😮', '😢'];
export const TABLES = ['members', 'sessions', 'categories', 'events', 'comments', 'memos', 'activity', 'pushsubs', 'diary'];
const SYNCED = ['members', 'categories', 'events', 'comments', 'memos', 'activity', 'diary'];
/** 사진 한 장(base64 JPEG) 최대 크기: 긴 변 2560px 사진이 넉넉히 들어간다 */
const PHOTO_MAX_B64 = 12 * 1024 * 1024;
const PHOTOS_PER_POST = 20;
const fileId = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{10,100}$/.test(v) ? v : fail('bad_input:photo'));

export const DEFAULT_CATEGORIES = [
  { name: '함께', color: 'purple', owner: 'both', kind: 'event', notify: true, sort: 0 },
  { name: '남편', color: 'blue', owner: 'husband', kind: 'event', notify: true, sort: 1 },
  { name: '아내', color: 'pink', owner: 'wife', kind: 'event', notify: true, sort: 2 },
  { name: '할 일', color: 'orange', owner: 'wife', kind: 'todo', notify: false, sort: 3 },
];

// ---- 값 검사 ----
const isStr = (v, max) => typeof v === 'string' && v.length <= max;
const id = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(v) ? v : fail('bad_input:id'));
const text = (v, max, name, allowEmpty = true) => {
  if (!isStr(v, max)) fail(`bad_input:${name}`);
  const t = v.trim();
  if (!allowEmpty && !t) fail(`bad_input:${name}`);
  return t;
};
const date = (v, name) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fail(`bad_input:${name}`));
const time = (v, name) => (v == null || v === '' ? null : typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : fail(`bad_input:${name}`));
const optId = (v) => (v == null || v === '' ? null : id(v));
const int = (v, lo, hi, name) => (Number.isInteger(v) && v >= lo && v <= hi ? v : fail(`bad_input:${name}`));

function cleanChecklist(list) {
  if (!Array.isArray(list) || list.length > 200) fail('bad_input:checklist');
  return list.map((c) => ({
    id: id(c?.id),
    text: text(c.text, 200, 'checklist'),
    done: c.done === true,
    doneBy: c.done === true && typeof c.doneBy === 'string' ? c.doneBy.slice(0, 64) : null,
  }));
}

function cleanEvent(e) {
  if (!e || typeof e !== 'object') fail('bad_input:event');
  const out = {
    id: id(e.id),
    title: text(e.title, 200, 'title', false),
    categoryId: optId(e.categoryId),
    startDate: date(e.startDate, 'startDate'),
    endDate: date(e.endDate, 'endDate'),
    startTime: time(e.startTime, 'startTime'),
    endTime: time(e.endTime, 'endTime'),
    repeat: REPEATS.includes(e.repeat) ? e.repeat : fail('bad_input:repeat'),
    repeatDays: Array.isArray(e.repeatDays) ? [...new Set(e.repeatDays.map((d) => int(d, 0, 6, 'repeatDays')))].sort() : [],
    lunarMonth: e.lunarMonth == null ? null : int(e.lunarMonth, 1, 12, 'lunarMonth'),
    lunarDay: e.lunarDay == null ? null : int(e.lunarDay, 1, 30, 'lunarDay'),
    lunarLeap: e.lunarLeap === true,
    isAnniversary: e.isAnniversary === true,
    memo: text(e.memo ?? '', 5000, 'memo'),
    checklist: cleanChecklist(e.checklist ?? []),
    sourceUid: e.sourceUid == null ? null : text(e.sourceUid, 300, 'sourceUid'),
  };
  if (out.endDate < out.startDate) fail('bad_input:endDate');
  if (out.repeat !== 'weekly') out.repeatDays = [];
  if (out.repeat !== 'lunar_yearly') {
    out.lunarMonth = null;
    out.lunarDay = null;
    out.lunarLeap = false;
  }
  return out;
}

function cleanPhotos(list) {
  if (!Array.isArray(list) || list.length > PHOTOS_PER_POST) fail('bad_input:photos');
  return list.map((x) => ({
    f: fileId(x?.f),
    t: fileId(x?.t),
    w: int(x.w, 1, 20000, 'photos'),
    h: int(x.h, 1, 20000, 'photos'),
  }));
}

// ---- 앱 ----
export function createApp(env) {
  const { store } = env;
  const nowIso = () => new Date(env.now()).toISOString();
  const live = (t) => store.rows(t).filter((r) => !r.deleted);
  const data = (t, rid) => {
    const r = store.get(t, rid);
    return r && !r.deleted ? r.data : null;
  };
  const newKey = (n = 16) => b64url(env.random(n));
  const pushes = [];

  // -- 로그인 --
  function auth(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) fail('not_authenticated');
    const s = data('sessions', sha256hex(token).slice(0, 40));
    if (!s || Date.parse(s.expiresAt) < env.now()) fail('not_authenticated');
    return s;
  }

  function memberOf(userId) {
    return data('members', userId);
  }

  function requireMember(token) {
    const s = auth(token);
    const m = memberOf(s.userId);
    if (!m) fail('not_member');
    return m;
  }

  const partnerOf = (m) => live('members').map((r) => r.data).find((x) => x.userId !== m.userId) ?? null;

  function kakaoLogin(p) {
    const key = env.prop('KAKAO_REST_KEY');
    if (!key) fail('server_not_ready');
    const code = text(p.code, 1000, 'code', false);
    const redirect = text(p.redirect_uri, 500, 'redirect_uri', false);
    const site = env.prop('SITE_URL');
    if (site && site !== redirect) fail('bad_input:redirect_uri');
    const form = { grant_type: 'authorization_code', client_id: key, redirect_uri: redirect, code };
    const secret = env.prop('KAKAO_CLIENT_SECRET');
    if (secret) form.client_secret = secret;
    const tok = env.fetch({ url: 'https://kauth.kakao.com/oauth/token', method: 'post', payload: form, muteHttpExceptions: true });
    let access = null;
    try {
      access = JSON.parse(tok.text).access_token;
    } catch {
      /* 아래에서 실패로 */
    }
    if (tok.code !== 200 || !access) {
      env.log(`카카오 로그인 실패 ${tok.code} ${(/"error_code"\s*:\s*"([^"]+)"/.exec(tok.text) || [])[1] || ''}`);
      fail('login_failed');
    }
    const me = env.fetch({ url: 'https://kapi.kakao.com/v2/user/me', method: 'get', headers: { Authorization: `Bearer ${access}` }, muteHttpExceptions: true });
    let user;
    try {
      user = JSON.parse(me.text);
    } catch {
      fail('login_failed');
    }
    if (me.code !== 200 || !user?.id) fail('login_failed');
    return startSession(user);
  }

  function startSession(user) {
    const nickname = String(user.kakao_account?.profile?.nickname ?? user.properties?.nickname ?? '').slice(0, 20);
    const userId = `k${user.id}`;
    const token = newKey(32);
    env.lock(() => {
      store.put('sessions', sha256hex(token).slice(0, 40), { userId, name: nickname, expiresAt: new Date(env.now() + SESSION_DAYS * DAY).toISOString() }, nickname);
      store.flush();
    });
    return { token, expires_at: new Date(env.now() + SESSION_DAYS * DAY).toISOString(), user: { id: userId, name: nickname } };
  }

  /** 안드로이드 앱: 카카오톡으로 로그인해서 받은 액세스 토큰을 확인한다 (우리 카카오 앱이 발급한 토큰인지까지) */
  function kakaoTokenLogin(p) {
    const access = text(p.accessToken, 400, 'accessToken', false);
    const auth = { Authorization: `Bearer ${access}` };
    const info = env.fetch({ url: 'https://kapi.kakao.com/v1/user/access_token_info', method: 'get', headers: auth, muteHttpExceptions: true });
    let appId = null;
    try {
      appId = String(JSON.parse(info.text).app_id);
    } catch {
      /* 아래에서 실패로 */
    }
    const want = env.prop('KAKAO_APP_ID') || DEFAULT_KAKAO_APP_ID;
    if (info.code !== 200 || appId !== want) {
      env.log(`앱 로그인 실패 ${info.code} app_id=${appId}`);
      fail('login_failed');
    }
    const me = env.fetch({ url: 'https://kapi.kakao.com/v2/user/me', method: 'get', headers: auth, muteHttpExceptions: true });
    let user;
    try {
      user = JSON.parse(me.text);
    } catch {
      fail('login_failed');
    }
    if (me.code !== 200 || !user?.id) fail('login_failed');
    return startSession(user);
  }

  // -- 알림 탭 기록과 푸시 --
  function notifies(e) {
    const c = e.categoryId ? data('categories', e.categoryId) : null;
    return !c || c.notify !== false;
  }

  function log(actor, entry) {
    const now = env.now();
    if (entry.kind === 'event_updated' || entry.kind === 'checklist' || entry.kind === 'memo_updated') {
      const target = entry.eventId ?? entry.memoId;
      const hit = live('activity')
        .map((r) => r.data)
        .find((a) => a.actorId === actor.userId && a.kind === entry.kind && (a.eventId ?? a.memoId) === target && now - Date.parse(a.createdAt) < COLLAPSE_MS);
      if (hit) {
        store.put('activity', hit.id, { ...hit, ...entry, createdAt: nowIso() }, `${entry.kind} ${entry.title}`);
        return;
      }
    }
    const aid = newKey(12);
    store.put(
      'activity',
      aid,
      { id: aid, actorId: actor.userId, eventId: null, memoId: null, diaryId: null, detail: '', eventDate: null, ...entry, createdAt: nowIso() },
      `${entry.kind} ${entry.title}`,
    );
  }

  const nim = (n) => (n.endsWith('님') ? n : `${n}님`);
  function queuePush(actor, message) {
    const partner = partnerOf(actor);
    if (partner) pushes.push({ to: partner.userId, message });
  }

  function vapid() {
    const v = { publicKey: env.prop('VAPID_PUBLIC_KEY'), privateKey: env.prop('VAPID_PRIVATE_KEY'), subject: env.prop('VAPID_SUBJECT') || env.prop('SITE_URL') || 'https://github.com' };
    return v.publicKey && v.privateKey ? v : null;
  }

  /** 안드로이드 앱 알림(FCM) 한 건 */
  function fcmRequest(fcm, sub, m) {
    const data = { url: m.url || './#/' };
    if (m.tag) data.tag = m.tag;
    return {
      url: `https://fcm.googleapis.com/v1/projects/${fcm.projectId}/messages:send`,
      method: 'post',
      headers: { Authorization: `Bearer ${fcm.accessToken}` },
      contentType: 'application/json',
      payload: JSON.stringify({
        message: {
          token: sub.token,
          notification: { title: m.title, body: m.body },
          data,
          android: { priority: 'high', notification: { channel_id: 'updates', icon: 'ic_stat_calendar', color: '#111214', ...(m.tag ? { tag: m.tag } : {}) } },
        },
      }),
      muteHttpExceptions: true,
    };
  }

  /** 모아 둔 푸시를 보낸다. 실패해도 저장은 그대로 둔다. */
  function sendPushes() {
    if (pushes.length === 0) return 0;
    let sent = 0;
    try {
      const subs = live('pushsubs').map((r) => r.data);
      const v = vapid();
      let fcm;
      const reqs = [];
      const owners = [];
      for (const p of pushes) {
        for (const s of subs.filter((x) => x.userId === p.to)) {
          if (s.kind === 'fcm') {
            if (fcm === undefined) fcm = env.fcmAccess ? env.fcmAccess() : null;
            if (!fcm) continue;
            reqs.push(fcmRequest(fcm, s, p.message));
          } else {
            if (!v) continue;
            reqs.push({ ...pushRequest(s, p.message, v, env.random, Math.floor(env.now() / 1000)), muteHttpExceptions: true });
          }
          owners.push(s);
        }
      }
      if (reqs.length === 0) return 0;
      const res = env.fetchAll(reqs);
      const gone = [];
      res.forEach((r, i) => {
        if (r.code === 404 || r.code === 410) gone.push(owners[i]);
        else if (r.code >= 200 && r.code < 300) sent++;
        else env.log(`푸시 실패 ${r.code} ${String(r.text || '').slice(0, 200)}`);
      });
      if (gone.length) {
        env.lock(() => {
          for (const s of gone) store.remove('pushsubs', s.id);
          store.flush();
        });
      }
    } catch (e) {
      env.log(`푸시 오류 ${e && e.message}`);
    }
    pushes.length = 0;
    return sent;
  }

  const fmtDay = (d) => {
    const [y, m, dd] = d.split('-').map(Number);
    const w = '일월화수목금토'[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
    return `${m}월 ${dd}일 (${w})`;
  };

  // -- 쓰기 묶음: 잠그고, 저장하고, 끝나면 푸시 --
  function write(token, fn) {
    let out;
    env.lock(() => {
      const me = requireMember(token);
      out = fn(me);
      store.flush();
    });
    sendPushes();
    return out;
  }

  const eventLog = (e, kind, detail = '') => ({ kind, eventId: e.id, memoId: null, title: e.title, detail, eventDate: e.startDate });
  const strip = (e) => JSON.stringify({ ...e, checklist: null, categoryId: null, updatedAt: null, updatedBy: null, createdAt: null, createdBy: null });

  const fns = {
    login: (p) => kakaoLogin(p),
    loginKakaoToken: (p) => kakaoTokenLogin(p),

    logout: (p, token) => {
      const s = auth(token);
      env.lock(() => {
        store.remove('sessions', sha256hex(token).slice(0, 40));
        store.flush();
      });
      return { userId: s.userId };
    },

    me: (p, token) => {
      const s = auth(token);
      const v = vapid();
      return {
        user: { id: s.userId, name: s.name },
        member: memberOf(s.userId),
        taken: live('members').map((r) => r.data.role),
        vapidPublicKey: v ? v.publicKey : null,
      };
    },

    join: (p, token) => {
      const s = auth(token);
      let out;
      env.lock(() => {
        const existing = memberOf(s.userId);
        if (existing) {
          out = existing;
          return;
        }
        const members = live('members').map((r) => r.data);
        if (members.length >= 2) fail('couple_full');
        const role = p.role === 'husband' || p.role === 'wife' ? p.role : fail('bad_input:role');
        if (members.some((m) => m.role === role)) fail('role_taken');
        const name = text(p.name ?? '', 20, 'name') || s.name || (role === 'husband' ? '남편' : '아내');
        out = { userId: s.userId, role, name, prefs: {} };
        store.put('members', s.userId, out, `${role} ${name}`);
        if (live('categories').length === 0) {
          for (const c of DEFAULT_CATEGORIES) {
            const cid = newKey(12);
            store.put('categories', cid, { id: cid, ...c }, c.name);
          }
        }
        store.flush();
      });
      return out;
    },

    sync: (p, token) => {
      requireMember(token);
      const since = Number.isInteger(p.since) && p.since > 0 ? p.since : 0;
      const rev = store.rev();
      const changes = {};
      const deleted = {};
      for (const t of SYNCED) {
        changes[t] = [];
        deleted[t] = [];
        for (const r of store.rows(t)) {
          if (r.rev <= since) continue;
          if (r.deleted) {
            if (since > 0) deleted[t].push(r.id);
          } else changes[t].push(r.data);
        }
      }
      // 번호를 먼저 읽고 줄을 읽는다: 그 사이 들어온 저장은 다음 동기화에 한 번 더 올 뿐 빠지지 않는다
      return { rev, changes, deleted };
    },

    saveEvent: (p, token) =>
      write(token, (me) => {
        const e = cleanEvent(p.event);
        const prev = data('events', e.id);
        const now = nowIso();
        const saved = { ...e, sourceUid: prev ? prev.sourceUid : e.sourceUid, createdBy: prev ? prev.createdBy : me.userId, createdAt: prev ? prev.createdAt : now, updatedBy: me.userId, updatedAt: now };
        store.put('events', e.id, saved, `${e.startDate} ${e.title}`);
        if (notifies(saved)) {
          if (!prev) {
            log(me, eventLog(saved, 'event_created'));
            queuePush(me, { title: `${nim(me.name)}이 일정을 추가했어요`, body: `${saved.title} · ${fmtDay(saved.startDate)}`, url: `./#/event/${saved.id}?d=${saved.startDate}`, tag: `event-${saved.id}` });
          } else if (strip(prev) !== strip(saved)) {
            log(me, eventLog(saved, 'event_updated'));
            queuePush(me, { title: `${nim(me.name)}이 일정을 바꿨어요`, body: `${saved.title} · ${fmtDay(saved.startDate)}`, url: `./#/event/${saved.id}?d=${saved.startDate}`, tag: `event-${saved.id}` });
          } else if (JSON.stringify(prev.checklist) !== JSON.stringify(saved.checklist)) {
            log(me, eventLog(saved, 'checklist', `${saved.checklist.filter((c) => c.done).length}/${saved.checklist.length} 완료`));
          }
        }
        return saved;
      }),

    deleteEvent: (p, token) =>
      write(token, (me) => {
        const e = data('events', id(p.id));
        if (!e) return { id: p.id };
        store.remove('events', e.id);
        for (const c of live('comments')) if (c.data.eventId === e.id) store.remove('comments', c.id);
        if (notifies(e)) {
          log(me, eventLog(e, 'event_deleted'));
          queuePush(me, { title: `${nim(me.name)}이 일정을 지웠어요`, body: `${e.title} · ${fmtDay(e.startDate)}`, url: './#/' });
        }
        return { id: e.id };
      }),

    addComment: (p, token) =>
      write(token, (me) => {
        const e = data('events', id(p.eventId)) ?? fail('not_found');
        const cid = id(p.id);
        if (data('comments', cid)) return data('comments', cid);
        const c = { id: cid, eventId: e.id, authorId: me.userId, authorName: null, body: text(p.body, 2000, 'body', false), createdAt: nowIso(), reactions: [] };
        store.put('comments', cid, c, `${e.title}: ${c.body.slice(0, 40)}`);
        log(me, eventLog(e, 'comment', c.body.slice(0, 120)));
        queuePush(me, { title: `${me.name} · ${e.title}`, body: c.body.slice(0, 200), url: `./#/event/${e.id}`, tag: `comments-${e.id}` });
        return c;
      }),

    deleteComment: (p, token) =>
      write(token, (me) => {
        const c = data('comments', id(p.id));
        if (!c) return { id: p.id };
        if (c.authorId && c.authorId !== me.userId) fail('forbidden');
        store.remove('comments', c.id);
        return { id: c.id };
      }),

    toggleReaction: (p, token) =>
      write(token, (me) => {
        const c = data('comments', id(p.commentId)) ?? fail('not_found');
        const emoji = EMOJI.includes(p.emoji) ? p.emoji : fail('bad_input:emoji');
        const has = c.reactions.some((r) => r.userId === me.userId && r.emoji === emoji);
        const next = { ...c, reactions: has ? c.reactions.filter((r) => !(r.userId === me.userId && r.emoji === emoji)) : [...c.reactions, { userId: me.userId, emoji }] };
        store.put('comments', c.id, next, `${c.body.slice(0, 40)}`);
        const e = data('events', c.eventId);
        if (!has && e) log(me, eventLog(e, 'reaction', `${emoji} ${c.body.slice(0, 60)}`));
        return next;
      }),

    saveMemo: (p, token) =>
      write(token, (me) => {
        const m = p.memo || fail('bad_input:memo');
        const mid = id(m.id);
        const prev = data('memos', mid);
        const now = nowIso();
        const saved = { id: mid, title: text(m.title, 200, 'title'), body: text(m.body ?? '', 20000, 'body'), createdBy: prev ? prev.createdBy : me.userId, createdAt: prev ? prev.createdAt : now, updatedAt: now };
        if (prev && prev.title === saved.title && prev.body === saved.body) return prev;
        store.put('memos', mid, saved, saved.title);
        log(me, { kind: prev ? 'memo_updated' : 'memo_created', memoId: mid, eventId: null, title: saved.title, detail: '', eventDate: null });
        return saved;
      }),

    deleteMemo: (p, token) =>
      write(token, (me) => {
        const m = data('memos', id(p.id));
        if (!m) return { id: p.id };
        store.remove('memos', m.id);
        log(me, { kind: 'memo_deleted', memoId: m.id, eventId: null, title: m.title, detail: '', eventDate: null });
        return { id: m.id };
      }),

    saveCategory: (p, token) =>
      write(token, () => {
        const c = p.category || fail('bad_input:category');
        const cid = id(c.id);
        const kind = c.kind === 'todo' ? 'todo' : 'event';
        if (kind === 'todo' && live('categories').some((r) => r.data.kind === 'todo' && r.id !== cid)) fail('todo_exists');
        const saved = {
          id: cid,
          name: text(c.name, 20, 'name', false),
          color: COLORS.includes(c.color) ? c.color : fail('bad_input:color'),
          owner: WHO.includes(c.owner) ? c.owner : fail('bad_input:owner'),
          kind,
          notify: c.notify !== false,
          sort: Number.isInteger(c.sort) ? c.sort : 99,
        };
        store.put('categories', cid, saved, saved.name);
        return saved;
      }),

    deleteCategory: (p, token) =>
      write(token, () => {
        const c = data('categories', id(p.id)) ?? fail('not_found');
        const to = data('categories', id(p.moveTo));
        if (!to || to.id === c.id) fail('bad_input:moveTo');
        for (const r of live('events')) {
          if (r.data.categoryId === c.id) store.put('events', r.id, { ...r.data, categoryId: to.id }, `${r.data.startDate} ${r.data.title}`);
        }
        store.remove('categories', c.id);
        return { id: c.id };
      }),

    savePrefs: (p, token) =>
      write(token, (me) => {
        const prefs = {};
        if (Array.isArray(p.prefs?.hidden)) prefs.hidden = p.prefs.hidden.filter((x) => typeof x === 'string').slice(0, 50).map((x) => x.slice(0, 64));
        if (typeof p.prefs?.seenAt === 'string' && !Number.isNaN(Date.parse(p.prefs.seenAt))) prefs.seenAt = p.prefs.seenAt;
        const saved = { ...me, prefs };
        store.put('members', me.userId, saved, `${me.role} ${me.name}`);
        return saved;
      }),

    /** 프로필 사진: uploadPhoto 로 올린 {f, t} 를 내 정보에 붙인다. null 이면 뺀다. 바뀐 옛 사진은 드라이브 휴지통으로. */
    saveAvatar: (p, token) => {
      let gone = [];
      const out = write(token, (me) => {
        const a = p.avatar ? { f: fileId(p.avatar.f), t: fileId(p.avatar.t) } : null;
        const prev = me.avatar;
        const saved = { ...me };
        if (a) saved.avatar = a;
        else delete saved.avatar;
        if (prev && prev.f !== a?.f) gone = [prev.f, prev.t];
        store.put('members', me.userId, saved, `${me.role} ${me.name}`);
        return saved;
      });
      if (gone.length && env.photos) env.photos.trash(gone);
      return out;
    },

    savePush: (p, token) =>
      write(token, (me) => {
        const s = p.subscription;
        if (s && isStr(s.fcmToken, 4096) && s.fcmToken.length > 20) {
          const sid = sha256hex(`fcm:${s.fcmToken}`).slice(0, 40);
          store.put('pushsubs', sid, { id: sid, userId: me.userId, kind: 'fcm', token: s.fcmToken }, `${me.name} 앱`);
          return { ok: true };
        }
        if (!s || !isStr(s.endpoint, 1000) || !/^https:\/\//.test(s.endpoint) || !isStr(s.keys?.p256dh, 200) || !isStr(s.keys?.auth, 100)) fail('bad_input:subscription');
        const sid = sha256hex(s.endpoint).slice(0, 40);
        store.put('pushsubs', sid, { id: sid, userId: me.userId, endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, me.name);
        return { ok: true };
      }),

    // -- 사진 일기 --
    /** 사진 한 장을 큰 것(f)·작은 것(t) 두 벌로 드라이브에 올린다. 글을 저장하기 전에 먼저 올린다. */
    uploadPhoto: (p, token) => {
      const me = requireMember(token);
      if (!env.photos) fail('photos_not_ready');
      const ok = (b) => typeof b === 'string' && b.length > 100 && b.length <= PHOTO_MAX_B64 && /^\/9j\//.test(b) && /^[A-Za-z0-9+/=]+$/.test(b);
      if (!ok(p.full) || !ok(p.thumb)) fail('bad_input:photo');
      const day = typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : nowIso().slice(0, 10);
      const stem = `${day}_${me.role}_${newKey(6)}`;
      return { f: env.photos.save(p.full, `${stem}.jpg`), t: env.photos.save(p.thumb, `${stem}_s.jpg`) };
    },

    /** 사진을 꺼내 base64 로 돌려준다. 일기에 붙은 사진만. */
    photos: (p, token) => {
      requireMember(token);
      if (!env.photos) fail('photos_not_ready');
      const ids = Array.isArray(p.ids) ? p.ids.slice(0, 12).map(fileId) : fail('bad_input:ids');
      const known = new Set();
      for (const r of live('diary')) for (const x of r.data.photos) known.add(x.f).add(x.t);
      for (const r of live('members')) if (r.data.avatar) known.add(r.data.avatar.f).add(r.data.avatar.t);
      const want = ids.filter((x) => known.has(x));
      return want.length ? env.photos.read(want) : {};
    },

    saveDiary: (p, token) => {
      const gone = [];
      const out = write(token, (me) => {
        const d = p.post || fail('bad_input:post');
        const did = id(d.id);
        const prev = data('diary', did);
        if (prev && prev.createdBy !== me.userId) fail('forbidden');
        const photos = cleanPhotos(d.photos ?? []);
        const body = text(d.body ?? '', 5000, 'body');
        if (photos.length === 0 && !body) fail('bad_input:empty');
        const now = nowIso();
        const saved = {
          id: did,
          date: date(d.date, 'date'),
          body,
          photos,
          likes: prev ? prev.likes : [],
          comments: prev ? prev.comments : [],
          createdBy: prev ? prev.createdBy : me.userId,
          createdAt: prev ? prev.createdAt : now,
          updatedAt: now,
        };
        if (prev) {
          const keep = new Set(photos.flatMap((x) => [x.f, x.t]));
          for (const x of prev.photos) for (const f of [x.f, x.t]) if (!keep.has(f)) gone.push(f);
        }
        store.put('diary', did, saved, `${saved.date} ${body.slice(0, 40)} (사진 ${photos.length})`);
        if (!prev) {
          log(me, { kind: 'diary_created', diaryId: did, title: body.split('\n')[0].slice(0, 60) || `사진 ${photos.length}장`, eventDate: saved.date });
          queuePush(me, { title: `${nim(me.name)}이 사진 일기를 올렸어요`, body: `${fmtDay(saved.date)}${body ? ` · ${body.slice(0, 80)}` : ` · 사진 ${photos.length}장`}`, url: `./#/diary?open=${did}`, tag: `diary-${did}` });
        }
        return saved;
      });
      if (gone.length && env.photos) env.photos.trash(gone);
      return out;
    },

    deleteDiary: (p, token) => {
      let files = [];
      const out = write(token, (me) => {
        const d = data('diary', id(p.id));
        if (!d) return { id: p.id };
        if (d.createdBy !== me.userId) fail('forbidden');
        files = d.photos.flatMap((x) => [x.f, x.t]);
        store.remove('diary', d.id);
        return { id: d.id };
      });
      if (files.length && env.photos) env.photos.trash(files);
      return out;
    },

    likeDiary: (p, token) =>
      write(token, (me) => {
        const d = data('diary', id(p.id)) ?? fail('not_found');
        const has = d.likes.includes(me.userId);
        const next = { ...d, likes: has ? d.likes.filter((u) => u !== me.userId) : [...d.likes, me.userId] };
        store.put('diary', d.id, next, `${d.date} ${d.body.slice(0, 40)} (사진 ${d.photos.length})`);
        if (!has && d.createdBy !== me.userId) {
          log(me, { kind: 'diary_like', diaryId: d.id, title: d.body.split('\n')[0].slice(0, 60) || `사진 ${d.photos.length}장`, eventDate: d.date });
          queuePush(me, { title: `${nim(me.name)}이 일기에 하트를 남겼어요`, body: `${fmtDay(d.date)}${d.body ? ` · ${d.body.slice(0, 60)}` : ''}`, url: `./#/diary?open=${d.id}`, tag: `diary-${d.id}` });
        }
        return next;
      }),

    commentDiary: (p, token) =>
      write(token, (me) => {
        const d = data('diary', id(p.id)) ?? fail('not_found');
        const cid = id(p.commentId);
        if (d.comments.some((c) => c.id === cid)) return d;
        if (d.comments.length >= 300) fail('bad_input:too_many');
        const c = { id: cid, authorId: me.userId, body: text(p.body, 1000, 'body', false), createdAt: nowIso() };
        const next = { ...d, comments: [...d.comments, c] };
        store.put('diary', d.id, next, `${d.date} ${d.body.slice(0, 40)} (사진 ${d.photos.length})`);
        log(me, { kind: 'diary_comment', diaryId: d.id, title: d.body.split('\n')[0].slice(0, 60) || `사진 ${d.photos.length}장`, detail: c.body.slice(0, 120), eventDate: d.date });
        queuePush(me, { title: `${me.name} · 사진 일기`, body: c.body.slice(0, 200), url: `./#/diary?open=${d.id}`, tag: `diary-${d.id}` });
        return next;
      }),

    deleteDiaryComment: (p, token) =>
      write(token, (me) => {
        const d = data('diary', id(p.id)) ?? fail('not_found');
        const c = d.comments.find((x) => x.id === p.commentId);
        if (!c) return d;
        if (c.authorId !== me.userId) fail('forbidden');
        const next = { ...d, comments: d.comments.filter((x) => x.id !== c.id) };
        store.put('diary', d.id, next, `${d.date} ${d.body.slice(0, 40)} (사진 ${d.photos.length})`);
        return next;
      }),

    importBundle: (p, token) =>
      write(token, (me) => {
        const events = Array.isArray(p.events) ? p.events : fail('bad_input:events');
        const comments = Array.isArray(p.comments) ? p.comments : [];
        if (events.length > 500 || comments.length > 3000) fail('bad_input:too_many');
        const known = new Set(live('events').map((r) => r.data.sourceUid).filter(Boolean));
        const added = new Set();
        let skipped = 0;
        const now = nowIso();
        for (const raw of events) {
          const e = cleanEvent(raw);
          if (e.sourceUid && known.has(e.sourceUid)) {
            skipped++;
            continue;
          }
          if (data('events', e.id)) {
            skipped++;
            continue;
          }
          store.put('events', e.id, { ...e, createdBy: me.userId, createdAt: now, updatedBy: me.userId, updatedAt: now }, `${e.startDate} ${e.title}`);
          if (e.sourceUid) known.add(e.sourceUid);
          added.add(e.id);
        }
        let nComments = 0;
        for (const c of comments) {
          if (!added.has(c?.eventId)) continue;
          const cid = id(c.id);
          store.put(
            'comments',
            cid,
            { id: cid, eventId: c.eventId, authorId: null, authorName: text(c.authorName ?? '', 40, 'authorName') || null, body: text(c.body, 2000, 'body', false), createdAt: Number.isNaN(Date.parse(c.createdAt)) ? now : c.createdAt, reactions: [] },
            c.body.slice(0, 40),
          );
          nComments++;
        }
        return { events: added.size, comments: nComments, skipped };
      }),
  };

  /** 요청 하나를 처리한다. @returns { ok, data } | { ok:false, error } */
  function handle(body) {
    try {
      const fn = fns[body?.fn];
      if (!fn) fail('unknown_function');
      return { ok: true, data: fn(body.p || {}, body.token) };
    } catch (e) {
      if (e instanceof AppError) return { ok: false, error: e.code };
      env.log(`오류 ${body?.fn}: ${e && e.stack}`);
      return { ok: false, error: 'server_error' };
    }
  }

  return { handle, sendPushes };
}

/** 처음 설정: 알림 키가 없으면 만든다 */
export function makeVapidKeys(random) {
  for (let i = 0; i < 10; i++) {
    const d = random(32);
    if (p256.utils.isValidSecretKey(d)) return { privateKey: b64url(d), publicKey: b64url(p256.getPublicKey(d, false)) };
  }
  throw new Error('no_key');
}

export { vapidPairOk, utf8 };
