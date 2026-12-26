// 내 컴퓨터에서 돌려 보기: 화면(dist)과 서버 규칙(메모리 저장)을 한 주소에서.
// 기본은 새 서버(여러 커플: server/directory.js + couple.js). --legacy 면 옛 서버(server/core.js, 한 부부).
// 카카오 대신 테스트 사용자를 고르는 화면이 뜬다. 끄면 데이터도 사라진다.
//   node scripts/dev-server.mjs [포트] [화면 폴더] [--legacy] [--slow] [--seoul]   --seoul 이면 사진을 서울에서 받는 흉내(/storage, 멈추기는 /__seoul?down=1)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createApp } from '../server/core.js';
import { memoryStore } from '../server/store-memory.js';
import { memoryService } from '../server/memory-service.js';
import { fakeSupabase } from '../server/fake-supabase.js';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const port2 = Number(args[0] || 8787);
const root = path.resolve(args[1] || 'dist');
const legacy = process.argv.includes('--legacy');
const port = port2;
const site = `http://localhost:${port}/`;
const db = { rev: 0, tables: {} };
const props = { KAKAO_REST_KEY: 'DEV', SITE_URL: site };
const pushes = [];
// 사진 일기 사진: 구글 드라이브 대신 메모리에
const photoStore = new Map();
const photos = {
  save: (b64) => {
    const id = `dev${crypto.randomBytes(9).toString('base64url')}`;
    photoStore.set(id, b64);
    return id;
  },
  read: (ids) => Object.fromEntries(ids.filter((i) => photoStore.has(i)).map((i) => [i, photoStore.get(i)])),
  trash: (ids) => ids.forEach((i) => photoStore.delete(i)),
};

const fakeFetch = (r) => {
  if (r.url === 'https://kauth.kakao.com/oauth/token') return { code: 200, text: JSON.stringify({ access_token: `at-${r.payload.code}` }) };
  // 앱 로그인(카카오 SDK 토큰) 흉내: 앱 ID 는 실제 캘린더 앱과 같게
  if (r.url === 'https://kapi.kakao.com/v1/user/access_token_info') return { code: 200, text: JSON.stringify({ id: 1, app_id: 1683142 }) };
  if (r.url === 'https://kapi.kakao.com/v2/user/me') {
    const n = r.headers.Authorization.replace('Bearer at-u', '');
    return { code: 200, text: JSON.stringify({ id: 1000 + Number(n), kakao_account: { profile: { nickname: ['', '예환', '수진'][n] || `사용자${n}` } } }) };
  }
  return { code: 404, text: '' };
};

const env = () => ({
  store: memoryStore(db),
  lock: (fn) => fn(),
  now: () => Date.now(),
  random: (n) => crypto.randomBytes(n),
  prop: (k) => props[k] ?? null,
  fetch: fakeFetch,
  fetchAll: (reqs) => reqs.map((r) => (pushes.push(r), { code: 201 })),
  // 앱 알림(FCM) 흉내: 실제로 보내지 않고 /__pushes 에 쌓는다
  fcmAccess: () => ({ accessToken: 'dev-fcm', projectId: 'dev-project' }),
  photos,
  log: (m) => console.log('[server]', m),
});

const seoul = process.argv.includes('--seoul') ? fakeSupabase({ url: site.replace(/\/$/, '') }) : null;
// 새 서버: 사진·알림은 메모리, 알림은 /__pushes 에 쌓는다
const fresh = memoryService({
  supabase: seoul,
  fetch: (r) => {
    if (r.url.startsWith('https://fcm.googleapis.com/') || r.url.startsWith('https://fcm') || /^https:\/\/(?!kauth|kapi)/.test(r.url)) {
      pushes.push(r);
      return { code: 201, text: '{}' };
    }
    if (r.url === 'https://kapi.kakao.com/v1/user/unlink') return { code: 200, text: '{}' };
    return fakeFetch(r);
  },
  props,
  fcmAccess: async () => ({ accessToken: 'dev-fcm', projectId: 'dev-project' }),
  log: (m) => console.log('[server]', m),
});
const handle = async (body) => (legacy ? createApp(env()).handle(body) : fresh.call(body));

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const slow = process.argv.includes('--slow');

