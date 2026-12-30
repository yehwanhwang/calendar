// 전체 점검(2026-12-30)에서 고친 서버 규칙: 겹친 저장, 반복 빼기·끝, 미리 알림, 혼자 쓰다 들어오기, 정리, 이름 가리기
import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { memoryService } from '../memory-service.js';
import { hideNames, showNames } from '../aiNames.js';
import { profilePrompt } from '../freetime.js';

const SITE = 'https://calendar.example/';
const DAY = 86400000;
const NAMES = { 1: '예환', 2: '수진' };

function setup(o = {}) {
  let clock = Date.parse('2026-12-28T00:00:00Z'); // 한국 오전 9시(월)
  const sent = [];
  const fetch = (req) => {
    if (req.url === 'https://kauth.kakao.com/oauth/token') return { code: 200, text: JSON.stringify({ access_token: `at-${req.payload.code}` }) };
    if (req.url === 'https://kapi.kakao.com/v2/user/me') {
      const n = req.headers.Authorization.replace('Bearer at-u', '');
      return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: NAMES[n] ?? `사람${n}` } } }) };
    }
    if (req.url.startsWith('https://fcm.googleapis.com/')) {
      const m = JSON.parse(req.payload).message;
      sent.push({ to: m.token, title: m.notification?.title ?? m.data?.title, body: m.notification?.body ?? m.data?.body });
      return { code: 200, text: '{}' };
    }
    return { code: 404, text: '' };
  };
  const m = memoryService({ fetch, now: () => clock, props: { KAKAO_REST_KEY: 'REST', SITE_URL: SITE }, fcmAccess: async () => ({ accessToken: 'x', projectId: 'p' }), ...o });
  const call = (fn, token, p = {}) => m.call({ fn, token, p });
  const ok = async (fn, token, p) => {
    const r = await call(fn, token, p);
    if (!r.ok) throw new Error(`${fn}: ${r.error}`);
    return r.data;
  };
  const login = async (n) => (await ok('login', undefined, { code: `u${n}`, redirect_uri: SITE })).token;
  return { ...m, sent, call, ok, login, tick: (ms) => (clock += ms), at: (iso) => (clock = Date.parse(iso)) };
}
async function pair(s) {
  const a = await s.login(1);
  const b = await s.login(2);
  const { couple } = await s.ok('createCouple', a);
  await s.ok('joinCouple', b, { code: couple.inviteCode });
  return { a, b, id: couple.id };
}
/** 새 화면이 보내는 모양(새 칸을 늘 적는다) */
const ev = (over = {}) => ({
  id: crypto.randomUUID(), title: '브런치', categoryId: null, startDate: '2027-01-04', endDate: '2027-01-04', startTime: null, endTime: null,
  repeat: 'none', repeatDays: [], memo: '', checklist: [], starred: false, place: '', remind: null, repeatEvery: 1, repeatUntil: null, skipDates: [], ...over,
});
const line = (id, text, done = false) => ({ id: `check-${id}`, text, done, doneBy: null });

describe('겹친 저장', () => {
  it('편집 화면을 연 사이 상대가 넣은 준비물·시간이 남고, 내가 바꾼 칸만 바뀐다', async () => {
    const s = setup();
    const { a, b } = await pair(s);
    const e = ev({ checklist: [line('c1', '물')] });
    await s.ok('saveEvent', a, { event: e, base: null });
    // 상대: 준비물 추가·시간 바꿈
    await s.ok('saveEvent', b, { event: { ...e, startTime: '10:00', checklist: [line('c1', '물', true), line('c2', '김밥')] }, base: e });
    // 나: 그 전 모습에서 제목만
    const saved = await s.ok('saveEvent', a, { event: { ...e, title: '늦은 브런치' }, base: e });
    expect(saved).toMatchObject({ title: '늦은 브런치', startTime: '10:00' });
    expect(saved.checklist.map((c) => [c.text, c.done])).toEqual([['물', true], ['김밥', false]]);
  });
  it('base 없는 옛 앱은 통째로 바꾸되 모르는 칸은 남는다', async () => {
    const s = setup();
    const { a, b } = await pair(s);
    const e = ev({ place: '강남역', remind: 1440 });
    await s.ok('saveEvent', a, { event: e, base: null });
    const { place, remind, repeatEvery, repeatUntil, skipDates, starred, ...old } = e;
    expect(await s.ok('saveEvent', b, { event: { ...old, title: '점심' } })).toMatchObject({ title: '점심', place: '강남역', remind: 1440 });
    expect((await s.ok('saveEvent', a, { event: { ...e, place: '', remind: null }, base: e })).place).toBeUndefined();
  });
  it('같은 새 일정을 다시 보내면 그대로, 상대가 지운 일정을 고치면 알려 준다(할 일은 다시 만든다)', async () => {
    const s = setup();
    const { a, b } = await pair(s);
    const e = ev();
    await s.ok('saveEvent', a, { event: e, base: null });
    await s.ok('saveEvent', b, { event: { ...e, title: '바뀜' }, base: e });
    expect((await s.ok('saveEvent', a, { event: e, base: null })).title).toBe('바뀜');
    await s.ok('deleteEvent', b, { id: e.id });
    expect((await s.call('saveEvent', a, { event: { ...e, memo: 'x' }, base: e })).error).toBe('event_gone');
    const todo = (await s.ok('sync', a)).changes.categories.find((c) => c.kind === 'todo');
    const t = ev({ categoryId: todo.id, title: '할 일', checklist: [line('t1', '빨래')] });
    await s.ok('saveEvent', a, { event: t, base: null });
    await s.ok('deleteEvent', a, { id: t.id });
    expect((await s.ok('saveEvent', a, { event: t, base: { ...t, checklist: [] } })).checklist).toHaveLength(1);
  });
  it('반응·하트는 같은 것을 다시 보내도 뒤집히지 않고, 메모도 손댄 칸만', async () => {
    const s = setup();
    const { a, b } = await pair(s);
    const e = ev();
    await s.ok('saveEvent', a, { event: e, base: null });
    const c = await s.ok('addComment', a, { id: crypto.randomUUID(), eventId: e.id, body: '좋아' });
    const on = await s.ok('toggleReaction', b, { commentId: c.id, emoji: '👍', on: true });
    expect(await s.ok('toggleReaction', b, { commentId: c.id, emoji: '👍', on: true })).toEqual(on);
    const m = { id: crypto.randomUUID(), title: '장보기', body: '우유', categoryId: null };
    await s.ok('saveMemo', a, { memo: m });
    await s.ok('saveMemo', b, { memo: { ...m, body: '우유 계란' }, base: m });
    expect(await s.ok('saveMemo', a, { memo: { ...m, title: '주말 장보기' }, base: m })).toMatchObject({ title: '주말 장보기', body: '우유 계란' });
  });
});

