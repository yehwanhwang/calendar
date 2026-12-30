// 두 폰이 겹쳐 쓸 때(진짜 서버 규칙): 혼자 쓰다가 초대받아 들어오기 · 동시에 고치기 · 인터넷 끊김. 사용: node tools/e2e-share.mjs [dist]
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
const port = 8792;
const base = `http://localhost:${port}/`;
const srv = spawn('node', ['node_modules/vite-node/vite-node.mjs', '--script', 'scripts/dev-server.mjs', String(port), process.argv[2] || 'dist'], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true, env: { ...process.env, LANG: 'ko_KR.UTF-8' } });
let failed = 0;
const check = (name, ok, extra = '') => {
  if (!ok) failed++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
};
const wait = (ms = 400) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const text = (p) => p.evaluate(() => document.body.innerText);
const short = async (p) => (await text(p)).replace(/\s+/g, ' ').slice(0, 200);
const poke = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
async function clickText(p, sel, t) {
  for (const h of await p.$$(sel)) {
    if (((await h.evaluate((e) => e.textContent)) || '').includes(t)) {
      await h.click();
      await wait();
      return;
    }
  }
  throw new Error(`없음 ${sel} ${t} / ${await short(p)}`);
}
/** 카카오 로그인 → 새 캘린더 만들기 */
async function start(n) {
  const p = await (await browser.createBrowserContext()).newPage();
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base, { waitUntil: 'networkidle0' });
  await p.click('.kakao-btn');
  await p.waitForSelector(`#u${n}`);
  await Promise.all([p.waitForNavigation(), p.click(`#u${n}`)]);
  await p.waitForSelector('.choice');
  await clickText(p, '.choice', '새 캘린더 만들기');
  await p.waitForSelector('.tabbar', { timeout: 15000 });
  return p;
}
const go = async (p, hash) => {
  await p.evaluate((h) => (location.hash = h), hash);
  await wait(500);
};
async function add(p, date, title) {
  await go(p, `#/new?date=${date}`);
  await p.type('.title-input', title);
  await clickText(p, '.ed-bar button', '저장');
  await wait(700);
}
const titles = (p) => p.$$eval('.ev-row', (r) => r.map((x) => x.textContent).join(' / '));

try {
  const [a, b] = await Promise.all([start(1), start(2)]);
  await Promise.all([add(a, '2026-12-10', '성수동 브런치'), add(b, '2026-12-11', '치과')]);

  // 혼자 쓰던 사람이 초대 링크를 누르면: 쓰던 것을 가져갈지 고르고 들어간다
  await a.goto(base + '#/invite', { waitUntil: 'networkidle0' });
  await a.waitForFunction(() => /^[A-Z0-9]{6}$/.test(document.querySelector('.invite-code')?.textContent?.trim() ?? ''));
  const code = await a.$eval('.invite-code', (e) => e.textContent.trim());
  await b.goto(`${base}?invite=${code}`, { waitUntil: 'networkidle0' });
  await wait(800);
  check('혼자 쓰다 초대 링크를 누르면 들어가기 화면', b.url().includes('#/join') && (await b.$eval('.code-input', (e) => e.value)) === code, b.url());
  await clickText(b, '.big-btn', '들어가기');
  check('쓰던 일정을 가져갈지 물음', (await text(b)).includes('두고 들어가기'));
  await clickText(b, '.dialog button', '가져가기');
  await wait(1500);
  await go(b, '#/?d=2026-12-11');
  check('쓰던 일정이 같이 옮겨짐', (await titles(b)).includes('치과'), await titles(b));
  await go(b, '#/?d=2026-12-10');
  check('상대 일정도 보임', (await titles(b)).includes('성수동 브런치'));
  await poke(a);
  await wait(1000);
  await go(a, '#/?d=2026-12-11');
  check('초대한 사람 폰에도 보임', (await titles(a)).includes('치과'));

  // 동시에 고치기: 편집 화면을 연 사이 상대가 넣은 준비물이 남는다
  await go(a, '#/?d=2026-12-10');
  await clickText(a, '.ev-row', '성수동 브런치');
  await clickText(a, '.nav .tint-btn', '편집');
  await go(b, '#/?d=2026-12-10');
  await clickText(b, '.ev-row', '성수동 브런치');
  await b.type('[placeholder="준비물 추가"]', '우산');
  await b.keyboard.press('Enter');
  await wait(900);
  await a.type('textarea[placeholder^="메모"]', '11시 예약');
  await clickText(a, '.ed-bar button', '저장');
  await wait(900);
  for (const p of [a, b]) {
    await poke(p);
    await wait(800);
    await go(p, '#/?d=2026-12-10');
    await clickText(p, '.ev-row', '성수동 브런치');
    if (!(await text(p)).includes('접기')) await p.click('.room-sum-head');
    await wait(300);
    const t = await text(p);
    check(`${p === a ? '고친 사람' : '상대'} 폰: 메모와 준비물이 둘 다 남음`, t.includes('11시 예약') && t.includes('우산'), await short(p));
  }

  // 인터넷이 끊긴 동안 넣은 일정: 보이고, 연결되면 상대에게 간다
  await a.setOfflineMode(true);
  await add(a, '2026-12-14', '지하철에서 넣은 일정');
  await go(a, '#/?d=2026-12-14');
  check('끊겨도 넣은 일정이 보임', (await titles(a)).includes('지하철에서 넣은 일정'), await titles(a));
  await wait(1500);
  check('사라지지 않음', (await titles(a)).includes('지하철에서 넣은 일정'));
  await a.setOfflineMode(false);
  await a.evaluate(() => window.dispatchEvent(new Event('online')));
  await wait(1500);
  await poke(b);
  await wait(1000);
  await go(b, '#/?d=2026-12-14');
  check('연결되면 상대 폰에도', (await titles(b)).includes('지하철에서 넣은 일정'), await titles(b));

  // 둘 다 쉬는 날(AI 없이 셈만)
  await go(b, '#/free');
  await wait(800);
  check('둘 다 쉬는 날 화면', (await text(b)).includes('일정을 보고 이렇게 파악했어요'), await short(b));
} catch (e) {
  failed++;
  console.log('멈춤', e.message);
}
console.log('errors:', JSON.stringify(errors));
await browser.close();
srv.kill();
process.exit(failed || errors.length ? 1 : 0);
