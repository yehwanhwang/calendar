import { describe, expect, it } from 'vitest';
import { memoryService } from '../memory-service.js';
import { parseRange } from '../video-upload.js';
import { VIDEO_MAX, VIDEO_PART, VIDEO_STORE_MAX, videoFileName, videoParts, videoTime, videoType } from '../../src/lib/videoFile.ts';

const SITE = 'https://calendar.vizney.com/';
const mp4 = (size, brand = 'isom') => {
  const b = Buffer.alloc(size, 7);
  b.write(`ftyp${brand}`, 4, 'latin1');
  return b;
};
async function setup(over = {}) {
  let clock = Date.parse('2026-12-26T10:00:00Z');
  const m = memoryService({
    fetch: (req) => {
      if (req.url.endsWith('/oauth/token')) return { code: 200, text: JSON.stringify({ access_token: `at-${req.payload.code}` }) };
      if (req.url.endsWith('/v2/user/me')) return { code: 200, text: JSON.stringify({ id: Number(req.headers.Authorization.replace('Bearer at-u', '')), kakao_account: { profile: { nickname: '사람' } } }) };
      return { code: 404, text: '' };
    },
    now: () => clock,
    props: { KAKAO_REST_KEY: 'REST', SITE_URL: SITE },
    ...over,
  });
  const call = (fn, token, p = {}) => m.call({ fn, token, p });
  const pair = async (x, y) => {
    const [ta, tb] = await Promise.all([x, y].map(async (n) => (await call('login', undefined, { code: `u${n}`, redirect_uri: SITE })).data.token));
    const made = (await call('createCouple', ta, { name: '지우' })).data;
    await call('joinCouple', tb, { code: made.couple.inviteCode, name: '하늘' });
    return { a: ta, b: tb, coupleId: made.couple.id };
  };
  const send = async (token, bytes) => {
    const auth = `Bearer ${token}`;
    const o = await m.uploadVideo(auth, `/video?size=${bytes.length}`);
    if (!o.ok) return o;
    const { id, upload } = o.data;
    const etags = [];
    // 순서가 섞이고 한 조각을 두 번 보내도 된다
    const order = Array.from({ length: videoParts(bytes.length) }, (_, i) => i + 1).reverse();
    for (const n of [...order, order[0]]) {
      const r = await m.uploadVideo(auth, `/video/${id}/part?upload=${upload}&n=${n}`, bytes.subarray((n - 1) * VIDEO_PART, n * VIDEO_PART));
      if (!r.ok) return r;
      etags[n - 1] = r.data.etag;
    }
    const done = () => m.uploadVideo(auth, `/video/${id}/done?upload=${upload}`, Buffer.from(JSON.stringify({ etags })));
    const first = await done();
    // 답을 못 받아 다시 불러도 같은 답
    expect(await done()).toEqual(first);
    return first;
  };
  return { ...m, call, pair, send, tick: (ms) => (clock += ms) };
}
const event = { id: 'event-video-1', title: '제주 여행', categoryId: null, startDate: '2026-12-26', endDate: '2026-12-26', startTime: null, endTime: null, repeat: 'none', repeatDays: [], memo: '', checklist: [] };
const JPEG = `/9j/${'A'.repeat(200)}`;

