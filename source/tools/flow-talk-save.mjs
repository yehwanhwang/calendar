// 일정 방 대화의 글 복사·사진 저장, 크게 보기의 저장 단추. 사용: node tools/flow-talk-save.mjs [dist] [캡처 폴더]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { open } from './common.mjs';
const shots = process.argv[3];
const { page, base, wait, errors, close, text } = await open({ root: process.argv[2] || 'dist', port: 4324 });
let failed = 0;
const ok = (c, m) => {
  if (!c) failed++;
  console.log(c ? 'PASS' : 'FAIL', m);
};
const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
const down = fs.mkdtempSync(path.join(os.tmpdir(), 'talk-save-'));
const files = () => fs.readdirSync(down).filter((f) => f.endsWith('.jpg'));
const cdp = await page.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: down });
await page.browserContext().overridePermissions(new URL(base).origin, ['clipboard-read', 'clipboard-sanitized-write']);
const clip = () => page.evaluate(() => navigator.clipboard.readText());
const tap = async (label) => {
  await page.evaluate((l) => [...document.querySelectorAll(`[aria-label="${l}"]`)].at(-1).click(), label);
  await wait();
};

await page.goto(base + '#/', { waitUntil: 'networkidle0' });
await wait(700);
// AI 말과 상대 말이 있는 예시 일정(중미산 등산)
const id = await page.evaluate(() => JSON.parse(localStorage.getItem('couple-calendar-demo-v11')).events.find((e) => e.title.includes('중미산')).id);
await page.goto(`${base}#/event/${id}`, { waitUntil: 'networkidle0' });
await wait(700);
const bubble = await page.$('li.bot .bubble');
const body = await bubble.evaluate((b) => b.textContent);
await bubble.evaluate((b) => b.click());
await wait();
const fits = () => page.$eval('.tapback', (t) => { const r = t.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
ok(await fits(), 'AI 말의 단추 줄이 화면 안에 든다');
ok(!(await page.$('.tapback [aria-label="사진 저장"]')), '글만 있는 말에는 사진 저장이 없다');
await shot('1-글-복사');
await tap('글 복사');
ok((await clip()) === body, 'AI 말을 그대로 복사');
ok((await text()).includes('글을 복사했어요'), '복사 안내');

// 사진 두 장을 올려 저장
const pics = ['icons/icon-512.png', 'icons/icon-192.png'].map((f) => path.join(process.argv[2] || 'dist', f)).filter((f) => fs.existsSync(f));
await (await page.$('.composer input[type=file]')).uploadFile(...pics);
await wait(1500);
await page.evaluate(() => [...document.querySelectorAll('.bubble-photos:not(.sending) button')].at(-1).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
await wait();
ok(await fits(), '사진 말의 단추 줄이 화면 안에 든다');
ok(await page.evaluate(() => document.querySelector('.tapback').getBoundingClientRect().bottom <= document.querySelector('.composer').getBoundingClientRect().top), '맨 아래 말의 단추 줄이 입력 칸에 가리지 않는다');
ok(!(await page.$('.tapback [aria-label="글 복사"]')), '사진만 있는 말에는 글 복사가 없다');
await shot('2-사진-저장');
await tap(`사진 ${pics.length}장 저장`);
await wait(1500);
ok(files().length === pics.length, `사진 ${pics.length}장을 내려받음: ${files().join(', ')}`);
ok((await text()).includes(`사진 ${pics.length}장을 저장했어요`), '저장 안내');

// 크게 보기
await page.evaluate(() => [...document.querySelectorAll('.bubble-photos button')].at(-1).click());
await wait(600);
await tap('사진 저장');
await wait(900);
await shot('3-크게-보기');
ok(files().length === pics.length + 1, '크게 보던 한 장만 내려받음');
ok(files().every((f) => fs.readFileSync(path.join(down, f)).subarray(0, 2).toString('hex') === 'ffd8'), '내려받은 것은 JPEG');
const top = await page.evaluate(() => { const t = document.querySelector('.toast'); if (!t) return false; const r = t.getBoundingClientRect(); return !!document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2).slice(0, 1).find((e) => t.contains(e)); });
ok(top, '안내가 검은 화면 위에 보인다');

fs.rmSync(down, { recursive: true, force: true });
if (errors.length) console.log(errors.join('\n'));
await close();
process.exit(failed || errors.length ? 1 : 0);
