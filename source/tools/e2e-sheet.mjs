import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
const port = 8790;
const base = `http://localhost:${port}/`;
const srv = spawn('node', ['node_modules/vite-node/vite-node.mjs', '--script', 'scripts/dev-server.mjs', String(port), process.argv[2] || 'dist'], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true, env: { ...process.env, LANG: 'ko_KR.UTF-8' } });
const check = (name, ok, extra = '') => console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
const wait = (ms = 400) => new Promise((r) => setTimeout(r, ms));
const errors = [];
async function phone(ctx) {
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && errors.push(m.text()));
  return page;
}
const text = (p) => p.evaluate(() => document.body.innerText);
/** 설정 화면의 카테고리 이름들 */
const catNames = (p) => p.$$eval('.settings .group .row .dot + .k', (els) => els.map((e) => e.textContent.trim()));
async function clickText(p, sel, t) {
  for (const h of await p.$$(sel)) if (((await h.evaluate((e) => e.textContent)) || '').includes(t)) { await h.click(); await wait(); return; }
  throw new Error(`없음 ${sel} ${t}`);
}
async function login(p, n, role) {
  // 둘째 사람은 짝이 보낸 초대 링크(?invite=코드)로 들어온다
  const invited = role && role !== FIRST;
  await p.goto(invited ? `${base}?invite=${inviteCode.toLowerCase()}` : base, { waitUntil: 'networkidle0' });
  if (invited) check('초대 링크: 처음 화면에 초대 안내, 주소에서 코드 뗌', (await text(p)).includes('함께 쓰자는 초대예요') && !p.url().includes('invite='), p.url());
  await p.click('.kakao-btn');
  await p.waitForSelector(`#u${n}`);
  await Promise.all([p.waitForNavigation(), p.click(`#u${n}`)]);
  await p.waitForFunction(() => /어떻게 시작할까요|초대 코드를 넣어 주세요|아직 준비하고 있어요/.test(document.body.innerText));
  if (!role) return;
  await enter(p, role);
}
// 첫 사람은 새 캘린더 만들기 → 초대 코드, 둘째는 그 코드로 들어가기 (예전 서버면 코드 없이 남은 자리로)
let inviteCode = 'ABCDEF';
async function enter(p, role) {
  if (role === FIRST) {
    await clickText(p, '.choice', '새 캘린더 만들기');
    // 만들면 바로 달력(혼자 바로 쓴다). 알림 탭은 혼자일 때도 있고, 내가 한 일 대신 AI 브리핑이 쌓이는 곳이다.
    await p.waitForSelector('.tabbar', { timeout: 15000 });
    check('혼자: 만들면 바로 달력, 대화 탭 있음', (await p.$$eval('.tabbar button', (b) => b.map((x) => x.getAttribute('aria-label')))).some((t) => t.startsWith('대화')));
    await p.goto(base + '#/activity', { waitUntil: 'networkidle0' });
    check('혼자: 알림 탭은 AI 브리핑 안내', (await text(p)).includes('오늘 브리핑') && !(await text(p)).includes('초대'), (await text(p)).slice(0, 120));
    // 여러 커플 서버: 설정 → 함께 쓸 사람 초대하기 화면에서 코드를 읽는다.
    {
      // 혼자일 때 카테고리는 '일정' 하나(내 이름 카테고리 없음, 할 일은 카테고리로 보이지 않음)
      await p.goto(base + '#/settings', { waitUntil: 'networkidle0' });
      const soloCats = await catNames(p);
      check('혼자: 카테고리는 일정 하나', soloCats.join(',') === '일정', soloCats.join(','));
      await p.goto(base + '#/invite', { waitUntil: 'networkidle0' });
      await p.waitForFunction(() => /^[A-Z0-9]{6}$/.test(document.querySelector('.invite-code')?.textContent?.trim() ?? ''), { timeout: 15000 });
      inviteCode = await p.$eval('.invite-code', (e) => e.textContent.trim());
      await clickText(p, '.tint-btn', '나중에 할게요');
    }
  } else {
    check('초대 링크: 로그인 뒤 코드가 채워져 있음', (await p.$eval('.code-input', (e) => e.value).catch(() => '')) === inviteCode);
    await clickText(p, '.big-btn', '들어가기');
  }
  await p.waitForSelector('.tabbar');
}
const FIRST = '지우';
const poke = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

