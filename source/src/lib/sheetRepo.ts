// 구글 시트 + Apps Script 서버와 이야기하는 쪽.
//
// 서버는 한 번 다녀오는 데 1~3초가 걸린다. 그래서 기다리게 하지 않는다.
//   읽기  모든 데이터를 이 기기에 사본으로 두고 바로 그린다. 뒤에서 '바뀐 것만' 받아 와 맞춘다(동기화).
//         앱을 보고 있는 동안 20초마다, 앱으로 돌아올 때마다 동기화한다.
//   쓰기  사본과 화면을 먼저 바꾸고, 서버에는 뒤에서 차례대로 보낸다. 실패하면 서버 내용으로 되돌리고 알린다.
// 로그인은 카카오: 카카오 화면에 갔다가 돌아온 code 를 서버가 로그인 토큰으로 바꿔 준다.
// 로그인 토큰은 이 기기에만 둔다(서버에는 해시만 있다).
import type { Activity, CalEvent, Category, Comment, DiaryPost, Member, MemberPrefs, Memo, Role } from './types';
import { blobToBase64, photoLoader, rememberPhoto } from './photos';
import { isNativeApp, kakaoLogin, kakaoLogout } from './native';
import type { AuthUser, ImportBundle, Repo, Table } from './repo';
import { config } from './config';
import { newId } from './dates';

const SESSION_KEY = 'couple.session';
const STATE_KEY = 'couple.login';
const CACHE_KEY = 'couple.cache.v1';
const VAPID_KEY = 'couple.vapid';
const POLL_MS = 20000;

export class ApiError extends Error {
  constructor(
    public code: string,
    public detail = '',
  ) {
    super(errorText(code) + (detail && code === 'kakao_app' ? ` (${detail})` : ''));
  }
}

const TEXT: Record<string, string> = {
  network: '인터넷 연결을 확인해 주세요.',
  not_authenticated: '로그인이 끝났어요. 다시 로그인해 주세요.',
  not_member: '이 캘린더에 들어와 있지 않아요.',
  login_failed: '카카오 로그인을 마치지 못했어요. 다시 해 주세요.',
  login_cancelled: '카카오 로그인을 취소했어요.',
  kakao_app: '카카오톡 로그인이 안 됐어요.',
  app_login_server: '서버가 카카오 로그인을 확인하지 못했어요.',
  couple_full: '이미 두 사람이 쓰고 있어요.',
  role_taken: '그 자리는 이미 있어요.',
  todo_exists: '할 일 목록 카테고리는 하나만 둘 수 있어요.',
  server_not_ready: '서버 설정이 아직 끝나지 않았어요(Apps Script 스크립트 속성).',
  too_many_requests: '잠시 뒤에 다시 해 주세요.',
  forbidden: '내가 쓴 것만 지울 수 있어요.',
  not_found: '지워졌거나 찾을 수 없어요.',
  photos_not_ready: '사진 저장소가 아직 준비되지 않았어요(Apps Script 다시 배포).',
  unknown_function: '아직 서버가 이 기능을 몰라요. 잠시 뒤에 다시 해 주세요.',
};
export const errorText = (code: string) => TEXT[code] ?? (code.startsWith('bad_input') ? '입력한 값을 확인해 주세요.' : '서버에서 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.');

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
let meInfo: { member: Member | null; taken: Role[]; vapidPublicKey: string | null } | null = null;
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

function dropSession() {
  const had = !!session;
  session = null;
  cache = null;
  meInfo = null;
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
}

function pull(): Promise<void> {
  if (!pulling) {
    pulling = (async () => {
      try {
        if (!cache) return;
        const since = cache.rev;
        merge(await rpc('sync', { since }), since === 0);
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
      after?.(data);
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
    const info = await rpc<{ member: Member | null; taken: Role[]; vapidPublicKey: string | null }>('me');
    const wasMember = !!meInfo?.member;
    meInfo = info;
    if (info.vapidPublicKey) local.set(VAPID_KEY, info.vapidPublicKey);
    if (wasMember && !info.member) authListeners.forEach((fn) => fn());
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
      meInfo = await rpc<{ member: Member | null; taken: Role[]; vapidPublicKey: string | null }>('me');
      if (meInfo.vapidPublicKey) local.set(VAPID_KEY, meInfo.vapidPublicKey);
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

  async deleteAccount() {
    await rpc('deleteAccount');
    if (isNativeApp()) await kakaoLogout().catch(() => undefined);
    try {
      await caches?.delete('couple-photos-v1');
    } catch {
      /* 사진 사본이 없어도 된다 */
    }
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
  async takenRoles() {
    return meInfo?.taken ?? [];
  },
  async join(role, name) {
    const m = await rpc<Member>('join', { role, name });
    meInfo = { ...(meInfo ?? { taken: [], vapidPublicKey: null }), member: m };
  },
  async savePrefs(prefs: MemberPrefs) {
    const id = me();
    const m = id && cache?.members[id];
    if (m) put('members', { ...m, prefs } as unknown as Row);
    void send(id ? [`members:${id}`] : [], 'savePrefs', { prefs });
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
  async importBundle(b: ImportBundle) {
    let events = 0;
    let comments = 0;
    let skipped = 0;
    for (let i = 0; i < b.events.length; i += 300) {
      const part = b.events.slice(i, i + 300);
      const ids = new Set(part.map((e) => e.id));
      const r = await rpc<{ events: number; comments: number; skipped: number }>('importBundle', { events: part, comments: b.comments.filter((c) => ids.has(c.eventId)) });
      events += r.events;
      comments += r.comments;
      skipped += r.skipped;
    }
    await pull();
    return { events, comments, skipped };
  },

  async listComments(eventId) {
    return values((await ensureCache()).comments)
      .filter((c) => c.eventId === eventId)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  },
  async addComment(eventId, body) {
    const c: Comment = { id: newId(), eventId, authorId: me(), authorName: null, body, createdAt: nowIso(), reactions: [] };
    put('comments', c);
    void send([`comments:${c.id}`], 'addComment', { id: c.id, eventId, body }, (d) => put('comments', d as Comment));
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
  async uploadPhoto(full, thumb, date) {
    const [f64, t64] = await Promise.all([blobToBase64(full), blobToBase64(thumb)]);
    const ids = await rpc<{ f: string; t: string }>('uploadPhoto', { full: f64, thumb: t64, date });
    rememberPhoto(ids.f, full);
    rememberPhoto(ids.t, thumb);
    return ids;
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
