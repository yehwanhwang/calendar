// 탭 달력(직접 만드는 달력) 흐름: 글자 너비 탭 줄 · 찍을 것 골라 찍기 · 각자/함께 · 생리 · 달력 목록(순서·숨기기·새 달력) · 달력이 하나일 때와 많을 때 · 스티커.
// 사용: node tools/flow-tabs.mjs [dist] [캡처 폴더]
import { open } from './common.mjs';
const shots = process.argv[3];
const { page, base, wait, errors, close, clickText, text } = await open({ root: process.argv[2] || 'dist', port: 4321 });
let failed = 0;
const ok = (c, m) => {
  if (!c) failed++;
  console.log(c ? 'PASS' : 'FAIL', m);
};
const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
const day = (n) => new Date(Date.now() + 9 * 3600000 + n * 86400000).toISOString().slice(0, 10);
const bars = () => page.$$eval('.month-grid .bar', (l) => l.map((x) => x.textContent));
const tabs = () => page.$$eval('.cal-tabs-scroll button', (l) => l.map((x) => x.textContent).join());
const tab = (name) => clickText('.cal-tabs-scroll button', name);
const KEY = 'couple-calendar-demo-v10';
/** 미리보기 데이터의 달력 목록을 바꿔 다시 연다(달력이 많을 때·하나일 때·없을 때) */
const withTabs = async (fn) => {
  await page.evaluate(
    (key, src) => {
      const d = JSON.parse(localStorage.getItem(key));
      const t = d.members[0].prefs.calTabs;
      t.list = new Function('list', `return (${src})(list)`)(t.list);
      localStorage.setItem(key, JSON.stringify(d));
    },
    KEY,
    fn.toString(),
  );
  await page.reload({ waitUntil: 'networkidle0' });
  await wait(600);
};
// 이 달 안에서 근무가 비어 있는 날(예시는 오늘 -20일~+13일을 채워 둔다)
const month = day(0).slice(0, 7);
const empty = [-26, -25, -24, -23, -22, -21, 14, 15, 16, 17, 18, 19, 20].map(day).find((d) => d.startsWith(month));
const phone = { width: 390, height: 844, deviceScaleFactor: 2 };