const h = await phone(await browser.createBrowserContext());
await login(h, 1, '지우');
check('지우 로그인·들어오기', (await text(h)).includes('12월') && !h.url().includes('code='), h.url());
await h.goto(base + '#/new?date=2026-12-10', { waitUntil: 'networkidle0' });
await h.type('.title-input', '성수동 브런치');
await clickText(h, '.ed-bar button', '저장');
await wait(800);
check('일정 추가 → 바로 보임', (await h.$$eval('.ev-row', (r) => r.map((x) => x.textContent))).some((t) => t.includes('성수동 브런치')));
await clickText(h, '.ev-row', '성수동 브런치');
await h.type('.composer textarea', '11시에 봐요');
await h.keyboard.press('Enter');
await wait(1200);
check('엔터로 댓글', (await h.$$eval('.bubble', (b) => b.map((x) => x.textContent))).includes('11시에 봐요'));

const w = await phone(await browser.createBrowserContext());
await login(w, 2, '하늘');
await w.goto(base + '#/?d=2026-12-10', { waitUntil: 'networkidle0' });
await wait(800);
check('하늘 폰에 지우 일정', (await w.$$eval('.ev-row', (r) => r.map((x) => x.textContent))).some((t) => t.includes('성수동 브런치')));
const badge = await w.$eval('.tabbar .badge-num', (e) => e.textContent).catch(() => '');
check('하늘 알림 배지 (일정·댓글)', badge === '2', badge);
await w.goto(base + '#/activity', { waitUntil: 'networkidle0' });
await wait(500);
check('알림 탭 내용', /예환님이 일정을 추가했어요[\s\S]*예환님이 댓글을 남겼어요/.test(await text(w)));
// 하늘가 답글 → 지우 폰은 돌아오면(visibility) 받아 온다
await w.goto(base + '#/?d=2026-12-10', { waitUntil: 'networkidle0' });
await clickText(w, '.ev-row', '성수동 브런치');
await w.type('.composer textarea', '좋아요');
await w.keyboard.press('Enter');
await wait(1200);
await poke(h);
await wait(1200);
check('지우 폰에 하늘 답글', (await h.$$eval('.bubble', (b) => b.map((x) => x.textContent))).includes('좋아요'));
// 할 일
await w.goto(base + '#/?d=2026-12-11', { waitUntil: 'networkidle0' });
await w.type('.todo-add input', '우체국 가기');
await w.keyboard.press('Enter');
await wait(1200);
await h.goto(base + '#/?d=2026-12-11', { waitUntil: 'networkidle0' });
await poke(h);
await wait(1200);
// 할 일은 각자 자기 것만. '상대 할 일도 보기'를 켜면 읽기로만 보인다
const todosOf = (p) => p.$$eval('.todo-item .txt', (e) => e.map((x) => x.textContent));
check('지우 폰에는 하늘 할 일이 안 보임', !(await todosOf(h)).includes('우체국 가기') && !(await h.$('[data-date="2026-12-11"] .todo-badge')));
await h.keyboard.press('Escape');
await wait();
await h.click('.cal-actions [aria-label="카테고리"]');
await wait();
await clickText(h, '.sheet button.row', '할 일도 보기');
await clickText(h, '.sheet .tint-btn', '완료');
await h.goto(base + '#/?d=2026-12-11', { waitUntil: 'networkidle0' });
await wait(600);
check("'상대 할 일도 보기'를 켜면 읽기로만", (await todosOf(h)).includes('우체국 가기') && (await h.$$('.todo-item button.circle-check')).length === 0);
// 다시 열면 기기 사본으로 바로
await h.reload({ waitUntil: 'domcontentloaded' });
await h.waitForSelector('.tabbar', { timeout: 3000 });
check('다시 열기', (await text(h)).includes('12월'));
// 사진 일기: 지우이 올리면 하늘 폰에서 사진(서버에서 받아 온 것)까지 보인다
await h.goto(base + '#/diary', { waitUntil: 'networkidle0' });
await h.click('[aria-label="새 일기"]');
await wait();
const [fc] = await Promise.all([h.waitForFileChooser(), h.click('.pick.add')]);
await fc.accept([new URL('./fixtures/exif.jpg', import.meta.url).pathname, new URL('./fixtures/wide.jpg', import.meta.url).pathname]);
await h.waitForFunction(() => document.querySelectorAll('.pick > img').length === 2, { timeout: 8000 });
await h.type('.sheet textarea', '한강 피크닉');
await clickText(h, '.sheet .tint-btn', '올리기');
await h.waitForFunction(() => !document.querySelector('.sheet'), { timeout: 15000 });
await wait(1500);
check('지우: 일기 올림', (await text(h)).includes('한강 피크닉'));
await w.goto(base + '#/diary', { waitUntil: 'networkidle0' });
await poke(w);
await w.waitForFunction(() => document.body.innerText.includes('한강 피크닉'), { timeout: 8000 }).catch(() => {});
await w.waitForFunction(() => { const i = document.querySelector('.post .photo img'); return i && i.complete && i.naturalWidth > 0; }, { timeout: 8000 }).catch(() => {});
check('하늘 폰: 일기와 사진', (await text(w)).includes('한강 피크닉') && (await w.$eval('.post .photo img', (i) => i.naturalWidth).catch(() => 0)) === 1080);
await w.click('.post .heart');
await w.type('.post .post-reply input', '예쁘다');
await w.keyboard.press('Enter');
await wait(1500);
await w.click('.post .slide');
await w.waitForFunction(() => { const i = document.querySelector('.viewer .photo img'); return i && i.naturalWidth === 2560; }, { timeout: 8000 }).catch(() => {});
check('하늘 폰: 크게 보면 2560px 원본', (await w.$eval('.viewer .photo img', (i) => i.naturalWidth).catch(() => 0)) === 2560);
await w.keyboard.press('Escape');
await poke(h);
await wait(1500);
check('지우 폰: 하트·댓글', (await h.$eval('.post .post-likes', (e) => e.textContent).catch(() => '')).includes('좋아해요') && (await text(h)).includes('예쁘다'));
await h.goto(base + '#/activity', { waitUntil: 'networkidle0' });
check('지우 알림 탭: 일기 하트·댓글', (await text(h)).includes('일기에 댓글을 남겼어요') && (await text(h)).includes('일기에 하트를 남겼어요'));
// 세 번째 사람
const x = await phone(await browser.createBrowserContext());
await login(x, 3, null);
// 예전 서버: 두 자리가 다 차서 '아직 준비하고 있어요'. 새 서버: 이미 쓴 코드로는 못 들어옴.
if (!(await text(x)).includes('아직 준비하고 있어요')) {
  await clickText(x, '.choice', '초대 코드로 들어가기');
  await x.type('.code-input', inviteCode);
  await clickText(x, '.big-btn', '들어가기');
  await wait(1200);
}
check('세 번째 사람은 못 들어옴', /아직 준비하고 있어요|이미 두 사람이 있어요|초대 코드를 찾지 못했어요/.test(await text(x)) && !(await x.$('.tabbar')));
// 한 사람이 들어오면 '일정'이 먼저 쓰던 사람 이름으로 바뀌고 '함께'가 생긴다
{
  await h.goto(base + '#/settings', { waitUntil: 'networkidle0' });
  await h.reload({ waitUntil: 'networkidle0' });
  const cats = await catNames(h);
  check('둘이 되면: 함께·두 사람 이름 카테고리', cats.length === 3 && cats.includes('함께') && !cats.includes('일정') && !cats.includes('할 일'), cats.join(','));
}

// 로그아웃
await h.goto(base + '#/settings', { waitUntil: 'networkidle0' });
await clickText(h, 'button.row', '로그아웃');
await clickText(h, '.dialog-actions button', '로그아웃');
await wait(800);
check('로그아웃', !!(await h.$('.kakao-btn')));
console.log('errors:', JSON.stringify(errors));
await browser.close();
srv.kill();
