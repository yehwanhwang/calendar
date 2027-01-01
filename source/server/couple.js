// 커플 하나의 규칙. 저장소는 그 커플 것만 받는다(커플마다 따로라 섞일 수 없다).
// 누가 부르는지(who)는 디렉터리(directory.js)가 세션을 확인해서 넘겨 준다.
//
// env = {
//   store: { rows(t), get(t, id), put(t, id, data, summary), remove(t, id), rev(), flush(), setRev?(n), clear?() },
//   lock(fn), now(), random(n), prop(name) (설정·비밀 값), fetch(req) → Promise, fetchAll(reqs) → Promise, log(msg),
//   vapid() → Promise<{publicKey, privateKey, subject} | null>, fcmAccess() → Promise<{accessToken, projectId} | null>,
//   photos?: { save(b64) → Promise<파일 id>, read(ids) → Promise<{ id: b64 }>, remove(ids) → Promise }
// }
import { b64url, sha256hex } from './util.js';
import { pushRequest } from './webpush.js';
import { AppError, fail } from './errors.js';
import { FEATURES } from './features/index.js';
import { checklistChange, wantsNotify } from '../src/lib/notify.ts';
import { PDF_MAX, pdfBody, pdfName } from '../src/lib/pdfFile.ts';
import { mergeEvent } from '../src/lib/eventMerge.ts';
import { REMIND_MAX, fitRemind, remindText, reminds } from '../src/lib/remind.ts';
import { calTabsOf } from '../src/lib/calTabs.ts';
import { attachIds } from '../src/lib/aiAttach.ts';
import { VIDEO_MAX, VIDEO_TYPES, videoText } from '../src/lib/videoFile.ts';

export { AppError };
const COLLAPSE_MS = 10 * 60000;
/** 알림 탭 기록을 남겨 두는 날 수 */
const ACTIVITY_DAYS = 180;
/** 어디에도 안 붙은 사진을 지우기까지 두는 날 수(쓰다 만 일기·보내기를 기다리는 말) */
const ORPHAN_DAYS = 7;
const ANN_KINDS = ['dating', 'wedding', 'birthday', 'other'];
const REPEATS = ['none', 'daily', 'weekly', 'monthly', 'yearly', 'lunar_yearly'];
const COLORS = ['red', 'orange', 'yellow', 'green', 'mint', 'teal', 'blue', 'indigo', 'purple', 'pink', 'brown', 'gray'];
/** 카테고리 주인: 둘 다, a(커플을 만든 사람), b(초대 코드로 들어온 사람) */
export const ROLES = ['a', 'b'];
const WHO = ['both', ...ROLES];
const EMOJI = ['❤️', '👍', '😂', '😮', '😢'];
/** trash: 지운 일정·메모·일기를 30일 모아 두는 곳(동기화하지 않는다, features/trash.js)
 *  aikeys(사람마다 AI 키·AI 지침, features/ai.js)·aichat(알림 탭의 AI 대화, features/ai-chat.js)·ai(하루 횟수) 등 기능 표도 SYNCED·export 에 넣지 않는다 */
export const TABLES = ['members', 'categories', 'events', 'comments', 'memos', 'activity', 'pushsubs', 'diary', 'trash'];
const SYNCED = ['members', 'categories', 'events', 'comments', 'memos', 'activity', 'diary'];
/** 사진 한 장(base64 JPEG) 최대 크기: 긴 변 2560px 사진이 넉넉히 들어간다 */
const PHOTO_MAX_B64 = 12 * 1024 * 1024;
const PHOTOS_PER_POST = 20;
/** 일정 대화 한 마디에 붙이는 사진 수 */
const COMMENT_PHOTOS = 10;
/** 사진·동영상만 보낸 말은 알림·기록에 '사진 2장'·'동영상 0:42' 로 */
const commentText = (c) => c.body || (c.video ? videoText(c.video) : `사진 ${c.photos?.length ?? 0}장`);
/** 동영상 재생 주소에 다는 표가 살아 있는 시간(멈춰 두었다 이어 봐도 되게) */
const TICKET_MS = 6 * 3600_000;
/** 말에 붙은 저장소 파일 id(사진 두 벌, PDF, 동영상) */
const photoFiles = (c) => [...(c.photos ?? []).flatMap((x) => [x.f, x.t]), ...(c.file ? [c.file.id] : []), ...(c.video ? [c.video.id] : [])];
/** 휴지통 한 칸에 든 사진 파일 id(일기 사진, 일정 대화 사진) */
const trashFiles = (t) => [...(t.rows?.diary ?? []).flatMap((d) => (d.photos ?? []).flatMap((x) => [x.f, x.t])), ...(t.rows?.comments ?? []).flatMap(photoFiles)];
const fileId = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{10,100}$/.test(v) ? v : fail('bad_input:photo'));

/**
 * 새 캘린더의 기본 카테고리: 혼자 바로 쓰게 '일정' 하나 + 할 일(화면에는 카테고리로 안 보임).
 * 2026-12-18 사용자 '혼자 쓰는데 본인 이름의 카테고리가 필요하겠어?' → 사람 이름 카테고리는 둘이 될 때만:
 * 두 번째 사람이 들어오면 '일정'을 첫 사람 이름으로 바꾸고(SOLO_CATEGORY 그대로일 때만), '함께'와 두 번째 사람 카테고리를 만든다.
 */
export const SOLO_CATEGORY = '일정';
export const defaultCategories = () => [
  { name: SOLO_CATEGORY, color: 'blue', owner: 'a', kind: 'event', notify: true, sort: 1 },
  { name: '할 일', color: 'orange', owner: 'both', kind: 'todo', notify: false, sort: 3 },
];
export const togetherCategory = () => ({ name: '함께', color: 'purple', owner: 'both', kind: 'event', notify: true, sort: 0 });
export const secondCategory = (name) => ({ name, color: 'pink', owner: 'b', kind: 'event', notify: true, sort: 2 });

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
    // 기념일 종류·날 세기·누구 생일 (features/anniversary.js)
    annKind: e.isAnniversary === true && ANN_KINDS.includes(e.annKind) ? e.annKind : null,
    countDays: e.isAnniversary === true && typeof e.countDays === 'boolean' ? e.countDays : null,
    annFor: e.isAnniversary === true && e.annFor != null && e.annFor !== '' ? text(e.annFor, 64, 'annFor') : null,
    // 기다려지는 일정: 달력 위 띠에 ★ D-day 로 (기념일과 함께 돌아간다)
    starred: e.starred === true,
    memo: text(e.memo ?? '', 5000, 'memo'),
    checklist: cleanChecklist(e.checklist ?? []),
    sourceUid: e.sourceUid == null ? null : text(e.sourceUid, 300, 'sourceUid'),
  };
  if (out.endDate < out.startDate) fail('bad_input:endDate');
  if (out.repeat !== 'weekly') out.repeatDays = [];
  // 아래 칸들은 값이 있을 때만 적는다(예전 줄·옛 앱과 같은 모양)
  if (out.repeat === 'weekly' && e.repeatEvery != null && int(e.repeatEvery, 1, 8, 'repeatEvery') > 1) out.repeatEvery = e.repeatEvery;
  if (out.repeat !== 'none' && e.repeatUntil) {
    out.repeatUntil = date(e.repeatUntil, 'repeatUntil');
    if (out.repeatUntil < out.startDate) fail('bad_input:repeatUntil');
  }
  if (out.repeat !== 'none' && e.skipDates != null) {
    if (!Array.isArray(e.skipDates) || e.skipDates.length > 1000) fail('bad_input:skipDates');
    if (e.skipDates.length) out.skipDates = [...new Set(e.skipDates.map((d) => date(d, 'skipDates')))].sort();
  }
  const place = text(e.place ?? '', 200, 'place');
  if (place) out.place = place;
  if (e.remind != null) out.remind = fitRemind(int(e.remind, 0, REMIND_MAX, 'remind'), !out.startTime);
  if (out.repeat !== 'lunar_yearly') {
    out.lunarMonth = null;
    out.lunarDay = null;
    out.lunarLeap = false;
  }
  return out;
}

