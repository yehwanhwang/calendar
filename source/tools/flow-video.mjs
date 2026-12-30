// 일정 대화에 동영상: + → 사진·동영상 → 나눠 올리기(끊긴 조각만 다시) → 첫 장면·길이 → 재생·건너뛰기 → 지우기
//   node tools/flow-video.mjs [화면 폴더] [캡처 폴더]   (ffmpeg 필요. 크롬이 H.264 를 못 틀 때를 위해 webm 을 쓴다)
import { readCache } from './common.mjs';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const [dist = 'dist', shots] = process.argv.slice(2);
const port = 8795;
const base = `http://localhost:${port}/`;
const srv = spawn('node', ['node_modules/vite-node/vite-node.mjs', '--script', 'scripts/dev-server.mjs', String(port), dist], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], headless: true, env: { ...process.env, LANG: 'C.UTF-8' } });
const check = (name, ok, extra = '') => console.log(`${ok ? 'PASS' : 'FAIL'} ${name}  ${extra}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 세 조각으로 나뉘는 12초짜리(약 20MB)와 사진, 동영상이 아닌 파일
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'video-'));
const clip = path.join(tmp, '바다.webm');
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=720x960:r=30:d=12', '-vf', 'noise=alls=60:allf=t', '-c:v', 'libvpx', '-b:v', '14M', '-minrate', '14M', '-maxrate', '14M', '-deadline', 'realtime', '-cpu-used', '8', clip]);
const photo = path.join(tmp, 'photo.jpg');
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=600x400', '-frames:v', '1', photo]);
const fake = path.join(tmp, '가짜.mp4');
fs.writeFileSync(fake, '<html>동영상 아님</html>');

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
  const id = 'event-video-0001';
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
  const choose = async (...files) => {
    await p.click('.composer .attach');
    await p.waitForSelector('.sheet .row');
    await wait(400);
    if (shots) await p.screenshot({ path: path.join(shots, 'sheet.png') });
    const [fc] = await Promise.all([p.waitForFileChooser(), p.click('.sheet .row:nth-child(1)')]);
    await fc.accept(files);
  };

  // 둘째 조각을 한 번 끊는다
  let cut = 0;
  const parts = [];
  await p.setRequestInterception(true);
  p.on('request', (r) => {
    const n = /\/part\?.*&n=(\d+)/.exec(r.url())?.[1];
    if (n) parts.push(n);
    if (n === '2' && !cut++) return void r.abort('connectionreset');
    void r.continue();
  });
  const slow = await p.createCDPSession();
  await slow.send('Network.enable');
  await slow.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: -1, uploadThroughput: 5_000_000 });
  await choose(photo, clip);
  await p.waitForFunction(() => /올리는 중 [1-9]\d%/.test(document.querySelector('.video-up')?.parentElement.innerText ?? ''), { timeout: 30000 });
  check('올리는 동안 첫 장면과 얼마나 올라갔는지', !!(await p.$('.video-up img')), await p.$eval('.video-up', (x) => x.parentElement.innerText));
  if (shots) await p.screenshot({ path: path.join(shots, 'up.png') });
  await p.waitForSelector('.play-mark', { timeout: 60000 });
  await slow.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  check('끊긴 조각만 다시', parts.filter((n) => n === '2').length === 2 && parts.filter((n) => n === '1').length === 1, parts.join(','));
  await wait(700);
  check('사진과 동영상을 같이 고르면 말 둘로', (await p.$$('.bubble-photos')).length === 2);
  check('길이 표시', (await p.$eval('.play-mark', (x) => x.innerText)) === '0:12');
  if (shots) await p.screenshot({ path: path.join(shots, 'sent.png') });

  await choose(fake);
  await p.waitForFunction(() => document.body.innerText.includes('올릴 수 없는 형식'), { timeout: 5000 });
  check('동영상이 아니면 거름', (await p.$$('.play-mark')).length === 1);

  await p.evaluate(() => document.querySelector('.play-mark').closest('button').click());
  await p.waitForSelector('.viewer-video video');
  const played = await p.waitForFunction(() => document.querySelector('.viewer-video video').currentTime > 0.5, { timeout: 15000 }).then(() => true, () => false);
  check('다 받기 전에 재생', played);
  const seek = await p.evaluate(async () => {
    const v = document.querySelector('.viewer-video video');
    const ok = new Promise((r) => v.addEventListener('seeked', r, { once: true }));
    v.currentTime = 9;
    await Promise.race([ok, new Promise((r) => setTimeout(r, 8000))]);
    return v.currentTime;
  });
  check('건너뛰기', seek >= 9, String(seek));
  if (shots) await p.screenshot({ path: path.join(shots, 'play.png') });
  await p.click('.viewer-acts [aria-label="닫기"]');
  await wait(300);
  check('닫으면 대화로', !(await p.$('.viewer')) && (await p.evaluate(() => location.hash)).startsWith('#/event/'));

  await p.evaluate(() => document.querySelector('.play-mark').closest('button').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
  await p.waitForSelector('.tapback');
  check('길게 누르면 반응·저장·지우기', !!(await p.$('.tapback [aria-label="동영상 저장"]')) && !(await p.$('.tapback [aria-label="사진 저장"]')));
  await p.click('.tapback .del');
  await wait(300);
  await p.evaluate(() => [...document.querySelectorAll('.dialog button')].find((b) => /지우기|확인|삭제/.test(b.textContent)).click());
  await p.waitForFunction(() => !document.querySelector('.play-mark'), { timeout: 5000 });
  check('지우면 사라짐', true);
  check('화면 오류 없음', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  srv.kill();
}
