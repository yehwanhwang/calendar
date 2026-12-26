// 여러 커플 서버(디렉터리 + 커플별 저장소) 규칙
import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { memoryService } from '../memory-service.js';

const SITE = 'https://calendar.example/';
/** 카카오 이름이 성까지 붙은 사람들 */
const NICKS = { 7: '황예환', 8: '남궁민수', 9: '곰돌이' };
const DAY = 86400000;

function setup() {
  const calls = [];
  let clock = Date.parse('2026-12-12T00:00:00Z');
  const fetch = (req) => {
    calls.push(req);
    if (req.url === 'https://kauth.kakao.com/oauth/token') return { code: 200, text: JSON.stringify({ access_token: `at-${req.payload.code}` }) };
    if (req.url === 'https://kapi.kakao.com/v2/user/me') {
      const n = req.headers.Authorization.replace(/^Bearer (at|app)-u/, '');
      return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: NICKS[n] ?? `사용자${n}` } } }) };
    }
    if (req.url === 'https://kapi.kakao.com/v1/user/access_token_info') {
      const t = req.headers.Authorization.replace('Bearer ', '');
      return t.startsWith('app-u') ? { code: 200, text: JSON.stringify({ app_id: 1683142 }) } : { code: 401, text: '{}' };
    }
    if (req.url === 'https://kapi.kakao.com/v1/user/unlink') return { code: 200, text: '{}' };
    if (req.url.startsWith('https://fcm.googleapis.com/')) return { code: 200, text: '{}' };
    return { code: 404, text: '' };
  };
  const m = memoryService({
    fetch,
    now: () => clock,
    props: { KAKAO_REST_KEY: 'REST', SITE_URL: SITE, KAKAO_ADMIN_KEY: 'ADMIN' },
    fcmAccess: async () => ({ accessToken: 'ya29', projectId: 'p' }),
  });
  const call = (fn, token, p = {}) => m.call({ fn, token, p });
  const login = async (n) => (await call('login', undefined, { code: `u${n}`, redirect_uri: SITE })).data.token;
  return { ...m, calls, call, login, tick: (ms) => (clock += ms) };
}

const ev = (over = {}) => ({
  id: crypto.randomUUID(),
  title: '브런치',
  categoryId: null,
  startDate: '2026-12-12',
  endDate: '2026-12-12',
  startTime: null,
  endTime: null,
  repeat: 'none',
  repeatDays: [],
  memo: '',
  checklist: [],
  ...over,
});
const JPEG = `/9j/${'A'.repeat(200)}`;

/** 두 사람이 커플이 된 상태 */
async function couple(s, x = 1, y = 2) {
  const a = await s.login(x);
  const b = await s.login(y);
  const made = await s.call('createCouple', a, { name: `이름${x}` });
  const code = made.data.couple.inviteCode;
  const joined = await s.call('joinCouple', b, { code: ` ${code.toLowerCase().slice(0, 3)} ${code.slice(3)} `, name: `이름${y}` });
  return { a, b, made, joined, coupleId: made.data.couple.id };
}

