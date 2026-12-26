import { describe, expect, it } from 'vitest';
import { memoryService } from '../memory-service.js';
import { fakeSupabase } from '../fake-supabase.js';
import { createSeoul, moveFromSeoul, projectUrl, seoulStatus } from '../seoul.js';

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]);
const REF = 'abcdefghijklmnopqrst';

async function setup(on = true) {
  const sb = on ? fakeSupabase() : null;
  const s = memoryService({
    supabase: sb,
    fetch: (r) => {
      if (r.url.includes('oauth/token')) return { code: 200, text: JSON.stringify({ access_token: `at-${r.payload.code}` }) };
      if (!r.url.includes('/v2/user/me')) return { code: 404, text: '' };
      return { code: 200, text: JSON.stringify({ id: 1, kakao_account: { profile: { nickname: '지우' } } }) };
    },
    props: { KAKAO_REST_KEY: 'K', SITE_URL: 'https://x/' },
  });
  const { token } = (await s.call({ fn: 'login', p: { code: 'u1', redirect_uri: 'https://x/' } })).data;
  const call = (fn, p) => s.call({ fn, p, token });
  const coupleId = (await call('createCouple', {})).data.couple.id;
  return { s, sb, call, coupleId, auth: `Bearer ${token}` };
}
const put = (sb, t, bytes = jpeg, type = 'image/jpeg') => sb.fetch(t.url, { method: 'PUT', headers: { 'Content-Type': type }, body: bytes });

describe('사진을 서울에서 받기', () => {
  it('프로젝트 주소: 주소창 주소·프로젝트 주소·id 를 모두 알아듣고, 엉뚱한 주소는 안 받는다', () => {
    const want = `https://${REF}.supabase.co`;
    for (const x of [REF, want, `${want}/`, ` ${want}/rest/v1/ `, `https://supabase.com/dashboard/project/${REF}`, `https://supabase.com/dashboard/project/${REF}/settings/api-keys`]) expect(projectUrl(x)).toBe(want);
    for (const x of ['', null, undefined, 'https://supabase.com/dashboard', 'https://evil.example/']) expect(projectUrl(x)).toBe(null);
  });

  it('주소를 받아 올리고, 옮기면 저장소에 있고 서울은 빈다', async () => {
    const { s, sb, call, coupleId, auth } = await setup();
    const { tickets } = (await s.seoulPost(auth, '/photo/seoul?n=2')).data;
    expect(tickets).toHaveLength(2);
    expect(sb.bucket).toMatchObject({ public: false, allowed_mime_types: ['image/jpeg'] });
    for (const t of tickets) expect((await put(sb, t)).status).toBe(200);
    const ids = tickets.map((t) => t.id);
    expect(await s.seoulPost(auth, '/photo/seoul/done', { ids })).toEqual({ ok: true, data: {} });
    await s.settle();
    expect([...s.photos(coupleId).map.keys()].sort()).toEqual([...ids].sort());
    expect(sb.files.size).toBe(0);
    await call('saveDiary', { post: { id: 'diary-seoul-1', date: '2026-12-26', body: '', photos: [{ f: ids[0], t: ids[1], w: 1, h: 1 }] } });
    expect((await call('photos', { ids: [ids[0]] })).data[ids[0]]).toBe(jpeg.toString('base64'));
  });

  it('옮기기 전에 봐도 보이고, 지우면 서울에서도 지운다', async () => {
    const { s, sb, call, coupleId, auth } = await setup();
    const [a, b, c, d] = (await s.seoulPost(auth, '/photo/seoul?n=4')).data.tickets;
    for (const t of [a, b, c, d]) await put(sb, t);
    await call('saveDiary', { post: { id: 'diary-seoul-2', date: '2026-12-26', body: '', photos: [{ f: a.id, t: b.id, w: 1, h: 1 }] } });
    expect(Object.keys((await call('photos', { ids: [b.id] })).data)).toEqual([b.id]);
    expect(s.photos(coupleId).map.has(b.id)).toBe(true);
    expect((await call('dropPhotos', { ids: [a.id, c.id] })).data.removed).toBe(1);
    expect([...sb.files.keys()].sort()).toEqual([`${coupleId}/${a.id}`, `${coupleId}/${d.id}`].sort());
    // 남은 것은 매일 옮긴다
    const left = await s.seoul.leftovers(20);
    expect(left).toEqual([{ coupleId, ids: expect.arrayContaining([a.id, d.id]) }]);
    expect(await moveFromSeoul(s.seoul, coupleId, left[0].ids, s.photos(coupleId))).toBe(2);
    expect(sb.files.size).toBe(0);
  });

  it('사진이 아니면 버리고, 이미 옮긴 사진은 덮어쓰지 않는다', async () => {
    const { s, sb, coupleId, auth } = await setup();
    const [a, b] = (await s.seoulPost(auth, '/photo/seoul?n=2')).data.tickets;
    await put(sb, a);
    await put(sb, b, Buffer.alloc(500, 1));
    await s.seoulPost(auth, '/photo/seoul/done', { ids: [a.id, b.id] });
    await s.settle();
    expect([...s.photos(coupleId).map.keys()]).toEqual([a.id]);
    expect(sb.files.size).toBe(0);
    await put(sb, a, Buffer.concat([jpeg, Buffer.alloc(10)]));
    await s.seoulPost(auth, '/photo/seoul/done', { ids: [a.id] });
    await s.settle();
    expect(s.photos(coupleId).map.get(a.id)).toBe(jpeg.toString('base64'));
    expect(sb.files.size).toBe(0);
  });

  it('설정이 없거나 멈췄으면 빈 표(화면은 지금 길로), 로그인은 늘 확인한다', async () => {
    const off = await setup(false);
    expect((await off.s.seoulPost(off.auth, '/photo/seoul?n=2')).data.tickets).toEqual([]);
    const { s, sb, auth } = await setup();
    sb.down = true;
    expect((await s.seoulPost(auth, '/photo/seoul?n=2')).data.tickets).toEqual([]);
    expect((await s.seoulPost(null, '/photo/seoul?n=2')).error).toBe('not_authenticated');
    expect((await s.seoulPost('Bearer nope', '/photo/seoul/done', { ids: ['abcdefghijkl'] })).error).toBe('not_authenticated');
    for (const ids of [[], ['../x'], 'abc', null]) expect((await s.seoulPost(auth, '/photo/seoul/done', { ids })).error).toBe('bad_input:ids');
  });

  it('확인 주소: 무엇이 빠졌는지 알려 주고 키는 내보내지 않는다', async () => {
    const sb = fakeSupabase();
    const check = (url, key) => seoulStatus({ url, key, seoul: createSeoul({ url: projectUrl(url), key, fetch: sb.fetch }) });
    expect((await check(undefined, undefined)).why).toMatch(/SUPABASE_URL 과/);
    expect((await check(sb.url, undefined)).why).toMatch(/SECRET_KEY 가/);
    expect((await check('https://x.example', sb.key)).why).toMatch(/SUPABASE_URL 이/);
    const wrong = await check(sb.url, 'sb_secret_wrong');
    expect(wrong).toMatchObject({ ready: false, why: expect.stringContaining('401') });
    expect(JSON.stringify(wrong)).not.toContain('sb_secret_wrong');
    expect((await check(sb.url, ` ${sb.key}\n`)).ready).toBe(true);
  });
});