/** 새 칸을 모르는 옛 앱이 고쳐 저장해도(그 칸을 아예 보내지 않음) 원래 값이 남게 채운다 */
const NEW_FIELDS = ['starred', 'repeatEvery', 'repeatUntil', 'skipDates', 'place', 'remind'];
const fillOld = (e, prev) => {
  if (!e || typeof e !== 'object' || !prev) return e;
  const out = { ...e };
  for (const k of NEW_FIELDS) if (out[k] === undefined && prev[k] !== undefined) out[k] = prev[k];
  if (out.repeatUntil && out.repeatUntil < out.startDate) out.repeatUntil = null;
  return out;
};

function cleanPhotos(list) {
  if (!Array.isArray(list) || list.length > PHOTOS_PER_POST) fail('bad_input:photos');
  return list.map((x) => ({
    f: fileId(x?.f),
    t: fileId(x?.t),
    w: int(x.w, 1, 20000, 'photos'),
    h: int(x.h, 1, 20000, 'photos'),
  }));
}

function cleanFile(x) {
  if (x == null) return null;
  if (typeof x !== 'object' || !isStr(x.name, 1000)) fail('bad_input:file');
  return { id: fileId(x.id), name: pdfName(x.name), size: int(x.size, 1, PDF_MAX, 'file') };
}

function cleanVideo(x) {
  if (x == null) return null;
  if (typeof x !== 'object' || !VIDEO_TYPES.includes(x.type)) fail('bad_input:video');
  return { id: fileId(x.id), type: x.type, size: int(x.size, 1, VIDEO_MAX, 'video'), ms: int(x.ms, 0, 24 * 3600_000, 'video') };
}

