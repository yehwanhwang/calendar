// 내 컴퓨터에서 돌려 보기: 화면(dist)과 서버 규칙(메모리 저장)을 한 주소에서.
// 카카오 대신 테스트 사용자를 고르는 화면이 뜬다. 끄면 데이터도 사라진다.
//   npm run serve   또는   npx vite-node --script scripts/dev-server.mjs [포트] [화면 폴더] [--slow] [--seoul]
//   서버 규칙이 화면과 같이 쓰는 src/lib/*.ts 를 가져와서 node 로 바로는 안 뜬다(vite-node 로 띄운다).
//   --ai 이면 Claude 흉내: POST /__ai 로 다음 답(JSON)을 쌓고, GET /__ai 로 무엇을 보냈는지 본다(글과 사진·PDF 크기). 쌓은 것이 없으면 짧게 답한다
//   --seoul 이면 사진을 서울에서 받는 흉내(/storage, 멈추기는 /__seoul?down=1), /__down?on=1 이면 서버가 끊긴 흉내
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { memoryService } from '../server/memory-service.js';
import { fakeSupabase } from '../server/fake-supabase.js';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const port2 = Number(args[0] || 8787);
const root = path.resolve(args[1] || 'dist');
const port = port2;
const site = `http://localhost:${port}/`;
const ai = process.argv.includes('--ai') ? { queue: [], seen: [] } : null;
const props = { KAKAO_REST_KEY: 'DEV', SITE_URL: site, ...(ai ? { ANTHROPIC_API_KEY: 'sk-dev' } : {}) };
/** Claude 흉내 */
const fakeClaude = async (r) => {
  const body = JSON.parse(r.payload);
  ai.seen.push(body.messages[0].content.map((b) => (b.type === 'text' ? b.text : `<${b.type} ${b.source.data.length}>`)));
  await new Promise((ok) => setTimeout(ok, 1500));
  const said = ai.queue.shift() ?? { reply: '네, 알겠어요.' };
  const out = { seen: '', reply: '', needSearch: false, focus: '', saveGuide: false, newGuide: '', guideNote: '', adds: [], marks: [], ...said };
  const text = body.output_config?.format ? JSON.stringify(out) : 'SKIP';
  return { code: 200, text: JSON.stringify({ id: 'msg_dev', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } }) };
};
const pushes = [];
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

const seoul = process.argv.includes('--seoul') ? fakeSupabase({ url: site.replace(/\/$/, '') }) : null;
// 사진·알림은 메모리, 알림은 /__pushes 에 쌓는다
const fresh = memoryService({
  supabase: seoul,
  fetch: (r) => {
    if (ai && r.url.startsWith('https://api.anthropic.com/v1/messages')) return fakeClaude(r);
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
const handle = async (body) => fresh.call(body);

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
/** 서버가 끊긴 흉내: 요청을 받자마자 연결을 끊는다 */
let down = false;
const slow = process.argv.includes('--slow');

http
  .createServer((req, res) => {
    const u = new URL(req.url, site);
    if (u.pathname === '/__down') {
      down = u.searchParams.get('on') === '1';
      return res.end(String(down));
    }
    if (ai && u.pathname === '/__ai') {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        if (req.method === 'POST') ai.queue.push(JSON.parse(body));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(ai.seen));
      });
      return;
    }
    if (down && u.pathname.startsWith('/api')) return req.socket.destroy();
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
    if ((u.pathname.startsWith('/api/photo/seoul') && req.method === 'POST') || (seoul && u.pathname.startsWith('/storage/'))) {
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
    // 사진 바로 올리기
    if (req.method === 'POST' && u.pathname === '/api/photo') {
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
    const file = /^\/api\/(file|photo)\/(.+)$/.exec(u.pathname);
    if (req.method === 'GET' && file) {
      const photo = file[1] === 'photo';
      void fresh.download(req.headers.authorization ?? null, file[2], photo ? 'photoInfo' : 'fileInfo').then((out) => {
        res.writeHead(200, { 'Content-Type': !out.ok ? 'application/json' : photo ? 'image/jpeg' : 'application/pdf' });
        res.end(out.ok ? out.body : JSON.stringify(out));
      });
      return;
    }
    // 동영상: 나눠 올리기·이어 보기
    if (u.pathname.startsWith('/api/video')) {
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
