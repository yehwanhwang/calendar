// 안드로이드 앱 흉내: 앱이 화면에 넣어 주는 window.Capacitor 를 가짜로 넣고,
// 카카오톡 로그인 → 들어오기 → 알림 자동 켜기 → 상대가 일정 추가하면 앱 알림(FCM) 요청 → 알림 누르면 그 일정으로.
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
const port = 8791;
const base = `http://localhost:${port}/`;
const srv = spawn('node', ['scripts/dev-server.mjs', String(port), 'dist', ...(process.env.LEGACY ? ['--legacy'] : [])], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true, env: { ...process.env, LANG: 'ko_KR.UTF-8' } });
let fails = 0;
const check = (name, ok, extra = '') => (ok || fails++, console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')));
const wait = (ms = 400) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const WV_UA = 'Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36';
const CHROME_UA = 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

function fakeNative(kakaoUser) {
  const listeners = {};
  let id = 0;
  const calls = [];
  const fire = (plugin, event, data) => (listeners[`${plugin}:${event}`] || []).forEach((cb) => cb(data));
  window.__native = { calls, fire };
  window.androidBridge = { postMessage() {} };
  const m = (names, rtype = 'promise') => names.map((name) => ({ name, rtype }));
  const ev = [...m(['removeListener', 'removeAllListeners']), ...m(['addListener'], 'callback')];
  window.Capacitor = {
    PluginHeaders: [
      { name: 'KakaoLogin', methods: [...m(['login', 'logout']), ...ev] },
      { name: 'AppInfo', methods: [...m(['get']), ...ev] },
      { name: 'App', methods: [...m(['minimizeApp', 'exitApp']), ...ev] },
      { name: 'PushNotifications', methods: [...m(['checkPermissions', 'requestPermissions', 'register', 'createChannel', 'unregister']), ...ev] },
    ],
    nativePromise(plugin, method, options) {
      calls.push(`${plugin}.${method}`);
      switch (`${plugin}.${method}`) {
        case 'KakaoLogin.login': return Promise.resolve({ accessToken: `at-u${kakaoUser}` });
        case 'AppInfo.get': return Promise.resolve({ pushReady: true, version: '1.0.7' });
        case 'PushNotifications.checkPermissions': return Promise.resolve({ receive: 'prompt' });
        case 'PushNotifications.requestPermissions': return Promise.resolve({ receive: 'granted' });
        case 'PushNotifications.register':
          setTimeout(() => fire('PushNotifications', 'registration', { value: `fcm-token-of-user-${kakaoUser}-${'x'.repeat(30)}` }), 60);
          return Promise.resolve();
        default: return Promise.resolve();
      }
    },
    nativeCallback(plugin, method, options, cb) {
      calls.push(`${plugin}.${method}:${options?.eventName}`);
      (listeners[`${plugin}:${options.eventName}`] ||= []).push(cb);
      return String(++id);
    },
  };
}

async function phone({ native, n, ua }) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setUserAgent(ua);
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && errors.push(m.text()));
  if (native) await p.evaluateOnNewDocument(fakeNative, n);
  return p;
}
const text = (p) => p.evaluate(() => document.body.innerText);
async function clickText(p, sel, t) {
  for (const h of await p.$$(sel)) if (((await h.evaluate((e) => e.textContent)) || '').includes(t)) { await h.click(); await wait(); return; }
  throw new Error(`없음 ${sel} ${t}`);
}

// 1) 크롬(웹)으로 연 안드로이드 폰: 로그인 화면에 '앱 받기'
const web = await phone({ native: false, n: 0, ua: CHROME_UA });
await web.goto(base, { waitUntil: 'networkidle0' });
check('웹(안드로이드 크롬) 로그인 화면에 앱 받기', (await text(web)).includes('안드로이드 앱 받기'));
const href = await web.$eval('.auth-box a', (a) => a.href).catch(() => '');
check('앱 받기 주소', href.endsWith('/releases/latest/download/calendar.apk'), href);

