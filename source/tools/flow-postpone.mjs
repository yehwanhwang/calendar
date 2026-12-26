// 할 일 미루기: 할 일을 누르면 내일·다음 주·날짜 고르기, 안내의 되돌리기. 사용: node tools/flow-postpone.mjs [dist] [캡처 폴더]
import { open } from './common.mjs';
const shots = process.argv[3];
const { page, base, wait, errors, close, text } = await open({ root: process.argv[2] || 'dist', port: 4323 });
let failed = 0;
const ok = (c, m) => {
  if (!c) failed++;
  console.log(c ? 'PASS' : 'FAIL', m);
};
const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
const day = (n) => new Date(Date.now() + 9 * 3600000 + n * 86400000).toISOString().slice(0, 10);
/** 저장된 할 일: 그 글이 들어 있는 날짜들 */
const where = (t) =>
  page.evaluate(
    (t) =>
      JSON.parse(localStorage.getItem('couple-calendar-demo-v11'))
        .events.filter((e) => e.checklist.some((c) => c.text === t))
        .map((e) => e.startDate)
        .join(),
    t,
  );
const rows = () => page.$$eval('.todo-card .todo-item .txt', (l) => l.map((x) => x.textContent));
/** 할 일을 눌러 단추를 펼치고 그 단추를 누른다 */
const open1 = async (t) => {
  await page.evaluate((t) => [...document.querySelectorAll('.todo-item button.txt')].find((r) => r.textContent === t).click(), t);
  await wait(150);
};
const next = async (t, label = '내일') => {
  await open1(t);
  await page.evaluate((l) => [...document.querySelectorAll('.todo-move button')].find((b) => b.textContent === l).click(), label);
  await wait();
};
const act = async (t) => {
  await page.evaluate((t) => [...document.querySelectorAll('button.toast-act')].find((b) => b.textContent === t).click(), t);
  await wait();
};

await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await page.goto(base + '#/', { waitUntil: 'networkidle0' });
await wait(700);
// 예시의 할 일은 하늘(상대) 것이다: 앱처럼 둘 다 쓰는 할 일로 바꿔 내 할 일도 넣을 수 있게
await page.evaluate(() => {
  const key = 'couple-calendar-demo-v11';
  const d = JSON.parse(localStorage.getItem(key));
  d.categories.find((c) => c.kind === 'todo').owner = 'both';
  localStorage.setItem(key, JSON.stringify(d));
});
await page.reload({ waitUntil: 'networkidle0' });
await wait(700);
// 고른 날을 한 번 더 누르면 그날 목록이 펼쳐진다
if (!(await page.$('.day-sheet.open'))) await page.click(`[data-date="${day(0)}"]`);
await wait(500);
for (const t of ['주유하기', '택배 보내기']) {
  await page.type('.todo-add input', t);
  await page.keyboard.press('Enter');
  await wait();
}
ok((await where('주유하기')) === day(0), '오늘 할 일로 들어감');
ok((await page.$$('.todo-item button.txt')).length === 2, '누를 수 있는 것은 안 끝난 내 할 일만(상대 것·끝난 것·준비물은 아님)');
await open1('주유하기');
ok((await page.$eval('.todo-move', (e) => e.innerText.replace(/\s+/g, ' '))) === '미루기 내일 다음 주 날짜 고르기', '누르면 단추 셋');
await shot('0-누른-때');
await open1('주유하기');
ok(!(await page.$('.todo-move')), '다시 누르면 접힘');
await next('주유하기');
ok((await where('주유하기')) === day(1) && !(await rows()).includes('주유하기'), '내일 단추를 누르면 내일로');
ok((await text()).includes('내일로 미뤘어요'), '안내');
await shot('1-미룬-뒤');
await act('되돌리기');
ok((await where('주유하기')) === day(0), '되돌리면 오늘로');
ok((await rows()).indexOf('주유하기') < (await rows()).indexOf('택배 보내기'), '원래 자리로');
await next('주유하기', '다음 주');
ok((await where('주유하기')) === day(7), '다음 주 단추를 누르면 이레 뒤로');
await act('되돌리기');
await open1('주유하기');
await page.$eval(
  '.todo-move input[type=date]',
  (el, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  },
  day(5),
);
await wait();
ok((await where('주유하기')) === day(5), '날짜를 고르면 그날로');
await act('되돌리기');
ok((await where('주유하기')) === day(0), '되돌리면 처음 날로');
await next('택배 보내기');
await next('주유하기');
ok((await where('택배 보내기')) === day(1) && (await where('주유하기')) === day(1), '둘 다 미루면 같은 날 목록에');
await wait(6300);
ok(!(await page.$('.toast')), '안내는 저절로 사라짐');
await page.type('.todo-add input', '우체국 가기');
await page.keyboard.press('Enter');
await page.setViewport({ width: 1366, height: 800, deviceScaleFactor: 1 });
await wait(500);
await open1('우체국 가기');
await shot('2-넓은-화면');
ok(errors.length === 0, `콘솔 오류 없음 ${errors.join(' | ')}`);
await close();
process.exit(failed ? 1 : 0);