describe('일정 대화의 동영상', () => {
  it('나눠 올려 말에 붙이고, 이어 보고, 지우면 파일도 지운다', async () => {
    const s = await setup();
    const { a, b, coupleId } = await s.pair(1, 2);
    const other = await s.pair(3, 4);
    await s.call('saveEvent', a, { event });
    const bytes = mp4(VIDEO_PART * 2 + 1234);
    const { id, size, type } = (await s.send(a, bytes)).data;
    expect({ size, type }).toEqual({ size: bytes.length, type: 'video/mp4' });
    // 말에 붙기 전에는 볼 수 없다
    expect((await s.call('videoTicket', a, { id })).error).toBe('not_found');
    const poster = (await s.call('uploadPhoto', a, { full: JPEG, thumb: JPEG })).data;
    const video = { id, size, type, ms: 42_300 };
    const photos = [{ ...poster, w: 720, h: 1280 }];
    expect((await s.call('addComment', a, { id: 'comment-v0', eventId: event.id, video })).error).toBe('bad_input:video');
    const c = (await s.call('addComment', a, { id: 'comment-v1', eventId: event.id, photos, video })).data;
    expect(c).toMatchObject({ body: '', video, photos });
    expect((await s.call('sync', b)).data.changes.activity.find((x) => x.kind === 'comment').detail).toBe('동영상 0:42');

    // 앱: 로그인 토큰으로, 원하는 자리부터
    const play = (token, range, url = `/video/${id}`) => s.playVideo(token && `Bearer ${token}`, url, range);
    const all = await play(b);
    expect([all.status, all.headers['Content-Length'], Buffer.compare(all.body, bytes)]).toEqual([200, String(size), 0]);
    const mid = await play(b, 'bytes=100-199');
    expect([mid.status, mid.headers['Content-Range'], mid.body.length]).toEqual([206, `bytes 100-199/${size}`, 100]);
    expect((await play(b, `bytes=${size}-`)).status).toBe(416);
    expect((await play(null)).error).toBe('not_authenticated');
    expect((await play(other.a)).error).toBe('not_found');

    // 웹: 표를 단 주소로. 다른 파일·지난 표·고친 표는 안 된다
    const { t } = (await s.call('videoTicket', b, { id })).data;
    expect((await play(null, 'bytes=0-', `/video/${id}?t=${t}`)).status).toBe(206);
    expect((await play(null, null, `/video/${id}?t=${t}&save=calendar-1.mp4`)).headers['Content-Disposition']).toBe('attachment; filename="calendar-1.mp4"');
    expect((await play(null, null, `/video/${poster.f}?t=${t}`)).error).toBe('not_authenticated');
    expect((await play(null, null, `/video/${id}?t=${t.slice(0, -1)}${t.endsWith('0') ? 1 : 0}`)).error).toBe('not_authenticated');
    expect((await s.call('videoTicket', other.a, { id })).error).toBe('not_found');
    s.tick(6 * 3600_000 + 1);
    expect((await play(null, null, `/video/${id}?t=${t}`)).error).toBe('not_authenticated');

    // 붙어 있으면 치우기에 안 걸리고, 말을 지우면 첫 장면과 함께 사라진다
    expect((await s.call('dropPhotos', a, { ids: [id] })).data).toEqual({ removed: 0 });
    await s.call('deleteComment', a, { id: 'comment-v1' });
    expect([id, poster.f, poster.t].some((x) => s.photos(coupleId).map.has(x))).toBe(false);
  });

  it('동영상이 아니거나, 너무 크거나, 저장소가 거의 찼으면 받지 않는다', async () => {
    const s = await setup();
    const { a } = await s.pair(1, 2);
    expect((await s.send(a, Buffer.from('<html>동영상 아님</html>'))).error).toBe('bad_input:video');
    expect((await s.send(a, mp4(1000, 'heic'))).error).toBe('bad_input:video');
    expect((await s.uploadVideo(`Bearer ${a}`, `/video?size=${VIDEO_MAX + 1}`)).error).toBe('bad_input:video');
    expect((await s.uploadVideo(null, '/video?size=1000')).error).toBe('not_authenticated');
    const full = await setup({ stored: VIDEO_STORE_MAX - 10 });
    const p = await full.pair(1, 2);
    expect((await full.send(p.a, mp4(1000))).error).toBe('video_full');
  });

  it('작은 규칙들', () => {
    expect([videoTime(42_300), videoTime(300), videoTime(65_000), videoTime(3_909_000)]).toEqual(['0:42', '0:01', '1:05', '1:05:09']);
    expect(videoType(new Uint8Array(mp4(20, 'qt  ')))).toBe('video/quicktime');
    expect(videoType(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('video/webm');
    expect(videoFileName(new Date(2026, 11, 26, 18, 53, 12), 'video/quicktime')).toBe('calendar-20261226-185312.mov');
    expect([parseRange('bytes=-5', 10), parseRange('bytes=3-', 10), parseRange('bytes=10-', 10), parseRange(null, 10)]).toEqual([[5, 10], [3, 10], false, null]);
  });
});
