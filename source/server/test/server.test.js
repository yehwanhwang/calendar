import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import ece from 'http_ece';
import { fakeGas } from './fake-gas.js';
import { createApp } from '../core.js';
import { memoryStore } from '../store-memory.js';

const SITE = 'https://example.github.io/calendar/';

/** 카카오 흉내: code 'u1' → 사용자 1001, 'u2' → 1002 ... */
function kakao(pushLog) {
  return (url, o) => {
    if (url === 'https://kauth.kakao.com/oauth/token') {
      const f = o.payload;
      if (f.client_id !== 'REST' || f.redirect_uri !== SITE || f.client_secret !== 'SECRET') return { code: 401, text: '{"error_code":"KOE010"}' };
      return { code: 200, text: JSON.stringify({ access_token: `at-${f.code}` }) };
    }
    if (url === 'https://kapi.kakao.com/v2/user/me') {
      const n = o.headers.Authorization.replace(/^Bearer (at|app)-u/, '');
      return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: `사용자${n}` } } }) };
    }
    if (url === 'https://kapi.kakao.com/v1/user/access_token_info') {
      const t = o.headers.Authorization.replace('Bearer ', '');
      if (t.startsWith('other-')) return { code: 200, text: JSON.stringify({ id: 1001, app_id: 999 }) };
      if (!t.startsWith('app-u')) return { code: 401, text: '{"code":-401}' };
      return { code: 200, text: JSON.stringify({ id: 1000 + Number(t.slice(5)), app_id: 1683142, expires_in: 7000 }) };
    }
    if (url === 'https://kapi.kakao.com/v2/user/me' && o.headers.Authorization.startsWith('Bearer app-u')) {
      const n = o.headers.Authorization.replace('Bearer app-u', '');
      return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: `사용자${n}` } } }) };
    }
    if (url === 'https://oauth2.googleapis.com/token') {
      pushLog.push({ url, o });
      return { code: 200, text: JSON.stringify({ access_token: 'ya29.test', expires_in: 3599 }) };
    }
    if (url.startsWith('https://fcm.googleapis.com/')) {
      pushLog.push({ url, o });
      const tok = JSON.parse(o.payload).message.token;
      return tok === 'dead-token-xxxxxxxxxxxxxxxx' ? { code: 404, text: '{"error":{"status":"NOT_FOUND"}}' } : { code: 200, text: '{}' };
    }
    if (url.startsWith('https://push.example/')) {
      pushLog.push({ url, o });
      return { code: url.endsWith('gone') ? 410 : 201 };
    }
    return { code: 404, text: '' };
  };
}

function setupGas() {
  const pushes = [];
  const g = fakeGas({ fetch: kakao(pushes) });
  g.ctx.setup();
  g.props.set('KAKAO_REST_KEY', 'REST');
  g.props.set('KAKAO_CLIENT_SECRET', 'SECRET');
  g.props.set('SITE_URL', SITE);
  const login = (n) => g.call({ fn: 'login', p: { code: `u${n}`, redirect_uri: SITE } }).data.token;
  return { ...g, pushes, login };
}

const ev = (over = {}) => ({
  id: crypto.randomUUID(),
  title: '성수동 브런치',
  categoryId: null,
  startDate: '2026-12-12',
  endDate: '2026-12-12',
  startTime: '11:00',
  endTime: '13:00',
  repeat: 'none',
  repeatDays: [],
  lunarMonth: null,
  lunarDay: null,
  lunarLeap: false,
  isAnniversary: false,
  memo: '',
  checklist: [],
  sourceUid: null,
  ...over,
});

