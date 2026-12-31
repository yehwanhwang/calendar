// 서버(클라우드플레어)와 이야기하는 쪽.
//
// 서버를 기다리게 하지 않는다.
//   읽기  모든 데이터를 이 기기에 사본으로 두고 바로 그린다. 뒤에서 '바뀐 것만' 받아 와 맞춘다(동기화).
//         앱을 보고 있는 동안 20초마다, 앱으로 돌아올 때마다 동기화한다.
//   쓰기  사본과 화면을 먼저 바꾸고, 서버에는 뒤에서 차례대로 보낸다(outbox.ts). 인터넷이 끊기면 버리지 않고
//         이 기기에 적어 두었다가 연결되면 보낸다. 서버가 받지 않는 것만 서버 내용으로 되돌리고 알린다.
// 로그인은 카카오: 카카오 화면에 갔다가 돌아온 code 를 서버가 로그인 토큰으로 바꿔 준다.
// 로그인 토큰은 이 기기에만 둔다(서버에는 해시만 있다).
import { AI_ERRORS } from './ai';
import type { Activity, CalEvent, Category, Comment, CoupleEnded, CoupleInfo, DiaryPost, Member, MemberPrefs, Memo, Role, TrashItem } from './types';
import { base64ToBlob, blobToBase64, forgetPhotos, photoLoader, rememberPhoto } from './photos';
import { disk } from './disk';
import { mergeEvent } from './eventMerge';
import { Outbox, jobId, localJobs, type Job } from './outbox';
import { isNativeApp, kakaoLogin, kakaoLogout } from './native';
import type { AuthUser, Repo, Table } from './repo';
import { config } from './config';
import { newId } from './dates';
import { pdfBody, pdfName } from './pdfFile';
import { videoPart, videoParts, videoType, type VideoFile } from './videoFile';
import { lanes, UPLOAD_LANES, withRetry } from './uploads';
import { Tickets, type Ticket } from './tickets';
import { normalizeInvite } from './brand';
import { talkBox } from './talkBox';

const SESSION_KEY = 'couple.session';
const STATE_KEY = 'couple.login';
const CACHE_KEY = 'couple.cache.v1';
const VAPID_KEY = 'couple.vapid';
const MULTI_KEY = 'couple.multi';
const POLL_MS = 20000;

export class ApiError extends Error {
  constructor(
    public code: string,
    public detail = '',
  ) {
    super(errorText(code) + (detail && code === 'kakao_app' ? ` (${detail})` : ''));
  }
}

// 사용자에게 보여 줄 문장 (앱 native-app/.../data/Api.kt 와 같게)
const TEXT: Record<string, string> = {
  network: '인터넷에 연결되지 않았어요. 연결을 확인하고 다시 해 주세요.',
  timeout: '답이 늦어지고 있어요. 잠시 뒤에 다시 해 주세요.',
  event_gone: '고치는 사이 상대방이 지운 일정이에요.',
  solo_exists: '이미 쓰던 캘린더가 있어요. 가져갈지 골라 주세요.',
  invite_own: '내 캘린더의 초대 코드예요. 함께 쓸 사람에게 보내 주세요.',
  not_authenticated: '로그인이 풀렸어요. 다시 로그인해 주세요.',
  not_member: '아직 연결된 캘린더가 없어요. 새로 만들거나 초대 코드로 들어와 주세요.',
  login_failed: '카카오 로그인을 마치지 못했어요. 다시 해 주세요.',
  login_cancelled: '카카오 로그인을 취소했어요.',
  kakao_app: '카카오톡으로 로그인하지 못했어요. 다시 해 주세요.',
  app_login_server: '카카오 로그인을 확인하지 못했어요. 잠시 뒤에 다시 해 주세요.',
  couple_full: '이 캘린더에는 이미 두 사람이 있어요.',
  role_taken: '이 캘린더에는 이미 두 사람이 있어요.',
  invite_invalid: '초대 코드를 찾지 못했어요. 초대한 사람에게 받은 코드를 다시 확인해 주세요.',
  invite_expired: '기한이 지난 초대 코드예요. 초대한 사람에게 새 코드를 받아 주세요.',
  already_in_couple: '이미 다른 캘린더에 들어가 있어요.',
  too_many_attempts: '코드를 여러 번 틀렸어요. 한 시간 뒤에 다시 해 주세요.',
  not_restorable: '이제는 되돌릴 수 없어요. 보관 기간이 지났거나 상대방이 다른 캘린더로 옮겼어요.',
  server_moved: '서버를 옮기는 중이에요. 새로 고침해 주세요.',
  todo_exists: '할 일 목록 카테고리는 하나만 둘 수 있어요.',
  server_not_ready: '서비스를 준비하고 있어요. 잠시 뒤에 다시 해 주세요.',
  too_many_requests: '요청이 많아 잠시 쉬고 있어요. 조금 뒤에 다시 해 주세요.',
  forbidden: '쓴 사람만 고치거나 지울 수 있어요.',
  not_found: '지워졌거나 찾을 수 없어요.',
  unknown_function: '아직 쓸 수 없는 기능이에요. 서비스가 업데이트되면 쓸 수 있어요.',
  photos_not_ready: '사진을 올릴 준비가 아직 안 됐어요. 잠시 뒤에 다시 해 주세요.',
  video_full: '저장 공간이 거의 찼어요. 예전 동영상을 지우고 다시 올려 주세요.',
};
export const errorText = (code: string) => TEXT[code] ?? AI_ERRORS[code] ?? (code.startsWith('bad_input') ? '입력한 내용을 다시 확인해 주세요.' : '잠깐 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.');