describe('여러 커플 서버', () => {
  it('가입: 로그인만 하면 커플이 없다 → 만들기 → 초대 코드로 짝 연결', async () => {
    const s = setup();
    const a = await s.login(1);
    const me0 = (await s.call('me', a)).data;
    expect(me0).toMatchObject({ user: { id: 'k1001', name: '사용자1' }, member: null, couple: null, ended: null });
    expect(me0.vapidPublicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect((await s.call('sync', a)).error).toBe('not_member');

    const made = (await s.call('createCouple', a, { name: '' })).data;
    expect(made.member).toMatchObject({ userId: 'k1001', role: 'a', name: '사용자1' });
    expect(made.couple).toMatchObject({ full: false, members: [{ userId: 'k1001', role: 'a', name: '사용자1' }] });
    expect(made.couple.inviteCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(Date.parse(made.couple.inviteExpiresAt) - Date.parse('2026-12-12T00:00:00Z')).toBe(7 * DAY);
    expect((await s.call('createCouple', a)).error).toBe('already_in_couple');

    // 혼자 바로 쓰게: 처음에는 '일정' 하나와 할 일만(혼자 쓰는데 내 이름 카테고리는 필요 없다).
    // 두 번째 사람이 들어오면 '일정'이 첫 사람 이름으로 바뀌고 '함께'와 그 사람 카테고리가 생긴다(일정은 그 카테고리 그대로)
    const soloCats = (await s.call('sync', a)).data.changes.categories;
    expect(soloCats.map((c) => [c.name, c.owner, c.kind]).sort()).toEqual(
      [
        ['일정', 'a', 'event'],
        ['할 일', 'both', 'todo'],
      ].sort(),
    );
    const soloCat = soloCats.find((c) => c.name === '일정');

    const b = await s.login(2);
    const joined = (await s.call('joinCouple', b, { code: made.couple.inviteCode.toLowerCase(), name: '지수' })).data;
    expect(joined.member).toMatchObject({ userId: 'k1002', role: 'b', name: '지수' });
    expect(joined.couple).toMatchObject({ full: true, inviteCode: null });
    expect((await s.call('newInviteCode', a)).error).toBe('couple_full');

    const sync = (await s.call('sync', a)).data;
    expect(sync.changes.categories.map((c) => [c.name, c.owner, c.kind]).sort()).toEqual(
      [
        ['함께', 'both', 'event'],
        ['사용자1', 'a', 'event'],
        ['지수', 'b', 'event'],
        ['할 일', 'both', 'todo'],
      ].sort(),
    );
    expect(sync.changes.members).toHaveLength(2);
    expect(sync.changes.categories.find((c) => c.name === '사용자1').id).toBe(soloCat.id);

    const c = await s.login(3);
    expect((await s.call('joinCouple', c, { code: made.couple.inviteCode })).error).toBe('invite_invalid');
    const me = (await s.call('me', b)).data;
    expect(me.couple.members.map((x) => x.name)).toEqual(['사용자1', '지수']);
  });

  it('커플끼리 데이터가 섞이지 않는다', async () => {
    const s = setup();
    const one = await couple(s, 1, 2);
    const two = await couple(s, 3, 4);
    expect(one.coupleId).not.toBe(two.coupleId);
    const e = ev({ title: '우리만 아는 일정' });
    expect((await s.call('saveEvent', one.a, { event: e })).ok).toBe(true);
    expect((await s.call('sync', one.b)).data.changes.events.map((x) => x.title)).toEqual(['우리만 아는 일정']);
    expect((await s.call('sync', two.a)).data.changes.events).toEqual([]);
    // 같은 id 로 다른 커플이 저장해도 각자 따로
    expect((await s.call('saveEvent', two.a, { event: { ...e, title: '다른 커플' } })).ok).toBe(true);
    expect((await s.call('sync', one.a)).data.changes.events[0].title).toBe('우리만 아는 일정');
    expect((await s.call('deleteEvent', two.b, { id: e.id })).ok).toBe(true);
    expect((await s.call('sync', one.a)).data.changes.events).toHaveLength(1);

    // 사진도 커플마다 따로
    const up = (await s.call('uploadPhoto', one.a, { full: JPEG, thumb: JPEG })).data;
    await s.call('saveDiary', one.a, { post: { id: 'diary0001', date: '2026-12-12', body: '첫 일기', photos: [{ ...up, w: 10, h: 10 }] } });
    expect(Object.keys((await s.call('photos', one.b, { ids: [up.f] })).data)).toEqual([up.f]);
    expect((await s.call('photos', two.a, { ids: [up.f] })).data).toEqual({});
  });

  it('초대 코드: 틀린 코드는 한 시간 10번까지, 7일이 지나면 끝, 새로 받으면 예전 코드는 끝', async () => {
    const s = setup();
    const a = await s.login(1);
    const made = (await s.call('createCouple', a)).data;
    const b = await s.login(2);
    for (let i = 0; i < 10; i++) expect((await s.call('joinCouple', b, { code: 'ZZZZZZ' })).error).toBe('invite_invalid');
    expect((await s.call('joinCouple', b, { code: made.couple.inviteCode })).error).toBe('too_many_attempts');
    s.tick(3600001);
    const fresh = (await s.call('newInviteCode', a)).data;
    expect(fresh.inviteCode).not.toBe(made.couple.inviteCode);
    expect((await s.call('joinCouple', b, { code: made.couple.inviteCode })).error).toBe('invite_invalid');
    s.tick(7 * DAY + 1);
    expect((await s.call('joinCouple', b, { code: fresh.inviteCode })).error).toBe('invite_expired');
    // me 를 부르면 끝난 코드 대신 새 코드가 붙는다
    const me = (await s.call('me', a)).data;
    expect(me.couple.inviteCode).not.toBe(fresh.inviteCode);
    expect((await s.call('joinCouple', b, { code: me.couple.inviteCode })).ok).toBe(true);
  });

  it('짝 해제: 둘 다 바로 끊기고, 30일 동안 내보내기·복구, 그 뒤 영구 삭제', async () => {
    const s = setup();
    const { a, b, coupleId } = await couple(s);
    await s.call('savePush', b, { subscription: { fcmToken: 'fcm-token-of-b-xxxxxxxxxxxx' } });
    const e = ev({ title: '기념일' });
    await s.call('saveEvent', a, { event: e });
    s.calls.length = 0;
    const left = (await s.call('leaveCouple', a)).data;
    expect(left.ok).toBe(true);
    // 상대에게 알림
    const push = s.calls.find((c) => c.url.startsWith('https://fcm.googleapis.com/'));
    expect(JSON.parse(push.payload).message.notification.title).toBe('이름1님이 연결을 끊었어요');
    for (const t of [a, b]) {
      const me = (await s.call('me', t)).data;
      expect(me.couple).toBeNull();
      expect(me.member).toBeNull();
      expect(me.ended).toMatchObject({ coupleId, restorable: true });
      expect((await s.call('sync', t)).error).toBe('not_member');
      expect((await s.call('exportData', t)).data.events.map((x) => x.title)).toEqual(['기념일']);
    }
    expect((await s.call('me', a)).data.ended.byMe).toBe(true);
    expect((await s.call('me', b)).data.ended.byMe).toBe(false);

    // 복구: b 가 되살리면 a 는 restoreCouple 로 바로 들어온다
    const r1 = (await s.call('restoreCouple', b)).data;
    expect(r1).toMatchObject({ joined: false, member: { role: 'b' }, couple: { id: coupleId, full: false } });
    const stranger = await s.login(9);
    expect((await s.call('joinCouple', stranger, { code: r1.couple.inviteCode })).error).toBe('invite_invalid');
    const r2 = (await s.call('restoreCouple', a)).data;
    expect(r2).toMatchObject({ joined: true, member: { role: 'a' }, couple: { full: true } });
    expect((await s.call('sync', a)).data.changes.events.map((x) => x.title)).toEqual(['기념일']);
    expect((await s.call('me', a)).data.ended).toBeNull();

    // 다시 끊고 30일이 지나면 지운다
    const up = (await s.call('uploadPhoto', a, { full: JPEG, thumb: JPEG })).data;
    await s.call('saveDiary', a, { post: { id: 'diary0002', date: '2026-12-12', body: '', photos: [{ ...up, w: 1, h: 1 }] } });
    await s.call('leaveCouple', b);
    s.tick(29 * DAY);
    expect((await s.directory.sweep()).purged).toBe(0);
    s.tick(2 * DAY);
    expect((await s.call('restoreCouple', a)).error).toBe('not_restorable');
    expect((await s.directory.sweep()).purged).toBe(1);
    expect(s.photos(coupleId).map.size).toBe(0);
    expect(s.couples.get(coupleId).store.rows('events').every((r) => r.deleted)).toBe(true);
    expect((await s.call('me', a)).data.ended).toBeNull();
    expect((await s.call('exportData', a)).error).toBe('not_member');
    // 새 커플을 만들 수 있다
    expect((await s.call('createCouple', a)).ok).toBe(true);
  });

  it('계정 삭제: 상대가 있으면 커플을 끝내고(복구 불가), 내 세션은 바로 끝, 카카오 연결 끊기', async () => {
    const s = setup();
    const { a, b, coupleId } = await couple(s);
    await s.call('saveEvent', b, { event: ev() });
    s.calls.length = 0;
    const del = (await s.call('deleteAccount', a)).data;
    expect(del).toEqual({ ok: true, kakaoUnlinked: true });
    const unlink = s.calls.find((c) => c.url === 'https://kapi.kakao.com/v1/user/unlink');
    expect(unlink.headers.Authorization).toBe('KakaoAK ADMIN');
    expect(unlink.payload).toEqual({ target_id_type: 'user_id', target_id: '1001' });
    expect((await s.call('me', a)).error).toBe('not_authenticated');
    const meB = (await s.call('me', b)).data;
    expect(meB.ended).toMatchObject({ coupleId, restorable: false, byMe: false });
    expect((await s.call('exportData', b)).data.events).toHaveLength(1);
    expect((await s.call('restoreCouple', b)).error).toBe('not_restorable');
    // 다시 로그인하면 새 사람처럼 시작
    const a2 = await s.login(1);
    expect((await s.call('me', a2)).data).toMatchObject({ couple: null, ended: null });
    // 남은 사람도 계정을 지우면 기다리지 않고 바로 지운다
    await s.call('deleteAccount', b);
    expect(s.couples.get(coupleId).store.rows('events').every((r) => r.deleted)).toBe(true);
  });

  it('계정 삭제: 혼자면 커플 데이터를 바로 지운다', async () => {
    const s = setup();
    const a = await s.login(1);
    const { couple: c } = (await s.call('createCouple', a)).data;
    await s.call('saveEvent', a, { event: ev() });
    await s.call('deleteAccount', a);
    expect(s.couples.get(c.id).store.rows('events').every((r) => r.deleted)).toBe(true);
    const b = await s.login(2);
    expect((await s.call('joinCouple', b, { code: c.inviteCode })).error).toBe('invite_invalid');
  });

  it('옛 서버 데이터 옮기기: 역할 바꾸기, 세션 그대로, 기존 기기는 한 번 다 받는다', async () => {
    const s = setup();
    const token = 'T'.repeat(43);
    const { sha256hex } = await import('../util.js');
    const legacy = {
      rev: 500,
      tables: {
        members: [
          { id: 'k1001', data: { userId: 'k1001', role: 'husband', name: '예빵', prefs: {} } },
          { id: 'k1002', data: { userId: 'k1002', role: 'wife', name: '짝꿍', prefs: {} } },
        ],
        categories: [
          { id: 'cat0000001', data: { id: 'cat0000001', name: '남편', color: 'blue', owner: 'husband', kind: 'event', notify: true, sort: 1 } },
          { id: 'cat0000002', data: { id: 'cat0000002', name: '아내', color: 'pink', owner: 'wife', kind: 'event', notify: true, sort: 2 } },
          { id: 'cat0000003', data: { id: 'cat0000003', name: '남편 운동', color: 'green', owner: 'husband', kind: 'event', notify: true, sort: 3 } },
        ],
        events: [{ id: 'event00001', data: { ...ev({ id: 'event00001', title: '옛 일정' }), createdBy: 'k1001' } }],
        pushsubs: [{ id: 'sub0000001', data: { id: 'sub0000001', userId: 'k1002', kind: 'fcm', token: 'fcm-old-token-xxxxxxxxxxxx' } }],
      },
      sessions: [{ id: sha256hex(token).slice(0, 40), data: { userId: 'k1001', name: '예빵', expiresAt: '2027-12-01T00:00:00.000Z' } }],
      vapid: { publicKey: 'PUB', privateKey: 'PRIV' },
    };
    const res = await s.directory.importLegacy(legacy);
    expect(res).toMatchObject({ members: 2, rev: 501 });
    const me = (await s.call('me', token)).data;
    expect(me.member).toMatchObject({ role: 'a', name: '예빵' });
    expect(me.couple).toMatchObject({ full: true });
    expect(me.vapidPublicKey).toBe('PUB');
    const sync = (await s.call('sync', token, { since: 500 })).data;
    expect(sync.changes.events.map((x) => x.title)).toEqual(['옛 일정']);
    expect(sync.changes.categories[0].owner).toBe('a');
    // 예전 기본 카테고리 이름 '남편'·'아내'는 그 자리 사람 이름으로
    expect(sync.changes.categories.map((c) => `${c.owner} ${c.name}`)).toEqual(['a 예빵', 'b 짝꿍', 'a 남편 운동']);
    // 바뀐 이름은 이미 다 받은 기기도 다음 동기화에 받는다
    expect((await s.call('sync', token, { since: 501 })).data.changes.categories.map((c) => c.name).sort()).toEqual(['예빵', '짝꿍']);
    expect(sync.changes.members.map((x) => x.role).sort()).toEqual(['a', 'b']);
    // 다시 해도 같은 커플
    await expect(s.directory.importLegacy(legacy)).rejects.toThrow('already_imported');
    expect((await s.directory.importLegacy({ ...legacy, force: true })).coupleId).toBe(res.coupleId);
    // 짝도 카카오로 로그인하면 같은 커플
    const b = await s.login(2);
    expect((await s.call('me', b)).data.member).toMatchObject({ role: 'b' });
  });

  it('앱 로그인(카카오톡 토큰)과 로그아웃', async () => {
    const s = setup();
    const t = (await s.call('loginKakaoToken', undefined, { accessToken: 'app-u5' })).data.token;
    expect((await s.call('me', t)).data.user.id).toBe('k1005');
    expect((await s.call('loginKakaoToken', undefined, { accessToken: 'bad' })).error).toBe('login_failed');
    await s.call('logout', t);
    expect((await s.call('me', t)).error).toBe('not_authenticated');
    expect((await s.call('nope', t)).error).toBe('not_authenticated');
    expect((await s.call('toString', t)).error).toBe('not_authenticated');
  });

  it('가져오기 다시 하기(sync): 손대지 않은 일정만 카테고리를 고치고, 빼기로 한 일정은 지운다', async () => {
    const s = setup();
    const { a } = await couple(s);
    const cats = (await s.call('sync', a)).data.changes.categories;
    const both = cats.find((c) => c.owner === 'both' && c.kind === 'event').id;
    const mine = cats.find((c) => c.owner === 'a').id;
    const mk = (title, uid) => ev({ title, categoryId: both, sourceUid: `timetree:${uid}` });
    const first = [mk('클라이밍', 'u1'), mk('할 일', 'u2'), mk('미용실', 'u3'), mk('보관 메모', 'u4')];
    expect((await s.call('importBundle', a, { events: first, comments: [] })).data).toEqual({ events: 4, comments: 0, memos: 0, skipped: 0, updated: 0, removed: 0 });
    // 가져온 뒤 직접 고친 일정은 그대로 둔다
    s.tick(60000);
    await s.call('saveEvent', a, { event: { ...first[2], title: '미용실 3시' } });
    await s.call('saveEvent', a, { event: { ...first[3], title: '보관 메모(남길 것)' } });
    // sync 없이 다시 넣으면 예전처럼 건너뛰기만 한다
    const again = first.map((e) => ({ ...e, id: crypto.randomUUID(), categoryId: mine }));
    expect((await s.call('importBundle', a, { events: again, comments: [], drop: ['timetree:u2'] })).data).toMatchObject({ events: 0, skipped: 4, updated: 0, removed: 0 });
    // sync: u1 은 카테고리를 고치고, u2 는 지우고, 손댄 u3·u4 는 그대로, 새 u5 는 넣는다
    const next = [again[0], again[2], mk('등산', 'u5')];
    const r = (await s.call('importBundle', a, { events: next, comments: [], sync: true, drop: ['timetree:u2', 'timetree:u4', 'timetree:none'] })).data;
    expect(r).toEqual({ events: 1, comments: 0, memos: 0, skipped: 1, updated: 1, removed: 1 });
    const rows = (await s.call('sync', a)).data.changes.events;
    expect(Object.fromEntries(rows.map((e) => [e.title, e.categoryId]))).toEqual({ 클라이밍: mine, '미용실 3시': both, '보관 메모(남길 것)': both, 등산: both });
    // 한 번 더 해도 같다
    expect((await s.call('importBundle', a, { events: next, comments: [], sync: true, drop: ['timetree:u2'] })).data).toEqual({ events: 0, comments: 0, memos: 0, skipped: 3, updated: 0, removed: 0 });
    // 지울 것만 보낼 수도 있다
    expect((await s.call('importBundle', a, { events: [], comments: [], sync: true, drop: ['timetree:u5'] })).data).toMatchObject({ removed: 1 });
    expect((await s.call('importBundle', a, { events: [], comments: [], sync: true, drop: [1] })).error).toBe('bad_input:drop');
  });
  it('알림 범위: 받는 사람이 고른다. 할 일 체크는 기본 꺼짐, 켜면 한 목록에 한 알림으로 겹친다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('savePush', b, { subscription: { fcmToken: 'fcm-token-of-b-xxxxxxxxxxxx' } });
    const cats = (await s.call('sync', a)).data.changes.categories;
    const todo = cats.find((c) => c.kind === 'todo');
    const pushes = () => s.calls.filter((c) => c.url.startsWith('https://fcm.googleapis.com/')).map((c) => JSON.parse(c.payload).message);
    const item = (id, text, done = false) => ({ id, text, done, doneBy: done ? 'k1001' : null });

    // 기본: 할 일 추가·체크는 알림이 없다(알림 탭 기록만)
    s.calls.length = 0;
    const list = ev({ title: '할 일', categoryId: todo.id, checklist: [item('item-milk', '우유 사기')] });
    await s.call('saveEvent', a, { event: list });
    await s.call('saveEvent', a, { event: { ...list, checklist: [item('item-milk', '우유 사기', true)] } });
    await s.call('deleteEvent', a, { id: list.id });
    expect(pushes()).toEqual([]);
    const acts = (await s.call('sync', b)).data.changes.activity;
    expect(acts.some((x) => x.kind === 'checklist' || x.kind === 'event_deleted')).toBe(false);

    // 일정은 그대로 온다
    s.calls.length = 0;
    const e = ev({ title: '등산', checklist: [item('item-water', '물')] });
    await s.call('saveEvent', a, { event: e });
    expect(pushes().map((m) => m.notification.title)).toEqual(['이름1님이 일정을 추가했어요']);

    // 할 일 체크를 켜면 체크한 항목이 온다. 같은 목록은 tag 가 같아 폰에서 하나로 겹친다
    const saved = (await s.call('savePrefs', b, { prefs: { notify: { todo: true, event: false, bogus: true } } })).data;
    expect(saved.prefs.notify).toEqual({ todo: true, event: false });
    s.calls.length = 0;
    await s.call('saveEvent', a, { event: { ...e, checklist: [item('item-water', '물', true)] } });
    await s.call('saveEvent', a, { event: { ...e, title: '북한산 등산', checklist: [item('item-water', '물', true)] } });
    const got = pushes();
    expect(got.map((m) => m.notification.title)).toEqual(['이름1님이 등산 체크리스트를 체크했어요']);
    expect(got[0].notification.body).toBe('물');
    expect(got[0].android.notification.tag).toBe(`todo-${e.id}`);
    const acts2 = (await s.call('sync', b)).data.changes.activity;
    expect(acts2.find((x) => x.kind === 'checklist')).toMatchObject({ detail: '✓ 물' });

    // 할 일 목록 체크도 켜면 온다
    s.calls.length = 0;
    const list2 = ev({ title: '할 일', categoryId: todo.id, checklist: [item('item-egg', '달걀')] });
    await s.call('saveEvent', a, { event: list2 });
    await s.call('saveEvent', a, { event: { ...list2, checklist: [item('item-egg', '달걀', true)] } });
    expect(pushes().map((m) => [m.notification.title, m.notification.body])).toEqual([
      ['이름1님이 할 일을 추가했어요', '달걀'],
      ['이름1님이 할 일을 체크했어요', '달걀'],
    ]);

    // seenAt 만 저장해도 알림 범위는 남는다
    await s.call('savePrefs', b, { prefs: { seenAt: '2026-12-12T01:00:00Z' } });
    const me = (await s.call('me', b)).data.member;
    expect(me.prefs.notify).toEqual({ todo: true, event: false });
  });

  it('가져오기: 전에 가져온 일정에도 대화를 붙이고, 메모를 넣는다. 다시 해도 겹치지 않는다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    const aId = (await s.call('me', a)).data.user.id;
    const bId = (await s.call('me', b)).data.user.id;
    const e1 = ev({ title: '클라이밍', sourceUid: 'timetree:u1' });
    expect((await s.call('importBundle', a, { events: [e1], comments: [] })).data).toMatchObject({ events: 1, comments: 0 });
    // 같은 파일을 다시: 일정은 이미 있으니 새 id 로 와도 건너뛰고, 대화는 sourceUid 로 찾아 붙인다
    const again = { ...e1, id: crypto.randomUUID() };
    const comments = [
      { id: 'tt_c1aaaa', eventId: again.id, eventSourceUid: 'timetree:u1', authorId: bId, authorName: '짝', body: '몇 시에 가?', createdAt: '2026-01-02T03:04:05.000Z' },
      { id: 'tt_c2aaaa', eventId: again.id, eventSourceUid: 'timetree:u1', authorId: 'k-stranger', authorName: '누구', body: '7시', createdAt: 'x' },
      { id: 'tt_c3aaaa', eventId: 'nope00', eventSourceUid: 'timetree:none', authorName: '누구', body: '갈 곳 없음', createdAt: '2026-01-02T03:04:05.000Z' },
    ];
    const memos = [{ id: 'tt_m1aaaa', title: '여행 준비물', body: '여권', createdBy: bId, createdAt: '2026-01-01T00:00:00.000Z' }];
    const bundle = { events: [again], comments, memos, sync: true, drop: [] };
    expect((await s.call('importBundle', a, bundle)).data).toEqual({ events: 0, comments: 2, memos: 1, skipped: 1, updated: 0, removed: 0 });
    const ch = (await s.call('sync', a)).data.changes;
    const evId = ch.events.find((e) => e.sourceUid === 'timetree:u1').id;
    expect(ch.comments.map((c) => [c.eventId, c.authorId, c.body])).toEqual(
      expect.arrayContaining([
        [evId, bId, '몇 시에 가?'],
        [evId, null, '7시'],
      ]),
    );
    expect(ch.comments.find((c) => c.id === 'tt_c1aaaa').createdAt).toBe('2026-01-02T03:04:05.000Z');
    expect(ch.memos).toEqual([expect.objectContaining({ id: 'tt_m1aaaa', title: '여행 준비물', body: '여권', createdBy: bId, createdAt: '2026-01-01T00:00:00.000Z' })]);
    expect(aId).not.toBe(bId);
    // 한 번 더: 아무것도 늘지 않는다. 지운 메모도 되살리지 않는다
    await s.call('deleteMemo', a, { id: 'tt_m1aaaa' });
    expect((await s.call('importBundle', a, bundle)).data).toEqual({ events: 0, comments: 0, memos: 0, skipped: 1, updated: 0, removed: 0 });
  });

  it('일정 대화에 사진: 사진만 보내도 되고, 짝이 받아 볼 수 있고, 말·일정을 지우면 사진도 지운다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    const e = ev({ title: '캠핑' });
    await s.call('saveEvent', a, { event: e });
    const up = (await s.call('uploadPhoto', a, { full: JPEG, thumb: JPEG })).data;
    // 올리기만 하고 붙이지 않은 사진은 짝이 못 받는다
    expect((await s.call('photos', b, { ids: [up.f] })).data).toEqual({});
    expect((await s.call('addComment', a, { id: 'comment0001', eventId: e.id, body: '  ' })).error).toBe('bad_input:body');
    const c = (await s.call('addComment', a, { id: 'comment0001', eventId: e.id, photos: [{ ...up, w: 1080, h: 2400 }] })).data;
    expect(c.body).toBe('');
    expect(c.photos).toEqual([{ ...up, w: 1080, h: 2400 }]);
    expect(Object.keys((await s.call('photos', b, { ids: [up.f, up.t] })).data).sort()).toEqual([up.f, up.t].sort());
    const act = (await s.call('sync', b)).data.changes.activity.find((x) => x.kind === 'comment');
    expect(act.detail).toBe('사진 1장');
    const many = Array.from({ length: 11 }, () => ({ ...up, w: 1, h: 1 }));
    expect((await s.call('addComment', a, { id: 'comment0002', eventId: e.id, photos: many })).error).toBe('bad_input:photos');
    // 글과 사진 함께
    const up2 = (await s.call('uploadPhoto', b, { full: JPEG, thumb: JPEG })).data;
    expect((await s.call('addComment', b, { id: 'comment0003', eventId: e.id, body: '준비물 목록', photos: [{ ...up2, w: 10, h: 10 }] })).data.body).toBe('준비물 목록');
    // 짝은 내 사진 말을 못 지운다, 내가 지우면 사진도 사라진다
    expect((await s.call('deleteComment', b, { id: 'comment0001' })).error).toBe('forbidden');
    expect((await s.call('deleteComment', a, { id: 'comment0001' })).ok).toBe(true);
    expect((await s.call('photos', b, { ids: [up.f] })).data).toEqual({});
    // 일정을 지우면 남은 대화 사진도 휴지통으로, 영구 삭제하면 사라진다
    expect((await s.call('deleteEvent', a, { id: e.id })).ok).toBe(true);
    expect(Object.keys((await s.call('photos', a, { ids: [up2.f] })).data)).toEqual([up2.f]);
    const [t] = (await s.call('listTrash', a)).data.items;
    expect(t).toMatchObject({ kind: 'event', comments: 1, photos: 1 });
    expect((await s.call('purgeTrash', b, { id: t.id })).ok).toBe(true);
    expect((await s.call('photos', a, { ids: [up2.f] })).data).toEqual({});
  });

  it('사진 바로 올리기(POST /photo): 원본 그대로 받아 일기에 붙이고, 안 쓴 것만 치운다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    const jpeg = Buffer.from(JPEG, 'base64');
    const put = (token, bytes = jpeg) => s.upload(token && `Bearer ${token}`, bytes);
    expect((await put(null)).error).toBe('not_authenticated');
    expect((await put('x'.repeat(43))).error).toBe('not_authenticated');
    expect((await put(await s.login(3))).error).toBe('not_member');
    expect((await put(a, Buffer.alloc(500))).error).toBe('bad_input:photo');
    expect((await put(a, Buffer.concat([jpeg, Buffer.alloc(9 * 1024 * 1024)]))).error).toBe('bad_input:photo');
    const [f, t, x] = (await Promise.all([put(a), put(a), put(a)])).map((r) => r.data.id);
    await s.call('saveDiary', a, { post: { id: 'diary-fast-1', date: '2026-12-12', body: '', photos: [{ f, t, w: 10, h: 10 }] } });
    expect((await s.call('photos', b, { ids: [f] })).data[f]).toBe(jpeg.toString('base64'));
    // 붙은 사진은 남고, 안 붙은 사진만 사라진다
    expect((await s.call('dropPhotos', a, { ids: [f, t, x] })).data).toEqual({ removed: 1 });
    expect(Object.keys((await s.call('photos', b, { ids: [f, t] })).data)).toHaveLength(2);
  });

  it('일정 대화에 PDF: 그대로 올려 말에 붙이고, 두 사람만 받고, 지우면 파일도 지운다', async () => {
    const s = setup();
    const { a, b, coupleId } = await couple(s);
    const other = await couple(s, 3, 4);
    const pdf = Buffer.from(`%PDF-1.7\n${'x'.repeat(300)}`);
    const put = (token, bytes = pdf, type = 'application/pdf') => s.upload(`Bearer ${token}`, bytes, type);
    // 종류가 다르거나 너무 크면 받지 않는다
    expect((await put(a, Buffer.from('<html>아님</html>'))).error).toBe('bad_input:file');
    expect((await put(a, pdf, 'image/jpeg')).error).toBe('bad_input:photo');
    expect((await put(a, Buffer.concat([pdf, Buffer.alloc(20 * 1024 * 1024)]))).error).toBe('bad_input:file');
    const id = (await put(a)).data.id;
    const get = (token, x = id) => s.download(token && `Bearer ${token}`, x);
    const e = ev();
    await s.call('saveEvent', a, { event: e });
    // 말에 붙기 전에는 아무도 못 받는다
    expect((await get(a)).error).toBe('not_found');
    const c = (await s.call('addComment', a, { id: 'comment-pdf1', eventId: e.id, body: '무시', file: { id, name: '../제주 항공권.PDF', size: pdf.length } })).data;
    expect(c).toMatchObject({ body: 'PDF: 제주 항공권.pdf', file: { id, name: '제주 항공권.pdf', size: pdf.length } });
    expect((await s.call('addComment', a, { id: 'comment-pdf2', eventId: e.id, file: { id, name: 'x', size: 21 * 1024 * 1024 } })).error).toBe('bad_input:file');
    // 붙은 파일은 '안 쓴 것 치우기'에 걸리지 않는다
    expect((await s.call('dropPhotos', a, { ids: [id] })).data).toEqual({ removed: 0 });
    expect(Buffer.compare((await get(b)).body, pdf)).toBe(0);
    expect((await get(null)).error).toBe('not_authenticated');
    expect((await get(other.a)).error).toBe('not_found');
    expect((await get(b, '../x')).error).toBe('bad_input:photo');
    // 일정을 지우면 휴지통에 있는 동안 남고, 되살리면 다시 받는다
    await s.call('deleteEvent', a, { id: e.id });
    expect(s.photos(coupleId).map.has(id)).toBe(true);
    const t = (await s.call('listTrash', a)).data.items[0];
    await s.call('restoreTrash', a, { id: t.id });
    expect((await get(b)).ok).toBe(true);
    // 말을 지우면 파일도
    await s.call('deleteComment', a, { id: 'comment-pdf1' });
    expect(s.photos(coupleId).map.has(id)).toBe(false);
  });

  it('휴지통: 지운 일정·메모·일기를 모아 두고 되살리거나 영구 삭제, 30일 지나면 비운다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    const cats = (await s.call('sync', a)).data.changes.categories;
    const todo = cats.find((c) => c.kind === 'todo');
    const mine = cats.find((c) => c.owner === 'a' && c.kind === 'event');
    const e = ev({ title: '중미산 등산', categoryId: mine.id });
    await s.call('saveEvent', a, { event: e });
    await s.call('addComment', b, { id: 'comment0001', eventId: e.id, body: '아이젠 챙기자' });
    await s.call('saveMemo', a, { memo: { id: 'memo000001', title: '가고 싶은 곳', body: '설악산', categoryId: mine.id } });
    const up = (await s.call('uploadPhoto', b, { full: JPEG, thumb: JPEG })).data;
    await s.call('saveDiary', b, { post: { id: 'diary0001', date: '2026-12-12', body: '첫 눈\n좋았다', photos: [{ ...up, w: 10, h: 10 }] } });
    // 할 일 목록은 휴지통에 넣지 않는다
    const list = ev({ title: '할 일', categoryId: todo.id, checklist: [{ id: 'todo000001', text: '장보기', done: false }] });
    await s.call('saveEvent', a, { event: list });
    const rev0 = (await s.call('sync', b)).data.rev;

    await s.call('deleteEvent', b, { id: e.id });
    s.tick(1000);
    await s.call('deleteMemo', a, { id: 'memo000001' });
    s.tick(1000);
    await s.call('deleteDiary', b, { id: 'diary0001' });
    await s.call('deleteEvent', a, { id: list.id });
    const trash = (await s.call('listTrash', a)).data;
    expect(trash.days).toBe(30);
    expect(trash.items.map((x) => x.kind)).toEqual(['diary', 'memo', 'event']);
    const [diary, memo, event] = trash.items;
    expect(event).toMatchObject({ title: '중미산 등산', date: '2026-12-12', categoryId: mine.id, comments: 1, canPurge: true });
    expect(memo).toMatchObject({ title: '가고 싶은 곳', body: '설악산' });
    expect(diary).toMatchObject({ title: '첫 눈', photo: up.t, photos: 1, canPurge: false });
    // 일기 사진은 휴지통에 있는 동안 남아 있다
    expect(Object.keys((await s.call('photos', a, { ids: [up.f] })).data)).toEqual([up.f]);
    // 일기 영구 삭제는 쓴 사람만
    expect((await s.call('purgeTrash', a, { id: diary.id })).error).toBe('forbidden');

    // 되살리면 대화까지 그대로, 짝에게 알림, 짝 기기에 동기화로 간다
    expect((await s.call('restoreTrash', a, { id: event.id })).data).toEqual({ kind: 'event', id: e.id, date: '2026-12-12' });
    const got = (await s.call('sync', b, { since: rev0 })).data;
    expect(got.changes.events.map((x) => x.id)).toContain(e.id);
    expect(got.changes.comments.map((x) => x.body)).toContain('아이젠 챙기자');
    expect(got.changes.activity.some((x) => x.kind === 'event_created' && x.eventId === e.id)).toBe(true);
    // 카테고리가 그새 지워졌으면 옮긴 카테고리로 되살린다
    const both = cats.find((c) => c.owner === 'both' && c.kind === 'event');
    await s.call('deleteCategory', a, { id: mine.id, moveTo: both.id });
    expect((await s.call('restoreTrash', b, { id: memo.id })).ok).toBe(true);
    expect((await s.call('sync', a)).data.changes.memos.find((m) => m.id === 'memo000001')).toMatchObject({ title: '가고 싶은 곳', categoryId: both.id });
    expect((await s.call('restoreTrash', b, { id: memo.id })).error).toBe('not_found');
    expect((await s.call('listTrash', b)).data.items.map((x) => x.id)).toEqual([diary.id]);

    // 30일이 지나면 비우고 사진도 지운다
    s.tick(30 * DAY);
    const coupleId = [...s.couples.keys()][0];
    expect(await s.coupleApp(coupleId).internal.sweepTrash()).toEqual({ removed: 2 });
    expect((await s.call('listTrash', b)).data.items).toEqual([]);
    expect((await s.call('photos', b, { ids: [up.f] })).data).toEqual({});
  });

  it('메모 카테고리: 일정과 같은 목록, 할 일은 안 됨, 보내지 않으면 그대로, 카테고리를 지우면 옮긴다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    const cats = (await s.call('sync', a)).data.changes.categories;
    const both = cats.find((c) => c.owner === 'both' && c.kind === 'event');
    const todo = cats.find((c) => c.kind === 'todo');
    const mine = cats.find((c) => c.owner === 'a' && c.kind === 'event');
    const memo = (over = {}) => ({ id: 'memo000001', title: '가고 싶은 곳', body: '설악산', ...over });

    expect((await s.call('saveMemo', a, { memo: memo() })).data.categoryId).toBe(null);
    expect((await s.call('saveMemo', a, { memo: memo({ categoryId: mine.id }) })).data.categoryId).toBe(mine.id);
    // 옛 앱은 categoryId 를 모른다 → 고쳐도 카테고리는 그대로
    expect((await s.call('saveMemo', b, { memo: memo({ body: '설악산, 지리산' }) })).data).toMatchObject({ categoryId: mine.id, body: '설악산, 지리산' });
    if (todo) expect((await s.call('saveMemo', a, { memo: memo({ categoryId: todo.id }) })).data.categoryId).toBe(null);
    expect((await s.call('saveMemo', a, { memo: memo({ categoryId: 'nosuchcat1' }) })).data.categoryId).toBe(null);
    expect((await s.call('saveMemo', a, { memo: memo({ categoryId: mine.id }) })).data.categoryId).toBe(mine.id);

    expect((await s.call('deleteCategory', a, { id: mine.id, moveTo: both.id })).ok).toBe(true);
    const after = (await s.call('sync', b)).data.changes.memos;
    expect(after).toEqual([expect.objectContaining({ id: 'memo000001', categoryId: both.id })]);
  });
  it('별표(기다려지는 일정): 저장되고, 보내지 않으면(옛 앱) 그대로, 별표만 바꾸면 알림 없음', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('savePush', b, { subscription: { fcmToken: 'fcm-token-of-b-xxxxxxxxxxxx' } });
    const pushes = () => s.calls.filter((c) => c.url.startsWith('https://fcm.googleapis.com/')).map((c) => JSON.parse(c.payload).message);
    const trip = ev({ title: '가족여행 무주', startDate: '2027-01-24', endDate: '2027-01-26' });
    expect((await s.call('saveEvent', a, { event: trip })).data.starred).toBe(false);
    s.calls.length = 0;
    expect((await s.call('saveEvent', b, { event: { ...trip, starred: true } })).data.starred).toBe(true);
    expect(pushes()).toEqual([]);
    // 옛 앱은 starred 를 모른다 → 고쳐도 별표는 그대로
    expect((await s.call('saveEvent', a, { event: { ...trip, title: '가족여행 무주!!!' } })).data).toMatchObject({ starred: true, title: '가족여행 무주!!!' });
    expect((await s.call('saveEvent', a, { event: { ...trip, starred: false } })).data.starred).toBe(false);
    expect((await s.call('saveEvent', a, { event: { ...trip, starred: 'yes' } })).data.starred).toBe(false);
  });
});