// 2) 앱(지우): 앱 안 화면(wv)이어도 '크롬에서 열어요'로 넘기지 않음 → 카카오톡 로그인
const h = await phone({ native: true, n: 1, ua: WV_UA });
await h.goto(base, { waitUntil: 'networkidle0' });
const t0 = await text(h);
check('앱: 크롬으로 넘기지 않음', !t0.includes('크롬에서 열어요') && t0.includes('카카오로 시작하기'));
check('앱: 앱 받기 버튼 없음', !t0.includes('안드로이드 앱 받기'));
const navs = [];
h.on('framenavigated', (f) => f === h.mainFrame() && navs.push(f.url()));
await h.click('.kakao-btn');
await h.waitForFunction(() => /어떻게 시작할까요/.test(document.body.innerText), { timeout: 8000 });
check('앱: 카카오톡 로그인 → 페이지 이동 없이 들어오기 화면', navs.length === 0, navs.join(','));
await clickText(h, '.choice', '새 캘린더 만들기');
// 만들면 바로 달력(혼자 바로 쓴다). 여러 커플 서버면 설정 → 함께 쓸 사람 초대하기 화면에서 코드를 읽는다.
await h.waitForSelector('.tabbar', { timeout: 15000 });
let shownCode = '';
if (!process.env.LEGACY) {
  await h.goto(base + '#/invite', { waitUntil: 'networkidle0' });
  await h.waitForFunction(() => /^[A-Z0-9]{6}$/.test(document.querySelector('.invite-code')?.textContent?.trim() ?? ''), { timeout: 15000 });
  shownCode = await h.$eval('.invite-code', (e) => e.textContent.trim());
  await clickText(h, '.tint-btn', '나중에 할게요');
  await h.waitForSelector('.tabbar');
}
await wait(1200);
const calls = await h.evaluate(() => window.__native.calls);
check('앱: 들어오자마자 알림 권한 묻고 등록', ['PushNotifications.requestPermissions', 'PushNotifications.createChannel', 'PushNotifications.register'].every((c) => calls.includes(c)), calls.join(' '));
check('앱: 알림 누름 듣기', calls.includes('PushNotifications.addListener:pushNotificationActionPerformed'));
check('앱: 서비스 워커 안 씀', await h.evaluate(async () => !(await navigator.serviceWorker?.getRegistration?.())));

// 3) 하늘(앱)도 들어와서 일정 추가 → 지우 폰으로 FCM 요청
const w = await phone({ native: true, n: 2, ua: WV_UA });
await w.goto(base, { waitUntil: 'networkidle0' });
await w.click('.kakao-btn');
await w.waitForFunction(() => /어떻게 시작할까요/.test(document.body.innerText), { timeout: 8000 });
await clickText(w, '.choice', '초대 코드로 들어가기');
await w.type('.code-input', /^[A-Z0-9]{6}$/.test(shownCode) ? shownCode : 'ABCDEF');
await clickText(w, '.big-btn', '들어가기');
await w.waitForSelector('.tabbar');
await wait(800);
await w.goto(base + '#/new?date=2026-12-24', { waitUntil: 'networkidle0' });
await w.type('.title-input', '크리스마스 이브 저녁');
await clickText(w, '.ed-bar button', '저장');
await wait(1500);
const pushes = await (await fetch(base + '__pushes?full=1')).json();
const fcm = pushes.filter((r) => String(r.url).startsWith('https://fcm.googleapis.com/v1/projects/dev-project/messages:send'));
const body = fcm.length ? JSON.parse(fcm[fcm.length - 1].payload) : null;
check('하늘가 일정 추가 → 지우 앱으로 FCM 요청', !!body && body.message.token.startsWith('fcm-token-of-user-1-'), `fcm=${fcm.length}`);
check('FCM 알림 내용', !!body && /일정을 추가했어요/.test(body.message.notification.title) && body.message.android.notification.channel_id === 'updates', body ? body.message.notification.title : '');
check('자기 자신에게는 안 보냄', !fcm.some((r) => JSON.parse(r.payload).message.token.startsWith('fcm-token-of-user-2-')));

// 4) 지우이 알림을 누름 → 그 일정으로
const url = body?.message?.data?.url ?? '';
// 실제로는 알림을 누르면 앱이 앞으로 나오며(visibilitychange) 새 내용을 받아 온다
await h.evaluate((u) => {
  document.dispatchEvent(new Event('visibilitychange'));
  window.__native.fire('PushNotifications', 'pushNotificationActionPerformed', { actionId: 'tap', notification: { data: { url: u } } });
}, url);
await wait(1200);
check('알림 누르면 그 일정 화면', h.url().includes('#/event/') && (await text(h)).includes('크리스마스 이브 저녁'), h.url());

