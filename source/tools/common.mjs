import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

/** 예시 화면 검사는 늘 이 날에 돌린다(월말·연말에 칸이 없어 깨지지 않게). 시간은 그대로 흐른다 */
export const TODAY = '2026-12-18';
/** 오늘에서 n일 뒤 */
export const day = (n, today = TODAY) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export async function open({ root, port, dark = false, today = TODAY }) {
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const f = path.join(root, u === '/' ? 'index.html' : u);
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(port);
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--lang=ko-KR'], headless: true, env: { ...process.env, LANG: 'ko_KR.UTF-8', LANGUAGE: 'ko' } });
  const page = await browser.newPage();
  await page.evaluateOnNewDocument((at) => {
    const Real = Date;
    const shift = Real.parse(at) - Real.now();
    window.Date = class extends Real {
      constructor(...a) {
        if (a.length) super(...a);
        else super(Real.now() + shift);
      }
      static now() {
        return Real.now() + shift;
      }
    };
  }, `${today}T10:00:00+09:00`);
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }]);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('dialog', (d) => { errors.push('native dialog: ' + d.message()); d.accept(); });
  const base = `http://localhost:${port}/index.html`;
  const wait = (ms = 350) => new Promise((r) => setTimeout(r, ms));
  const text = () => page.evaluate(() => document.body.innerText);
  async function clickText(sel, txt) {
    for (const h of await page.$$(sel)) {
      const t = await h.evaluate((e) => e.textContent || '');
      if (t.includes(txt)) { await h.click(); await wait(); return; }
    }
    throw new Error(`없음: ${sel} "${txt}"`);
  }
  async function close() { await browser.close(); server.close(); }
  return { page, base, wait, text, clickText, errors, close };
}

/** 진짜 서버로 쓸 때 이 기기에 둔 사본(IndexedDB) */
export const readCache = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const r = indexedDB.open('couple', 1);
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          const q = r.result.transaction('kv').objectStore('kv').get('couple.cache.v1');
          q.onsuccess = () => {
            r.result.close();
            const v = q.result;
            resolve(typeof v === 'string' ? JSON.parse(v) : v);
          };
        };
      }),
  );