describe('일정 미리 알림', () => {
  it('때가 되면 두 사람에게 한 번, 내 카테고리 일정은 나에게만, 지난 것은 알리지 않는다', async () => {
    const s = setup();
    const { a, b, id } = await pair(s);
    await s.ok('savePush', a, { subscription: { fcmToken: 'phone-a-token-0000000000' } });
    await s.ok('savePush', b, { subscription: { fcmToken: 'phone-b-token-0000000000' } });
    expect(s.alarms.has(id)).toBe(false);
    const e = ev({ title: '치과', startDate: '2026-12-29', endDate: '2026-12-29', startTime: '14:00', remind: 60, place: '강남역' });
    await s.ok('saveEvent', a, { event: e, base: null });
    expect(s.alarms.get(id)).toBe(Date.parse('2026-12-29T13:00:00+09:00'));
    s.sent.length = 0;
    s.at('2026-12-29T13:00:01+09:00');
    await s.ring();
    expect(s.sent.map((x) => x.to).sort()).toEqual(['phone-a-token-0000000000', 'phone-b-token-0000000000']);
    expect(s.sent[0].body).toBe('1시간 뒤예요 · 14:00 · 강남역');
    await s.coupleApp(id).internal.fireReminds();
    expect(s.sent).toHaveLength(2);
    // 내 카테고리 + 매주, 이번 주는 뺀 날
    const mine = (await s.ok('sync', a)).changes.categories.find((c) => c.owner === 'a');
    await s.ok('saveEvent', a, { event: ev({ title: '운동', categoryId: mine.id, startDate: '2026-12-30', endDate: '2026-12-30', repeat: 'weekly', remind: 0, skipDates: ['2026-12-30'] }), base: null });
    expect(s.alarms.get(id)).toBe(Date.parse('2027-01-06T09:00:00+09:00') > Date.parse('2026-12-29T13:00:01+09:00') + 7 * DAY ? Date.parse('2026-12-29T13:00:01+09:00') + 7 * DAY : Date.parse('2027-01-06T09:00:00+09:00'));
    s.sent.length = 0;
    s.at('2027-01-06T09:00:05+09:00');
    await s.ring();
    expect(s.sent.map((x) => x.to)).toEqual(['phone-a-token-0000000000']);
  });
  it('로그아웃하면 그 기기로는 오지 않는다', async () => {
    const s = setup();
    const { a, id } = await pair(s);
    await s.ok('savePush', a, { subscription: { fcmToken: 'phone-a-token-0000000000' } });
    await s.ok('removePush', a, { fcmToken: 'phone-a-token-0000000000' });
    expect(s.couples.get(id).store.rows('pushsubs').filter((r) => !r.deleted)).toHaveLength(0);
  });
});

