// 탭 달력(직접 만드는 달력): 종류 셋(기본 달력 · 원 찍는 달력 · 생리 주기), 넣고 빼기, 상대 것도 고치기, 날짜 아래 원, 찍을 것 여러 개(예전 달력), 각자·함께, 쉬는 날 찾기에 쓰기, 순서·숨기기, 스티커 떼기, 옛 앱과 함께 쓰기.
import { describe, expect, it } from 'vitest';
import { memoryService } from '../memory-service.js';
import { busyDays, calTabsOf, shownTabs, tabBars, tabDayLabel, tabDots, tabSummary } from '../../src/lib/calTabs.ts';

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
  const cats = async (t) => (await call('sync', t)).data.changes.categories;
  return { call, login, members, cats };
}
async function couple(s) {
  const a = await s.login(1);
  const made = await s.call('createCouple', a, { name: '지우' });
  const b = await s.login(2);
  await s.call('joinCouple', b, { code: made.data.couple.inviteCode, name: '하늘' });
  return { a, b };
}

describe('탭 달력', () => {
  it('미리 들어 있는 달력은 없고, 예전에 해 둔 밑줄·생리 기록이 있는 것만 달력으로 이어 보인다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    expect(calTabsOf(await s.members(a))).toEqual([]);
    expect((await s.call('setCalDays', a, { id: 'work', add: ['2026-12-24'] })).error).toBe('not_found');
    // 이름이 '출근'이어도 보통 달력이다(이름으로 알아채지 않는다)
    expect((await s.call('saveCalTab', a, { tab: { id: 'work', name: '출근', kind: 'mark' } })).error).toBe('bad_input:id');
    await s.call('setMarks', a, { add: ['2026-12-15'], name: '회사' });
    expect(calTabsOf(await s.members(b))).toEqual([{ id: 'work', name: '회사', kind: 'mark', color: 'blue', busy: true }]);
    await s.call('setMarks', b, { periodAdd: ['2026-12-20'] });
    expect(calTabsOf(await s.members(b)).map((t) => [t.id, t.kind])).toEqual([
      ['work', 'mark'],
      ['period', 'period'],
    ]);
  });

  it('내 것·상대 것을 넣고 빼고, 옛 앱의 setMarks 와 섞여도 남는다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('setMarks', a, { add: ['2026-12-24', '2026-12-26'] });
    await s.call('saveCalTab', a, { tab: { id: 'tab-000001', name: '수영', kind: 'mark' } });
    await s.call('setCalDays', b, { id: 'tab-000001', add: ['2026-12-25'] });
    // 상대가 넣은 것을 내가 빼고, 상대 것에 넣는다
    await s.call('setCalDays', b, { id: 'work', partner: true, remove: ['2026-12-26'], add: ['2026-12-28'] });
    // 옛 앱이 스티커를 붙여도 직접 만든 달력 날짜는 그대로
    await s.call('setMarks', b, { set: { '2026-12-25': ['🎂'] } });
    await s.call('savePrefs', b, { prefs: { hidden: [] } });
    const [ma, mb] = await s.members(a);
    expect(ma.prefs.marks.dates).toEqual(['2026-12-24', '2026-12-28']);
    expect(mb.prefs.marks.cals).toEqual({ 'tab-000001': ['2026-12-25'] });
    expect(calTabsOf([ma, mb]).map((t) => t.name)).toEqual(['출근', '수영']);
    expect((await s.call('setCalDays', a, { id: 'work', add: ['12/24'] })).error).toBe('bad_input:add');
  });

  it('찍을 것 여러 개: 하루에 하나, 다른 것을 찍으면 바뀌고, 없앤 것의 날은 지워진다', async () => {
    const s = setup();
    const { a } = await couple(s);
    const tab = { id: 'tab-000002', name: '근무', kind: 'mark' };
    // 한 가지로 쓰다가 여러 가지로 나눠도 넣어 둔 날은 첫 번째 것으로 남는다
    await s.call('saveCalTab', a, { tab });
    await s.call('setCalDays', a, { id: tab.id, add: ['2026-12-01'] });
    const items = [
      { id: '0', name: '주간' },
      { id: '1', name: '야간' },
      { id: '2', name: '비번', rest: true },
    ];
    const saved = (await s.call('saveCalTab', a, { tab: { ...tab, items, busy: true } })).data.members;
    expect(calTabsOf(saved)[0]).toEqual({
      ...tab,
      color: 'blue',
      busy: true,
      items: [
        { id: '0', name: '주간', color: 'blue' },
        { id: '1', name: '야간', color: 'green' },
        { id: '2', name: '비번', color: 'orange', rest: true },
      ],
    });
    await s.call('setCalDays', a, { id: tab.id, item: '1', add: ['2026-12-01', '2026-12-02'] });
    await s.call('setCalDays', a, { id: tab.id, item: '2', add: ['2026-12-03'] });
    await s.call('setCalDays', a, { id: tab.id, add: ['2026-12-04'] });
    let list = await s.members(a);
    expect(list[0].prefs.marks.cals).toEqual({ 'tab-000002': ['2026-12-04'], 'tab-000002.1': ['2026-12-01', '2026-12-02'], 'tab-000002.2': ['2026-12-03'] });
    expect(tabBars(calTabsOf(list)[0], list, list[0].userId, '2026-12-23').map((x) => [x.date.slice(8), x.event.title, x.color])).toEqual([
      ['04', '주간', 'blue'],
      ['01', '야간', 'green'],
      ['02', '야간', 'green'],
      ['03', '비번', 'orange'],
    ]);
    expect(tabSummary(calTabsOf(list)[0], list, list[0].userId, '2026-12', '2026-12-23')).toBe('주간 1 · 야간 2 · 비번 1');
    // 일정 달력의 고른 날 한 줄: 내 것만 있으면 달력 이름 + 찍은 것
    expect(tabDayLabel(calTabsOf(list)[0], list, list[0].userId, '2026-12-02')).toBe('근무 야간');
    expect(tabDayLabel(calTabsOf(list)[0], list, list[1].userId, '2026-12-02')).toBe('지우 야간');
    // 쉬는 날로 표시한 것(비번)은 바쁜 날에서 뺀다
    expect(busyDays(list, list[0].userId)).toEqual(['2026-12-01', '2026-12-02', '2026-12-04']);
    expect(busyDays(list, list[1].userId)).toEqual([]);
    // 빼기는 찍힌 것이 무엇이든
    await s.call('setCalDays', a, { id: tab.id, remove: ['2026-12-02'] });
    // 야간을 없애면 그 날들도 지워진다
    await s.call('saveCalTab', a, { tab: { ...tab, items: [items[0], items[2]], busy: true } });
    list = await s.members(a);
    expect(list[0].prefs.marks.cals).toEqual({ 'tab-000002': ['2026-12-04'], 'tab-000002.2': ['2026-12-03'] });
    expect((await s.call('setCalDays', a, { id: tab.id, item: '1', add: ['2026-12-09'] })).error).toBe('not_found');
    expect((await s.call('saveCalTab', a, { tab: { ...tab, items: Array.from({ length: 9 }, (_, i) => ({ id: String(i), name: `것${i}` })) } })).error).toBe('bad_input:too_many');
  });

  it('함께 쓰는 달력: 누가 넣었든 한 기록이고, 쉬는 날 찾기에 쓰면 두 사람 모두 바쁜 날', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    const tab = { id: 'tab-000003', name: '당번', kind: 'mark', who: 'together', busy: true, items: [{ id: '0', name: '분리수거' }, { id: '1', name: '장보기' }] };
    await s.call('saveCalTab', a, { tab });
    await s.call('setCalDays', a, { id: tab.id, add: ['2026-12-24'] });
    // 상대가 같은 날 다른 것을 찍으면 바뀐다(하루에 하나)
    await s.call('setCalDays', b, { id: tab.id, item: '1', add: ['2026-12-24', '2026-12-25'] });
    let list = await s.members(a);
    expect([list[0].prefs.marks.cals, list[1].prefs.marks.cals]).toEqual([undefined, { 'tab-000003.1': ['2026-12-24', '2026-12-25'] }]);
    // 막대는 사람 이름 없이 찍은 것 이름, 누가 보든 같은 색
    expect(tabBars(calTabsOf(list)[0], list, list[0].userId, '2026-12-23').map((x) => [x.event.title, x.color])).toEqual([
      ['장보기', 'green'],
      ['장보기', 'green'],
    ]);
    expect(busyDays(list, list[0].userId)).toEqual(['2026-12-24', '2026-12-25']);
    // 상대가 넣은 것을 내가 뺀다
    await s.call('setCalDays', a, { id: tab.id, remove: ['2026-12-25'] });
    list = await s.members(a);
    expect(list[1].prefs.marks.cals).toEqual({ 'tab-000003.1': ['2026-12-24'] });
    // 쉬는 날 찾기: 그 달에 넣은 날은 일하는 날, 안 넣은 날은 쉬는 날
    const days = (await s.call('freeDays', a, { from: '2026-12-24', to: '2026-12-26' })).data.days.map((d) => d.date);
    expect(days).not.toContain('2026-12-24');
    expect(days).toContain('2026-12-26');
  });

  it('기본 달력: tab 표시가 붙은 카테고리 하나가 달력 하나다. 일정은 보통 일정 그대로 넣는다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    const cat = { id: 'cat-000001', name: '근무', color: 'indigo', owner: 'both', kind: 'event', notify: false, sort: 9, tab: true };
    expect((await s.call('saveCategory', a, { category: cat })).data).toEqual(cat);
    await s.call('saveCalTab', a, { tab: { id: 'tab-000001', name: '운동', kind: 'mark' } });
    const tabs = async () => calTabsOf(await s.members(a), await s.cats(a));
    // 만든 순서대로, 이름·색은 카테고리 것
    expect(await tabs()).toEqual([
      { id: 'cat-000001', name: '근무', kind: 'events', color: 'indigo' },
      { id: 'tab-000001', name: '운동', kind: 'mark', color: 'blue' },
    ]);
    // 날짜를 찍는 규칙은 기본 달력을 보지 않는다
    expect(calTabsOf(await s.members(a)).map((t) => t.id)).toEqual(['tab-000001']);
    expect((await s.call('setCalDays', a, { id: cat.id, add: ['2026-12-24'] })).error).toBe('bad_input:kind');
    expect((await s.call('deleteCalTab', a, { id: cat.id })).error).toBe('bad_input:kind');
    expect((await s.call('saveCalTab', a, { tab: { id: 'cat-000009', name: '없는', kind: 'events' } })).error).toBe('bad_input:kind');
    // 일정은 보통 일정으로 넣는다
    const ev = { id: 'evt-000001', title: '출근', categoryId: cat.id, startDate: '2026-12-24', endDate: '2026-12-24', startTime: null, endTime: null, repeat: 'none', repeatDays: [], memo: '', checklist: [] };
    expect((await s.call('saveEvent', a, { event: ev })).ok).toBe(true);
    // 순서를 바꾸고 탭 줄에서 숨긴다(상대가 해도)
    await s.call('orderCalTabs', b, { ids: ['tab-000001', cat.id] });
    await s.call('saveCalTab', b, { tab: { id: cat.id, hidden: true } });
    expect(await tabs()).toEqual([
      { id: 'tab-000001', name: '운동', kind: 'mark', color: 'blue' },
      { id: 'cat-000001', name: '근무', kind: 'events', color: 'indigo', hidden: true },
    ]);
    // 이름·색은 카테고리를 고치면 따라온다. tab 을 보내지 않는 옛 앱이 고쳐도 탭 달력으로 남는다
    const { tab: _t, ...old } = cat;
    await s.call('saveCategory', b, { category: { ...old, name: '회사', color: 'teal' } });
    expect((await tabs())[1]).toEqual({ id: 'cat-000001', name: '회사', kind: 'events', color: 'teal', hidden: true });
    // 탭 달력에서 빼면(tab: false) 보통 카테고리가 되고, 달력을 지우면(일정은 옮긴다) 목록에서 빠진다
    await s.call('saveCategory', a, { category: { ...cat, tab: false } });
    expect((await tabs()).map((t) => t.id)).toEqual(['tab-000001']);
    await s.call('saveCategory', a, { category: cat });
    const to = (await s.cats(a)).find((c) => c.kind === 'event' && !c.tab);
    await s.call('deleteCategory', a, { id: cat.id, moveTo: to.id });
    expect((await tabs()).map((t) => t.id)).toEqual(['tab-000001']);
    expect((await s.call('sync', a)).data.changes.events.find((e) => e.id === ev.id).categoryId).toBe(to.id);
  });

  it('원 찍는 달력·생리 달력은 날짜 아래 원으로 그린다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    await s.call('saveCalTab', a, { tab: { id: 'tab-000001', name: '운동', kind: 'mark' } });
    await s.call('setCalDays', a, { id: 'tab-000001', add: ['2026-12-24', '2026-12-25'] });
    await s.call('setCalDays', b, { id: 'tab-000001', add: ['2026-12-25'] });
    let list = await s.members(a);
    let dots = tabDots(calTabsOf(list)[0], list, list[0].userId, '2026-12-23');
    // 각자 쓰는 달력을 둘 다 쓰면 내 원 + 상대 원(회색)
    expect(dots.get('2026-12-24').map((d) => d.kind)).toEqual(['mine']);
    expect(dots.get('2026-12-25').map((d) => [d.kind, d.color])).toEqual([['mine', 'blue'], ['theirs', 'gray']]);
    // 함께 쓰는 달력은 누가 찍든 원 하나
    await s.call('saveCalTab', a, { tab: { id: 'tab-000002', name: '영양제', kind: 'mark', who: 'together' } });
    await s.call('setCalDays', b, { id: 'tab-000002', add: ['2026-12-24'] });
    await s.call('setCalDays', a, { id: 'tab-000002', add: ['2026-12-24'] });
    list = await s.members(a);
    expect(tabDots(calTabsOf(list)[1], list, list[0].userId, '2026-12-23').get('2026-12-24').map((d) => d.kind)).toEqual(['mine']);
    // 생리 달력: 날마다 하나, 생리·예정·가임기·배란일
    await s.call('saveCalTab', a, { tab: { id: 'period', name: '생리', kind: 'period' } });
    await s.call('setCalDays', b, { id: 'period', add: ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-29', '2026-11-30', '2026-12-01'] });
    list = await s.members(a);
    dots = tabDots(calTabsOf(list).find((t) => t.kind === 'period'), list, list[0].userId, '2026-12-23');
    expect(dots.get('2026-11-29')).toEqual([{ kind: 'rec', color: 'red', label: '생리' }]);
    expect(dots.get('2026-12-27').map((d) => d.kind)).toEqual(['pred']);
    expect(dots.get('2026-12-13').map((d) => d.kind)).toEqual(['ovul']);
    expect(dots.get('2026-12-10').map((d) => d.kind)).toEqual(['fertile']);
    expect([...dots.values()].every((l) => l.length === 1)).toBe(true);
  });

  it('순서를 바꾸고 숨긴다. 달력은 여섯 개를 넘겨도 만들 수 있다', async () => {
    const s = setup();
    const { a, b } = await couple(s);
    for (let i = 1; i <= 8; i++) expect((await s.call('saveCalTab', a, { tab: { id: `tab-00001${i}`, name: `달력${i}`, kind: 'mark' } })).ok).toBe(true);
    await s.call('orderCalTabs', b, { ids: ['tab-000018', 'tab-000011'] });
    await s.call('saveCalTab', b, { tab: { id: 'tab-000012', name: '달력2', kind: 'mark', hidden: true } });
    const tabs = calTabsOf(await s.members(a));
    expect(tabs.map((t) => t.name)).toEqual(['달력8', '달력1', '달력2', '달력3', '달력4', '달력5', '달력6', '달력7']);
    expect(shownTabs(tabs).map((t) => t.name)).not.toContain('달력2');
    expect(shownTabs(tabs, 'tab-000012').map((t) => t.name)).toContain('달력2');
    // 색은 겹치지 않게 돌아가며
    expect(new Set(tabs.map((t) => t.color)).size).toBe(8);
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
    await s.call('saveCalTab', b, { tab: { id: 'work', name: '회사', kind: 'mark', busy: true } });
    let list = await s.members(a);
    expect(calTabsOf(list).map((t) => t.name)).toEqual(['회사']);
    // 옛 앱이 읽는 이름도 같이 바뀐다
    expect(list.map((m) => [m.prefs.marks.name, m.prefs.marks.work])).toEqual([['회사', true], ['회사', true]]);
    // 각자 쓰는 달력을 둘 다 쓰면 막대에 사람 이름, 내 것 먼저
    expect(tabBars(calTabsOf(list)[0], list, list[0].userId, '2026-12-23').map((x) => [x.event.title, x.color])).toEqual([
      ['지우', 'blue'],
      ['하늘', 'gray'],
    ]);
    expect(tabSummary(calTabsOf(list)[0], list, list[0].userId, '2026-12', '2026-12-23')).toBe('지우 1 · 하늘 1');
    expect(tabDayLabel(calTabsOf(list)[0], list, list[0].userId, '2026-12-24')).toBe('지우 회사');
    await s.call('deleteCalTab', a, { id: 'work' });
    list = await s.members(a);
    expect(calTabsOf(list)).toEqual([]);
    expect(list.map((m) => m.prefs.marks.dates)).toEqual([[], []]);
    expect(list[1].prefs.marks.days).toEqual({ '2026-12-25': ['🎂'] });
    expect((await s.call('saveCalTab', a, { tab: { id: 'tab-000001', name: '  ', kind: 'mark' } })).error).toBe('bad_input:name');
  });
});
