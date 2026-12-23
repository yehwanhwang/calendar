// 탭 달력(출근·생리) 흐름: 탭 바꾸기 · 눌러서 넣고 빼기 · 상대 것 · 생리 시작/지우기 · 스티커 붙이고 떼기 · 설정에서 달력 추가.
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
const tab = (name) => clickText('.cal-tabs button', name);
const phone = { width: 390, height: 844, deviceScaleFactor: 2 };

await page.setViewport(phone);
await page.goto(base + '#/', { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await wait(700);
ok((await page.$$eval('.cal-tabs button', (l) => l.map((x) => x.textContent).join())) === '일정,출근,생리', '탭 세 개');
ok(!(await bars()).some((t) => /^(출근|생리)/.test(t)), '일정 달력에는 출근·생리가 안 보임');
await shot('1-일정');

await tab('출근');
await wait();
const n = (await bars()).length;
ok(n > 0 && (await bars()).every((t) => t === '출근'), `출근 막대 ${n}개`);
// 비어 있는 날(오늘)을 눌러 넣고 다시 눌러 빼기
await page.click(`[data-date="${day(0)}"]`);
await wait();
ok((await bars()).length === n + 1, '누르면 들어감');
await page.click(`[data-date="${day(0)}"]`);
await wait();
ok((await bars()).length === n, '다시 누르면 빠짐');
await shot('2-출근');
await clickText('.tp-chip', '하늘');
await wait();
ok((await bars()).includes('하늘') && (await bars()).includes('지우'), '상대 것을 넣으면 이름으로 나뉨');
await shot('3-출근-둘');
await clickText('.tp-chip', '하늘');
await wait();

await tab('생리');
await wait();
ok((await bars()).some((t) => t === '배란일') && (await bars()).some((t) => t === '가임기'), '배란일·가임기');
await shot('4-생리');
const before = (await bars()).filter((t) => t === '생리').length;
await clickText('.tp-chip', '이 날 시작했어요');
await wait();
ok((await page.$eval('.tp-sub', (e) => e.textContent)) === '생리 1일째', '오늘 시작 → 생리 1일째');
await shot('5-생리-시작');
await clickText('.tp-chip', '기록 지우기');
await wait();
ok((await bars()).filter((t) => t === '생리').length === before, '기록 지우기');
await page.click('.tp-log');
await wait(500);
await shot('6-생리-지난기록');
await page.keyboard.press('Escape');
await wait(400);

await tab('일정');
await wait();
await page.evaluate((d) => document.querySelector(`[data-date="${d}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })), day(3));
await wait(500);
ok((await text('.sticker-sheet')).includes('🎂'), '상대가 붙인 스티커가 창에 보임');
await shot('7-스티커');
await page.click('.sticker-on button');
await wait();
ok((await page.$$('.sticker-on button')).length === 0, '상대가 붙인 스티커도 떨어짐');
await page.keyboard.press('Escape');
await wait(400);

await page.goto(base + '#/settings', { waitUntil: 'networkidle0' });
await wait(500);
await clickText('.row', '달력 추가');
await wait(500);
await page.type('[aria-label="달력 이름"]', '수영');
await shot('8-달력-추가');
await clickText('.sheet .tint-btn', '추가');
await wait(500);
await page.goto(base + '#/', { waitUntil: 'networkidle0' });
await wait(500);
ok((await page.$$('.cal-tabs button')).length === 4, '새 달력이 탭에');
await shot('9-탭-네개');

await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await wait(600);
await tab('생리');
await wait(500);
await shot('10-넓은화면-생리');
await tab('출근');
await wait(500);
await shot('11-넓은화면-출근');

console.log('errors', errors);
await close();
process.exit(failed || errors.length ? 1 : 0);