// ---- 커플 앱 ----
export function createCoupleApp(env) {
  const { store } = env;
  const nowIso = () => new Date(env.now()).toISOString();
  const live = (t) => store.rows(t).filter((r) => !r.deleted);
  const data = (t, rid) => {
    const r = store.get(t, rid);
    return r && !r.deleted ? r.data : null;
  };
  const newKey = (n = 16) => b64url(env.random(n));
  /**
   * 휴지통에 넣는다(write 안에서). 사진 파일은 그대로 두고 영구 삭제 때 지운다(features/trash.js).
   * rows = { events?: [...], comments?: [...], memos?: [...], diary?: [...] } 되살릴 때 그대로 다시 넣는 줄
   */
  const toTrash = (me, kind, item, rows, title) => {
    const tid = newKey(12);
    store.put('trash', tid, { id: tid, kind, itemId: item.id, rows, deletedBy: me.userId, deletedAt: nowIso() }, `${kind} ${String(title ?? '').slice(0, 60)}`);
  };
  const pushes = [];

  const memberOf = (userId) => data('members', userId);

  /** who = { userId, name } (디렉터리가 확인한 사람) */
  function requireMember(who) {
    const m = who && memberOf(who.userId);
    if (!m) fail('not_member');
    return m;
  }

  /**
   * 부부 둘만 쓰던 때의 기본 카테고리 이름('남편'·'아내')을 그 자리 사람의 이름으로 바꾼다.
   * 화면은 사람을 이름으로만 부른다. 바꾼 줄은 번호가 올라 옛 앱도 다음 동기화에 받는다.
   * 그 자리 사람이 아직 없거나 이름이 없으면 그대로 두고 다음에 다시 본다.
   */
  const OLD_PERSON_NAMES = ['남편', '아내'];
  let oldNamesDone = false;
  function renameOldPersonCategories() {
    if (oldNamesDone) return;
    const todo = () => {
      const members = live('members').map((r) => r.data);
      const out = [];
      let waiting = false;
      for (const r of live('categories')) {
        const c = r.data;
        if (c.owner === 'both' || !OLD_PERSON_NAMES.includes(String(c.name ?? '').trim())) continue;
        const name = members.find((m) => m.role === c.owner)?.name?.trim();
        if (name && !OLD_PERSON_NAMES.includes(name)) out.push({ ...c, name: name.slice(0, 20) });
        else waiting = true;
      }
      return { out, waiting };
    };
    if (todo().out.length > 0) {
      env.lock(() => {
        for (const c of todo().out) store.put('categories', c.id, c, c.name);
        store.flush();
      });
    }
    oldNamesDone = !todo().waiting;
  }

  const partnerOf = (m) => live('members').map((r) => r.data).find((x) => x.userId !== m.userId) ?? null;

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

  /**
   * 사람이 한 일이 아닌 기록(AI 가 남긴 말·아침 브리핑·기념일 알림): actorId 없이 남아 알림 탭에 로봇 프사로 보인다.
   * kind: ai_prep | ai_answer | ai_brief | ai_ann (알림 묶음은 src/lib/notify.ts 의 notifyGroupOf)
   */
  function logAi(entry) {
    const aid = newKey(12);
    store.put(
      'activity',
      aid,
      { id: aid, actorId: null, eventId: null, memoId: null, diaryId: null, detail: '', eventDate: null, ...entry, createdAt: nowIso() },
      `${entry.kind} ${entry.title}`,
    );
  }

  const nim = (n) => (n.endsWith('님') ? n : `${n}님`);
  /** actor 의 짝에게 보낸다. group(event|talk|todo|suggest)을 받는 사람이 꺼 두었으면 보내지 않는다(없으면 늘 보냄). */
  function queuePush(actor, message, group) {
    if (actor) pushTo(partnerOf(actor), message, group);
  }
  /** 그 사람에게 바로 보낸다(AI 말·기념일처럼 사람이 한 일이 아닌 알림. 혼자 쓰는 사람에게도 간다) */
  function pushTo(to, message, group) {
    if (to && wantsNotify(to.prefs, group)) pushes.push({ to: to.userId, message });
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
  async function sendPushes() {
    if (pushes.length === 0) return 0;
    // 보내는 사이 다른 요청이 넣은 알림을 지우거나 두 번 보내지 않게, 지금 것만 꺼내 간다
    const batch = pushes.splice(0);
    let sent = 0;
    try {
      const subs = live('pushsubs').map((r) => r.data);
      const v = subs.some((x) => x.kind !== 'fcm') && env.vapid ? await env.vapid() : null;
      let fcm;
      const reqs = [];
      const owners = [];
      for (const p of batch) {
        for (const s of subs.filter((x) => x.userId === p.to)) {
          if (s.kind === 'fcm') {
            if (fcm === undefined) fcm = env.fcmAccess ? await env.fcmAccess() : null;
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
      const res = await env.fetchAll(reqs);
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
    return sent;
  }

  const fmtDay = (d) => {
    const [y, m, dd] = d.split('-').map(Number);
    const w = '일월화수목금토'[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
    return `${m}월 ${dd}일 (${w})`;
  };

  // -- 쓰기 묶음: 잠그고, 저장하고, 끝나면 푸시 --
  async function write(who, fn) {
    let out;
    env.lock(() => {
      const me = requireMember(who);
      out = fn(me);
      store.flush();
    });
    planReminds();
    await sendPushes();
    return out;
  }

  // -- 일정 미리 알림(2026-12-30 전체 점검 I1): 다음에 알릴 때를 저장소 알람(env.alarm)으로 맞춰 둔다 --
  const WEEK = 7 * 86400000;
  let remindRev = null;
  const withRemind = () => live('events').map((r) => r.data).filter((e) => e.remind != null);
  /** 다음 알림 때를 다시 맞춘다. 일정이 바뀐 적이 없으면 아무것도 하지 않는다 */
  function planReminds(force = false) {
    if (!env.alarm) return;
    const rev = store.lastRev ? store.lastRev('events') : store.rev();
    if (!force && rev === remindRev) return;
    remindRev = rev;
    const list = withRemind();
    // 일주일 안에 없으면 일주일 뒤 다시 본다
    const now = env.now();
    env.alarm(list.length ? (reminds(list, now, now + WEEK)[0]?.at ?? now + WEEK) : null);
  }
  /** 접어 두거나 끝난 캘린더는 알리지 않는다(다시 열면 member·init 이 맞춘다) */
  function stopReminds() {
    remindRev = null;
    env.alarm?.(null);
  }
  /** 이 일정의 알림을 받을 사람: 그 카테고리 주인(함께면 모두) */
  function remindTo(e) {
    const owner = (e.categoryId && data('categories', e.categoryId)?.owner) || 'both';
    const all = live('members').map((r) => r.data);
    const mine = all.filter((m) => owner === 'both' || m.role === owner);
    return mine.length ? mine : all;
  }

  const eventLog = (e, kind, detail = '') => ({ kind, eventId: e.id, memoId: null, title: e.title, detail, eventDate: e.startDate });
  const strip = (e) => JSON.stringify({ ...e, checklist: null, categoryId: null, starred: null, remind: null, updatedAt: null, updatedBy: null, createdAt: null, createdBy: null });

  const fns = {
    sync: (p, who) => {
      requireMember(who);
      renameOldPersonCategories();
      for (const f of onSync) f();
      const since = Number.isInteger(p.since) && p.since > 0 ? p.since : 0;
      const rev = store.rev();
      const changes = {};
      const deleted = {};
      for (const t of SYNCED) {
        changes[t] = [];
        deleted[t] = [];
        // 바뀐 줄만 읽는다(20초마다 묻는 것이라 전체를 읽지 않게)
        for (const r of since > 0 ? store.since(t, since) : store.rows(t)) {
          if (r.deleted) {
            if (since > 0) deleted[t].push(r.id);
          } else changes[t].push(r.data);
        }
      }
      // 번호를 먼저 읽고 줄을 읽는다: 그 사이 들어온 저장은 다음 동기화에 한 번 더 올 뿐 빠지지 않는다
      return { rev, changes, deleted };
    },

    saveEvent: (p, who) =>
      write(who, (me) => {
        const prev = data('events', p.event?.id);
        // base = 화면이 고치기 시작한 때의 모습(새 일정이면 null). 보내지 않는 옛 앱은 예전처럼 통째로 바꾼다
        const base = p.base === undefined ? undefined : p.base;
        // 새로 만든 것을 다시 보냈다(답을 못 받아서): 이미 들어 있다
        if (base === null && prev) return prev;
        let e = cleanEvent(fillOld(p.event, prev));
        if (base && prev) e = cleanEvent(mergeEvent(prev, cleanEvent(fillOld({ ...base, id: e.id }, prev)), e));
        // 고치는 사이 상대가 지웠다. 할 일 목록은 비면 저절로 지워지는 것이라 다시 만든다
        if (base && !prev && data('categories', e.categoryId ?? '')?.kind !== 'todo') fail('event_gone');
        const now = nowIso();
        const saved = { ...e, sourceUid: prev ? prev.sourceUid : e.sourceUid, createdBy: prev ? prev.createdBy : me.userId, createdAt: prev ? prev.createdAt : now, updatedBy: me.userId, updatedAt: now };
        store.put('events', e.id, saved, `${e.startDate} ${e.title}`);
        const where = `./#/event/${saved.id}?d=${saved.startDate}`;
        const todoList = data('categories', saved.categoryId ?? '')?.kind === 'todo';
        const checks = () => {
          const ch = checklistChange(prev?.checklist ?? [], saved.checklist);
          const count = `${saved.checklist.filter((c) => c.done).length}/${saved.checklist.length} 완료`;
          // 할 일 목록은 예전처럼 알림 탭에 남기지 않는다(옛 앱은 범위로 거르지 못해 배지가 늘어난다)
          if (!todoList) log(me, eventLog(saved, 'checklist', ch.done.length ? `✓ ${ch.done.join(', ')}` : ch.added.length ? `+ ${ch.added.join(', ')}` : count));
          const what = todoList ? '할 일을' : `${saved.title} 체크리스트를`;
          if (ch.done.length) queuePush(me, { title: `${nim(me.name)}이 ${what} 체크했어요`, body: ch.done.join(', ').slice(0, 200), url: where, tag: `todo-${saved.id}` }, 'todo');
          else if (ch.added.length) queuePush(me, { title: `${nim(me.name)}이 ${what} 추가했어요`, body: ch.added.join(', ').slice(0, 200), url: where, tag: `todo-${saved.id}` }, 'todo');
        };
        if (todoList) {
          // 할 일 목록은 카테고리 알림 스위치와 상관없이 '할 일 체크' 범위로만 알린다
          if (JSON.stringify(prev?.checklist ?? []) !== JSON.stringify(saved.checklist)) checks();
        } else if (notifies(saved)) {
          if (!prev) {
            log(me, eventLog(saved, 'event_created'));
            // hush: 한꺼번에 여러 개를 넣는 쪽이 알림 하나로 모아 보낸다(features/ai-chat.js)
            if (p.hush !== true) queuePush(me, { title: `${nim(me.name)}이 일정을 추가했어요`, body: `${saved.title} · ${fmtDay(saved.startDate)}`, url: where, tag: `event-${saved.id}` }, 'event');
          } else if (strip(prev) !== strip(saved)) {
            log(me, eventLog(saved, 'event_updated'));
            queuePush(me, { title: `${nim(me.name)}이 일정을 바꿨어요`, body: `${saved.title} · ${fmtDay(saved.startDate)}`, url: where, tag: `event-${saved.id}` }, 'event');
          } else if (JSON.stringify(prev.checklist) !== JSON.stringify(saved.checklist)) {
            checks();
          }
        }
        return saved;
      }),

    deleteEvent: async (p, who) => {
      let files = [];
      const out = await write(who, (me) => {
        const e = data('events', id(p.id));
        if (!e) return { id: p.id };
        const todoList = data('categories', e.categoryId ?? '')?.kind === 'todo';
        const talk = live('comments').filter((c) => c.data.eventId === e.id);
        store.remove('events', e.id);
        for (const c of talk) store.remove('comments', c.id);
        // 할 일 목록(비어서 지워지는 것)은 휴지통에 넣지 않고 바로 지운다. 일정은 대화·사진과 함께 휴지통으로
        if (todoList) files = talk.flatMap((c) => photoFiles(c.data));
        else toTrash(me, 'event', e, { events: [e], comments: talk.map((c) => c.data) }, `${e.startDate} ${e.title}`);
        // 할 일 목록이 비어 지워질 때는 알리지 않는다
        if (notifies(e) && !todoList) {
          log(me, eventLog(e, 'event_deleted'));
          if (p.hush !== true) queuePush(me, { title: `${nim(me.name)}이 일정을 지웠어요`, body: `${e.title} · ${fmtDay(e.startDate)}`, url: './#/' }, 'event');
        }
        return { id: e.id };
      });
      if (files.length && env.photos) await env.photos.remove(files);
      return out;
    },

    /**
     * 일정 대화 한 마디. 사진(uploadPhoto 로 먼저 올린 {f, t, w, h})이나 PDF 하나(먼저 올린 {id, name, size})만 보내도 된다.
     * 동영상 하나(먼저 올린 {id, type, size, ms}, video-upload.js)는 첫 장면 사진 한 장(photos)과 같이 온다. 옛 앱에는 그 사진만 보인다.
     * PDF 말의 body 는 늘 'PDF: 이름'(알림·검색·AI·옛 앱이 읽는 글). 새 화면은 body 대신 카드를 보인다.
     */
    addComment: async (p, who) => {
      let added = false;
      const out = await write(who, (me) => {
        const e = data('events', id(p.eventId)) ?? fail('not_found');
        const cid = id(p.id);
        if (data('comments', cid)) return data('comments', cid);
        added = true;
        const photos = cleanPhotos(p.photos ?? []);
        if (photos.length > COMMENT_PHOTOS) fail('bad_input:photos');
        const file = cleanFile(p.file);
        if (file && photos.length) fail('bad_input:file');
        const video = cleanVideo(p.video);
        if (video && (file || photos.length !== 1)) fail('bad_input:video');
        const body = file ? pdfBody(file) : text(p.body ?? '', 2000, 'body');
        if (!body && photos.length === 0) fail('bad_input:body');
        const c = { id: cid, eventId: e.id, authorId: me.userId, authorName: null, body, createdAt: nowIso(), reactions: [] };
        if (photos.length) c.photos = photos;
        if (file) c.file = file;
        if (video) c.video = video;
        const said = commentText(c);
        store.put('comments', cid, c, `${e.title}: ${said.slice(0, 40)}`);
        log(me, eventLog(e, 'comment', said.slice(0, 120)));
        queuePush(me, { title: `${me.name} · ${e.title}`, body: said.slice(0, 200), url: `./#/event/${e.id}`, tag: `comments-${e.id}` }, 'talk');
        return c;
      });
      // 덧붙인 기능이 새 말에 이어서 할 일(예: 물음 아래 AI 한 줄 답). 답을 기다리지 않고 뒤에서 한다
      // PDF 를 올린 것은 물음이 아니라서 넘긴다
      if (added && !out.file) for (const hook of commentHooks) later(() => hook(out, who));
      return out;
    },

    deleteComment: async (p, who) => {
      let files = [];
      const out = await write(who, (me) => {
        const c = data('comments', id(p.id));
        if (!c) return { id: p.id };
        if (c.authorId && c.authorId !== me.userId) fail('forbidden');
        files = photoFiles(c);
        store.remove('comments', c.id);
        // 그 말 아래 붙은 AI 한 줄 답도 같이 지운다(features/prep.js)
        for (const k of [`note-${c.id}`, `bot-${c.id}`].map((x) => x.slice(0, 64))) if (data('comments', k)) store.remove('comments', k);
        return { id: c.id };
      });
      if (files.length && env.photos) await env.photos.remove(files);
      return out;
    },

    toggleReaction: (p, who) =>
      write(who, (me) => {
        const c = data('comments', id(p.commentId)) ?? fail('not_found');
        const emoji = EMOJI.includes(p.emoji) ? p.emoji : fail('bad_input:emoji');
        const has = c.reactions.some((r) => r.userId === me.userId && r.emoji === emoji);
        // on 을 보내면 그 상태로 맞춘다(같은 것을 다시 보내도 뒤집히지 않게)
        if (typeof p.on === 'boolean' && p.on === has) return c;
        const next = { ...c, reactions: has ? c.reactions.filter((r) => !(r.userId === me.userId && r.emoji === emoji)) : [...c.reactions, { userId: me.userId, emoji }] };
        store.put('comments', c.id, next, commentText(c).slice(0, 40));
        const e = data('events', c.eventId);
        if (!has && e) log(me, eventLog(e, 'reaction', `${emoji} ${commentText(c).slice(0, 60)}`));
        return next;
      }),

    saveMemo: (p, who) =>
      write(who, (me) => {
        const m = p.memo || fail('bad_input:memo');
        const mid = id(m.id);
        const prev = data('memos', mid);
        const now = nowIso();
        // 카테고리: 일정과 같은 목록(할 일 제외). 보내지 않으면(옛 앱) 원래 것을 그대로 둔다
        let categoryId = prev?.categoryId ?? null;
        if (m.categoryId !== undefined) {
          const c = m.categoryId ? data('categories', id(m.categoryId)) : null;
          categoryId = c && c.kind !== 'todo' ? c.id : null;
        }
        // base(고치기 시작한 때의 메모)가 오면 내가 손댄 칸만 바꾼다
        const b = prev && p.base && typeof p.base === 'object' ? p.base : null;
        if (b && (b.categoryId ?? null) === (m.categoryId ?? null)) categoryId = prev.categoryId ?? null;
        const keep = (k, v) => (b && typeof b[k] === 'string' && b[k] === v ? prev[k] : v);
        const saved = { id: mid, title: keep('title', text(m.title, 200, 'title')), body: keep('body', text(m.body ?? '', 20000, 'body')), categoryId, createdBy: prev ? prev.createdBy : me.userId, createdAt: prev ? prev.createdAt : now, updatedAt: now };
        if (prev && prev.title === saved.title && prev.body === saved.body && (prev.categoryId ?? null) === categoryId) return prev;
        store.put('memos', mid, saved, saved.title);
        log(me, { kind: prev ? 'memo_updated' : 'memo_created', memoId: mid, eventId: null, title: saved.title, detail: '', eventDate: null });
        return saved;
      }),

    deleteMemo: (p, who) =>
      write(who, (me) => {
        const m = data('memos', id(p.id));
        if (!m) return { id: p.id };
        store.remove('memos', m.id);
        toTrash(me, 'memo', m, { memos: [m] }, m.title);
        log(me, { kind: 'memo_deleted', memoId: m.id, eventId: null, title: m.title, detail: '', eventDate: null });
        return { id: m.id };
      }),

    saveCategory: (p, who) =>
      write(who, () => {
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
        // 탭 달력으로 따로 쓰는 카테고리(기본 달력). tab 을 보내지 않는 옛 앱이 고치면 원래 값을 그대로 둔다. 할 일 카테고리에는 붙이지 않는다
        if (kind === 'event' && (c.tab === undefined ? data('categories', cid)?.tab === true : c.tab === true)) saved.tab = true;
        store.put('categories', cid, saved, saved.name);
        return saved;
      }),

    deleteCategory: (p, who) =>
      write(who, () => {
        const c = data('categories', id(p.id)) ?? fail('not_found');
        const to = data('categories', id(p.moveTo));
        if (!to || to.id === c.id) fail('bad_input:moveTo');
        for (const r of live('events')) {
          if (r.data.categoryId === c.id) store.put('events', r.id, { ...r.data, categoryId: to.id }, `${r.data.startDate} ${r.data.title}`);
        }
        // 메모는 옮길 곳이 할 일이면 카테고리 없음으로
        for (const r of live('memos')) {
          if (r.data.categoryId === c.id) store.put('memos', r.id, { ...r.data, categoryId: to.kind === 'todo' ? null : to.id }, r.data.title);
        }
        // 휴지통에 든 일정·메모도 옮겨 둔다(되살렸을 때 없는 카테고리가 되지 않게)
        for (const r of live('trash')) {
          const rows = r.data.rows;
          const ev = (rows.events ?? []).map((e) => (e.categoryId === c.id ? { ...e, categoryId: to.id } : e));
          const mm = (rows.memos ?? []).map((m) => (m.categoryId === c.id ? { ...m, categoryId: to.kind === 'todo' ? null : to.id } : m));
          if (JSON.stringify(ev) !== JSON.stringify(rows.events ?? []) || JSON.stringify(mm) !== JSON.stringify(rows.memos ?? [])) {
            store.put('trash', r.id, { ...r.data, rows: { ...rows, ...(rows.events ? { events: ev } : {}), ...(rows.memos ? { memos: mm } : {}) } }, `${r.data.kind} 카테고리 옮김`);
          }
        }
        store.remove('categories', c.id);
        return { id: c.id };
      }),

    savePrefs: (p, who) =>
      write(who, (me) => {
        const prefs = {};
        if (Array.isArray(p.prefs?.hidden)) prefs.hidden = p.prefs.hidden.filter((x) => typeof x === 'string').slice(0, 50).map((x) => x.slice(0, 64));
        if (typeof p.prefs?.seenAt === 'string' && !Number.isNaN(Date.parse(p.prefs.seenAt))) prefs.seenAt = p.prefs.seenAt;
        // 알림 받을 범위: 아는 묶음의 true/false 만
        if (p.prefs?.notify && typeof p.prefs.notify === 'object') {
          prefs.notify = {};
          for (const k of ['event', 'talk', 'todo', 'suggest']) if (typeof p.prefs.notify[k] === 'boolean') prefs.notify[k] = p.prefs.notify[k];
        }
        // 다른 기능이 prefs 에 둔 값(예: 쉬는 날 패턴)은 그대로 둔다. 보내지 않은 알림 범위도 그대로
        const { hidden: _h, seenAt: _s, ...others } = me.prefs ?? {};
        const saved = { ...me, prefs: { ...others, ...prefs } };
        store.put('members', me.userId, saved, `${me.role} ${me.name}`);
        return saved;
      }),

    /** 프로필 사진: uploadPhoto 로 올린 {f, t} 를 내 정보에 붙인다. null 이면 뺀다. 바뀐 옛 사진은 지운다. */
    saveAvatar: async (p, who) => {
      let gone = [];
      const out = await write(who, (me) => {
        const a = p.avatar ? { f: fileId(p.avatar.f), t: fileId(p.avatar.t) } : null;
        const prev = me.avatar;
        const saved = { ...me };
        if (a) saved.avatar = a;
        else delete saved.avatar;
        if (prev && prev.f !== a?.f) gone = [prev.f, prev.t];
        store.put('members', me.userId, saved, `${me.role} ${me.name}`);
        return saved;
      });
      if (gone.length && env.photos) await env.photos.remove(gone);
      return out;
    },

    savePush: (p, who) =>
      write(who, (me) => {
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

    /** 로그아웃할 때 이 기기로 오는 알림을 끊는다. { fcmToken } 또는 { endpoint } */
    removePush: (p, who) =>
      write(who, (me) => {
        const key = isStr(p.fcmToken, 4096) ? `fcm:${p.fcmToken}` : isStr(p.endpoint, 1000) ? p.endpoint : fail('bad_input:subscription');
        const sid = sha256hex(key).slice(0, 40);
        if (data('pushsubs', sid)?.userId === me.userId) store.remove('pushsubs', sid);
        return { ok: true };
      }),

    // -- 사진 일기 --
    /** 사진 한 장을 큰 것(f)·작은 것(t) 두 벌로 올린다. 글을 저장하기 전에 먼저 올린다. */
    uploadPhoto: async (p, who) => {
      requireMember(who);
      if (!env.photos) fail('photos_not_ready');
      const ok = (b) => typeof b === 'string' && b.length > 100 && b.length <= PHOTO_MAX_B64 && /^\/9j\//.test(b) && /^[A-Za-z0-9+/=]+$/.test(b);
      if (!ok(p.full) || !ok(p.thumb)) fail('bad_input:photo');
      const [f, t] = await Promise.all([env.photos.save(p.full), env.photos.save(p.thumb)]);
      return { f, t };
    },

    /** 올려 두고 안 쓰게 된 사진(일기 쓰다 뺀 것)을 치운다. 어디든 붙어 있는 사진은 건드리지 않는다. */
    dropPhotos: async (p, who) => {
      requireMember(who);
      if (!env.photos) fail('photos_not_ready');
      const ids = Array.isArray(p.ids) ? p.ids.slice(0, 40).map(fileId) : fail('bad_input:ids');
      const known = knownPhotos();
      const gone = ids.filter((x) => !known.has(x));
      if (gone.length) await env.photos.remove(gone);
      return { removed: gone.length };
    },

    /** 살아 있는 일정 대화나 대화 탭에 붙은 PDF 인지 확인한다. 파일은 GET /file/{id} 가 바로 내준다(photo-upload.js) */
    fileInfo: async (p, who) => {
      requireMember(who);
      const fid = fileId(p.id);
      const hit = live('comments').find((r) => r.data.file?.id === fid)?.data.file ?? live('aichat').flatMap((r) => r.data.files ?? []).find((f) => f.id === fid) ?? fail('not_found');
      return { name: hit.name, size: hit.size };
    },

    /** 이 캘린더에 붙은 사진인지. 파일은 GET /photo/{id} 가 내준다(photo-upload.js) */
    photoInfo: async (p, who) => {
      requireMember(who);
      const fid = fileId(p.id);
      return knownPhotos().has(fid) ? { id: fid } : fail('not_found');
    },

    /** 살아 있는 일정 대화에 붙은 동영상인지. 파일은 GET /video/{id} 가 내준다(video-upload.js) */
    videoInfo: async (p, who) => {
      requireMember(who);
      return videoOf(p.id);
    },

    /** 웹의 <video> 가 쓸 주소에 달 표. 6시간 동안 이 동영상 하나만 볼 수 있다 */
    videoTicket: async (p, who) => {
      requireMember(who);
      const v = videoOf(p.id);
      if (!data('secrets', 'video')) {
        env.lock(() => {
          store.put('secrets', 'video', { key: newKey(32) }, '');
          store.flush();
        });
      }
      const exp = (env.now() + TICKET_MS).toString(36);
      return { t: `${who.coupleId}.${exp}_${ticketSign(v.id, exp)}`, type: v.type };
    },

    /** 사진을 꺼내 base64 로 돌려준다. 일기·일정 대화·프로필에 붙은 사진만. */
    photos: async (p, who) => {
      requireMember(who);
      if (!env.photos) fail('photos_not_ready');
      const ids = Array.isArray(p.ids) ? p.ids.slice(0, 12).map(fileId) : fail('bad_input:ids');
      const known = knownPhotos();
      const want = ids.filter((x) => known.has(x));
      return want.length ? await env.photos.read(want) : {};
    },

    saveDiary: async (p, who) => {
      const gone = [];
      const out = await write(who, (me) => {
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
          queuePush(me, { title: `${nim(me.name)}이 사진 일기를 올렸어요`, body: `${fmtDay(saved.date)}${body ? ` · ${body.slice(0, 80)}` : ` · 사진 ${photos.length}장`}`, url: `./#/diary?open=${did}`, tag: `diary-${did}`  }, 'talk');
        }
        return saved;
      });
      if (gone.length && env.photos) await env.photos.remove(gone);
      return out;
    },

    /** 일기 지우기: 사진과 함께 휴지통으로(사진 파일은 영구 삭제 때 지운다) */
    deleteDiary: (p, who) =>
      write(who, (me) => {
        const d = data('diary', id(p.id));
        if (!d) return { id: p.id };
        if (d.createdBy !== me.userId) fail('forbidden');
        store.remove('diary', d.id);
        toTrash(me, 'diary', d, { diary: [d] }, `${d.date} ${d.body.slice(0, 40)}`);
        return { id: d.id };
      }),

    likeDiary: (p, who) =>
      write(who, (me) => {
        const d = data('diary', id(p.id)) ?? fail('not_found');
        const has = d.likes.includes(me.userId);
        if (typeof p.on === 'boolean' && p.on === has) return d;
        const next = { ...d, likes: has ? d.likes.filter((u) => u !== me.userId) : [...d.likes, me.userId] };
        store.put('diary', d.id, next, `${d.date} ${d.body.slice(0, 40)} (사진 ${d.photos.length})`);
        if (!has && d.createdBy !== me.userId) {
          log(me, { kind: 'diary_like', diaryId: d.id, title: d.body.split('\n')[0].slice(0, 60) || `사진 ${d.photos.length}장`, eventDate: d.date });
          queuePush(me, { title: `${nim(me.name)}이 일기에 하트를 남겼어요`, body: `${fmtDay(d.date)}${d.body ? ` · ${d.body.slice(0, 60)}` : ''}`, url: `./#/diary?open=${d.id}`, tag: `diary-${d.id}`  }, 'talk');
        }
        return next;
      }),

    commentDiary: (p, who) =>
      write(who, (me) => {
        const d = data('diary', id(p.id)) ?? fail('not_found');
        const cid = id(p.commentId);
        if (d.comments.some((c) => c.id === cid)) return d;
        if (d.comments.length >= 300) fail('bad_input:too_many');
        const c = { id: cid, authorId: me.userId, body: text(p.body, 1000, 'body', false), createdAt: nowIso() };
        const next = { ...d, comments: [...d.comments, c] };
        store.put('diary', d.id, next, `${d.date} ${d.body.slice(0, 40)} (사진 ${d.photos.length})`);
        log(me, { kind: 'diary_comment', diaryId: d.id, title: d.body.split('\n')[0].slice(0, 60) || `사진 ${d.photos.length}장`, detail: c.body.slice(0, 120), eventDate: d.date });
        queuePush(me, { title: `${me.name} · 사진 일기`, body: c.body.slice(0, 200), url: `./#/diary?open=${d.id}`, tag: `diary-${d.id}`  }, 'talk');
        return next;
      }),

    deleteDiaryComment: (p, who) =>
      write(who, (me) => {
        const d = data('diary', id(p.id)) ?? fail('not_found');
        const c = d.comments.find((x) => x.id === p.commentId);
        if (!c) return d;
        if (c.authorId !== me.userId) fail('forbidden');
        const next = { ...d, comments: d.comments.filter((x) => x.id !== c.id) };
        store.put('diary', d.id, next, `${d.date} ${d.body.slice(0, 40)} (사진 ${d.photos.length})`);
        return next;
      }),

    importBundle: (p, who) =>
      write(who, (me) => {
        const events = Array.isArray(p.events) ? p.events : fail('bad_input:events');
        const comments = Array.isArray(p.comments) ? p.comments : [];
        const memos = Array.isArray(p.memos) ? p.memos : [];
        if (events.length > 500 || comments.length > 3000 || memos.length > 500) fail('bad_input:too_many');
        // sync: 같은 파일을 다시 가져올 때 바뀐 규칙에 맞춘다. 가져온 뒤 손대지 않은 일정만(만든 때 = 고친 때)
        //   이미 있는 일정은 카테고리를 파일대로 고치고, drop 에 적힌 sourceUid 의 일정은 지운다. 알림·기록은 남기지 않는다.
        const sync = p.sync === true;
        const drop = Array.isArray(p.drop) ? p.drop : [];
        if (drop.length > 2000 || drop.some((u) => !isStr(u, 300))) fail('bad_input:drop');
        const bySource = new Map(live('events').filter((r) => r.data.sourceUid).map((r) => [r.data.sourceUid, r.data]));
        const untouched = (e) => e.createdAt === e.updatedAt;
        let removed = 0;
        let updated = 0;
        if (sync) {
          for (const uid of drop) {
            const old = bySource.get(uid);
            if (!old || !untouched(old)) continue;
            store.remove('events', old.id);
            for (const c of live('comments')) if (c.data.eventId === old.id) store.remove('comments', c.id);
            bySource.delete(uid);
            removed++;
          }
        }
        const known = new Set(bySource.keys());
        const added = new Set();
        let skipped = 0;
        const now = nowIso();
        for (const raw of events) {
          const e = cleanEvent(raw);
          if (e.sourceUid && known.has(e.sourceUid)) {
            const old = bySource.get(e.sourceUid);
            if (sync && old && untouched(old) && old.categoryId !== e.categoryId) {
              store.put('events', old.id, { ...old, categoryId: e.categoryId }, `${old.startDate} ${old.title}`);
              updated++;
            } else skipped++;
            continue;
          }
          if (data('events', e.id)) {
            skipped++;
            continue;
          }
          store.put('events', e.id, { ...e, createdBy: me.userId, createdAt: now, updatedBy: me.userId, updatedAt: now }, `${e.startDate} ${e.title}`);
          if (e.sourceUid) {
            known.add(e.sourceUid);
            bySource.set(e.sourceUid, e);
          }
          added.add(e.id);
        }
        // 대화: 이번에 넣은 일정(eventId)이나, 전에 가져온 일정(eventSourceUid)에 붙인다. 같은 id 의 대화가 이미 있으면 건너뛴다(다시 가져와도 겹치지 않게)
        // authorId 는 이 커플 사람일 때만 남기고, 아니면 authorName 으로만 보인다
        const people = new Set(live('members').map((r) => r.data.userId));
        const whoOf = (v) => (typeof v === 'string' && people.has(v) ? v : null);
        const when = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : now);
        let nComments = 0;
        for (const c of comments) {
          const eventId = added.has(c?.eventId) ? c.eventId : isStr(c?.eventSourceUid, 300) ? bySource.get(c.eventSourceUid)?.id : null;
          if (!eventId || !data('events', eventId)) continue;
          const cid = id(c.id);
          if (store.get('comments', cid)) continue;
          store.put(
            'comments',
            cid,
            { id: cid, eventId, authorId: whoOf(c.authorId), authorName: text(c.authorName ?? '', 40, 'authorName') || null, body: text(c.body, 2000, 'body', false), createdAt: when(c.createdAt), reactions: [] },
            c.body.slice(0, 40),
          );
          nComments++;
        }
        // 메모: 같은 id 가 이미 있으면(전에 가져왔거나 지웠으면) 건너뛴다
        let nMemos = 0;
        for (const m of memos) {
          const mid = id(m?.id);
          if (store.get('memos', mid)) continue;
          const at = when(m.createdAt);
          store.put('memos', mid, { id: mid, title: text(m.title, 200, 'title', false), body: text(m.body ?? '', 20000, 'body'), createdBy: whoOf(m.createdBy) ?? me.userId, createdAt: at, updatedAt: at }, m.title.slice(0, 40));
          nMemos++;
        }
        return { events: added.size, comments: nComments, memos: nMemos, skipped, updated, removed };
      }),
  };

  function videoOf(raw) {
    const vid = fileId(raw);
    const hit = live('comments').find((r) => r.data.video?.id === vid) ?? fail('not_found');
    return hit.data.video;
  }
  const ticketSign = (vid, exp) => {
    const key = data('secrets', 'video').key;
    return sha256hex(`${key}:${vid}:${exp}:${key}`);
  };

  /** 사진 일기·일정 대화·프로필에 붙은 사진 id 전부 */
  function knownPhotos() {
    const known = new Set();
    for (const r of live('diary')) for (const x of r.data.photos) known.add(x.f).add(x.t);
    for (const r of live('comments')) for (const f of photoFiles(r.data)) known.add(f);
    // 대화 탭에서 AI 에게 보낸 사진·PDF(features/ai-chat.js). 말이 오래돼 치워지면 tidy 가 파일도 지운다
    for (const r of live('aichat')) for (const f of attachIds(r.data)) known.add(f);
    for (const r of live('members')) if (r.data.avatar) known.add(r.data.avatar.f).add(r.data.avatar.t);
    // 일정 대화 AI 프사(features/prep.js setBotProfile)
    for (const r of live('members')) if (r.data.prefs?.bot?.avatar) known.add(r.data.prefs.bot.avatar.f).add(r.data.prefs.bot.avatar.t);
    // 휴지통에 든 일기·대화 사진(되살릴 수 있게 남겨 둔 것)
    for (const r of live('trash')) for (const f of trashFiles(r.data)) known.add(f);
    return known;
  }

  // -- 디렉터리만 부르는 일(사람 확인은 디렉터리가 이미 했다) --
  const internal = {
    /** 동영상 주소의 표 확인(videoTicket 이 준 것). { ok, data: { size, type } } */
    checkVideoTicket({ id: vid, t }) {
      const [exp, sign] = String(t).split('_');
      if (!data('secrets', 'video') || !(parseInt(exp, 36) > env.now()) || sign !== ticketSign(vid, exp)) return { ok: false, error: 'not_authenticated' };
      const hit = live('comments').find((r) => r.data.video?.id === vid);
      return hit ? { ok: true, data: hit.data.video } : { ok: false, error: 'not_found' };
    },

    /** 새 커플: 첫 사람(a)과 기본 카테고리 */
    init({ userId, name }) {
      let out;
      env.lock(() => {
        out = memberOf(userId);
        if (out) return;
        out = { userId, role: 'a', name, prefs: {} };
        store.put('members', userId, out, `a ${name}`);
        if (live('categories').length === 0) {
          for (const c of defaultCategories()) {
            const cid = newKey(12);
            store.put('categories', cid, { id: cid, ...c }, c.name);
          }
        }
        store.flush();
      });
      planReminds();
      return out;
    },

    /** 짝이 들어온다. 예전에 있던 사람이면(복구) 그 자리 그대로. */
    async addMember({ userId, name, role }) {
      let out;
      env.lock(() => {
        out = memberOf(userId);
        if (out) return;
        out = { userId, role, name, prefs: {} };
        store.put('members', userId, out, `${role} ${name}`);
        if (!live('categories').some((r) => r.data.owner === role)) {
          const cid = newKey(12);
          const c = role === 'b' ? secondCategory(name) : { ...secondCategory(name), owner: role, color: 'blue', sort: 1 };
          store.put('categories', cid, { id: cid, ...c }, c.name);
        }
        // 혼자 쓰던 캘린더에 사람이 들어오면: 기본 '일정'은 먼저 쓰던 사람 이름으로(누구 일정인지 갈리게), 둘이 같이 하는 일정용 '함께'를 만든다
        const cats = () => live('categories').map((r) => r.data);
        for (const first of live('members').map((r) => r.data).filter((m) => m.userId !== userId)) {
          const solo = cats().find((c) => c.owner === first.role && c.kind !== 'todo' && c.name === SOLO_CATEGORY);
          if (solo && first.name && !cats().some((c) => c.name === first.name)) store.put('categories', solo.id, { ...solo, name: first.name }, first.name);
        }
        if (!live('categories').some((r) => r.data.owner === 'both' && r.data.kind !== 'todo')) {
          const cid = newKey(12);
          const c = togetherCategory();
          store.put('categories', cid, { id: cid, ...c }, c.name);
        }
        store.flush();
        queuePush(out, { title: `${nim(name)}이 들어왔어요`, body: '이제 둘이 함께 캘린더를 써요.', url: './#/' });
      });
      await sendPushes();
      return out;
    },

    /**
     * 혼자 쓰던 캘린더에서 다른 캘린더로 옮길 것을 꺼낸다(directory.js joinCouple). 여기 것은 그대로 둔다.
     * all 이면 일정·대화·메모·일기·탭 달력까지, 아니면 이 사람의 알림 주소·AI 키·받을 범위만.
     */
    pack({ userId, all }) {
      const m = memberOf(userId);
      stopReminds();
      const rows = (t, ok = () => true) => live(t).map((r) => ({ id: r.id, data: r.data })).filter((r) => ok(r.data));
      const { hidden: _h, seenAt: _s, calTabs, marks, bot: _b, ...prefs } = m?.prefs ?? {};
      const out = { member: { avatar: m?.avatar ?? null, prefs }, pushsubs: rows('pushsubs', (d) => d.userId === userId), aikeys: rows('aikeys', (d) => d.id === userId) };
      if (!all) return { ...out, photos: m?.avatar ? [m.avatar.f, m.avatar.t] : [] };
      if (marks) out.member.prefs.marks = marks;
      if (calTabs) out.member.prefs.calTabs = calTabs;
      for (const t of ['categories', 'events', 'comments', 'memos', 'diary']) out[t] = rows(t);
      const files = new Set(m?.avatar ? [m.avatar.f, m.avatar.t] : []);
      for (const r of out.diary) for (const x of r.data.photos) files.add(x.f).add(x.t);
      for (const r of out.comments) for (const f of photoFiles(r.data)) files.add(f);
      return { ...out, photos: [...files] };
    },

    /** 옮겨 온 것을 넣는다. 이 사람 자리에 맞춰 카테고리 주인을 바꾸고, 같은 이름·할 일 카테고리는 있던 것에 합친다 */
    async unpack({ userId, from, pack: p }) {
      env.lock(() => {
        const me = memberOf(userId);
        if (!me) return;
        const cats = () => live('categories').map((r) => r.data);
        const to = {};
        const mineCat = cats().find((c) => c.owner === me.role && c.kind !== 'todo' && !c.tab);
        for (const { data: c } of p.categories ?? []) {
          const hit = c.kind === 'todo' ? cats().find((x) => x.kind === 'todo') : c.tab ? null : c.name === SOLO_CATEGORY ? mineCat : cats().find((x) => x.kind !== 'todo' && !x.tab && x.name === c.name);
          if (hit) {
            to[c.id] = hit.id;
            continue;
          }
          const sort = cats().reduce((n, x) => Math.max(n, x.sort ?? 0), 0) + 1;
          store.put('categories', c.id, { ...c, owner: c.owner === 'both' && c.kind === 'todo' ? 'both' : me.role, sort }, c.name);
        }
        const move = (d) => (d.categoryId && to[d.categoryId] ? { ...d, categoryId: to[d.categoryId] } : d);
        for (const r of p.events ?? []) if (!store.get('events', r.id)) store.put('events', r.id, move(r.data), `${r.data.startDate} ${r.data.title}`);
        for (const r of p.memos ?? []) if (!store.get('memos', r.id)) store.put('memos', r.id, move(r.data), r.data.title);
        for (const r of p.comments ?? []) if (!store.get('comments', r.id)) store.put('comments', r.id, r.data, '');
        for (const r of p.diary ?? []) if (!store.get('diary', r.id)) store.put('diary', r.id, r.data, r.data.date);
        for (const r of p.pushsubs ?? []) store.put('pushsubs', r.id, r.data, me.name);
        for (const r of p.aikeys ?? []) if (!data('aikeys', r.id)) store.put('aikeys', r.id, r.data, me.role);
        // 탭 달력 목록은 두 사람이 함께 보는 하나(마지막에 바꾼 것)라, 상대 목록 뒤에 내 것을 잇는다
        const { calTabs, ...prefs } = p.member?.prefs ?? {};
        const next = { ...me, prefs: { ...prefs, ...(me.prefs ?? {}) } };
        if (calTabs?.list?.length) {
          const cur = calTabsOf(live('members').map((r) => r.data), cats());
          const have = new Set(cur.map((t) => t.id));
          next.prefs.calTabs = { at: nowIso(), list: [...cur.map((t) => (t.kind === 'events' ? { id: t.id, kind: 'events', hidden: t.hidden } : t)), ...calTabs.list.filter((t) => !have.has(t.id))].slice(0, 30) };
        }
        if (p.member?.avatar && !me.avatar) next.avatar = p.member.avatar;
        store.put('members', userId, next, `${me.role} ${me.name}`);
        store.flush();
      });
      planReminds(true);
      const files = p.photos ?? [];
      // 사진은 뒤에서 복사한다(많으면 오래 걸린다)
      if (files.length && env.photos?.copyFrom) later(() => env.photos.copyFrom(from, files));
      return { ok: true };
    },

    member({ userId }) {
      planReminds();
      return memberOf(userId);
    },

    /** 부르는 이름 바꾸기(디렉터리가 정한 이름). 그 사람 이름을 딴 카테고리('황예환' → '예환')도 같이. */
    rename({ userId, name }) {
      let out = null;
      env.lock(() => {
        const m = memberOf(userId);
        if (!m) return;
        const old = String(m.name ?? '').trim();
        out = m;
        if (old === name) return;
        out = { ...m, name };
        store.put('members', userId, out, `${m.role} ${name}`);
        for (const r of live('categories')) {
          const c = r.data;
          if (c.owner === m.role && String(c.name ?? '').trim() === old) store.put('categories', c.id, { ...c, name }, name);
        }
        store.flush();
      });
      return out;
    },

    /** 짝 해제·계정 삭제: 상대에게 알리고, 알림 주소는 지운다. 데이터는 30일 뒤 purge 때 지운다. */
    async end({ userId, name, reason }) {
      const by = { userId, name };
      queuePush(by, {
        title: reason === 'deleted' ? `${nim(name)}이 계정을 지웠어요` : `${nim(name)}이 연결을 끊었어요`,
        body: '30일 안에 설정에서 기록을 내려받을 수 있어요.',
        url: './#/',
      });
      await sendPushes();
      stopReminds();
      env.lock(() => {
        for (const r of live('pushsubs')) store.remove('pushsubs', r.id);
        // AI 키·나에 대해(features/ai.js)도 바로 지운다(30일을 기다리지 않는다)
        for (const r of live('aikeys')) store.remove('aikeys', r.id);
        // 알림 탭의 AI 대화(features/ai-chat.js)도
        for (const r of live('aichat')) store.remove('aichat', r.id);
        store.flush();
      });
      return { ok: true };
    },

    /** 저장소 알람이 울렸다: 때가 된 일정 알림을 보내고 다음 때를 맞춘다. 직접 켠 알림이라 '알림 받을 범위'와 상관없이 간다 */
    async fireReminds() {
      const now = env.now();
      let queued = 0;
      env.lock(() => {
        const from = Math.max(data('reminds', 'last')?.at ?? 0, now - 6 * 3600000);
        for (const r of reminds(withRemind(), from, now)) {
          // 알릴 때가 지난 뒤에 만들거나 고친 일정은 뒤늦게 알리지 않는다
          if (Date.parse(r.event.updatedAt) > r.at) continue;
          for (const m of remindTo(r.event)) {
            pushTo(m, { title: r.event.title, body: remindText(r), url: `./#/event/${r.event.id}?d=${r.date}`, tag: `remind-${r.event.id}` });
            queued++;
          }
        }
        store.put('reminds', 'last', { id: 'last', at: now }, '');
        store.flush();
      });
      planReminds(true);
      await sendPushes();
      return { queued };
    },

    /** 매일(cron): 오래된 기록을 치우고, 어디에도 안 붙은 사진을 지우고, 알림 때를 다시 맞춘다 */
    async tidy() {
      const now = env.now();
      const old = new Date(now - ACTIVITY_DAYS * 86400000).toISOString();
      let activity = 0;
      env.lock(() => {
        for (const r of live('activity')) if (r.data.createdAt < old) (store.remove('activity', r.id), activity++);
        for (const r of live('ai')) {
          const gone = r.id.startsWith('aiCache:') ? r.data.until < now : r.id.startsWith('aiUse:') && r.id.slice(6) < new Date(now - 7 * 86400000).toISOString().slice(0, 10);
          if (gone) store.remove('ai', r.id);
        }
        store.flush();
        // 동기화하지 않는 표의 지운 표시는 쓸 데가 없다
        store.vacuum?.(SYNCED);
      });
      let photos = 0;
      if (env.photos?.list) {
        // 올린 지 일주일이 지났는데 일기·대화·프로필·휴지통 어디에도 없는 파일(올리다 그만둔 것)
        const stale = (await env.photos.list()).filter((f) => f.at < now - ORPHAN_DAYS * 86400000).map((f) => f.id);
        const known = knownPhotos();
        const gone = stale.filter((x) => !known.has(x));
        if (gone.length) await env.photos.remove(gone);
        photos = gone.length;
      }
      planReminds(true);
      return { activity, photos };
    },

    /** 커플 데이터와 사진을 영구 삭제한다 */
    async purge() {
      const files = [...knownPhotos()];
      if (env.photos) {
        if (env.photos.removeAll) await env.photos.removeAll();
        else if (files.length) await env.photos.remove(files);
      }
      env.lock(() => {
        if (store.clear) store.clear();
        else for (const t of TABLES) for (const r of store.rows(t)) store.remove(t, r.id);
        store.flush();
      });
      return { ok: true, photos: files.length };
    },

    /** 내보내기: 사진은 id 만(readPhotos 로 받는다) */
    export() {
      const out = { exportedAt: nowIso() };
      for (const t of ['members', 'categories', 'events', 'comments', 'memos', 'diary']) out[t] = live(t).map((r) => r.data);
      return out;
    },

    async readPhotos({ ids }) {
      if (!env.photos) fail('photos_not_ready');
      const list = Array.isArray(ids) ? ids.slice(0, 12).map(fileId) : fail('bad_input:ids');
      const known = knownPhotos();
      const want = list.filter((x) => known.has(x));
      return want.length ? await env.photos.read(want) : {};
    },
  };

  // -- 덧붙인 기능(server/features/): 서로 이름이 겹치면 시작할 때 바로 알 수 있게 막는다 --
  // onComment(말, who): 일정 대화에 새 말이 저장된 뒤 뒤에서 부른다(env.defer 가 있으면 거기에 맡긴다)
  const commentHooks = [];
  const onSync = [];
  const later = (fn) => {
    const run = Promise.resolve()
      .then(fn)
      .catch((e) => env.log(`뒤 작업 실패 ${e && (e.code || e.stack || e.message)}`));
    if (env.defer) env.defer(run);
  };
  const ctx = { env, store, live, data, cleanPhotos, cleanFile, memberOf, requireMember, partnerOf, write, queuePush, pushTo, sendPushes, newKey, nowIso, fmtDay, nim, fail, text, id, date, fileId, log, logAi, eventLog, notifies, trashFiles, knownPhotos, planReminds, fns };
  // fns: 기능이 화면 함수(saveEvent 등)를 그대로 불러 같은 규칙·알림을 타게 한다(features/ai-chat.js 의 일정·할 일 넣기)
  for (const make of FEATURES) {
    const f = make(ctx);
    if (f.onComment) commentHooks.push(f.onComment);
    if (f.onSync) onSync.push(f.onSync);
    for (const [k, fn] of Object.entries(f.fns ?? {})) {
      if (Object.hasOwn(fns, k)) throw new Error(`기능 이름 겹침: ${k}`);
      fns[k] = fn;
    }
    for (const [k, fn] of Object.entries(f.internal ?? {})) {
      if (Object.hasOwn(internal, k)) throw new Error(`내부 기능 이름 겹침: ${k}`);
      internal[k] = fn;
    }
  }

  /** 요청 하나를 처리한다. @returns { ok, data } | { ok:false, error } */
  async function handle(body, who) {
    try {
      const fn = Object.hasOwn(fns, body?.fn) ? fns[body.fn] : null;
      if (!fn) fail('unknown_function');
      return { ok: true, data: await fn(body.p || {}, who) };
    } catch (e) {
      if (e instanceof AppError) return { ok: false, error: e.code };
      env.log(`오류 ${body?.fn}: ${e && e.stack}`);
      return { ok: false, error: 'server_error' };
    }
  }

  return { handle, internal, sendPushes };
}
