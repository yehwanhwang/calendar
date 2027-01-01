// 대화 탭에서 AI 에게 사진·PDF·동영상 보내기: 모아 두기 → 빼기 → 부탁과 함께 보내기 → 일정이 들어가고 사진·PDF 가 대화에 남기
//   node tools/flow-ai-attach.mjs [화면 폴더] [캡처 폴더] [사진…]   (ffmpeg 필요. AI 는 가짜라 읽은 답은 여기서 정해 준다)
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const [dist = 'dist', shots, ...given] = process.argv.slice(2);
const port = 8799;
const base = `http://localhost:${port}/`;
const srv = spawn('node', ['node_modules/vite-node/vite-node.mjs', '--script', 'scripts/dev-server.mjs', String(port), dist, '--ai'], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true, env: { ...process.env, LANG: 'C.UTF-8' } });
const check = (name, ok, extra = '') => {
  if (!ok) process.exitCode = 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}  ${extra}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
if (shots) fs.mkdirSync(shots, { recursive: true });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ask-'));
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', ...a]);
const pics = given.length
  ? given
  : ['testsrc', 'testsrc2'].map((src, i) => {
      const f = path.join(tmp, `${i}.png`);
      ff('-f', 'lavfi', '-i', `${src}=s=540x1200`, '-frames:v', '1', f);
      return f;
    });
const clip = path.join(tmp, '안내.webm');
ff('-f', 'lavfi', '-i', 'testsrc2=s=480x640:r=10:d=6', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', clip);
const pdf = path.join(tmp, '제주 항공권.pdf');
fs.writeFileSync(pdf, '%PDF-1.4\n%%EOF\n'.padEnd(200_000));

try {
  const p = await browser.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.setViewport({ width: 390, height: 800, deviceScaleFactor: 2 });
  await p.goto(base, { waitUntil: 'networkidle0' });
  await p.click('.kakao-btn');
  await p.waitForSelector('#u1');
  await Promise.all([p.waitForNavigation(), p.click('#u1')]);
  await p.waitForSelector('.choice');
  await p.evaluate(() => [...document.querySelectorAll('.choice')].find((x) => x.textContent.includes('새 캘린더')).click());
  await p.waitForSelector('.tabbar', { timeout: 15000 });
  await p.evaluate(async () => {
    const { token } = JSON.parse(localStorage.getItem('couple.session'));
    await fetch('/api', { method: 'POST', body: JSON.stringify({ fn: 'setAiConsent', p: { on: true }, token }) });
  });
  await p.reload({ waitUntil: 'networkidle0' });
  await p.evaluate(() => (location.hash = '#/activity'));
  await p.waitForSelector('.talk-composer .attach');
  const shot = (name) => (shots ? p.screenshot({ path: path.join(shots, `${name}.png`) }) : null);
  const pick = async (row, ...files) => {
    await p.click('.talk-composer .attach');
    await p.waitForSelector('.sheet .row');
    await wait(400);
    if (row === 1) await shot('1-고르기');
    const [fc] = await Promise.all([p.waitForFileChooser(), p.click(`.sheet .row:nth-child(${row})`)]);
    await fc.accept(files);
    await wait(300);
  };
  const settled = (n) => p.waitForFunction((k) => document.querySelectorAll('.ask-item').length === k && !document.querySelector('.ask-item.busy'), { timeout: 20000 }, n);
  const next = (a) => fetch(`${base}__ai`, { method: 'POST', body: JSON.stringify(a) });
  const replied = (t) => p.waitForFunction((x) => [...document.querySelectorAll('.talk-ai .bubble')].some((b) => b.textContent.includes(x)), { timeout: 15000 }, t);

  // 사진 여러 장 + 부탁
  await pick(1, ...pics, pics[0]);
  await settled(3);
  await p.click('.ask-item:nth-child(3)');
  await settled(2);
  check('고른 것 빼기', true);
  await p.type('.talk-composer textarea', '예약한 수업들 일정에 넣어 줘');
  await shot('2-모아두기');
  const days = ['05', '07', '12', '14', '19', '21', '26', '28'];
  const names = ['인요가', '아쉬탕가 L1', '인요가', '싱잉볼 이완명상'];
  const year = given.length ? 2027 : new Date(Date.now() + 9 * 3600e3).getFullYear() + 1;
  await next({
    seen: '요가 예약 8개',
    reply: '요가 예약 8개를 일정에 넣었어요. 화요일 12시 인요가 네 번, 목요일은 7일·21일 아침 7시 아쉬탕가 L1, 14일·28일 12시 싱잉볼 이완명상이에요.',
    adds: days.map((d, i) => ({ kind: 'event', title: names[i % 4], date: `${year}-01-${d}`, startTime: i % 4 === 1 ? '07:00' : '12:00', endTime: i % 4 === 1 ? '08:00' : '13:00', endDate: '', repeat: 'none', category: '', place: '요가명상세련 마곡나루점', memo: '', remind: -1 })),
  });
  await p.click('.talk-composer .send');
  await wait(700);
  await shot('3-읽는-중');
  check('보낸 뒤 입력 칸이 비고 사진은 대화에', (await p.$$('.ask-item')).length === 0 && (await p.$$('.mine .bubble-photos button')).length === 2);
  await replied('8개');
  await wait(600);
  await shot('4-답');
  check('일정 8개', (await p.$$('.talk-added-item')).length === 8);
  let seen = await (await fetch(`${base}__ai`)).json();
  check('AI 에게 사진 두 장이 감', seen.at(-1).filter((x) => x.startsWith('<image')).length === 2);
  await p.click('.mine .bubble-photos button');
  await p.waitForSelector('.viewer');
  check('크게 보기', true);
  await p.keyboard.press('Escape');
  await wait(300);

  // 글 없이 PDF + 동영상
  await pick(2, pdf);
  await pick(1, clip);
  await settled(2);
  await shot('5-pdf-동영상');
  await next({ seen: '항공권', reply: '제주 항공권이네요. 일정에 넣을까요?' });
  await p.click('.talk-composer .send');
  await replied('제주');
  await wait(600);
  await shot('6-pdf-답');
  seen = await (await fetch(`${base}__ai`)).json();
  check('PDF 하나와 장면 여섯', seen.at(-1).filter((x) => x.startsWith('<document')).length === 1 && seen.at(-1).filter((x) => x.startsWith('<image')).length === 6);
  const bare = await p.evaluate(() => !document.querySelectorAll('.talk > .mine')[1].querySelector('.bubble'));
  check('글 없는 말에는 글 말풍선이 없음', bare);

  // 다시 열어도 그대로
  await p.reload({ waitUntil: 'networkidle0' });
  await p.waitForSelector('.talk .pdf-card');
  check('다시 열어도 사진·PDF 가 남음', (await p.$$('.mine .bubble-photos button')).length === 3);
  check('오류 없음', !errors.length, errors.join(' | '));
} catch (e) {
  check('끝까지 감', false, e.stack);
} finally {
  await browser.close();
  srv.kill();
}