const local = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* 저장소를 못 쓰면 이번 방문 동안만 */
    }
  },
  del(k: string) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* 무시 */
    }
  },
};

interface Session {
  token: string;
  user: { id: string; name: string };
}

type Row = { id: string };
interface Cache {
  v: 1;
  userId: string;
  rev: number;
  members: Record<string, Member>;
  categories: Record<string, Category>;
  events: Record<string, CalEvent>;
  comments: Record<string, Comment>;
  memos: Record<string, Memo>;
  activity: Record<string, Activity>;
  diary: Record<string, DiaryPost>;
}
type Synced = 'members' | 'categories' | 'events' | 'comments' | 'memos' | 'activity' | 'diary';
const SYNCED: Synced[] = ['members', 'categories', 'events', 'comments', 'memos', 'activity', 'diary'];
const keyOf = (t: Synced, r: Row & { userId?: string }) => (t === 'members' ? (r as unknown as Member).userId : r.id);

const emptyCache = (userId: string): Cache => ({ v: 1, userId, rev: 0, members: {}, categories: {}, events: {}, comments: {}, memos: {}, activity: {}, diary: {} });

let session: Session | null = null;
let cache: Cache | null = null;
/** 서버 me 의 답. couple·ended 는 새 서버(여러 커플)에만 있다. */
interface MeInfo {
  member: Member | null;
  taken?: Role[];
  vapidPublicKey: string | null;
  couple?: { inviteCode: string | null; inviteExpiresAt: string | null; full?: boolean } | null;
  ended?: CoupleEnded | null;
}
let meInfo: MeInfo | null = null;
/** 마지막으로 받은 초대 코드 (me·createCouple·newInviteCode) */
let invite: { inviteCode: string | null; inviteExpiresAt: string | null } = { inviteCode: null, inviteExpiresAt: null };
let loginChecked = false;
const tableListeners = new Set<(t: Table) => void>();
const authListeners = new Set<() => void>();
const errorListeners = new Set<(msg: string) => void>();

function readSession(): Session | null {
  try {
    const s = JSON.parse(local.get(SESSION_KEY) || 'null');
    return typeof s?.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(s.token) && s.user?.id ? s : null;
  } catch {
    return null;
  }
}

async function readCache(userId: string): Promise<Cache | null> {
  const c = await disk.get<Cache>(CACHE_KEY);
  return c?.v === 1 && c.userId === userId && c.diary ? c : null;
}
function forgetCache() {
  window.clearTimeout(saveTimer);
  cache = null;
  talkBox.clear();
  void disk.del(CACHE_KEY);
}

let saveTimer: number | undefined;
function saveCache() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => cache && void disk.set(CACHE_KEY, cache), 200);
}

const emit = (t: Table) => tableListeners.forEach((fn) => fn(t));

/** 여러 커플 서버인지: me 에 couple·ended 가 있거나, 전에 그런 답을 받은 적이 있다 */
const isMulti = () => meInfo?.couple !== undefined || meInfo?.ended !== undefined || local.get(MULTI_KEY) === '1';

/** 캘린더에서 빠졌으면(짝 해제) 옛 사본을 지운다. 다른 커플에 들어가도 섞이지 않게. */
function noteMe(info: MeInfo) {
  meInfo = info;
  if (info.vapidPublicKey) local.set(VAPID_KEY, info.vapidPublicKey);
  if (info.couple !== undefined) invite = { inviteCode: info.couple?.inviteCode ?? null, inviteExpiresAt: info.couple?.inviteExpiresAt ?? null };
  // 여러 커플 서버(me 에 couple·ended 가 있다): 초대·짝 해제 메뉴를 보인다. 사본으로 먼저 열 때도 알게 적어 둔다.
  if (info.couple !== undefined || info.ended !== undefined) local.set(MULTI_KEY, '1');
  if (!info.member) {
    forgetCache();
    box.clear();
  }
}

function dropSession() {
  const had = !!session;
  session = null;
  tickets.clear();
  forgetCache();
  forgetPhotos();
  box.forget(); // 못 보낸 저장은 이 기기에 남겨 두고, 같은 사람이 다시 로그인하면 이어서 보낸다
  meInfo = null;
  invite = { inviteCode: null, inviteExpiresAt: null };
  local.del(SESSION_KEY);
  if (had) authListeners.forEach((fn) => fn());
}

/** 답을 기다리는 시간. 넘으면 끊고 다시 하게 한다(예전에는 끊긴 연결을 끝없이 기다려 동기화가 멈췄다) */
const WAIT_MS = 25_000;
const LONG_MS = 200_000;
/** AI 답·내려받기·사진까지 옮기는 것처럼 오래 걸리는 함수 */
const LONG = new Set(['uploadPhoto', 'exportData', 'joinCouple', 'leaveCouple', 'restoreCouple', 'deleteAccount']);

/** 서버에 한 번 다녀온다 */
async function post<T>(body: Record<string, unknown>, wait = WAIT_MS): Promise<T> {
  let res: Response;
  let json: { ok?: boolean; data?: T; error?: string } | null = null;
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), wait);
  try {
    res = await fetch(config.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 사전 요청(preflight) 없이 닿게
      body: JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      signal: stop.signal,
    });
    json = await res.json().catch((e) => {
      if (stop.signal.aborted) throw e;
      return null; // 오류 화면처럼 JSON 이 아닌 답
    });
  } catch {
    throw new ApiError(stop.signal.aborted ? 'timeout' : 'network');
  } finally {
    window.clearTimeout(timer);
  }
  if (!res.ok || !json || typeof json.ok !== 'boolean') throw new ApiError(res.status === 429 ? 'too_many_requests' : 'server_error');
  if (!json.ok) {
    const [code, detail = ''] = String(json.error || 'server_error').split(':');
    if (code === 'not_authenticated') dropSession();
    throw new ApiError(code, detail);
  }
  return json.data as T;
}

