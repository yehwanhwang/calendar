// 탭 달력(출근·생리·직접 만든 달력): 넣고 빼기, 상대 것도 고치기, 스티커 떼기, 달력 만들기·지우기, 옛 앱과 함께 쓰기.
import { describe, expect, it } from 'vitest';
import { memoryService } from '../memory-service.js';
import { calTabsOf, tabBars } from '../../src/lib/calTabs.ts';

const SITE = 'https://calendar.example/';
function setup() {
  const fetch = (req) => {
    if (req.url === 'https://kauth.kakao.com/oauth/token') return { code: 200, text: JSON.stringify({ access_token: `at-${req.payload.code}` }) };
    if (req.url === 'https://kapi.kakao.com/v2/user/me') {
      const n = req.headers.Authorization.replace(/^Bearer (at|app)-u/, '');
      return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: `사용자${n}` } } }) };
    }
    return { code: 404, text: '' };
  };
  const m = memoryService({ fetch, now: () => Date.parse('2026-12-23T00:00:00Z'), props: { KAKAO_REST_KEY: 'REST', SITE_URL: SITE } });
  const call = (fn, token, p = {}) => m.call({ fn, token, p });
  const login = async (n) => (await call('login', undefined, { code: `u${n}`, redirect_uri: SITE })).data.token;
  const members = async (t) => (await call('sync', t)).data.changes.members.sort((x, y) => (x.role < y.role ? -1 : 1));
  return { call, login, members };
}
async function couple(s) {
  const a = await s.login(1);
  const made = await s.call('createCouple', a, { name: '지우' });
  const b = await s.login(2);
  await s.call('joinCouple', b, { code: made.data.couple.inviteCode, name: '하늘' });
  return { a, b };
}

describe('탭 달력', () => {
  it('처음에는 없고, 예전에 해 둔 밑줄·생리 기록이 있으면 출근·생리 두 달력이 생긴다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    expect(calTabsOf(await s.members(a))).toEqual([]);
    expect((await s.call('setCalDays', a, { id: 'work', add: ['2026-12-24'] })).error).toBe('not_found');
    await s.call('setMarks', a, { add: ['2026-12-15'], name: '회사' });
    expect(calTabsOf(await s.members(b)).map((t) => [t.id, t.name, t.kind])).toEqual([
      ['work', '회사', 'mark'],
      ['period', '생리', 'period'],
    ]);
  });

  it('내 것·상대 것을 넣고 빼고, 옛 앱의 setMarks 와 섞여도 남는다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('saveCalTab', a, { tab: { id: 'tab-000001', name: '수영', kind: 'mark' } });
    await s.call('saveCalTab', a, { tab: { id: 'work', name: '출근', kind: 'mark' } });
    await s.call('setCalDays', a, { id: 'work', add: ['2026-12-24', '2026-12-26'] });
    await s.call('setCalDays', b, { id: 'tab-000001', add: ['2026-12-25'] });
    // 상대가 넣은 것을 내가 빼고, 상대 것에 넣는다
    await s.call('setCalDays', b, { id: 'work', partner: true, remove: ['2026-12-26'], add: ['2026-12-28'] });
    // 옛 앱이 스티커를 붙여도 직접 만든 달력 날짜는 그대로
    await s.call('setMarks', b, { set: { '2026-12-25': ['🎂'] } });
    await s.call('savePrefs', b, { prefs: { hidden: [] } });
    const [ma, mb] = await s.members(a);
    expect(ma.prefs.marks.dates).toEqual(['2026-12-24', '2026-12-28']);
    expect(mb.prefs.marks.cals).toEqual({ 'tab-000001': ['2026-12-25'] });
    expect(calTabsOf([ma, mb]).map((t) => t.name)).toEqual(['수영', '출근']);
    expect((await s.call('setCalDays', a, { id: 'work', add: ['12/24'] })).error).toBe('bad_input:add');
  });

  it('생리는 두 사람이 하나의 기록으로 쓴다: 누가 넣었든 뺄 수 있고 겹쳐 넣지 않는다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('saveCalTab', b, { tab: { id: 'period', name: '생리', kind: 'period' } });
    await s.call('setCalDays', b, { id: 'period', add: ['2026-12-20', '2026-12-21'] });
    await s.call('setCalDays', a, { id: 'period', add: ['2026-12-21', '2026-12-22'] });
    let [ma, mb] = await s.members(a);
    expect([ma.prefs.marks.period, mb.prefs.marks.period]).toEqual([['2026-12-22'], ['2026-12-20', '2026-12-21']]);
    await s.call('setCalDays', a, { id: 'period', remove: ['2026-12-21', '2026-12-22'] });
    [ma, mb] = await s.members(a);
    expect([ma.prefs.marks.period, mb.prefs.marks.period]).toEqual([undefined, ['2026-12-20']]);
    expect((await s.call('saveCalTab', a, { tab: { id: 'tab-000009', name: '또', kind: 'period' } })).error).toBe('bad_input:kind');
  });

  it('스티커: 상대가 붙인 것도 떼고, 합쳐서 세 개까지', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    const day = { date: '2026-12-25', on: true };
    await s.call('setSticker', b, { ...day, emoji: '🎂' });
    await s.call('setSticker', a, { ...day, emoji: '🎂' });
    await s.call('setSticker', a, { ...day, emoji: '🏃' });
    await s.call('setSticker', a, { ...day, emoji: '📚' });
    await s.call('setSticker', a, { ...day, emoji: '🍞' });
    let [ma, mb] = await s.members(a);
    expect([ma.prefs.marks.days, mb.prefs.marks.days]).toEqual([{ '2026-12-25': ['🏃', '📚'] }, { '2026-12-25': ['🎂'] }]);
    await s.call('setSticker', a, { date: '2026-12-25', emoji: '🎂', on: false });
    [ma, mb] = await s.members(a);
    expect(mb.prefs.marks.days).toEqual({});
    // 스티커만 붙여서는 탭 달력이 생기지 않는다
    expect(calTabsOf([ma, mb])).toEqual([]);
    expect((await s.call('setSticker', a, { ...day, emoji: '출근' })).error).toBe('bad_input:emoji');
  });

  it('이름을 바꾸고 지우면 두 사람이 넣은 날도 지워진다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('setMarks', a, { add: ['2026-12-24'] });
    await s.call('setMarks', b, { add: ['2026-12-25'], set: { '2026-12-25': ['🎂'] } });
    await s.call('saveCalTab', b, { tab: { id: 'work', name: '회사', kind: 'mark' } });
    let list = await s.members(a);
    expect(calTabsOf(list).map((t) => t.name)).toEqual(['회사', '생리']);
    expect(list.map((m) => m.prefs.marks.name)).toEqual(['회사', '회사']);
    // 둘 다 넣은 달력은 막대에 사람 이름, 내 것 먼저
    expect(tabBars(calTabsOf(list)[0], list, list[0].userId, '2026-12-23').map((x) => [x.event.title, x.color])).toEqual([
      ['지우', 'blue'],
      ['하늘', 'gray'],
    ]);
    await s.call('deleteCalTab', a, { id: 'work' });
    await s.call('deleteCalTab', a, { id: 'period' });
    list = await s.members(a);
    expect(calTabsOf(list)).toEqual([]);
    expect(list.map((m) => m.prefs.marks.dates)).toEqual([[], []]);
    expect(list[1].prefs.marks.days).toEqual({ '2026-12-25': ['🎂'] });
    expect((await s.call('saveCalTab', a, { tab: { id: 'tab-000001', name: '  ', kind: 'mark' } })).error).toBe('bad_input:name');
  });
});