describe('부르는 이름: 성 빼기·애칭', () => {
  it('카카오 이름으로 들어오면 성을 빼고, 따로 적은 이름·별명은 그대로', async () => {
    const s = setup();
    const a = await s.login(7);
    const made = (await s.call('createCouple', a, { name: '' })).data;
    expect(made.member.name).toBe('예환');
    const b = await s.login(8);
    const joined = (await s.call('joinCouple', b, { code: made.couple.inviteCode, name: '남궁민수' })).data;
    expect(joined.member.name).toBe('민수');
    const sync = (await s.call('sync', a)).data;
    expect(sync.changes.categories.map((c) => c.name).sort()).toEqual(['민수', '예환', '할 일', '함께'].sort());

    const c = await s.login(9);
    expect((await s.call('createCouple', c)).data.member.name).toBe('곰돌이');
    const d = await s.login(1);
    expect((await s.call('createCouple', d, { name: '김하늘' })).data.member.name).toBe('김하늘');
  });

  it('예전에 성까지 들어온 이름은 me 때 한 번 바꾸고, 그 사람 이름의 카테고리도 따라 바뀐다', async () => {
    const s = setup();
    const a = await s.login(7);
    const b = await s.login(2);
    const made = (await s.call('createCouple', a, { name: '' })).data;
    await s.call('joinCouple', b, { code: made.couple.inviteCode, name: '지수' });
    const id = made.couple.id;
    // 예전 상태로 되돌린다: 디렉터리와 커플 저장소 모두 '황예환', 카테고리도 '황예환'
    const cp = s.dirStore.get('couples', id).data;
    s.dirStore.put('couples', id, { ...cp, members: cp.members.map((m) => (m.role === 'a' ? { userId: m.userId, role: 'a', name: '황예환' } : m)) }, '');
    const cs = s.couples.get(id).store;
    const m = cs.get('members', 'k1007').data;
    cs.put('members', 'k1007', { ...m, name: '황예환' }, '');
    for (const r of cs.rows('categories')) if (r.data.name === '예환') cs.put('categories', r.id, { ...r.data, name: '황예환' }, '');
    const rev = (await s.call('sync', b)).data.rev;

    const me = (await s.call('me', b)).data;
    expect(me.couple.members.map((x) => x.name)).toEqual(['예환', '지수']);
    const sync = (await s.call('sync', b, { since: rev })).data;
    expect(sync.changes.members.map((x) => x.name)).toEqual(['예환']);
    expect(sync.changes.categories.map((x) => x.name)).toEqual(['예환']);
  });

  it('saveName: 애칭으로 바꾸면 짝 화면·카테고리·알림에 그 이름, 그 뒤로는 줄이지 않는다', async () => {
    const s = setup();
    const a = await s.login(7);
    const b = await s.login(2);
    const made = (await s.call('createCouple', a, { name: '' })).data;
    await s.call('joinCouple', b, { code: made.couple.inviteCode, name: '지수' });
    expect((await s.call('saveName', a, { name: '' })).error).toBe('bad_input:name');
    const saved = (await s.call('saveName', a, { name: '빵빵이' })).data;
    expect(saved.member.name).toBe('빵빵이');
    expect(saved.couple.members.map((x) => x.name)).toEqual(['빵빵이', '지수']);
    const sync = (await s.call('sync', b)).data;
    expect(sync.changes.members.find((x) => x.userId === 'k1007').name).toBe('빵빵이');
    expect(sync.changes.categories.map((x) => x.name)).toContain('빵빵이');
    expect(sync.changes.categories.map((x) => x.name)).not.toContain('예환');

    // 세 글자 성 같은 애칭도 직접 정했으면 그대로
    await s.call('saveName', a, { name: '황예환' });
    expect((await s.call('me', a)).data.member.name).toBe('황예환');
  });
});