http
  .createServer((req, res) => {
    const u = new URL(req.url, site);
    if (req.method === 'POST' && u.pathname === '/api') {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (c) => (body += c));
      req.on('end', async () => {
        let parsed = null;
        try {
          parsed = JSON.parse(body);
        } catch {
          /* 아래 */
        }
        const out = JSON.stringify(parsed ? await handle(parsed) : { ok: false, error: 'bad_request' });
        setTimeout(() => {
          res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
          res.end(out);
        }, slow ? 1200 : 0);
      });
      return;
    }
    // 사진을 서울에서 받기: 주소 내주기·옮기기, 그리고 서울(Supabase) 흉내
    if ((u.pathname.startsWith('/api/photo/seoul') && req.method === 'POST' && !legacy) || (seoul && u.pathname.startsWith('/storage/'))) {
      const parts = [];
      req.on('data', (c) => parts.push(c));
      req.on('end', async () => {
        const body = Buffer.concat(parts);
        if (u.pathname.startsWith('/storage/')) {
          const r = await seoul.fetch(u.href, { method: req.method, headers: { 'Content-Type': req.headers['content-type'] ?? '' }, body });
          res.writeHead(r.status, { 'Content-Type': 'application/json' });
          return res.end(await r.text());
        }
        const out = await fresh.seoulPost(req.headers.authorization ?? null, u.pathname.slice('/api'.length) + u.search, body.length ? JSON.parse(body) : null);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(out));
      });
      return;
    }
    if (seoul && u.pathname === '/__seoul') {
      if (u.searchParams.has('down')) seoul.down = u.searchParams.get('down') === '1';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ left: seoul.files.size, puts: seoul.calls.filter((c) => c.startsWith('PUT')).length }));
      return;
    }
    // 새 서버의 사진 바로 올리기(--legacy 는 예전 서버라 없다 → 화면이 uploadPhoto 로 올린다)
    if (req.method === 'POST' && u.pathname === '/api/photo' && !legacy) {
      const parts = [];
      req.on('data', (c) => parts.push(c));
      req.on('end', async () => {
        const out = JSON.stringify(await fresh.upload(req.headers.authorization ?? null, Buffer.concat(parts), req.headers['content-type']));
        setTimeout(() => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(out);
        }, slow ? 1200 : 0);
      });
      return;
    }
    if (req.method === 'GET' && u.pathname.startsWith('/api/file/') && !legacy) {
      void fresh.download(req.headers.authorization ?? null, u.pathname.slice('/api/file/'.length)).then((out) => {
        res.writeHead(200, { 'Content-Type': out.ok ? 'application/pdf' : 'application/json' });
        res.end(out.ok ? out.body : JSON.stringify(out));
      });
      return;
    }
    // 동영상: 나눠 올리기·이어 보기
    if (u.pathname.startsWith('/api/video') && !legacy) {
      const url = u.pathname.slice('/api'.length) + u.search;
      const auth = req.headers.authorization ?? null;
      const json = (o) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(o));
      };
      if (req.method === 'GET') {
        void fresh.playVideo(auth, url, req.headers.range ?? null).then((out) => {
          if (!out.ok) return json(out);
          res.writeHead(out.status, out.headers);
          res.end(out.body);
        });
        return;
      }
      const parts = [];
      req.on('data', (c) => parts.push(c));
      req.on('end', async () => {
        const out = await fresh.uploadVideo(auth, url, Buffer.concat(parts)).catch(() => ({ ok: false, error: 'server_error' }));
        setTimeout(() => json(out), slow ? 1200 : 0);
      });
      return;
    }
    if (u.pathname === '/fake-kakao') {
      const back = (n) => `${u.searchParams.get('redirect_uri')}?code=u${n}&state=${encodeURIComponent(u.searchParams.get('state'))}`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta name=viewport content="width=device-width"><h3>카카오 대신</h3><p><a id=u1 href="${back(1)}">예환으로 로그인</a></p><p><a id=u2 href="${back(2)}">수진으로 로그인</a></p><p><a id=u3 href="${back(3)}">세 번째 사람</a></p>`);
      return;
    }
    if (u.pathname === '/config.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end(`window.APP_CONFIG = { apiUrl: '/api', kakaoRestKey: 'DEV', kakaoAuthUrl: '/fake-kakao' };`);
      return;
    }
    if (u.pathname === '/__pushes') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(u.searchParams.has('full') ? pushes.map((p) => ({ url: p.url, payload: p.payload })) : pushes.map((p) => p.url)));
      return;
    }
    const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  })
  .listen(port, () => console.log(`http://localhost:${port}/`));
