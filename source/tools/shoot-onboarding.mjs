// 처음 화면·캘린더 만들기·짝 초대 화면 캡처 (dev-server 8787 이 떠 있어야 한다)
import puppeteer from 'puppeteer-core';
const out = process.argv[2] || '/tmp';
const base = process.argv[3] || 'http://localhost:8787/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const p = await (await b.createBrowserContext()).newPage();
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto(base, { waitUntil: 'networkidle0' });
await p.screenshot({ path: `${out}/1-welcome.png` });
await p.click('.kakao-btn');
await p.waitForSelector('#u1');
await Promise.all([p.waitForNavigation(), p.click('#u1')]);
await p.waitForFunction(() => /어떻게 시작할까요/.test(document.body.innerText));
await p.screenshot({ path: `${out}/2-start.png` });
for (const h of await p.$$('.choice')) if ((await h.evaluate((e) => e.textContent)).includes('초대 코드로')) { await h.click(); break; }
await wait(300);
await p.type('.code-input', 'k7p2qx');
await p.screenshot({ path: `${out}/3-join-code.png` });
await b.close();