describe('Apps Script 서버 (Code.gs 를 그대로 돌림)', () => {
  it('setup: 탭 9개와 알림 키, 사진 폴더', () => {
    const g = setupGas();
    expect(g.sheets.size).toBe(9);
    expect(g.props.get('PHOTO_FOLDER')).toMatch(/^folder/);
    expect(g.props.get('VAPID_PUBLIC_KEY')).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(g.ctx.check()).not.toContain('✗');
  });

  it('카카오 로그인 → 둘만 들어오기', () => {
    const g = setupGas();
    expect(g.call({ fn: 'login', p: { code: 'u1', redirect_uri: 'https://evil.example/' } }).error).toBe('bad_input:redirect_uri');
    const a = g.login(1);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const me = g.call({ fn: 'me', token: a }).data;
    expect(me.user).toEqual({ id: 'k1001', name: '사용자1' });
    expect(me.member).toBeNull();
    expect(g.call({ fn: 'sync', token: a, p: {} }).error).toBe('not_member');
    expect(g.call({ fn: 'join', token: a, p: { role: 'husband', name: '' } }).data).toMatchObject({ role: 'husband', name: '사용자1' });
    const b = g.login(2);
    expect(g.call({ fn: 'join', token: b, p: { role: 'husband' } }).error).toBe('role_taken');
    expect(g.call({ fn: 'join', token: b, p: { role: 'wife', name: '아내' } }).ok).toBe(true);
    const c = g.login(3);
    expect(g.call({ fn: 'join', token: c, p: { role: 'wife' } }).error).toBe('couple_full');
    expect(g.call({ fn: 'sync', token: c, p: {} }).error).toBe('not_member');
    expect(g.call({ fn: 'sync', token: 'x'.repeat(43), p: {} }).error).toBe('not_authenticated');
    const s = g.call({ fn: 'sync', token: a, p: {} }).data;
    expect(s.changes.categories.map((x) => x.name)).toEqual(['함께', '남편', '아내', '할 일']);
    expect(s.changes.members).toHaveLength(2);
    // 로그아웃하면 그 토큰은 끝
    g.call({ fn: 'logout', token: c });
    expect(g.call({ fn: 'me', token: c }).error).toBe('not_authenticated');
  });

  it('시트에서 다시 읽어도 같다 (요청마다 새로 읽음)', () => {
    const g = setupGas();
    const a = g.login(1);
    g.call({ fn: 'join', token: a, p: { role: 'husband' } });
    const e = ev({ title: '2026-01-01e5', memo: '1e5' });
    g.call({ fn: 'saveEvent', token: a, p: { event: e } });
    const s = g.call({ fn: 'sync', token: a, p: {} }).data;
    expect(s.changes.events[0]).toMatchObject({ title: '2026-01-01e5', memo: '1e5', createdBy: 'k1001' });
    const row = g.sheets.get('events')[1];
    expect(row[3]).toBe('2026-12-12 2026-01-01e5');
  });

  it('동기화: 바뀐 것만, 지운 것은 id 로', () => {
    const g = setupGas();
    const a = g.login(1);
    g.call({ fn: 'join', token: a, p: { role: 'husband' } });
    const first = g.call({ fn: 'sync', token: a, p: {} }).data;
    const e = ev();
    g.call({ fn: 'saveEvent', token: a, p: { event: e } });
    const second = g.call({ fn: 'sync', token: a, p: { since: first.rev } }).data;
    expect(second.changes.events.map((x) => x.id)).toEqual([e.id]);
    expect(second.changes.categories).toHaveLength(0);
    g.call({ fn: 'deleteEvent', token: a, p: { id: e.id } });
    const third = g.call({ fn: 'sync', token: a, p: { since: second.rev } }).data;
    expect(third.deleted.events).toEqual([e.id]);
    expect(g.call({ fn: 'sync', token: a, p: {} }).data.changes.events).toHaveLength(0);
  });

  it('알림 탭 기록 규칙과 폰 알림', () => {
    const g = setupGas();
    const a = g.login(1);
    const b = g.login(2);
    g.call({ fn: 'join', token: a, p: { role: 'husband', name: '예환' } });
    g.call({ fn: 'join', token: b, p: { role: 'wife', name: '아내' } });
    // 아내 폰의 구독
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();
    const authSecret = crypto.randomBytes(16);
    const sub = { endpoint: 'https://push.example/wife', keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: authSecret.toString('base64url') } };
    expect(g.call({ fn: 'savePush', token: b, p: { subscription: sub } }).ok).toBe(true);
    g.call({ fn: 'savePush', token: b, p: { subscription: { ...sub, endpoint: 'https://push.example/gone' } } });

    const cats = g.call({ fn: 'sync', token: a, p: {} }).data.changes.categories;
    const both = cats.find((c) => c.name === '함께').id;
    const todo = cats.find((c) => c.kind === 'todo').id;
    const e = ev({ categoryId: both, checklist: [{ id: 'item000001', text: '예약', done: false, doneBy: null }] });
    g.call({ fn: 'saveEvent', token: a, p: { event: e } });

    // 폰 알림: 아내에게 한 건(그리고 사라진 구독은 지움)
    const sent = g.pushes.find((p) => p.url.endsWith('/wife'));
    expect(sent).toBeTruthy();
    const body = Buffer.from(sent.o.payload.map((x) => x & 255));
    const plain = ece.decrypt(body, { version: 'aes128gcm', privateKey: ecdh, authSecret });
    expect(JSON.parse(plain.toString())).toMatchObject({ title: '예환님이 일정을 추가했어요', body: '성수동 브런치 · 12월 12일 (토)' });
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(sent.o.headers.Authorization);
    const [h, c, sig] = jwt.split('.');
    expect(JSON.parse(Buffer.from(c, 'base64url').toString())).toMatchObject({ aud: 'https://push.example' });
    const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: Buffer.from(k, 'base64url').subarray(1, 33).toString('base64url'), y: Buffer.from(k, 'base64url').subarray(33).toString('base64url') }, format: 'jwk' });
    expect(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'))).toBe(true);
    expect(g.call({ fn: 'sync', token: b, p: {} }).ok).toBe(true);
    expect(g.sheets.get('pushsubs').filter((r) => r[2] === 1)).toHaveLength(1); // 410 → 지움

    // 체크만 바꾸면 체크리스트 기록, 10분 안 수정은 한 줄로
    g.call({ fn: 'saveEvent', token: b, p: { event: { ...e, checklist: [{ id: 'item000001', text: '예약', done: true, doneBy: 'k1002' }] } } });
    g.call({ fn: 'saveEvent', token: a, p: { event: { ...e, title: '브런치 11시' } } });
    g.call({ fn: 'saveEvent', token: a, p: { event: { ...e, title: '브런치 11시 반' } } });
    // 할 일(알림 끔)은 기록도 알림도 없음
    const before = g.pushes.length;
    g.call({ fn: 'saveEvent', token: b, p: { event: ev({ title: '할 일', categoryId: todo }) } });
    expect(g.pushes.length).toBe(before);
    // 댓글·반응
    const cm = g.call({ fn: 'addComment', token: b, p: { id: 'comment0001', eventId: e.id, body: '좋아요' } }).data;
    expect(g.call({ fn: 'toggleReaction', token: a, p: { commentId: cm.id, emoji: '❤️' } }).data.reactions).toEqual([{ userId: 'k1001', emoji: '❤️' }]);
    expect(g.call({ fn: 'deleteComment', token: a, p: { id: cm.id } }).error).toBe('forbidden');

    const act = g.call({ fn: 'sync', token: a, p: {} }).data.changes.activity;
    const kinds = act.map((x) => `${x.actorId === 'k1001' ? '남편' : '아내'}:${x.kind}`).sort();
    expect(kinds).toEqual(['남편:event_created', '남편:event_updated', '남편:reaction', '아내:checklist', '아내:comment']);
    expect(act.find((x) => x.kind === 'event_updated').title).toBe('브런치 11시 반');
    expect(act.find((x) => x.kind === 'checklist').detail).toBe('1/1 완료');
  });

  it('사진 일기: 드라이브에 올리고, 둘만 보고, 쓴 사람만 고치고 지운다', () => {
    const g = setupGas();
    const a = g.login(1);
    const b = g.login(2);
    g.call({ fn: 'join', token: a, p: { role: 'husband', name: '예환' } });
    g.call({ fn: 'join', token: b, p: { role: 'wife', name: '아내' } });
    // 진짜 JPEG 처럼 /9j/ 로 시작하는 바이트
    const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(n)]).toString('base64');
    const full = jpeg(3000);
    const up = g.call({ fn: 'uploadPhoto', token: a, p: { full, thumb: jpeg(500), date: '2026-12-09' } });
    expect(up.ok).toBe(true);
    const files = [...g.drive.files.values()].filter((f) => f.meta.mimeType !== 'application/vnd.google-apps.folder');
    expect(files.map((f) => f.meta.name)).toEqual([expect.stringMatching(/^2026-12-09_husband_[\w-]+\.jpg$/), expect.stringMatching(/_s\.jpg$/)]);
    expect(files[0].meta.parents).toEqual([g.props.get('PHOTO_FOLDER')]);
    expect(g.call({ fn: 'uploadPhoto', token: a, p: { full: 'aGVsbG8=', thumb: 'aGVsbG8=' } }).error).toBe('bad_input:photo');
    // 일기에 붙기 전 사진은 꺼낼 수 없다
    expect(g.call({ fn: 'photos', token: b, p: { ids: [up.data.f] } }).data).toEqual({});

    const post = { id: 'diary00001', date: '2026-12-09', body: '첫눈 산책', photos: [{ ...up.data, w: 2560, h: 1920 }] };
    expect(g.call({ fn: 'saveDiary', token: a, p: { post } }).data).toMatchObject({ createdBy: 'k1001', likes: [], comments: [] });
    expect(g.call({ fn: 'photos', token: b, p: { ids: [up.data.f, 'notmyfile123'] } }).data).toEqual({ [up.data.f]: full });
    expect(g.call({ fn: 'saveDiary', token: b, p: { post: { ...post, body: '내가 고침' } } }).error).toBe('forbidden');
    expect(g.call({ fn: 'saveDiary', token: a, p: { post: { ...post, photos: [], body: '' } } }).error).toBe('bad_input:empty');

    // 하트·댓글은 상대에게 알림
    expect(g.call({ fn: 'likeDiary', token: b, p: { id: post.id } }).data.likes).toEqual(['k1002']);
    const cm = g.call({ fn: 'commentDiary', token: b, p: { id: post.id, commentId: 'dcomment01', body: '예쁘다' } }).data;
    expect(cm.comments).toMatchObject([{ authorId: 'k1002', body: '예쁘다' }]);
    expect(g.call({ fn: 'deleteDiaryComment', token: a, p: { id: post.id, commentId: 'dcomment01' } }).error).toBe('forbidden');
    const act = g.call({ fn: 'sync', token: a, p: {} }).data.changes;
    expect(act.activity.map((x) => x.kind).sort()).toEqual(['diary_comment', 'diary_created', 'diary_like']);
    expect(act.diary).toHaveLength(1);

    // 사진을 빼고 저장하면 그 사진은 드라이브 휴지통으로, 글을 지우면 전부
    const up2 = g.call({ fn: 'uploadPhoto', token: a, p: { full: jpeg(300), thumb: jpeg(200) } }).data;
    expect(g.call({ fn: "saveDiary", token: a, p: { post: { ...post, photos: [{ ...up2, w: 10, h: 10 }] } } }).error).toBeUndefined();
    expect(g.drive.files.get(up.data.f).trashed).toBe(true);
    expect(g.drive.files.get(up2.f).trashed).toBe(false);
    expect(g.call({ fn: 'deleteDiary', token: b, p: { id: post.id } }).error).toBe('forbidden');
    g.call({ fn: 'deleteDiary', token: a, p: { id: post.id } });
    expect(g.drive.files.get(up2.f).trashed).toBe(true);
    expect(g.drive.files.get(up2.t).trashed).toBe(true);
  });

  it('프로필 사진: 올려서 붙이면 둘 다 보고, 바꾸거나 빼면 옛 사진은 휴지통으로', () => {
    const g = setupGas();
    const a = g.login(1);
    const b = g.login(2);
    g.call({ fn: 'join', token: a, p: { role: 'husband', name: '예환' } });
    g.call({ fn: 'join', token: b, p: { role: 'wife', name: '아내' } });
    const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(n)]).toString('base64');
    const thumb = jpeg(200);
    const up = g.call({ fn: 'uploadPhoto', token: a, p: { full: jpeg(400), thumb } }).data;
    expect(g.call({ fn: 'saveAvatar', token: a, p: { avatar: up } }).data.avatar).toEqual(up);
    expect(g.call({ fn: 'photos', token: b, p: { ids: [up.t] } }).data).toEqual({ [up.t]: thumb });
    const me = g.call({ fn: 'sync', token: b, p: {} }).data.changes.members.find((m) => m.userId === 'k1001');
    expect(me.avatar).toEqual(up);
    // 다른 설정을 저장해도 사진은 그대로
    expect(g.call({ fn: 'savePrefs', token: a, p: { prefs: { hidden: [] } } }).data.avatar).toEqual(up);
    const up2 = g.call({ fn: 'uploadPhoto', token: a, p: { full: jpeg(400), thumb: jpeg(200) } }).data;
    g.call({ fn: 'saveAvatar', token: a, p: { avatar: up2 } });
    expect(g.drive.files.get(up.f).trashed).toBe(true);
    expect(g.call({ fn: 'saveAvatar', token: a, p: { avatar: null } }).data.avatar).toBeUndefined();
    expect(g.drive.files.get(up2.t).trashed).toBe(true);
    expect(g.call({ fn: 'saveAvatar', token: a, p: { avatar: { f: 'x', t: 'y' } } }).error).toBe('bad_input:photo');
  });

  it('카테고리 지우면 일정은 옮겨지고, 할 일 목록은 하나만', () => {
    const g = setupGas();
    const a = g.login(1);
    g.call({ fn: 'join', token: a, p: { role: 'husband' } });
    const cats = g.call({ fn: 'sync', token: a, p: {} }).data.changes.categories;
    const both = cats.find((c) => c.name === '함께').id;
    const gym = { id: 'cat-gym-01', name: '운동', color: 'green', owner: 'husband', kind: 'event', notify: false, sort: 4 };
    expect(g.call({ fn: 'saveCategory', token: a, p: { category: gym } }).ok).toBe(true);
    expect(g.call({ fn: 'saveCategory', token: a, p: { category: { ...gym, id: 'cat-todo-02', kind: 'todo' } } }).error).toBe('todo_exists');
    const e = ev({ categoryId: gym.id, repeat: 'weekly', repeatDays: [1, 3, 5] });
    g.call({ fn: 'saveEvent', token: a, p: { event: e } });
    g.call({ fn: 'deleteCategory', token: a, p: { id: gym.id, moveTo: both } });
    const s = g.call({ fn: 'sync', token: a, p: {} }).data;
    expect(s.changes.events[0]).toMatchObject({ categoryId: both, repeatDays: [1, 3, 5] });
    expect(s.changes.categories.map((c) => c.name)).not.toContain('운동');
    expect(s.changes.activity.filter((x) => x.kind === 'event_updated')).toHaveLength(0);
  });

  it('타임트리 가져오기: 같은 파일을 두 번 넣어도 한 번만', () => {
    const g = setupGas();
    const a = g.login(1);
    g.call({ fn: 'join', token: a, p: { role: 'husband' } });
    const e = ev({ sourceUid: 'timetree:abc' });
    const bundle = { events: [e], comments: [{ id: 'cmt-import-1', eventId: e.id, authorName: '아내', body: '옛 댓글', createdAt: '2025-01-01T00:00:00Z' }] };
    expect(g.call({ fn: 'importBundle', token: a, p: bundle }).data).toEqual({ events: 1, comments: 1, skipped: 0 });
    expect(g.call({ fn: 'importBundle', token: a, p: { ...bundle, events: [{ ...e, id: crypto.randomUUID() }] } }).data).toEqual({ events: 0, comments: 0, skipped: 1 });
    const s = g.call({ fn: 'sync', token: a, p: {} }).data;
    expect(s.changes.activity).toHaveLength(0);
    expect(s.changes.comments[0]).toMatchObject({ authorId: null, authorName: '아내' });
  });

  it('잘못된 값은 막는다', () => {
    const g = setupGas();
    const a = g.login(1);
    g.call({ fn: 'join', token: a, p: { role: 'husband' } });
    expect(g.call({ fn: 'saveEvent', token: a, p: { event: ev({ endDate: '2026-12-01' }) } }).error).toBe('bad_input:endDate');
    expect(g.call({ fn: 'saveEvent', token: a, p: { event: ev({ title: '   ' }) } }).error).toBe('bad_input:title');
    expect(g.call({ fn: 'saveEvent', token: a, p: { event: ev({ id: '../x' }) } }).error).toBe('bad_input:id');
    expect(g.call({ fn: 'nope', token: a }).error).toBe('unknown_function');
    expect(g.call({ fn: 'login', p: { code: 'u1', redirect_uri: SITE } }).ok).toBe(true);
  });

  it('카카오가 거절하면 로그인 실패와 기록', () => {
    const g = setupGas();
    g.props.set('KAKAO_CLIENT_SECRET', 'WRONG');
    expect(g.call({ fn: 'login', p: { code: 'u1', redirect_uri: SITE } }).error).toBe('login_failed');
    expect(g.logs.join('\n')).toContain('KOE010');
  });
});

