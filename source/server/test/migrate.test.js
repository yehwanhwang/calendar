// 옛 Apps Script 서버 → 새 서버로 옮기기 (Code.gs 의 migrateToCloudflare 를 그대로 돌리고, 보낸 것을 새 서버에 넣어 본다)
import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { fakeGas } from './fake-gas.js';
import { memoryService } from '../memory-service.js';

const SITE = 'https://example.github.io/calendar/';
const NEW = 'https://calendar-api.example.workers.dev';
const KEY = 'k'.repeat(32);
const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), crypto.randomBytes(n)]).toString('base64');

describe('새 서버로 옮기기', () => {
  it('데이터·세션·사진을 옮기고, 옛 서버는 읽기 전용이 된다', async () => {
    const sent = [];
    const photoStore = new Map();
    const kakao = (url, o) => {
      if (url === 'https://kauth.kakao.com/oauth/token') return { code: 200, text: JSON.stringify({ access_token: `at-${o.payload.code}` }) };
      if (url === 'https://kapi.kakao.com/v2/user/me') {
        const n = o.headers.Authorization.replace('Bearer at-u', '');
        return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: `사용자${n}` } } }) };
      }
      if (url.startsWith(NEW)) {
        if (o.headers['X-Migrate-Key'] !== KEY) return { code: 403, text: '{"ok":false}' };
        const body = JSON.parse(o.payload);
        const path = url.slice(NEW.length);
        sent.push({ path, body });
        if (path === '/admin/import') return { code: 200, text: JSON.stringify({ ok: true, data: { coupleId: 'cNEW', rev: body.rev + 1 } }) };
        if (path === '/admin/photos/have') return { code: 200, text: JSON.stringify({ ok: true, data: { have: body.ids.filter((x) => photoStore.has(x)) } }) };
        if (path === '/admin/photos') {
          for (const [k, v] of Object.entries(body.photos)) photoStore.set(k, v);
          return { code: 200, text: JSON.stringify({ ok: true, data: { saved: Object.keys(body.photos).length } }) };
        }
      }
      return { code: 404, text: '' };
    };
    const g = fakeGas({ fetch: kakao });
    g.ctx.setup();
    g.props.set('KAKAO_REST_KEY', 'REST');
    g.props.set('SITE_URL', SITE);
    const login = (n) => g.call({ fn: 'login', p: { code: `u${n}`, redirect_uri: SITE } }).data.token;
    const a = login(1);
    const b = login(2);
    g.call({ fn: 'join', token: a, p: { role: 'husband', name: '예빵' } });
    g.call({ fn: 'join', token: b, p: { role: 'wife', name: '짝꿍' } });
    const ev = { id: 'event00001', title: '옛 일정', categoryId: null, startDate: '2026-12-01', endDate: '2026-12-01', startTime: null, endTime: null, repeat: 'none', repeatDays: [], memo: '', checklist: [] };
    g.call({ fn: 'saveEvent', token: a, p: { event: ev } });
    const up = g.call({ fn: 'uploadPhoto', token: b, p: { full: jpeg(300), thumb: jpeg(100) } }).data;
    g.call({ fn: 'saveDiary', token: b, p: { post: { id: 'diary00001', date: '2026-12-02', body: '일기', photos: [{ ...up, w: 4, h: 3 }] } } });
    const oldSync = g.call({ fn: 'sync', token: a, p: {} }).data;

    expect(() => g.ctx.migrateToCloudflare()).toThrow(/NEW_SERVER_URL/);
    g.props.set('NEW_SERVER_URL', `${NEW}/`);
    g.props.set('MIGRATE_KEY', KEY);
    const msg = g.ctx.migrateToCloudflare();
    expect(msg).toContain('사진까지 다 옮겼어요(2장)');
    expect(photoStore.size).toBe(2);
    // 옛 서버: 읽기는 되고 저장은 막힘
    expect(g.call({ fn: 'sync', token: a, p: {} }).ok).toBe(true);
    expect(g.call({ fn: 'saveEvent', token: a, p: { event: { ...ev, title: '늦은 저장' } } }).error).toBe('server_moved');
    // 다시 실행해도 데이터는 한 번만, 사진은 건너뜀
    expect(g.ctx.migrateToCloudflare()).toContain('사진까지 다 옮겼어요');
    expect(sent.filter((x) => x.path === '/admin/import')).toHaveLength(1);
    expect(sent.filter((x) => x.path === '/admin/photos')).toHaveLength(1);

    // 보낸 것을 새 서버에 넣으면 그대로 이어서 쓴다(같은 토큰, 같은 사진 id)
    const imp = sent.find((x) => x.path === '/admin/import').body;
    expect(imp.vapid.publicKey).toBe(g.props.get('VAPID_PUBLIC_KEY'));
    const s = memoryService();
    const res = await s.directory.importLegacy(imp);
    for (const [k, v] of photoStore) s.photos(res.coupleId).put(k, v);
    const me = (await s.call({ fn: 'me', token: b })).data;
    expect(me.member).toMatchObject({ role: 'b', name: '짝꿍' });
    const sync = (await s.call({ fn: 'sync', token: b, p: { since: oldSync.rev } })).data;
    expect(sync.changes.events.map((x) => x.title)).toEqual(['옛 일정']);
    expect(sync.changes.diary[0].photos[0].f).toBe(up.f);
    expect(sync.changes.categories.map((c) => c.owner).sort()).toEqual(['a', 'b', 'both', 'b'].sort());
    const ph = (await s.call({ fn: 'photos', token: a, p: { ids: [up.f] } })).data;
    expect(Object.keys(ph)).toEqual([up.f]);
  });
});

