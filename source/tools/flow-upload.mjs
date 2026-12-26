// 사진 올리기 확인: 느린 회선(왕복 150ms·업로드 10Mbps)에서 걸린 시간, 고른 순서, 끊겼을 때 이어 올리기, 뺀 사진 치우기
//   node tools/flow-upload.mjs [화면 폴더] 사진1.jpg 사진2.jpg …     LEGACY=1 이면 사진 바로 올리기가 없는 예전 서버로, SEOUL=1 이면 서울에서 받는 길로
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const [dist = 'dist', ...pics] = process.argv.slice(2);
const port = 8793;
const base = `http://localhost:${port}/`;
const srv = spawn('node', ['node_modules/vite-node/vite-node.mjs', '--script', 'scripts/dev-server.mjs', String(port), dist, ...(process.env.LEGACY ? ['--legacy'] : []), ...(process.env.SEOUL ? ['--seoul'] : [])], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const check = (name, ok, extra = '') => console.log(`${ok ? 'PASS' : 'FAIL'} ${name}  ${extra}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const p = await browser.newPage();
  await p.setViewport({ width: 390, height: 844 });
  await p.goto(base, { waitUntil: 'networkidle0' });
  await p.click('.kakao-btn');
  await p.waitForSelector('#u1');
  await Promise.all([p.waitForNavigation(), p.click('#u1')]);
  await p.waitForSelector('.choice');
  await p.evaluate(() => [...document.querySelectorAll('.choice')].find((x) => x.textContent.includes('새 캘린더')).click());
  await p.waitForSelector('.tabbar', { timeout: 15000 });

  const cdp = await p.createCDPSession();
  await cdp.send('Network.enable');
  const net = (offline) => cdp.send('Network.emulateNetworkConditions', { offline, latency: 150, downloadThroughput: (30e6 / 8) | 0, uploadThroughput: (10e6 / 8) | 0 });
  await net(false);

  const open = async () => {
    await p.goto(`${base}#/diary`);
    await p.waitForSelector('[aria-label="새 일기"]');
    await p.click('[aria-label="새 일기"]');
    await p.waitForSelector('.pick.add');
  };
  const choose = async (files) => {
    const n = await p.$$eval('.pick > img', (x) => x.length);
    const [fc] = await Promise.all([p.waitForFileChooser(), p.click('.pick.add')]);
    await fc.accept(files);
    await p.waitForFunction((k) => document.querySelectorAll('.pick > img').length === k, { timeout: 60000 }, n + files.length);
  };
  const submit = () => p.evaluate(() => [...document.querySelectorAll('.sheet .tint-btn')].find((b) => b.textContent.trim() === '올리기').click());
  const closed = () => p.waitForFunction(() => !document.querySelector('.sheet'), { timeout: 120000 });
  /** 저장된 일기의 사진 가로 크기(순서 확인용)와 id */
  const photosOf = (body) => p.evaluate((b) => Object.values(JSON.parse(localStorage.getItem('couple.cache.v1')).diary).find((d) => d.body === b)?.photos ?? [], body);

  // 1) 고르고 바로 올리기: 고른 때부터 끝날 때까지
  await open();
  const t0 = Date.now();
  await choose(pics);
  await submit();
  await closed();
  console.log(`바로 올리기 ${pics.length}장: ${((Date.now() - t0) / 1000).toFixed(1)}초`);

  // 2) 글을 쓰다가 올리기: '올리기'를 누른 뒤 기다리는 시간
  await open();
  await choose(pics);
  await wait(12000);
  await p.type('.sheet textarea', '글 쓰는 동안');
  const t1 = Date.now();
  await submit();
  await closed();
  console.log(`글을 12초 쓴 뒤 '올리기'를 누르고 기다린 시간: ${((Date.now() - t1) / 1000).toFixed(1)}초`);

  if (!process.env.TIME_ONLY) {
    // 3) 순서: 큰 사진(늦게 끝남) 먼저, 작은 사진 나중
    const exif = new URL('./fixtures/exif.jpg', import.meta.url).pathname;
    const wide = new URL('./fixtures/wide.jpg', import.meta.url).pathname;
    await open();
    await choose([pics[0], exif, wide]);
    const want = await p.$$eval('.pick > img', (x) => x.map((i) => (i.naturalWidth / i.naturalHeight).toFixed(2)));
    await p.type('.sheet textarea', '순서');
    await submit();
    await closed();
    await wait(1000);
    const got = (await photosOf('순서')).map((x) => (x.w / x.h).toFixed(2));
    check('고른 순서대로', want.join() === got.join(), `${want} / ${got}`);

    // 4) 끊겼다가 다시: 실패를 알리고 창과 사진이 남고, 다시 누르면 올라간다
    await open();
    await choose([exif]);
    await wait(3000);
    await net(true);
    await choose([wide]);
    await p.type('.sheet textarea', '이어서');
    await submit();
    await p.waitForFunction(() => /못 올렸어요/.test(document.body.innerText), { timeout: 60000 });
    const toast = await p.evaluate(() => /사진 \d+장을 못[^\n]*/.exec(document.body.innerText)?.[0]);
    check('끊김: 남은 한 장만 실패로 알림', /^사진 1장/.test(toast), toast);
    await net(false);
    await submit();
    await closed();
    await wait(1000);
    check('다시 누르면 이어서 올림', (await photosOf('이어서')).length === 2);

    // 5) 뺀 사진은 서버에서 치운다
    if (!process.env.LEGACY) {
      await open();
      await choose([exif]);
      await wait(2500);
      const dropped = p.waitForResponse((r) => (r.request().postData() ?? '').includes('dropPhotos'), { timeout: 10000 });
      await p.click('.pick-x');
      check('뺀 사진 치우기', (await (await dropped).json()).data?.removed === 2);
    }

    // 6) 서울에서 받기: 모두 서울로 갔다가 저장소로 옮겨져 비고, 서울이 멈추면 지금 길로 올라간다
    if (process.env.SEOUL) {
      const seoul = async (q = '') => (await fetch(`${base}__seoul${q}`)).json();
      await wait(500);
      const s1 = await seoul();
      check('서울로 올리고 비웠다', s1.puts >= pics.length * 4 && s1.left === 0, JSON.stringify(s1));
      await seoul('?down=1');
      await p.reload({ waitUntil: 'networkidle0' });
      await open();
      await choose([wide]);
      await p.type('.sheet textarea', '멈춤');
      await submit();
      await closed();
      await wait(1000);
      check('서울이 멈추면 지금 길로', (await photosOf('멈춤')).length === 1);
    }
  }
} finally {
  await browser.close();
  srv.kill();
}
