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
