// 보고 있는 일정 방의 새 말은 알림을 띄우지 않고 화면이 바로 받아 오는지(웹 public/sw.js)
//   node tools/flow-hush.mjs [화면 폴더]
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const [dist = 'dist'] = process.argv.slice(2);
const port = 8797;
const base = `http://localhost:${port}/`;
const srv = spawn('node', ['node_modules/vite-node/vite-node.mjs', '--script', 'scripts/dev-server.mjs', String(port), dist], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const check = (name, ok, extra = '') => {
  if (!ok) process.exitCode = 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}  ${extra}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  await browser.defaultBrowserContext().overridePermissions(base, ['notifications']);
  const p = await browser.newPage();
  await p.setViewport({ width: 390, height: 700 });
  await p.goto(base, { waitUntil: 'networkidle0' });
  await p.click('.kakao-btn');
  await p.waitForSelector('#u1');
  await Promise.all([p.waitForNavigation(), p.click('#u1')]);
  await p.waitForSelector('.choice');
  await p.evaluate(() => [...document.querySelectorAll('.choice')].find((x) => x.textContent.includes('새 캘린더')).click());
  await p.waitForSelector('.tabbar', { timeout: 15000 });
  await wait(800);

  // 화면을 거치지 않고 서버에 바로 넣는다(상대가 넣은 것처럼 이 화면은 아직 모른다)
  const api = (fn, body) =>
    p.evaluate(async (f, b) => {
      const { token } = JSON.parse(localStorage.getItem('couple.session'));
      const call = async (fn, p) => (await fetch('/api', { method: 'POST', body: JSON.stringify({ fn, p, token }) })).json();
      if (b.event) b.event.categoryId = (await call('exportData', {})).data.categories.find((c) => c.kind === 'event').id;
      return call(f, b);
    }, fn, body);
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const id = 'event-hush-0001';
  const saved = await api('saveEvent', { event: { id, title: '저녁 약속', startDate: day, endDate: day, startTime: null, endTime: null, repeat: 'none', repeatDays: [], memo: '', checklist: [] } });
  check('일정 준비', saved.ok, saved.error ?? '');
  await p.reload({ waitUntil: 'networkidle0' });

  // 크롬 개발자 도구로 서비스 워커에 푸시를 흉내 낸다
  const cdp = await p.createCDPSession();
  let registrationId;
  cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => (registrationId = registrations.at(-1)?.registrationId ?? registrationId));
  await cdp.send('ServiceWorker.enable');
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await wait(300);
  const push = async (tag) => {
    await p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).forEach((n) => n.close()));
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: base.slice(0, -1), registrationId, data: JSON.stringify({ title: '하늘 · 저녁 약속', body: '어디야?', url: `./#/event/${id}`, tag }) });
    await wait(1200);
    return p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).length);
  };

  check('달력을 볼 때는 알림이 뜸', (await push(`comments-${id}`)) === 1);
  await p.evaluate((x) => (location.hash = `#/event/${x}`), id);
  await p.waitForSelector('.room-sum');
  await wait(500);
  const said = await api('addComment', { id: 'comment-hush-0001', eventId: id, body: '방금 온 말이에요' });
  check('새 말 준비', said.ok, said.error ?? '');
  check('보고 있는 방의 새 말은 알림이 안 뜸', (await push(`comments-${id}`)) === 0);
  check('새 말은 화면에 바로 보임', await p.evaluate(() => document.body.innerText.includes('방금 온 말이에요')));
  check('다른 방의 새 말은 뜸', (await push('comments-event-other-01')) === 1);
  check('보고 있는 방이라도 일정이 바뀐 알림은 뜸', (await push(`event-${id}`)) === 1);
  const other = await browser.newPage();
  await other.goto('about:blank');
  await other.bringToFront();
  await wait(300);
  check('다른 창을 보고 있으면 뜸', (await push(`comments-${id}`)) === 1);
} finally {
  await browser.close();
  srv.kill();
}