describe('옮긴 뒤 옛 서버에 더 들어온 것 옮기기', () => {
  it('빠진 줄만 넣고, 새 서버의 줄은 덮거나 되살리지 않으며, 옛 번호를 든 기기도 다 받는다', async () => {
    const sent = [];
    const photoStore = new Map();
    let s;
    const kakao = (url, o) => {
      if (url === 'https://kauth.kakao.com/oauth/token') return { code: 200, text: JSON.stringify({ access_token: `at-${o.payload.code}` }) };
      if (url === 'https://kapi.kakao.com/v2/user/me') {
        const n = o.headers.Authorization.replace('Bearer at-u', '');
        return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: `사용자${n}` } } }) };
      }
      if (url.startsWith(NEW)) {
        const body = JSON.parse(o.payload);
        const path = url.slice(NEW.length);
        sent.push({ path, body });
        // 진짜 새 서버(메모리)로 바로 넣는다
        if (path === '/admin/import') return { code: 200, text: JSON.stringify({ ok: true, data: { coupleId: 'x', rev: 0 } }) };
        if (path === '/admin/photos/have') return { code: 200, text: JSON.stringify({ ok: true, data: { have: body.ids.filter((x) => photoStore.has(x)) } }) };
        if (path === '/admin/photos') {
          for (const [k, v] of Object.entries(body.photos)) photoStore.set(k, v);
          return { code: 200, text: JSON.stringify({ ok: true, data: { saved: Object.keys(body.photos).length } }) };
        }
      }
      return { code: 404, text: '' };
    };
    // import-missing 는 비동기라 답을 미리 계산해 둔다
    let missingAnswer = null;
    const fetch = (url, o) => {
      if (url === `${NEW}/admin/import-missing`) {
        sent.push({ path: '/admin/import-missing', body: JSON.parse(o.payload) });
        return missingAnswer;
      }
      return kakao(url, o);
    };
    const g = fakeGas({ fetch });
    g.ctx.setup();
    g.props.set('KAKAO_REST_KEY', 'REST');
    g.props.set('SITE_URL', SITE);
    const login = (n) => g.call({ fn: 'login', p: { code: `u${n}`, redirect_uri: SITE } }).data.token;
    const a = login(1);
    const b = login(2);
    g.call({ fn: 'join', token: a, p: { role: 'husband', name: '예빵' } });
    g.call({ fn: 'join', token: b, p: { role: 'wife', name: '짝꿍' } });
    const ev = (id, title) => ({ id, title, categoryId: null, startDate: '2026-12-01', endDate: '2026-12-01', startTime: null, endTime: null, repeat: 'none', repeatDays: [], memo: '', checklist: [] });
    g.call({ fn: 'saveEvent', token: a, p: { event: ev('event00001', '옛 일정') } });
    g.call({ fn: 'saveEvent', token: a, p: { event: ev('event00002', '지울 일정') } });
    g.props.set('NEW_SERVER_URL', `${NEW}/`);
    g.props.set('MIGRATE_KEY', KEY);
    g.ctx.migrateToCloudflare();

    // 새 서버에 옮긴 것을 넣고, 새 서버에서 고치고 지운다
    s = memoryService();
    await s.directory.importLegacy(sent.find((x) => x.path === '/admin/import').body);
    await s.call({ fn: 'saveEvent', token: a, p: { event: ev('event00001', '새 서버에서 고침') } });
    await s.call({ fn: 'deleteEvent', token: a, p: { id: 'event00002' } });
    await s.call({ fn: 'saveEvent', token: a, p: { event: ev('event00003', '새 서버 새 일정') } });

    // 옛 배포(막는 코드가 없던 버전)로 옛 앱이 계속 저장했다
    g.props.delete('MOVED_TO');
    expect(g.call({ fn: 'saveEvent', token: b, p: { event: { ...ev('event00009', '혜선할일'), checklist: [{ id: 'check00001', text: '책읽기', done: false }] } } })).toMatchObject({ ok: true });
    g.call({ fn: 'saveEvent', token: b, p: { event: ev('event00001', '옛 서버에서 늦게 고침') } });
    const up = g.call({ fn: 'uploadPhoto', token: b, p: { full: jpeg(300), thumb: jpeg(100) } }).data;
    g.call({ fn: 'saveDiary', token: b, p: { post: { id: 'diary00009', date: '2026-12-12', body: '언니 생일\n둘째 줄', photos: [{ ...up, w: 4, h: 3 }] } } });
    const oldRev = g.call({ fn: 'sync', token: b, p: {} }).data.rev;

    // UrlFetchApp 은 동기라 새 서버(비동기) 답을 바로 줄 수 없다: 한 번 돌려 보낸 내용을 얻고, 새 서버에 넣은 결과로 다시 돌린다
    missingAnswer = { code: 200, text: JSON.stringify({ ok: true, data: { added: [] } }) };
    g.ctx.migrateMissing();
    const req = sent.filter((x) => x.path === '/admin/import-missing').at(-1).body;
    expect(req.tables.sessions).toBeUndefined();
    expect(req.tables.pushsubs).toBeUndefined();
    const res = await s.directory.importMissing(req);
    missingAnswer = { code: 200, text: JSON.stringify({ ok: true, data: res }) };
    const msg = g.ctx.migrateMissing();
    expect(msg).toContain('새 서버에 없던 것 2개를 넣었어요');
    expect(msg).toContain('일정 2026-12-01 혜선할일');
    expect(msg).toContain('일기 2026-12-12 언니 생일');
    expect(msg).toContain('사진까지 다 옮겼어요');
    expect(photoStore.has(up.f) && photoStore.has(up.t)).toBe(true);
    expect(g.props.get('MOVED_TO')).toBeTruthy();

    // 새 서버: 고친 것은 그대로, 지운 것은 되살리지 않음, 빠진 것만 들어옴
    const all = (await s.call({ fn: 'sync', token: a, p: {} })).data;
    const titles = all.changes.events.map((x) => x.title).sort();
    expect(titles).toEqual(['새 서버 새 일정', '새 서버에서 고침', '혜선할일'].sort());
    expect(all.changes.diary.map((x) => x.body)).toEqual(['언니 생일\n둘째 줄']);
    // 옛 서버 번호를 들고 업데이트한 앱도 새 서버에서 바뀐 것·지운 것을 받는다
    const late = (await s.call({ fn: 'sync', token: b, p: { since: oldRev } })).data;
    expect(late.changes.events.map((x) => x.title)).toContain('새 서버에서 고침');
    expect(late.deleted.events).toContain('event00002');
    // 다시 돌려도 더 넣지 않는다
    const again = await s.directory.importMissing(req);
    expect(again.added).toEqual([]);
  });
});