describe('혼자 쓰다가 초대받기', () => {
  it('고르기 전에는 막고, 가져가기를 고르면 일정·메모·사진이 따라가고, 해제 뒤 새로 만들면 혼자 쓰던 것으로 돌아온다', async () => {
    const s = setup();
    const a = await s.login(1);
    const b = await s.login(2);
    const mine = (await s.ok('createCouple', a)).couple;
    const cat = (await s.ok('sync', a)).changes.categories.find((c) => c.kind === 'event');
    const e = ev({ title: '혼자 등산', categoryId: cat.id });
    await s.ok('saveEvent', a, { event: e, base: null });
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)]);
    const [f, t] = [(await s.upload(`Bearer ${a}`, jpeg)).data.id, (await s.upload(`Bearer ${a}`, jpeg)).data.id];
    await s.ok('saveDiary', a, { post: { id: crypto.randomUUID(), date: '2026-12-20', body: '정상', photos: [{ f, t, w: 10, h: 10 }] } });
    expect((await s.download(`Bearer ${a}`, f, 'photoInfo')).ok).toBe(true);
    const other = (await s.ok('createCouple', b)).couple;
    expect((await s.call('joinCouple', a, { code: mine.inviteCode, solo: 'bring' })).error).toBe('invite_own');
    expect((await s.call('joinCouple', a, { code: other.inviteCode })).error).toBe('solo_exists');
    await s.ok('joinCouple', a, { code: other.inviteCode, solo: 'bring' });
    await s.settle();
    const got = (await s.ok('sync', a)).changes;
    expect(got.events.map((x) => x.title)).toEqual(['혼자 등산']);
    expect(got.categories.find((c) => c.id === got.events[0].categoryId)).toMatchObject({ owner: 'b' });
    expect(got.diary).toHaveLength(1);
    expect((await s.download(`Bearer ${b}`, f, 'photoInfo')).ok).toBe(true);
    // 연결 해제 → 새 캘린더 만들기 = 접어 둔 혼자 쓰던 캘린더
    await s.ok('leaveCouple', a);
    expect((await s.ok('me', a)).parked).toBe(true);
    expect((await s.ok('createCouple', a)).couple.id).toBe(mine.id);
    expect((await s.ok('sync', a)).changes.events.map((x) => x.title)).toEqual(['혼자 등산']);
  });
  it('두고 가기를 고르면 새 캘린더에는 들어가지 않는다', async () => {
    const s = setup();
    const a = await s.login(1);
    const b = await s.login(2);
    await s.ok('createCouple', a);
    await s.ok('saveEvent', a, { event: ev(), base: null });
    const other = (await s.ok('createCouple', b)).couple;
    await s.ok('joinCouple', a, { code: other.inviteCode, solo: 'leave' });
    expect((await s.ok('sync', a)).changes.events).toHaveLength(0);
  });
});

describe('매일 정리·로그인 기한', () => {
  it('오래된 알림 기록과 어디에도 안 붙은 사진만 치운다', async () => {
    const s = setup();
    const { a, id } = await pair(s);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)]);
    const up = async () => (await s.upload(`Bearer ${a}`, jpeg)).data.id;
    const [f, t, x] = [await up(), await up(), await up()];
    await s.ok('saveDiary', a, { post: { id: crypto.randomUUID(), date: '2026-12-20', body: '', photos: [{ f, t, w: 1, h: 1 }] } });
    s.tick(3 * DAY);
    expect(await s.coupleApp(id).internal.tidy()).toEqual({ activity: 0, photos: 0 });
    s.tick(200 * DAY);
    const r = await s.coupleApp(id).internal.tidy();
    expect(r.photos).toBe(1);
    expect(r.activity).toBeGreaterThan(0);
    expect([...s.photos(id).map.keys()].sort()).toEqual([f, t].sort());
    expect(s.photos(id).map.has(x)).toBe(false);
  });
  it('계속 쓰면 로그인 기한이 늘어난다', async () => {
    const s = setup();
    const { a } = await pair(s);
    for (let i = 0; i < 5; i++) {
      s.tick(300 * DAY);
      expect((await s.call('me', a)).ok).toBe(true);
    }
    s.tick(400 * DAY);
    expect((await s.call('me', a)).error).toBe('not_authenticated');
  });
});

describe('AI 에 이름을 보내지 않기', () => {
  const names = { a: '황예환', b: '수진' };
  it('이름을 가리고, 답에서는 조사까지 맞춰 되돌린다', () => {
    expect(hideNames('예환이랑 수진 생일', names)).toBe('[A]이랑 [B] 생일');
    expect(showNames('[A]은 쉬고 [B]이 일해요', { a: '지우', b: '하늘' })).toBe('지우는 쉬고 하늘이 일해요');
    expect(showNames('[B]님이 쉬는 날', names)).toBe('수진님이 쉬는 날');
  });
  it('쉬는 날 프로필 요청에 이름이 없다', () => {
    const cats = [{ id: 'c1', name: '예환', owner: 'a', kind: 'event' }];
    const events = [{ ...ev({ title: '수진 휴무', categoryId: 'c1', startDate: '2026-12-01', endDate: '2026-12-01' }) }];
    expect(JSON.stringify(profilePrompt({ events, categories: cats, today: '2026-12-28', names }))).not.toMatch(/예환|수진/);
  });
});
