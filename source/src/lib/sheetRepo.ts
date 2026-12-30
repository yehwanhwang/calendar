// 구글 시트 + Apps Script 서버와 이야기하는 쪽.
//
// 서버는 한 번 다녀오는 데 1~3초가 걸린다. 그래서 기다리게 하지 않는다.
//   읽기  모든 데이터를 이 기기에 사본으로 두고 바로 그린다. 뒤에서 '바뀐 것만' 받아 와 맞춘다(동기화).
//         앱을 보고 있는 동안 20초마다, 앱으로 돌아올 때마다 동기화한다.
//   쓰기  사본과 화면을 먼저 바꾸고, 서버에는 뒤에서 차례대로 보낸다. 실패하면 서버 내용으로 되돌리고 알린다.
// 로그인은 카카오: 카카오 화면에 갔다가 돌아온 code 를 서버가 로그인 토큰으로 바꿔 준다.
// 로그인 토큰은 이 기기에만 둔다(서버에는 해시만 있다).
import { AI_ERRORS } from './ai';
import type { Activity, CalEvent, Category, Comment, CoupleEnded, CoupleInfo, DiaryPost, Member, MemberPrefs, Memo, Role, TrashItem } from './types';
import { blobToBase64, photoLoader, rememberPhoto } from './photos';
import { isNativeApp, kakaoLogin, kakaoLogout } from './native';
import type { AuthUser, Repo, Table } from './repo';
import { config } from './config';
import { newId } from './dates';
import { pdfBody, pdfName } from './pdfFile';
import { videoPart, videoParts, videoType, type VideoFile } from './videoFile';
import { lanes, UPLOAD_LANES, withRetry } from './uploads';
import { Tickets, type Ticket } from './tickets';
import { normalizeInvite } from './brand';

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

function readCache(userId: string): Cache | null {
  try {
    const c = JSON.parse(local.get(CACHE_KEY) || 'null');
    if (!(c?.v === 1 && c.userId === userId)) return null;
    if (!c.diary) {
      // 사진 일기 전에 만든 사본: 처음부터 다시 받아 일기도 채운다
      c.diary = {};
      c.rev = 0;
    }
    return c;
  } catch {
    return null;
  }
}

let saveTimer: number | undefined;
function saveCache() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => cache && local.set(CACHE_KEY, JSON.stringify(cache)), 200);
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
    cache = null;
    local.del(CACHE_KEY);
  }
}

function dropSession() {
  const had = !!session;
  session = null;
  tickets.clear();
  cache = null;
  meInfo = null;
  invite = { inviteCode: null, inviteExpiresAt: null };
  local.del(SESSION_KEY);
  local.del(CACHE_KEY);
  if (had) authListeners.forEach((fn) => fn());
}