describe('안드로이드 앱', () => {
  it('카카오톡 로그인 토큰으로 들어오기 (우리 앱 토큰만)', () => {
    const g = setupGas();
    expect(g.call({ fn: 'loginKakaoToken', p: { accessToken: 'other-app-token' } }).error).toBe('login_failed');
    expect(g.call({ fn: 'loginKakaoToken', p: { accessToken: 'bad' } }).error).toBe('login_failed');
    const r = g.call({ fn: 'loginKakaoToken', p: { accessToken: 'app-u1' } }).data;
    expect(r.user).toEqual({ id: 'k1001', name: '사용자1' });
    // 웹으로 들어와도 같은 사람
    const web = g.login(1);
    g.call({ fn: 'join', token: r.token, p: { role: 'husband' } });
    expect(g.call({ fn: 'me', token: web }).data.member).toMatchObject({ role: 'husband' });
  });

  it('앱 알림(FCM): 서비스 계정으로 토큰을 받아 보내고, 없어진 토큰은 지운다', () => {
    const g = setupGas();
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    g.props.set('FCM_SERVICE_ACCOUNT', JSON.stringify({ project_id: 'bubu-cal', client_email: 'fcm@bubu-cal.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }));
    expect(g.ctx.check()).toContain('✓ FCM_SERVICE_ACCOUNT');
    const a = g.login(1);
    const b = g.login(2);
    g.call({ fn: 'join', token: a, p: { role: 'husband', name: '예환' } });
    g.call({ fn: 'join', token: b, p: { role: 'wife', name: '아내' } });
    expect(g.call({ fn: 'savePush', token: b, p: { subscription: { fcmToken: 'wife-phone-token-xxxxxxxx' } } }).ok).toBe(true);
    g.call({ fn: 'savePush', token: b, p: { subscription: { fcmToken: 'dead-token-xxxxxxxxxxxxxxxx' } } });
    g.call({ fn: 'saveEvent', token: a, p: { event: ev() } });
    g.call({ fn: 'saveEvent', token: a, p: { event: ev({ title: '두 번째' }) } });

    const tokenCalls = g.pushes.filter((p) => p.url === 'https://oauth2.googleapis.com/token');
    expect(tokenCalls).toHaveLength(1); // 두 번째부터는 캐시
    const jwt = tokenCalls[0].o.payload.assertion;
    const [h, c, sig] = jwt.split('.');
    expect(crypto.verify('sha256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(sig, 'base64url'))).toBe(true);
    expect(JSON.parse(Buffer.from(c, 'base64url').toString())).toMatchObject({ scope: 'https://www.googleapis.com/auth/firebase.messaging', iss: 'fcm@bubu-cal.iam.gserviceaccount.com' });

    const sends = g.pushes.filter((p) => p.url === 'https://fcm.googleapis.com/v1/projects/bubu-cal/messages:send');
    const first = JSON.parse(sends[0].o.payload).message;
    expect(sends[0].o.headers.Authorization).toBe('Bearer ya29.test');
    expect(first).toMatchObject({ notification: { title: '예환님이 일정을 추가했어요' }, android: { notification: { channel_id: 'updates' } } });
    expect(first.data.url).toMatch(/^\.\/#\/event\//);
    // 없어진 토큰은 첫 번째 보낼 때 지워져서 두 번째엔 한 대만
    expect(sends.filter((s) => JSON.parse(s.o.payload).message.token === 'dead-token-xxxxxxxxxxxxxxxx')).toHaveLength(1);
    expect(sends).toHaveLength(3);
  });
});

describe('규칙만 (메모리 저장소)', () => {
  it('같은 규칙이 메모리에서도 돈다', () => {
    let t = Date.parse('2026-12-07T05:00:00Z');
    const env = {
      store: memoryStore(),
      lock: (fn) => fn(),
      now: () => t,
      random: (n) => crypto.randomBytes(n),
      prop: (k) => ({ KAKAO_REST_KEY: 'REST', KAKAO_CLIENT_SECRET: 'SECRET', SITE_URL: SITE })[k] ?? null,
      fetch: (r) => kakao([])(r.url, r),
      fetchAll: () => [],
      log: () => {},
    };
    const app = createApp(env);
    const tok = app.handle({ fn: 'login', p: { code: 'u1', redirect_uri: SITE } }).data.token;
    app.handle({ fn: 'join', token: tok, p: { role: 'wife' } });
    const e = ev();
    app.handle({ fn: 'saveEvent', token: tok, p: { event: e } });
    t += 11 * 60000;
    app.handle({ fn: 'saveEvent', token: tok, p: { event: { ...e, title: 'A' } } });
    app.handle({ fn: 'saveEvent', token: tok, p: { event: { ...e, title: 'B' } } });
    t += 11 * 60000;
    app.handle({ fn: 'saveEvent', token: tok, p: { event: { ...e, title: 'C' } } });
    const act = app.handle({ fn: 'sync', token: tok, p: {} }).data.changes.activity;
    expect(act.filter((a) => a.kind === 'event_updated').map((a) => a.title).sort()).toEqual(['B', 'C']);
    t += 400 * 86400000;
    expect(app.handle({ fn: 'sync', token: tok, p: {} }).error).toBe('not_authenticated');
  });
});