await page.setViewport(phone);
await page.goto(base + '#/', { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await wait(700);
ok((await tabs()) === '일정,근무,운동,생리,당번', '탭 줄: 일정 + 만든 달력 넷');
ok(!!(await page.$('.cal-tabs-list')), '오른쪽 끝 목록 단추');
ok(!(await bars()).some((t) => /^(주간|야간|비번|생리|장보기)/.test(t)), '일정 달력에는 탭 달력이 안 보임');
await shot('01-일정');

// 찍을 것이 여럿인 달력: 고른 것을 날짜에 눌러 찍고, 다시 누르면 지우고, 다른 것이 찍힌 날은 바꾼다
await tab('근무');
await wait();
const first = await bars();
const n = first.length;
ok(['주간', '야간', '비번'].every((x) => first.includes(x)) && n > 0, `근무 막대 ${n}개(주간·야간·비번)`);
ok((await page.$eval('.tp-sub', (e) => e.textContent)).startsWith('이 달 주간 '), '이 달 셈이 찍을 것별로');
await shot('02-근무-찍을것-여럿');
await clickText('.tp-chip', '야간');
await wait();
const nights = async () => (await bars()).filter((t) => t === '야간').length;
const night0 = await nights();
await page.click(`[data-date="${empty}"]`);
await wait();
ok((await bars()).length === n + 1 && (await nights()) === night0 + 1, '야간을 고르고 빈 날을 누르면 야간이 찍힘');
await clickText('.tp-chip', '비번');
await wait();
await page.click(`[data-date="${empty}"]`);
await wait();
ok((await bars()).length === n + 1 && (await nights()) === night0, '다른 것을 고르고 누르면 바뀜(하루에 하나)');
await page.click(`[data-date="${empty}"]`);
await wait();
ok((await bars()).length === n, '같은 것을 다시 누르면 지워짐');

// 각자 쓰는 달력: 둘 다 쓰면 이름으로 나뉘고 상대 것도 넣고 뺀다
await tab('운동');
await wait();
ok((await bars()).includes('하늘') && (await bars()).includes('지우'), '각자 쓰는 달력은 이름으로 나뉨');
const theirs = (await bars()).filter((t) => t === '하늘').length;
await page.click(`[data-date="${empty}"]`);
await wait();
await page.click(`[data-date="${empty}"]`);
await wait();
await clickText('.tp-chip', '하늘');
await wait();
ok((await bars()).filter((t) => t === '하늘').length === theirs + 1, '상대 것 넣기');
await shot('03-운동-각자');
await clickText('.tp-chip', '하늘');
await wait();
ok((await bars()).filter((t) => t === '하늘').length === theirs, '상대 것 빼기');

// 함께 쓰는 달력: 사람 이름 없이 찍은 것 이름
await tab('당번');
await wait();
ok((await bars()).every((t) => t === '분리수거' || t === '장보기') && (await bars()).length > 0, '함께 쓰는 달력은 찍은 것 이름만');
await shot('04-당번-함께');

await tab('생리');
await wait();
ok((await bars()).some((t) => t === '배란일') && (await bars()).some((t) => t === '가임기'), '배란일·가임기');
await shot('05-생리');
const before = (await bars()).filter((t) => t === '생리').length;
await page.click(`[data-date="${day(0)}"]`);
await wait();
await clickText('.tp-chip', '이 날 시작했어요');
await wait();
ok((await page.$eval('.tp-sub', (e) => e.textContent)) === '생리 1일째', '오늘 시작 → 생리 1일째');
await clickText('.tp-chip', '기록 지우기');
await wait();
ok((await bars()).filter((t) => t === '생리').length === before, '기록 지우기');

// 달력 목록: 이 달 요약, 고르기, 순서·숨기기, 새 달력
await page.click('.cal-tabs-list');
await wait(500);
const rows = await page.$$eval('.cal-list .row', (l) => l.map((x) => x.textContent));
ok(rows.some((t) => /^근무주간 \d+ · 야간 \d+ · 비번 \d+/.test(t)) && rows.some((t) => /^생리예정 D-\d+/.test(t)), '목록에 달력마다 이 달 한 줄');
await shot('06-달력-목록');
await clickText('.sheet .tint-btn', '순서·숨기기');
await wait();
await page.click('[aria-label="당번 위로"]');
await wait();
await page.click('[aria-label="운동 탭 줄에 보이기"]');
await wait();
await shot('07-순서-숨기기');
await clickText('.sheet .tint-btn', '완료');
await wait();
await page.keyboard.press('Escape');
await wait(400);
ok((await tabs()) === '일정,근무,당번,생리', '숨긴 달력은 탭 줄에서 빠지고 순서가 바뀜');
await page.click('.cal-tabs-list');
await wait(500);
await clickText('.cal-list .row', '운동');
await wait(500);
ok((await tabs()).includes(',운동') && (await bars()).includes('지우'), '숨긴 달력도 목록에서 열 수 있음');

// 새 달력: 찍을 것 · 누구 기록 · 쉬는 날 찾기
await page.click('.cal-tabs-list');
await wait(500);
await clickText('.cal-list .row', '새 달력');
await wait(500);
await page.type('[aria-label="달력 이름"]', '학원');
await clickText('.cal-edit .row', '찍을 것 추가');
await wait();
await page.type('[aria-label="찍을 것 1"]', '수학');
await clickText('.cal-edit .row', '찍을 것 추가');
await wait();
await page.type('[aria-label="찍을 것 2"]', '영어');
await clickText('.cal-edit .segmented button', '함께');
await wait();
await shot('08-새-달력');
await clickText('.sheet .tint-btn', '추가');
await wait(600);
ok((await tabs()).includes('학원') && (await page.$$eval('.tp-chip', (l) => l.map((x) => x.textContent).join())) === '수학,영어', '만들면 바로 그 달력이 열리고 찍을 것 칩이 보임');
await page.click(`[data-date="${empty}"]`);
await wait();
ok((await bars()).join() === '수학', '새 달력에 찍기');

// 달력이 많을 때: 탭 줄은 옆으로 밀리고 목록 단추는 그대로
await withTabs((list) => [...list, ...['독서', '약', '물주기', '용돈', '산책', '청소'].map((name, i) => ({ id: `cal-more-${i}`, name, kind: 'mark', color: ['pink', 'indigo', 'mint', 'yellow', 'brown', 'green'][i] }))]);
const fit = await page.$eval('.cal-tabs-scroll', (e) => [e.scrollWidth > e.clientWidth, e.parentElement.querySelector('.cal-tabs-list').getBoundingClientRect().right <= window.innerWidth]);
ok(fit[0] && fit[1], '달력이 많으면 탭 줄이 옆으로 넘기고 목록 단추는 화면 안에');
await shot('09-달력-많을때');
await page.click('.cal-tabs-list');
await wait(500);
await shot('10-달력-많을때-목록');
await clickText('.cal-list .row', '청소');
await wait(500);
ok((await page.$eval('.cal-tabs-scroll button.on', (e) => e.getBoundingClientRect().right)) <= 390 - 48 - 20, '목록에서 고른 달력이 탭 줄에 보이게 밀림');

// 달력이 하나일 때, 없을 때
await withTabs((list) => list.filter((t) => t.id === 'cal-gym').map((t) => ({ ...t, hidden: false })));
ok((await tabs()) === '일정,운동', '달력이 하나여도 같은 모양');
await shot('11-달력-하나');
await withTabs(() => []);
ok(!(await page.$('.cal-tabs')), '만든 달력이 없으면 탭 줄이 없음');

await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await wait(600);
await page.evaluate((d) => document.querySelector(`[data-date="${d}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })), day(3));
await wait(500);
ok((await text('.sticker-sheet')).includes('🎂'), '상대가 붙인 스티커가 창에 보임');
await page.click('.sticker-on button');
await wait();
ok((await page.$$('.sticker-on button')).length === 0, '상대가 붙인 스티커도 떨어짐');
await page.keyboard.press('Escape');
await wait(400);

await page.goto(base + '#/settings', { waitUntil: 'networkidle0' });
await wait(500);
ok((await text('.screen')).includes('새 달력'), '설정에서도 새 달력');
await clickText('.row', '근무');
await wait(500);
await shot('12-달력-고치기');
await page.keyboard.press('Escape');
await wait(400);

await page.goto(base + '#/', { waitUntil: 'networkidle0' });
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await wait(600);
await tab('근무');
await wait(500);
await shot('13-넓은화면-근무');
await tab('생리');
await wait(500);
await shot('14-넓은화면-생리');

console.log('errors', errors);
await close();
process.exit(failed || errors.length ? 1 : 0);