/** 사진 한 벌(또는 PDF 하나)을 원본 그대로 보낸다(서버 photo-upload.js). base64 로 부풀리지 않고 커플 저장소도 거치지 않는다. */
async function sendPhoto(b: Blob, type = 'image/jpeg'): Promise<string> {
  if (!session) throw new ApiError('not_authenticated');
  let res: Response;
  try {
    res = await fetch(config.apiUrl.replace(/\/?$/, '/photo'), {
      method: 'POST',
      headers: { 'Content-Type': type, Authorization: `Bearer ${session.token}` },
      body: b,
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('network');
  }
  const json = (await res.json().catch(() => null)) as { ok?: boolean; data?: { id: string }; error?: string } | null;
  if (json?.ok && json.data) return json.data.id;
  const [code, detail = ''] = String(json?.error || (res.status === 429 ? 'too_many_requests' : res.status === 404 ? 'bad_request' : 'server_error')).split(':');
  if (code === 'not_authenticated') dropSession();
  throw new ApiError(code, detail);
}
const uploadLane = lanes(UPLOAD_LANES);

/** 서울 올리기(서버 seoul.js)에 묻는다. 예전 서버면 bad_request 라 지금 길로 간다. */
async function seoul<T>(path: string, body?: unknown): Promise<T> {
  if (!session) throw new ApiError('not_authenticated');
  const res = await fetch(config.apiUrl.replace(/\/?$/, `/photo/seoul${path}`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    credentials: 'omit',
    cache: 'no-store',
    keepalive: true, // 올리고 바로 창을 닫아도 옮기라는 말은 간다
  });
  const json = (await res.json().catch(() => null)) as { ok?: boolean; data?: T } | null;
  if (!json?.ok || !json.data) throw new ApiError('server_error');
  return json.data;
}
const tickets = new Tickets(async (n) => (await seoul<{ tickets: Ticket[] }>(`?n=${n}`)).tickets);

/** 사진 한 벌: 가까운 서울로, 안 되면 지금 길로. moved 에 서울로 간 id 를 적는다. */
async function sendNear(b: Blob, moved: string[]): Promise<string> {
  const t = await tickets.take();
  if (t) {
    try {
      const res = await fetch(t.url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: b, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (res.ok) {
        moved.push(t.id);
        return t.id;
      }
    } catch {
      /* 아래 */
    }
    tickets.failed();
  }
  return withRetry(() => sendPhoto(b));
}

/** 이번 방문에 올리거나 연 PDF(다시 열 때 받지 않게) */
const pdfs = new Map<string, Blob>();
const fetchPdf = (id: string) => fetchFile(`/file/${id}`, 'application/pdf');
/** 사진 한 장·PDF 하나를 그대로 받는다(서버 photo-upload.js) */
async function fetchFile(path: string, type: string): Promise<Blob> {
  if (!session) throw new ApiError('not_authenticated');
  let res: Response;
  try {
    res = await fetch(config.apiUrl.replace(/\/?$/, path), { headers: { Authorization: `Bearer ${session.token}` }, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout?.(90_000) });
    if (res.ok && res.headers.get('Content-Type')?.startsWith(type)) return await res.blob();
  } catch {
    throw new ApiError('network');
  }
  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  const [code, detail = ''] = String(json?.error || 'server_error').split(':');
  if (code === 'not_authenticated') dropSession();
  throw new ApiError(code, detail);
}

/** 동영상 올리기의 한 걸음(서버 video-upload.js). 올라간 만큼 알 수 있게 XMLHttpRequest 를 쓴다 */
function videoStep<T>(path: string, body: Blob | string | null, onSent?: (bytes: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!session) return reject(new ApiError('not_authenticated'));
    const x = new XMLHttpRequest();
    x.open('POST', config.apiUrl.replace(/\/?$/, `/video${path}`));
    x.setRequestHeader('Authorization', `Bearer ${session.token}`);
    if (onSent) x.upload.onprogress = (e) => onSent(e.loaded);
    x.onerror = x.onabort = () => reject(new ApiError('network'));
    x.onload = () => {
      let json: { ok?: boolean; data?: T; error?: string } | null = null;
      try {
        json = JSON.parse(x.responseText);
      } catch {
        /* 아래 */
      }
      if (json?.ok) return resolve(json.data as T);
      const [code, detail = ''] = String(json?.error || (x.status === 429 ? 'too_many_requests' : 'server_error')).split(':');
      if (code === 'not_authenticated') dropSession();
      reject(new ApiError(code, detail));
    };
    x.send(body);
  });
}

/** 새 서버 함수가 아직 없을 때(예전 서버): 남은 자리에 들어간다 */
async function legacyJoin(name: string) {
  const taken = meInfo?.taken ?? [];
  const role = ['husband', 'wife'].find((r) => !taken.includes(r));
  if (!role) throw new ApiError('couple_full');
  const m = await rpc<Member>('join', { role, name });
  noteMe({ ...(meInfo ?? { vapidPublicKey: null }), member: m });
}

const rpc = <T>(fn: string, p: Record<string, unknown> = {}, wait = LONG.has(fn) ? LONG_MS : WAIT_MS) => {
  if (!session) throw new ApiError('not_authenticated');
  return post<T>({ fn, p, token: session.token }, wait);
};

// ---- 카카오 로그인 ----
const b64u = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** 카카오가 돌려보낼 주소 = 지금 주소에서 ?, #, index.html 을 뗀 것. 카카오와 서버의 SITE_URL 에 이 주소를 적는다. */
export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');

async function finishLoginIfRedirected(): Promise<void> {
  const url = new URL(location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const err = url.searchParams.get('error');
  if (!code && !err) return;
  for (const k of ['code', 'state', 'error', 'error_description']) url.searchParams.delete(k);
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  if (err) throw new ApiError(err === 'access_denied' ? 'login_cancelled' : 'login_failed');
  const saved = local.get(STATE_KEY);
  local.del(STATE_KEY);
  if (!saved || saved !== state) {
    if (session) return; // 로그인한 뒤 '뒤로'로 카카오 화면을 다시 지나온 경우
    throw new ApiError('login_failed', 'state');
  }
  const data = await post<{ token: string; user: { id: string; name: string } }>({ fn: 'login', p: { code, redirect_uri: redirectUri() } });
  session = { token: data.token, user: data.user };
  local.set(SESSION_KEY, JSON.stringify(session));
}

// ---- 동기화 ----
let pulling: Promise<void> | null = null;

function merge(res: { rev: number; changes: Record<Synced, Row[]>; deleted: Record<Synced, string[]> }, full: boolean) {
  if (!cache) return;
  const touched = new Set<Synced>();
  for (const t of SYNCED) {
    if (full) {
      // 처음부터 다시 받았다: 서버에 없는 줄은 버린다(보내는 중인 내 고침만 남긴다)
      const old = cache[t] as Record<string, Row>;
      const kept: Record<string, Row> = {};
      for (const [k, v] of Object.entries(old)) if (box.has(`${t}:${k}`)) kept[k] = v;
      (cache as unknown as Record<string, Record<string, Row>>)[t] = kept;
      touched.add(t);
    }
    const bucket = cache[t] as Record<string, Row>;
    for (const r of res.changes[t] ?? []) {
      const k = keyOf(t, r);
      if (box.has(`${t}:${k}`)) continue; // 아직 보내는 중인 내 고침이 이긴다
      bucket[k] = r;
      touched.add(t);
    }
    for (const id of res.deleted[t] ?? []) {
      if (box.has(`${t}:${id}`)) continue;
      if (bucket[id]) {
        delete bucket[id];
        touched.add(t);
      }
    }
  }
  cache.rev = Math.max(cache.rev, res.rev);
  saveCache();
  touched.forEach((t) => emit(t));
  // 짝이 들어오거나 나갔을 수 있다: 지금 둘 다 있는지(me.couple.full)를 다시 묻는다
  if (!full && touched.has('members') && isMulti()) void checkMeLater();
}

function pull(): Promise<void> {
  if (!pulling) {
    pulling = (async () => {
      try {
        if (!cache) return;
        const since = cache.rev;
        merge(await rpc('sync', { since }), since === 0);
      } catch (e) {
        // 짝 해제로 캘린더에서 빠졌으면 처음 화면으로
        if (e instanceof ApiError && e.code === 'not_member') void checkMeLater();
        throw e;
      } finally {
        pulling = null;
      }
    })();
  }
  return pulling;
}

async function ensureCache(): Promise<Cache> {
  if (!session) throw new ApiError('not_authenticated');
  if (cache && cache.userId === session.user.id) return cache;
  cache = await readCache(session.user.id);
  if (cache) {
    void pull().catch(() => {});
    return cache;
  }
  cache = emptyCache(session.user.id);
  await pull();
  return cache;
}

let pullSoonTimer: number | undefined;
const pullSoon = (ms = 400) => {
  window.clearTimeout(pullSoonTimer);
  pullSoonTimer = window.setTimeout(() => void pull().catch(() => {}), ms);
};

// ---- 뒤에서 보내기 ----
/** 서버 답(다듬어진 줄)을 사본에 넣을 표. 창을 닫았다 열어 이어서 보낼 때도 같게 하려고 함수 이름으로 정한다 */
const ANSWER: Record<string, Synced> = {
  saveCategory: 'categories',
  saveEvent: 'events',
  addComment: 'comments',
  toggleReaction: 'comments',
  saveMemo: 'memos',
  saveDiary: 'diary',
  likeDiary: 'diary',
  commentDiary: 'diary',
  deleteDiaryComment: 'diary',
};
const box = new Outbox({
  store: localJobs(() => (typeof localStorage === 'undefined' ? null : localStorage)),
  run: (j) => rpc(j.fn, j.p),
  codeOf: (e) => (e instanceof ApiError ? e.code : 'server_error'),
  done(j, data, last) {
    // 그사이 같은 것을 또 바꿨으면(준비물을 연달아 넣기) 늦게 온 옛 답으로 되돌리지 않는다(앱 Repo.send 와 같음)
    const t = ANSWER[j.fn];
    if (t && last && data) put(t, data as Row);
    pullSoon();
  },
  failed(_j, code) {
    if (!session) return;
    say(`${errorText(code)} 방금 바꾼 내용은 저장되지 않았어요.`);
    if (cache) cache.rev = 0; // 다음 동기화에서 전부 다시 받아 서버 내용으로 맞춘다
    pullSoon();
  },
  waiting(on) {
    say(on ? '인터넷이 끊겼어요. 바꾼 내용은 연결되면 저절로 저장돼요.' : '밀려 있던 내용을 모두 저장했어요.');
    if (!on) pullSoon();
  },
  lock: (fn) => (typeof navigator !== 'undefined' && navigator.locks ? (navigator.locks.request('couple.outbox', fn) as ReturnType<typeof fn>) : fn()),
});
const say = (msg: string) => errorListeners.forEach((cb) => cb(msg));

/** 사본은 이미 고쳤다. 서버에 차례대로 보낸다 */
function send(keys: string[], fn: string, p: Record<string, unknown>) {
  if (!session) return;
  const j: Job = { id: jobId(), userId: session.user.id, fn, p, keys };
  box.add(j);
}

/** 새 칸을 늘 적어 보낸다: 서버는 보내지 않은 칸을 '이 칸을 모르는 옛 앱'으로 보고 원래 값을 남긴다 */
const wire = (e: CalEvent) => ({ ...e, starred: e.starred === true, place: e.place ?? '', remind: e.remind ?? null, repeatEvery: e.repeatEvery ?? 1, repeatUntil: e.repeatUntil ?? null, skipDates: e.skipDates ?? [] });

const nowIso = () => new Date().toISOString();
/** 사진 한 장. 서버에 새 길이 없으면 예전 길(base64)로 */
const loadPhoto = photoLoader((id) =>
  withRetry(() =>
    fetchFile(`/photo/${id}`, 'image/').catch(async (e: ApiError) => {
      if (e.code !== 'bad_request') throw e;
      const got = await rpc<Record<string, string>>('photos', { ids: [id] });
      if (!got[id]) throw new ApiError('not_found');
      return base64ToBlob(got[id]);
    }),
  ),
);
const me = () => session?.user.id ?? null;
const values = <T>(o: Record<string, T> | undefined) => Object.values(o ?? {});

function put<T extends Row>(t: Synced, row: T) {
  if (!cache) return;
  (cache[t] as Record<string, Row>)[keyOf(t, row)] = row;
  saveCache();
  emit(t);
}
function remove(t: Synced, id: string) {
  if (!cache) return;
  delete (cache[t] as Record<string, Row>)[id];
  saveCache();
  emit(t);
}

/** 사본으로 먼저 연 뒤 서버에 로그인·멤버 상태를 확인한다. 로그인이 끝났으면 rpc 가 알아서 로그인 화면으로 보낸다. */
async function checkMeLater() {
  try {
    const info = await rpc<MeInfo>('me');
    const wasMember = !!meInfo?.member;
    const wasFull = meInfo?.couple?.full;
    noteMe(info);
    if (wasMember && !info.member) authListeners.forEach((fn) => fn());
    else if (wasFull !== info.couple?.full) emit('members'); // 짝 줄을 보여 주는 화면이 다시 그리게
  } catch {
    /* 인터넷이 없으면 사본으로 계속 본다 */
  }
}

/** 로그아웃하면 이 브라우저로는 알림이 오지 않게 한다. 다시 로그인하면 App 이 다시 켠다 */
async function dropPush() {
  try {
    if (!session || isNativeApp() || !('serviceWorker' in navigator)) return;
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription();
    if (!sub) return;
    await rpc('removePush', { endpoint: sub.endpoint }, 8_000).catch(() => {});
    await sub.unsubscribe();
  } catch {
    /* 서버에 닿지 않아도 로그아웃은 한다 */
  }
}

// ---- 폴링 ----
let pollTimer: number | undefined;
function startPolling() {
  window.clearInterval(pollTimer);
  pollTimer = window.setInterval(() => {
    if (!document.hidden && session) void pull().catch(() => {});
  }, POLL_MS);
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !session || !cache) return;
    box.kick();
    void pull().catch(() => {});
  });
  window.addEventListener('online', () => {
    if (!session) return;
    box.kick();
    if (cache) void pull().catch(() => {});
  });
  // 새 말이 오면 서비스 워커(sw.js)가 그 일정 방을 보고 있는지 묻는다. 보고 있으면 알림 대신 바로 받아 온다
  navigator.serviceWorker?.addEventListener('message', (e: MessageEvent) => {
    if (e.data?.type !== 'watching') return;
    const room = /^#\/event\/([^/?]+)/.exec(window.location.hash)?.[1];
    const seen = !!room && !!session && !!cache && e.data.tag === `comments-${room}`;
    e.ports[0]?.postMessage(seen);
    if (!seen) return;
    // 이미 받아 오던 중이면 그 답에는 새 말이 없을 수 있으니 끝난 뒤 한 번 더
    void Promise.resolve(pulling)
      .catch(() => {})
      .then(() => pull())
      .catch(() => {});
  });
}