// 4-2) 뒤로 버튼: 앞 화면 → 펼친 그날 목록 접기 → 달력에서는 두 번 눌러야 나감
const backBtn = () => h.evaluate(() => window.__native.fire('App', 'backButton', { canGoBack: false }));
check('앱: 뒤로 버튼 듣기', (await h.evaluate(() => window.__native.calls)).includes('App.addListener:backButton'));
await backBtn();
await wait(600);
check('뒤로 → 일정 화면에서 달력으로', !h.url().includes('#/event') && !!(await h.$('.month-grid')), h.url());
const sel = await h.$eval('.day.selected', (e) => e.dataset.date);
if (!(await h.$('.day-sheet.open'))) await h.click(`[data-date="${sel}"]`);
await wait(400);
check('같은 날을 다시 누르면 그날 목록 펼침', !!(await h.$('.day-sheet.open')));
await backBtn();
await wait(400);
check('뒤로 → 펼친 목록 접힘(앱은 안 나감)', !(await h.$('.day-sheet.open')) && !(await h.evaluate(() => window.__native.calls)).includes('App.minimizeApp'));
await backBtn();
await wait(300);
check('달력에서 뒤로 한 번 → 안내만', (await text(h)).includes('한 번 더 누르면 나가요') && !(await h.evaluate(() => window.__native.calls)).includes('App.minimizeApp'));
await backBtn();
await wait(300);
check('두 번 → 앱을 뒤로 보냄', (await h.evaluate(() => window.__native.calls)).includes('App.minimizeApp'));

// 4-3) 일정 추가 화면에서 뒤로 → 그 화면만 닫힘(앱은 안 나감). 쓰던 게 있으면 먼저 묻는다
await h.evaluate(() => { window.__native.calls.length = 0; });
await h.evaluate(() => { location.hash = '#/'; });
await wait(400);
await h.evaluate(() => { const b = document.querySelector('[aria-label="이 날에 일정 추가"]'); if (b) b.click(); else location.hash = '#/new?date=2026-12-26'; });
await wait(500);
check('일정 추가 화면 열림', h.url().includes('#/new'), h.url());
await h.type('.title-input', '쓰다 만 일정');
await backBtn();
await wait(300);
check('쓰던 중 뒤로 → 버릴지 묻기(앱은 그대로)', (await text(h)).includes('작성 중인 일정을 버릴까요?') && !(await h.evaluate(() => window.__native.calls)).includes('App.minimizeApp'));
await h.click('.dialog .destructive');
await wait(500);
check('버리기 → 일정 추가 화면만 닫힘', !h.url().includes('#/new') && !!(await h.$('.month-grid')) && !(await h.evaluate(() => window.__native.calls)).includes('App.minimizeApp'), h.url());
await h.evaluate(() => { location.hash = '#/new?date=2026-12-27'; });
await wait(500);
await backBtn();
await wait(400);
check('안 쓴 채 뒤로 → 바로 닫힘', !h.url().includes('#/new') && !(await h.$('.dialog')) && !(await h.evaluate(() => window.__native.calls)).includes('App.minimizeApp'), h.url());

// 5) 앱 설정: 버전·새 버전 받기
await h.goto(base + '#/settings', { waitUntil: 'networkidle0' });
await wait(600);
const st = await text(h);
check('앱 설정: 버전과 새 버전 받기', st.includes('1.0.7') && st.includes('앱 새 버전 받기') && st.includes('이 폰에서 알림 다시 켜기'));

// 6) 로그아웃하면 카카오 SDK 로그아웃도
const calls2 = await h.evaluate(() => window.__native.calls.length);
await h.evaluate(async () => {
  const b = [...document.querySelectorAll('button')].find((x) => /로그아웃/.test(x.textContent || ''));
  b?.click();
});
await wait(500);
await h.evaluate(async () => {
  const b = [...document.querySelectorAll('.sheet button, .alert button, dialog button, .dialog-actions button')].find((x) => /로그아웃/.test(x.textContent || ''));
  b?.click();
});
await wait(1000);
const after = await h.evaluate(() => window.__native.calls);
check('로그아웃 → 카카오 로그아웃도', after.slice(calls2).includes('KakaoLogin.logout') && (await text(h)).includes('카카오로 시작하기'), after.slice(calls2).join(' '));

check('화면 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
srv.kill();
console.log(fails ? `실패 ${fails}` : '모두 통과');