/** 서버에 한 번 다녀온다 */
async function post<T>(body: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(config.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 사전 요청(preflight) 없이 닿게
      body: JSON.stringify(body),
      redirect: 'follow', // Apps Script 는 답을 다른 주소로 넘겨서 준다
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('network');
  }
  let json: { ok?: boolean; data?: T; error?: string } | null = null;
  try {
    json = await res.json();
  } catch {
    /* 할당량 초과 등으로 JSON 이 아닌 화면이 왔다 */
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
async function fetchPdf(id: string): Promise<Blob> {
  if (!session) throw new ApiError('not_authenticated');
  let res: Response;
  try {
    res = await fetch(config.apiUrl.replace(/\/?$/, `/file/${id}`), { headers: { Authorization: `Bearer ${session.token}` }, credentials: 'omit', cache: 'no-store' });
    if (res.ok && res.headers.get('Content-Type')?.startsWith('application/pdf')) return await res.blob();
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

const rpc = <T>(fn: string, p: Record<string, unknown> = {}) => {
  if (!session) throw new ApiError('not_authenticated');
  return post<T>({ fn, p, token: session.token });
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
      for (const [k, v] of Object.entries(old)) if (pending.has(`${t}:${k}`)) kept[k] = v;
      (cache as unknown as Record<string, Record<string, Row>>)[t] = kept;
      touched.add(t);
    }
    const bucket = cache[t] as Record<string, Row>;
    for (const r of res.changes[t] ?? []) {
      const k = keyOf(t, r);
      if (pending.has(`${t}:${k}`)) continue; // 아직 보내는 중인 내 고침이 이긴다
      bucket[k] = r;
      touched.add(t);
    }
    for (const id of res.deleted[t] ?? []) {
      if (pending.has(`${t}:${id}`)) continue;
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
  cache = readCache(session.user.id);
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
const pending = new Map<string, number>();
let outbox: Promise<unknown> = Promise.resolve();

/** 사본은 이미 고쳤다. 서버에 차례대로 보내고, 실패하면 서버 내용으로 되돌린다. */
function send(keys: string[], fn: string, p: Record<string, unknown>, after?: (data: unknown) => void): Promise<void> {
  keys.forEach((k) => pending.set(k, (pending.get(k) ?? 0) + 1));
  const job = outbox.then(async () => {
    try {
      const data = await rpc(fn, p);
      // 그사이 같은 것을 또 바꿨으면(준비물을 연달아 넣기) 늦게 온 옛 답으로 되돌리지 않는다(앱 Repo.send 와 같음)
      if (keys.every((k) => (pending.get(k) ?? 0) <= 1)) after?.(data);
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : errorText('server_error');
      errorListeners.forEach((cb) => cb(`${msg} 방금 바꾼 내용은 저장되지 않았어요.`));
      if (cache) cache.rev = 0; // 다음 동기화에서 전부 다시 받아 서버 내용으로 맞춘다
    } finally {
      keys.forEach((k) => {
        const n = (pending.get(k) ?? 1) - 1;
        if (n <= 0) pending.delete(k);
        else pending.set(k, n);
      });
      pullSoon();
    }
  });
  outbox = job;
  return job;
}

const nowIso = () => new Date().toISOString();
const loadPhoto = photoLoader((ids) => rpc<Record<string, string>>('photos', { ids }));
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
    if (!document.hidden && session && cache) void pull().catch(() => {});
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
    const saved = readCache(session.user.id);
    const savedMember = saved?.members[session.user.id];
    if (saved && savedMember && !meInfo) {
      meInfo = { member: savedMember, taken: values(saved.members).map((m) => m.role), vapidPublicKey: local.get(VAPID_KEY) };
      void checkMeLater();
      return { id: session.user.id, email: null, name: session.user.name || null };
    }
    try {
      noteMe(await rpc<MeInfo>('me'));
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'network' || !readCache(session.user.id)) throw e;
      // 인터넷이 없어도 마지막으로 본 사본으로 연다
      const c = readCache(session.user.id)!;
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
  async joinCouple(code, name) {
    tickets.clear(); // 주소는 캘린더마다 다르다
    try {
      const d = await rpc<{ member: Member; couple: MeInfo['couple'] }>('joinCouple', { code: normalizeInvite(code), name });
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
    cache = null;
    local.del(CACHE_KEY);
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
    void send(id ? [`members:${id}`] : [], 'savePrefs', { prefs });
  },

  async editMembers(fn, p, changed) {
    for (const m of changed) put('members', m as unknown as Row);
    void send(changed.map((m) => `members:${m.userId}`), fn, p);
  },

  async listCategories() {
    return values((await ensureCache()).categories).sort((a, b) => a.sort - b.sort);
  },
  async saveCategory(c: Category) {
    put('categories', c);
    void send([`categories:${c.id}`], 'saveCategory', { category: c }, (d) => put('categories', d as Category));
    return c;
  },
  async deleteCategory(id, moveTo) {
    if (!moveTo) throw new ApiError('bad_input');
    const moved = values(cache?.events).filter((e) => e.categoryId === id);
    for (const e of moved) put('events', { ...e, categoryId: moveTo });
    remove('categories', id);
    void send([`categories:${id}`, ...moved.map((e) => `events:${e.id}`)], 'deleteCategory', { id, moveTo });
  },

  async listEvents() {
    return values((await ensureCache()).events);
  },
  async saveEvent(e: CalEvent) {
    const prev = cache?.events[e.id];
    const local: CalEvent = { ...e, createdBy: prev?.createdBy ?? me(), createdAt: prev?.createdAt ?? nowIso(), updatedBy: me(), updatedAt: nowIso() };
    put('events', local);
    void send([`events:${e.id}`], 'saveEvent', { event: local }, (d) => put('events', d as CalEvent));
    return local;
  },
  async deleteEvent(id) {
    const comments = values(cache?.comments).filter((c) => c.eventId === id);
    comments.forEach((c) => remove('comments', c.id));
    remove('events', id);
    void send([`events:${id}`, ...comments.map((c) => `comments:${c.id}`)], 'deleteEvent', { id });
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
    void send([`comments:${c.id}`], 'addComment', { id: c.id, eventId, body, ...extra }, (d) => put('comments', d as Comment));
    return c;
  },
  async deleteComment(id) {
    remove('comments', id);
    void send([`comments:${id}`], 'deleteComment', { id });
  },
  async toggleReaction(commentId, emoji) {
    const c = cache?.comments[commentId];
    const uid = me();
    if (c && uid) {
      const has = c.reactions.some((r) => r.userId === uid && r.emoji === emoji);
      put('comments', { ...c, reactions: has ? c.reactions.filter((r) => !(r.userId === uid && r.emoji === emoji)) : [...c.reactions, { userId: uid, emoji }] });
      emit('reactions');
    }
    void send([`comments:${commentId}`], 'toggleReaction', { commentId, emoji }, (d) => put('comments', d as Comment));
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
  async saveMemo(m: Memo) {
    const prev = cache?.memos[m.id];
    const local: Memo = { ...m, createdBy: prev?.createdBy ?? me(), createdAt: prev?.createdAt ?? nowIso(), updatedAt: nowIso() };
    put('memos', local);
    void send([`memos:${m.id}`], 'saveMemo', { memo: local }, (d) => put('memos', d as Memo));
    return local;
  },
  async deleteMemo(id) {
    remove('memos', id);
    void send([`memos:${id}`], 'deleteMemo', { id });
  },

  async listDiary() {
    return values((await ensureCache()).diary).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
  },
  async listTrash() {
    // 방금 지운 것이 서버에 먼저 닿게 기다린다
    await outbox.catch(() => {});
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
    const out = await rpc(fn, p);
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
    void send([`diary:${d.id}`], 'saveDiary', { post: local }, (x) => put('diary', x as DiaryPost));
    return local;
  },
  async deleteDiary(id) {
    remove('diary', id);
    void send([`diary:${id}`], 'deleteDiary', { id });
  },
  async likeDiary(id) {
    const d = cache?.diary[id];
    const uid = me();
    if (d && uid) put('diary', { ...d, likes: d.likes.includes(uid) ? d.likes.filter((x) => x !== uid) : [...d.likes, uid] });
    void send([`diary:${id}`], 'likeDiary', { id }, (x) => put('diary', x as DiaryPost));
  },
  async commentDiary(id, body) {
    const d = cache?.diary[id];
    const commentId = newId();
    if (d) put('diary', { ...d, comments: [...d.comments, { id: commentId, authorId: me(), body, createdAt: nowIso() }] });
    void send([`diary:${id}`], 'commentDiary', { id, commentId, body }, (x) => put('diary', x as DiaryPost));
  },
  async deleteDiaryComment(id, commentId) {
    const d = cache?.diary[id];
    if (d) put('diary', { ...d, comments: d.comments.filter((c) => c.id !== commentId) });
    void send([`diary:${id}`], 'deleteDiaryComment', { id, commentId }, (x) => put('diary', x as DiaryPost));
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