export const sheetRepo: Repo & { vapidPublicKey(): string | null; onError(cb: (msg: string) => void): () => void } = {
  mode: 'sheet',

  vapidPublicKey: () => meInfo?.vapidPublicKey ?? null,
  onError(cb) {
    errorListeners.add(cb);
    return () => errorListeners.delete(cb);
  },

  async currentUser(): Promise<AuthUser | null> {
    session = session ?? readSession();
    if (!loginChecked) {
      loginChecked = true;
      await finishLoginIfRedirected();
    }
    if (!session) return null;
    // 이 기기에 사본이 있으면 서버(1~3초)를 기다리지 않고 바로 연다. 확인은 뒤에서 한다.
    const saved = await readCache(session.user.id);
    if (!session) return null;
    box.resume(session.user.id);
    const savedMember = saved?.members[session.user.id];
    if (saved && savedMember && !meInfo) {
      meInfo = { member: savedMember, taken: values(saved.members).map((m) => m.role), vapidPublicKey: local.get(VAPID_KEY) };
      void checkMeLater();
      return { id: session.user.id, email: null, name: session.user.name || null };
    }
    try {
      noteMe(await rpc<MeInfo>('me'));
    } catch (e) {
      // 인터넷이 없어도 마지막으로 본 사본으로 연다
      const c = e instanceof ApiError && (e.code === 'network' || e.code === 'timeout') && session ? await readCache(session.user.id) : null;
      if (!c || !session) throw e;
      meInfo = { member: c.members[session.user.id] ?? null, taken: values(c.members).map((m) => m.role), vapidPublicKey: null };
    }
    return session ? { id: session.user.id, email: null, name: session.user.name || null } : null;
  },

  async signInWithKakao() {
    if (isNativeApp()) {
      // 안드로이드 앱: 카카오톡으로 로그인하고, 받은 토큰을 서버가 확인해 세션을 준다
      let accessToken: string;
      try {
        accessToken = await kakaoLogin();
      } catch (e) {
        const m = (e as Error).message;
        if (m === 'cancelled') throw new ApiError('login_cancelled');
        throw new ApiError('kakao_app', m);
      }
      let data: { token: string; user: { id: string; name: string } };
      try {
        data = await post<{ token: string; user: { id: string; name: string } }>({ fn: 'loginKakaoToken', p: { accessToken } });
      } catch (e) {
        if (e instanceof ApiError && e.code === 'login_failed') throw new ApiError('app_login_server');
        throw e;
      }
      session = { token: data.token, user: data.user };
      local.set(SESSION_KEY, JSON.stringify(session));
      authListeners.forEach((fn) => fn());
      return;
    }
    const state = b64u(crypto.getRandomValues(new Uint8Array(24)));
    local.set(STATE_KEY, state);
    const u = new URL(config.kakaoAuthUrl || 'https://kauth.kakao.com/oauth/authorize', location.href);
    u.searchParams.set('client_id', config.kakaoRestKey);
    u.searchParams.set('redirect_uri', redirectUri());
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('state', state);
    location.replace(u.toString());
  },

  async signOut() {
    await dropPush();
    box.clear(); // 못 보낸 것이 있으면 설정 화면이 먼저 물어봤다
    try {
      if (session) await rpc('logout');
    } catch {
      /* 서버에 닿지 않아도 이 기기에서는 로그아웃 */
    }
    if (isNativeApp()) await kakaoLogout();
    dropSession();
  },

  onAuthChange(cb) {
    authListeners.add(cb);
    return () => authListeners.delete(cb);
  },

  async listMembers() {
    if (!meInfo?.member) return [];
    return values((await ensureCache()).members);
  },
  async refresh() {
    if (!session || !cache) return;
    await pull().catch(() => {});
    if (isMulti()) await checkMeLater();
  },
  coupleInfo(): CoupleInfo {
    const multi = isMulti();
    return {
      ...invite,
      ended: meInfo?.ended ?? null,
      full: meInfo?.couple?.full ?? null,
      multi,
      closed: !multi && !meInfo?.member && (meInfo?.taken?.length ?? 0) >= 2,
    };
  },
  async createCouple(name) {
    tickets.clear(); // 주소는 캘린더마다 다르다
    try {
      const d = await rpc<{ member: Member; couple: MeInfo['couple'] }>('createCouple', { name });
      noteMe({ ...(meInfo ?? { vapidPublicKey: null }), member: d.member, couple: d.couple ?? null, ended: null });
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'unknown_function') throw e;
      await legacyJoin(name);
    }
  },
  unsent: () => box.size,
  async joinCouple(code, name, solo) {
    tickets.clear(); // 주소는 캘린더마다 다르다
    await box.idle(); // 쓰던 캘린더에 못 보낸 것이 있으면 먼저
    try {
      const d = await rpc<{ member: Member; couple: MeInfo['couple'] }>('joinCouple', { code: normalizeInvite(code), name, ...(solo ? { solo } : {}) });
      // 혼자 쓰던 캘린더의 사본이 섞이지 않게 처음부터 다시 받는다
      box.clear();
      forgetCache();
      noteMe({ ...(meInfo ?? { vapidPublicKey: null }), member: d.member, couple: d.couple ?? null, ended: null });
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'unknown_function') throw e;
      await legacyJoin(name);
    }
  },
  async newInviteCode() {
    const d = await rpc<{ inviteCode: string; inviteExpiresAt: string | null }>('newInviteCode');
    invite = { inviteCode: d.inviteCode, inviteExpiresAt: d.inviteExpiresAt ?? null };
    return this.coupleInfo();
  },
  async leaveCouple() {
    await rpc('leaveCouple');
    noteMe(await rpc<MeInfo>('me'));
    authListeners.forEach((fn) => fn());
  },
  async restoreCouple() {
    tickets.clear(); // 주소는 캘린더마다 다르다
    // 먼저 부른 사람은 옛 캘린더로 돌아가 초대 코드를 받고(joined=false), 짝이 먼저 되돌렸으면 바로 다시 함께(joined=true)
    const d = await rpc<{ member: Member; couple: MeInfo['couple']; joined: boolean }>('restoreCouple');
    forgetCache();
    noteMe({ ...(meInfo ?? { vapidPublicKey: null }), member: d.member, couple: d.couple ?? null, ended: null });
    return d.joined;
  },
  async exportData() {
    return rpc('exportData');
  },
  async deleteAccount() {
    await rpc('deleteAccount');
    if (isNativeApp()) await kakaoLogout();
    dropSession();
  },
  async saveName(name: string) {
    const d = await rpc<{ member: Member; couple: MeInfo['couple'] }>('saveName', { name });
    noteMe({ ...(meInfo ?? { vapidPublicKey: null }), member: d.member, couple: d.couple ?? meInfo?.couple ?? null });
    await pull().catch(() => {});
  },
  async savePrefs(prefs: MemberPrefs) {
    const id = me();
    const m = id && cache?.members[id];
    if (m) put('members', { ...m, prefs } as unknown as Row);
    send(id ? [`members:${id}`] : [], 'savePrefs', { prefs });
  },

  async editMembers(fn, p, changed) {
    for (const m of changed) put('members', m as unknown as Row);
    send(changed.map((m) => `members:${m.userId}`), fn, p);
  },

  async listCategories() {
    return values((await ensureCache()).categories).sort((a, b) => a.sort - b.sort);
  },
  async saveCategory(c: Category) {
    put('categories', c);
    send([`categories:${c.id}`], 'saveCategory', { category: c });
    return c;
  },
  async deleteCategory(id, moveTo) {
    if (!moveTo) throw new ApiError('bad_input');
    const moved = values(cache?.events).filter((e) => e.categoryId === id);
    for (const e of moved) put('events', { ...e, categoryId: moveTo });
    remove('categories', id);
    send([`categories:${id}`, ...moved.map((e) => `events:${e.id}`)], 'deleteCategory', { id, moveTo });
  },

  async listEvents() {
    return values((await ensureCache()).events);
  },
  async saveEvent(e: CalEvent, base?: CalEvent | null) {
    const prev = cache?.events[e.id];
    // base = 고치기 시작한 때의 모습. 그사이 상대가 바꾼 칸은 남고 내가 바꾼 칸만 바뀐다(eventMerge.ts, 서버도 같게)
    const from = base === undefined ? (prev ?? null) : base;
    const mine = prev && from ? mergeEvent(wire(prev) as CalEvent, wire(from), wire(e) as CalEvent) : e;
    const local: CalEvent = { ...mine, createdBy: prev?.createdBy ?? me(), createdAt: prev?.createdAt ?? nowIso(), updatedBy: me(), updatedAt: nowIso() };
    put('events', local);
    send([`events:${e.id}`], 'saveEvent', { event: wire(e), base: from && wire(from) });
    return local;
  },
  async deleteEvent(id) {
    const comments = values(cache?.comments).filter((c) => c.eventId === id);
    comments.forEach((c) => remove('comments', c.id));
    remove('events', id);
    send([`events:${id}`, ...comments.map((c) => `comments:${c.id}`)], 'deleteEvent', { id });
  },
  async listComments(eventId) {
    return values((await ensureCache()).comments)
      .filter((c) => c.eventId === eventId)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  },
  async addComment(eventId, body, photos = [], file, video) {
    const extra = { ...(photos.length ? { photos } : {}), ...(file ? { file } : {}), ...(video ? { video } : {}) };
    const c: Comment = { id: newId(), eventId, authorId: me(), authorName: null, body: file ? pdfBody(file) : body, createdAt: nowIso(), reactions: [], ...extra };
    put('comments', c);
    send([`comments:${c.id}`], 'addComment', { id: c.id, eventId, body, ...extra });
    return c;
  },
  async deleteComment(id) {
    remove('comments', id);
    send([`comments:${id}`], 'deleteComment', { id });
  },
  async toggleReaction(commentId, emoji) {
    const c = cache?.comments[commentId];
    const uid = me();
    // 켤지 끌지를 같이 보내 다시 보내도 뒤집히지 않게 한다
    const on = !c?.reactions.some((r) => r.userId === uid && r.emoji === emoji);
    if (c && uid) {
      const has = c.reactions.some((r) => r.userId === uid && r.emoji === emoji);
      put('comments', { ...c, reactions: has ? c.reactions.filter((r) => !(r.userId === uid && r.emoji === emoji)) : [...c.reactions, { userId: uid, emoji }] });
      emit('reactions');
    }
    send([`comments:${commentId}`], 'toggleReaction', { commentId, emoji, on });
  },
  async searchComments(q) {
    const s = q.toLowerCase();
    return values((await ensureCache()).comments)
      .filter((c) => c.body.toLowerCase().includes(s))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 50);
  },

  async listMemos() {
    return values((await ensureCache()).memos).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  },
  async saveMemo(m: Memo, base?: Memo | null) {
    const prev = cache?.memos[m.id];
    const local: Memo = { ...m, createdBy: prev?.createdBy ?? me(), createdAt: prev?.createdAt ?? nowIso(), updatedAt: nowIso() };
    put('memos', local);
    send([`memos:${m.id}`], 'saveMemo', { memo: local, base: (base === undefined ? prev : base) ?? null });
    return local;
  },
  async deleteMemo(id) {
    remove('memos', id);
    send([`memos:${id}`], 'deleteMemo', { id });
  },

  async listDiary() {
    return values((await ensureCache()).diary).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
  },
  async listTrash() {
    // 방금 지운 것이 서버에 먼저 닿게 기다린다
    await box.idle();
    return (await rpc<{ items: TrashItem[] }>('listTrash')).items;
  },
  async restoreTrash(id) {
    await rpc('restoreTrash', { id });
    await pull().catch(() => {});
  },
  async purgeTrash(id) {
    await rpc('purgeTrash', { id });
  },
  async ai(fn, p) {
    const out = await rpc(fn, p, LONG_MS);
    // 준비물에 넣기는 일정·대화를 바꾸므로 바로 받아 온다
    if (fn === 'addPrepItems') await pull().catch(() => {});
    return out as never;
  },
  async uploadPhoto(full, thumb, date) {
    return uploadLane(async () => {
      let ids: { f: string; t: string };
      try {
        // 큰 것·작은 것을 나란히, 끊기면 그 한 벌만 다시
        const moved: string[] = [];
        const [f, t] = await Promise.all([sendNear(full, moved), sendNear(thumb, moved)]);
        ids = { f, t };
        // 저장소로 옮기는 것은 기다리지 않는다. 못 전해도 서버가 매일, 또 누가 볼 때 옮긴다
        if (moved.length) void seoul('/done', { ids: moved }).catch(() => {});
      } catch (e) {
        // 서버에 새 길이 아직 없으면(bad_request, 브라우저 사전 요청에 막히면 network) 예전 길로 한 번
        if (!['bad_request', 'network'].includes((e as ApiError).code)) throw e;
        const [f64, t64] = await Promise.all([blobToBase64(full), blobToBase64(thumb)]);
        ids = await rpc<{ f: string; t: string }>('uploadPhoto', { full: f64, thumb: t64, date });
      }
      rememberPhoto(ids.f, full);
      rememberPhoto(ids.t, thumb);
      return ids;
    });
  },
  warmUploads() {
    if (session) tickets.warm();
  },
  async dropPhotos(ids) {
    if (ids.length) await rpc('dropPhotos', { ids }).catch(() => {});
  },
  async uploadPdf(file) {
    const id = await uploadLane(() => withRetry(() => sendPhoto(file, 'application/pdf')));
    pdfs.set(id, file);
    return { id, name: pdfName(file.name), size: file.size };
  },
  async pdfBlob(id) {
    const b = pdfs.get(id) ?? (await withRetry(() => fetchPdf(id)));
    pdfs.set(id, b);
    return b;
  },
  async uploadVideo(file, onProgress) {
    if (!videoType(new Uint8Array(await file.slice(0, 16).arrayBuffer()))) throw new Error('동영상 파일만 올릴 수 있어요.');
    const { id, upload } = await withRetry(() => videoStep<{ id: string; upload: string }>(`?size=${file.size}`, null));
    const at = (step: string, q = '') => `/${id}/${step}?upload=${encodeURIComponent(upload)}${q}`;
    const sent: number[] = [];
    const lane = lanes(UPLOAD_LANES);
    let stopped = false;
    try {
      // 조각을 나란히 보내고, 끊긴 조각만 다시 보낸다
      const etags = await Promise.all(
        Array.from({ length: videoParts(file.size) }, (_, i) =>
          lane(() =>
            withRetry(async () => {
              if (stopped) throw new Error('stopped');
              const part = file.slice(...videoPart(file.size, i + 1));
              const { etag } = await videoStep<{ etag: string }>(at('part', `&n=${i + 1}`), part, (n) => {
                sent[i] = Math.min(n, part.size);
                onProgress(sent.reduce((a, b) => a + (b ?? 0), 0) / file.size);
              });
              return etag;
            }),
          ),
        ),
      );
      return await withRetry(() => videoStep<Omit<VideoFile, 'ms'>>(at('done'), JSON.stringify({ etags })));
    } catch (e) {
      stopped = true;
      void videoStep(at('drop'), null).catch(() => {});
      throw e;
    }
  },
  async videoUrl(id, save) {
    const { t } = await rpc<{ t: string }>('videoTicket', { id });
    return `${config.apiUrl.replace(/\/?$/, `/video/${id}`)}?t=${t}${save ? `&save=${encodeURIComponent(save)}` : ''}`;
  },
  photoUrl: (id) => loadPhoto(id),
  async saveDiary(d: DiaryPost) {
    const prev = cache?.diary[d.id];
    const local: DiaryPost = { ...d, likes: prev?.likes ?? [], comments: prev?.comments ?? [], createdBy: prev?.createdBy ?? me(), createdAt: prev?.createdAt ?? nowIso(), updatedAt: nowIso() };
    put('diary', local);
    send([`diary:${d.id}`], 'saveDiary', { post: local });
    return local;
  },
  async deleteDiary(id) {
    remove('diary', id);
    send([`diary:${id}`], 'deleteDiary', { id });
  },
  async likeDiary(id) {
    const d = cache?.diary[id];
    const uid = me();
    const on = !d?.likes.includes(uid ?? '');
    if (d && uid) put('diary', { ...d, likes: d.likes.includes(uid) ? d.likes.filter((x) => x !== uid) : [...d.likes, uid] });
    send([`diary:${id}`], 'likeDiary', { id, on });
  },
  async commentDiary(id, body) {
    const d = cache?.diary[id];
    const commentId = newId();
    if (d) put('diary', { ...d, comments: [...d.comments, { id: commentId, authorId: me(), body, createdAt: nowIso() }] });
    send([`diary:${id}`], 'commentDiary', { id, commentId, body });
  },
  async deleteDiaryComment(id, commentId) {
    const d = cache?.diary[id];
    if (d) put('diary', { ...d, comments: d.comments.filter((c) => c.id !== commentId) });
    send([`diary:${id}`], 'deleteDiaryComment', { id, commentId });
  },

  async listActivity() {
    return values((await ensureCache()).activity)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 200);
  },

  async savePushSubscription(sub) {
    await rpc('savePush', { subscription: sub });
  },

  subscribe(cb) {
    tableListeners.add(cb);
    startPolling();
    return () => {
      tableListeners.delete(cb);
      if (tableListeners.size === 0) window.clearInterval(pollTimer);
    };
  },
};
