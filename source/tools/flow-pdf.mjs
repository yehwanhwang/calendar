// 일정 대화에 PDF: 고르기 → 카드로 남기 → 눌러서 열기 → 아닌 파일 거르기 → 지우기
//   node tools/flow-pdf.mjs [화면 폴더] [캡처 폴더]
import { readCache } from './common.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const [dist = 'dist', shots] = process.argv.slice(2);
const port = 8794;
const base = `http://localhost:${port}/`;
const srv = spawn('node', ['node_modules/vite-node/vite-node.mjs', '--script', 'scripts/dev-server.mjs', String(port), dist], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true, env: { ...process.env, LANG: 'C.UTF-8' } }); // 한글 파일 이름을 고르려면 UTF-8
const check = (name, ok, extra = '') => console.log(`${ok ? 'PASS' : 'FAIL'} ${name}  ${extra}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 한 쪽짜리 PDF 와 이름만 .pdf 인 파일(임시 폴더에 둔다)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-'));
const pdfText = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj
trailer<</Root 1 0 R>>
%%EOF
`;
const good = path.join(tmp, '제주 항공권.pdf');
fs.writeFileSync(good, pdfText + ' '.repeat(340 * 1024));
const fake = path.join(tmp, '가짜.pdf');
fs.writeFileSync(fake, '<html></html>');

try {
  const p = await browser.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.setViewport({ width: 390, height: 700, deviceScaleFactor: 2 });
  await p.goto(base, { waitUntil: 'networkidle0' });
  await p.click('.kakao-btn');
  await p.waitForSelector('#u1');
  await Promise.all([p.waitForNavigation(), p.click('#u1')]);
  await p.waitForSelector('.choice');
  await p.evaluate(() => [...document.querySelectorAll('.choice')].find((x) => x.textContent.includes('새 캘린더')).click());
  await p.waitForSelector('.tabbar', { timeout: 15000 });
  await wait(800);

  // 일정은 서버에 바로 넣고 다시 연다
  const id = 'event-pdf-0001';
  const categoryId = Object.values((await readCache(p)).categories).find((c) => c.kind === 'event').id;
  const saved = await p.evaluate(async (eid, categoryId) => {
    const { token } = JSON.parse(localStorage.getItem('couple.session'));
    const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const event = { id: eid, title: '제주 여행', categoryId, startDate: day, endDate: day, startTime: null, endTime: null, repeat: 'none', repeatDays: [], memo: '', checklist: [] };
    return (await fetch('/api', { method: 'POST', body: JSON.stringify({ fn: 'saveEvent', p: { event }, token }) })).json();
  }, id, categoryId);
  check('일정 준비', saved.ok, saved.error ?? '');
  await p.reload({ waitUntil: 'networkidle0' });
  await wait(800);
  await p.evaluate((x) => {
    location.hash = `#/event/${x}`;
  }, id);
  await p.waitForSelector('.composer .attach');
  // + → 아래 창에서 사진(첫 줄)·PDF(둘째 줄)
  const pick = async (n) => {
    await p.click('.composer .attach');
    await p.waitForSelector('.sheet .row');
    await wait(400);
    if (shots && n === 1) await p.screenshot({ path: path.join(shots, 'sheet.png') });
    const [fc] = await Promise.all([p.waitForFileChooser(), p.click(`.sheet .row:nth-child(${n})`)]);
    return fc;
  };
  const choose = async (f) => (await pick(2)).accept(f);

  const photo = await pick(1);
  await wait(300);
  check('+ 에서 사진 고르기, 창은 닫힘', photo.isMultiple() && !(await p.$('.sheet')) && (await p.evaluate(() => location.hash)).startsWith('#/event/'));
  await photo.cancel();

  await choose([good]);
  await p.waitForSelector('.pdf-card:not(.sending)', { timeout: 10000 });
  await wait(600);
  const card = await p.$eval('.pdf-card', (x) => x.innerText.replace(/\s+/g, ' '));
  check('카드에 이름과 크기', card === '제주 항공권.pdf PDF · 340KB', card);
  check('옛 앱용 글은 안 보임', !(await p.evaluate(() => document.body.innerText)).includes('PDF: '));
  if (shots) await p.screenshot({ path: path.join(shots, 'web.png') });

  await choose([fake]);
  await p.waitForFunction(() => document.body.innerText.includes('PDF 파일만 올릴 수 있어요'), { timeout: 5000 });
  check('PDF 가 아니면 거름', (await p.$$('.pdf-card')).length === 1);

  // 다시 열어 서버에서 받아 온다(올린 기기의 사본 말고).
  // 화면 없는 크롬은 PDF 를 보여 주지 않으므로 내려받기 길로 확인한다
  await p.reload({ waitUntil: 'networkidle0' });
  await p.waitForSelector('.pdf-card');
  await p.evaluate(() => {
    window.__saved = null;
    HTMLAnchorElement.prototype.click = function () {
      window.__saved = { name: this.download, href: this.href };
    };
    Object.defineProperty(navigator, 'pdfViewerEnabled', { value: false });
  });
  const got = p.waitForResponse((r) => r.url().includes('/api/file/') && r.request().method() === 'GET', { timeout: 10000 });
  await p.click('.pdf-card');
  const res = await got;
  await p.waitForFunction(() => window.__saved, { timeout: 5000 });
  const back = await p.evaluate(async () => {
    const b = await (await fetch(window.__saved.href)).blob();
    return { name: window.__saved.name, size: b.size, type: b.type, head: (await b.text()).slice(0, 8) };
  });
  check('서버에서 받아 같은 이름·크기로 열림', res.ok() && back.name === '제주 항공권.pdf' && back.size === fs.statSync(good).size && back.head === '%PDF-1.4', JSON.stringify(back));

  await p.evaluate(() => document.querySelector('.pdf-card').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
  await p.waitForSelector('.tapback');
  check('길게 누르면 반응·지우기(글 복사는 없음)', !!(await p.$('.tapback .del')) && !(await p.$('.tapback [aria-label="글 복사"]')));
  await p.click('.tapback .del');
  await wait(300);
  await p.evaluate(() => [...document.querySelectorAll('.dialog button')].find((b) => /지우기|확인|삭제/.test(b.textContent)).click());
  await p.waitForFunction(() => !document.querySelector('.pdf-card'), { timeout: 5000 });
  check('지우면 사라짐', true);
  check('화면 오류 없음', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  srv.kill();
}
