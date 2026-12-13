// Apps Script 에 붙는 부분: 시트 저장소, 잠금, 설정 값, 인터넷, 메뉴.
/* global SpreadsheetApp, PropertiesService, LockService, UrlFetchApp, Utilities, ContentService, CacheService, ScriptApp */
import { createApp, makeVapidKeys, TABLES, vapidPairOk } from './core.js';
import { fcmAccessToken } from './fcm.js';

const HEADER = ['id', 'rev', '지움', '요약', 'data'];
const props = () => PropertiesService.getScriptProperties();

function makeTab(ss, name) {
  const sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, 5).setValues([HEADER]).setFontWeight('bold');
  sh.setFrozenRows(1);
  sh.getRange('A:E').setNumberFormat('@');
  sh.setColumnWidth(4, 260);
  sh.setColumnWidth(5, 420);
  return sh;
}

// ---- 사진 일기 사진: 이 스크립트를 만든 구글 계정의 드라이브 '부부 캘린더 사진' 폴더 ----
// 권한은 drive.file(이 스크립트가 만든 파일만)이라 드라이브의 다른 파일에는 손대지 않는다.
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const driveAuth = () => ({ Authorization: `Bearer ${ScriptApp.getOAuthToken()}` });

function photoFolder() {
  const p = props();
  const saved = p.getProperty('PHOTO_FOLDER');
  if (saved) return saved;
  const r = UrlFetchApp.fetch(`${DRIVE}?fields=id`, {
    method: 'post',
    contentType: 'application/json',
    headers: driveAuth(),
    payload: JSON.stringify({ name: '부부 캘린더 사진', mimeType: 'application/vnd.google-apps.folder' }),
    muteHttpExceptions: true,
  });
  if (r.getResponseCode() !== 200) throw new Error(`드라이브 폴더를 만들지 못했어요 ${r.getResponseCode()} ${r.getContentText().slice(0, 200)}`);
  const id = JSON.parse(r.getContentText()).id;
  p.setProperty('PHOTO_FOLDER', id);
  return id;
}

const drivePhotos = {
  save(b64, name) {
    const boundary = `cal${Utilities.getUuid().replace(/-/g, '')}`;
    const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [photoFolder()] })}\r\n--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`;
    const body = Utilities.newBlob(head).getBytes().concat(Utilities.base64Decode(b64), Utilities.newBlob(`\r\n--${boundary}--`).getBytes());
    const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'post',
      contentType: `multipart/related; boundary=${boundary}`,
      headers: driveAuth(),
      payload: body,
      muteHttpExceptions: true,
    });
    if (r.getResponseCode() !== 200) throw new Error(`사진을 올리지 못했어요 ${r.getResponseCode()} ${r.getContentText().slice(0, 200)}`);
    return JSON.parse(r.getContentText()).id;
  },
  read(ids) {
    const h = driveAuth();
    const res = UrlFetchApp.fetchAll(ids.map((id) => ({ url: `${DRIVE}/${id}?alt=media`, headers: h, muteHttpExceptions: true })));
    const out = {};
    res.forEach((r, i) => {
      if (r.getResponseCode() === 200) out[ids[i]] = Utilities.base64Encode(r.getContent());
    });
    return out;
  },
  trash(ids) {
    const h = driveAuth();
    try {
      UrlFetchApp.fetchAll(
        ids.map((id) => ({ url: `${DRIVE}/${id}`, method: 'patch', contentType: 'application/json', headers: h, payload: JSON.stringify({ trashed: true }), muteHttpExceptions: true })),
      );
    } catch (e) {
      console.log(`사진 휴지통 실패 ${e && e.message}`);
    }
  },
};

function sheetStore(ss) {
  const cache = {};
  let writeRev = null;
  const p = props();
  const rev = () => Number(p.getProperty('REV') || 0);

  function load(name) {
    if (cache[name]) return cache[name];
    const sh = ss.getSheetByName(name) || makeTab(ss, name);
    const last = sh.getLastRow();
    const values = last > 1 ? sh.getRange(2, 1, last - 1, 5).getValues() : [];
    const map = new Map();
    const rowOf = new Map();
    values.forEach((v, i) => {
      const id = String(v[0] || '');
      if (!id) return;
      const deleted = v[2] === 1 || v[2] === '1' || v[2] === true;
      map.set(id, { id, rev: Number(v[1]) || 0, deleted, data: deleted || !v[4] ? null : JSON.parse(String(v[4])) });
      rowOf.set(id, i + 2);
    });
    cache[name] = { sh, map, rowOf, updates: new Map(), appends: [], firstAppend: last + 1, nextRow: last + 1 };
    return cache[name];
  }

  function write(name, id, deleted, data, summary) {
    const c = load(name);
    if (writeRev == null) writeRev = rev() + 1;
    c.map.set(id, { id, rev: writeRev, deleted, data });
    const vals = [id, writeRev, deleted ? 1 : '', String(summary || '').slice(0, 100), deleted ? '' : JSON.stringify(data)];
    if (c.rowOf.has(id)) {
      const row = c.rowOf.get(id);
      if (row >= c.firstAppend) c.appends[row - c.firstAppend] = vals;
      else c.updates.set(row, vals);
    } else {
      c.rowOf.set(id, c.nextRow++);
      c.appends.push(vals);
    }
  }

  const copy = (r) => (r ? { ...r, data: r.data == null ? null : JSON.parse(JSON.stringify(r.data)) } : null);
  return {
    rows: (name) => [...load(name).map.values()].map(copy),
    get: (name, id) => copy(load(name).map.get(id)),
    put: (name, id, data, summary) => write(name, id, false, data, summary),
    remove: (name, id) => {
      if (load(name).map.has(id)) write(name, id, true, null, '');
    },
    rev,
    flush() {
      if (writeRev == null) return;
      for (const c of Object.values(cache)) {
        if (c.appends.length) {
          const r = c.sh.getRange(c.firstAppend, 1, c.appends.length, 5);
          r.setNumberFormat('@');
          r.setValues(c.appends);
          c.firstAppend += c.appends.length;
          c.appends = [];
        }
        for (const [row, vals] of c.updates) c.sh.getRange(row, 1, 1, 5).setValues([vals]);
        c.updates.clear();
      }
      SpreadsheetApp.flush();
      p.setProperty('REV', String(writeRev));
      writeRev = null;
    },
  };
}

function random(n) {
  const out = new Uint8Array(n);
  let i = 0;
  while (i < n) {
    const d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random());
    for (const b of d) if (i < n) out[i++] = b & 255;
  }
  return out;
}

const toJavaBytes = (u8) => Array.from(u8, (b) => (b > 127 ? b - 256 : b));
function gasRequest(req) {
  const o = { method: req.method || 'get', muteHttpExceptions: true };
  if (req.headers) o.headers = req.headers;
  if (req.contentType) o.contentType = req.contentType;
  if (req.payload !== undefined) o.payload = req.payload instanceof Uint8Array ? toJavaBytes(req.payload) : req.payload;
  return o;
}

function env() {
  const p = props();
  return {
    store: sheetStore(SpreadsheetApp.getActiveSpreadsheet()),
    lock(fn) {
      const lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        return fn();
      } finally {
        lock.releaseLock();
      }
    },
    now: () => Date.now(),
    random,
    prop: (k) => p.getProperty(k),
    fetch(req) {
      const r = UrlFetchApp.fetch(req.url, gasRequest(req));
      return { code: r.getResponseCode(), text: r.getContentText() };
    },
    fetchAll(reqs) {
      return UrlFetchApp.fetchAll(reqs.map((r) => ({ url: r.url, ...gasRequest(r) }))).map((r) => ({ code: r.getResponseCode(), text: r.getContentText() }));
    },
    fcmAccess() {
      return fcmAccessToken({
        serviceAccount: p.getProperty('FCM_SERVICE_ACCOUNT'),
        cache: CacheService.getScriptCache(),
        now: Date.now(),
        sign: (input, pem) => Uint8Array.from(Utilities.computeRsaSha256Signature(input, pem), (b) => b & 255),
        fetch: (req) => {
          const r = UrlFetchApp.fetch(req.url, gasRequest(req));
          return { code: r.getResponseCode(), text: r.getContentText() };
        },
        log: (m) => console.log(m),
      });
    },
    photos: drivePhotos,
    log: (m) => console.log(m),
  };
}

const json = (obj) => ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);

/** 새 서버로 옮긴 뒤에는 읽기만 된다(옮긴 뒤 들어온 저장이 사라지지 않게) */
const READ_ONLY_OK = ['login', 'loginKakaoToken', 'logout', 'me', 'sync', 'photos'];

export function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch {
    return json({ ok: false, error: 'bad_request' });
  }
  if (props().getProperty('MOVED_TO') && !READ_ONLY_OK.includes(body && body.fn)) return json({ ok: false, error: 'server_moved' });
  return json(createApp(env()).handle(body));
}

// ---- 새 서버(클라우드플레어)로 옮기기 ----
// 스크립트 속성 NEW_SERVER_URL(새 서버 주소)과 MIGRATE_KEY(새 서버 비밀 값과 같은 값)를 넣고 migrateToCloudflare 를 실행한다.
// 처음 실행: 이 서버를 읽기 전용으로 바꾸고 데이터를 옮긴다. 사진이 많으면 몇 번 더 실행하라고 알려 준다(다시 실행해도 안전).
function moveRequest(path, body) {
  const p = props();
  const base = String(p.getProperty('NEW_SERVER_URL') || '').replace(/\/+$/, '');
  const key = p.getProperty('MIGRATE_KEY');
  if (!/^https:\/\//.test(base) || !key) throw new Error('스크립트 속성 NEW_SERVER_URL, MIGRATE_KEY 를 먼저 넣어 주세요.');
  const r = UrlFetchApp.fetch(base + path, {
    method: 'post',
    contentType: 'text/plain;charset=utf-8',
    headers: { 'X-Migrate-Key': key },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
  let out = null;
  try {
    out = JSON.parse(r.getContentText());
  } catch {
    /* 아래 */
  }
  if (r.getResponseCode() !== 200 || !out || !out.ok) throw new Error(`새 서버 ${path} 실패 ${r.getResponseCode()} ${r.getContentText().slice(0, 200)}`);
  return out.data;
}

export function migrateToCloudflare() {
  const started = Date.now();
  const p = props();
  const store = sheetStore(SpreadsheetApp.getActiveSpreadsheet());
  const lines = [];
  if (!p.getProperty('MIGRATED_DATA')) {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      p.setProperty('MOVED_TO', p.getProperty('NEW_SERVER_URL') || 'cloudflare');
      const tables = {};
      for (const t of TABLES) {
        if (t === 'sessions') continue;
        tables[t] = store.rows(t).filter((r) => !r.deleted && r.data).map((r) => ({ id: r.id, data: r.data }));
      }
      const sessions = store.rows('sessions').filter((r) => !r.deleted && r.data && Date.parse(r.data.expiresAt) > Date.now()).map((r) => ({ id: r.id, data: r.data }));
      const vapid = { publicKey: p.getProperty('VAPID_PUBLIC_KEY'), privateKey: p.getProperty('VAPID_PRIVATE_KEY') };
      const res = moveRequest('/admin/import', { rev: store.rev(), tables, sessions, vapid });
      p.setProperty('MIGRATED_DATA', res.coupleId);
      lines.push(`데이터를 옮겼어요: 일정 ${tables.events.length}개, 일기 ${tables.diary.length}개, 세션 ${sessions.length}개`);
    } catch (e) {
      p.deleteProperty('MOVED_TO');
      throw e;
    } finally {
      lock.releaseLock();
    }
  }
  movePhotos(store, started, lines, 'migrateToCloudflare');
  console.log(lines.join('\n'));
  return lines.join('\n');
}

/** 일기와 프로필에 붙은 사진 중 새 서버에 없는 것을 옮긴다(시간이 모자라면 다시 실행하라고 적는다) */
function movePhotos(store, started, lines, again) {
  const ids = [];
  for (const r of store.rows('diary')) if (!r.deleted && r.data) for (const x of r.data.photos || []) ids.push(x.f, x.t);
  for (const r of store.rows('members')) if (!r.deleted && r.data && r.data.avatar) ids.push(r.data.avatar.f, r.data.avatar.t);
  const todo = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const have = new Set(moveRequest('/admin/photos/have', { ids: chunk }).have);
    for (const id of chunk) if (!have.has(id)) todo.push(id);
  }
  let moved = 0;
  while (todo.length && Date.now() - started < 4.5 * 60000) {
    const batch = todo.splice(0, 4);
    const photos = drivePhotos.read(batch);
    moveRequest('/admin/photos', { photos });
    moved += Object.keys(photos).length;
  }
  lines.push(todo.length ? `사진 ${moved}장 옮김, ${todo.length}장 남음 → ${again} 를 한 번 더 실행해 주세요.` : `사진까지 다 옮겼어요(${ids.length}장). 끝!`);
}

/**
 * 옮긴 뒤에도 옛 서버에 저장된 것(옛 앱으로 쓴 일정·일기 등)을 새 서버로 더 옮긴다.
 * 새 서버에 이미 있는 것은 덮어쓰지 않고 빠진 것만 넣는다. 다시 실행해도 안전하다.
 */
export function migrateMissing() {
  const started = Date.now();
  const p = props();
  if (!p.getProperty('MIGRATED_DATA')) throw new Error('먼저 migrateToCloudflare 를 실행해 주세요.');
  p.setProperty('MOVED_TO', p.getProperty('NEW_SERVER_URL') || 'cloudflare');
  const store = sheetStore(SpreadsheetApp.getActiveSpreadsheet());
  const tables = {};
  for (const t of TABLES) {
    if (t === 'sessions' || t === 'pushsubs') continue;
    tables[t] = store.rows(t).filter((r) => !r.deleted && r.data).map((r) => ({ id: r.id, data: r.data, summary: missingLabel(t, r.data) }));
  }
  const res = moveRequest('/admin/import-missing', { rev: store.rev(), tables });
  const shown = res.added.filter((a) => a.table !== 'activity');
  const lines = [shown.length ? `새 서버에 없던 것 ${shown.length}개를 넣었어요:` : '새 서버에 빠진 일정·일기가 없어요.'];
  for (const a of shown) lines.push(`- ${a.summary}`);
  movePhotos(store, started, lines, 'migrateMissing');
  console.log(lines.join('\n'));
  return lines.join('\n');
}

const TABLE_NAMES = { events: '일정', diary: '일기', comments: '댓글', memos: '메모', categories: '카테고리', members: '사람', activity: '알림' };
function missingLabel(t, d) {
  const what = d.title || d.body || d.name || d.text || d.kind || '';
  return `${TABLE_NAMES[t] || t} ${d.startDate || d.date || ''} ${String(what).split('\n')[0].slice(0, 40)}`.replace(/\s+/g, ' ').trim();
}

export function doGet() {
  return ContentService.createTextOutput('부부 캘린더 서버가 동작 중이에요.');
}

/** 처음 한 번: 탭을 만들고 알림 키를 만든다. 다시 실행해도 안전하다. */
export function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  for (const name of TABLES) {
    if (!ss.getSheetByName(name)) makeTab(ss, name);
  }
  const p = props();
  if (!p.getProperty('REV')) p.setProperty('REV', '0');
  if (!p.getProperty('VAPID_PRIVATE_KEY')) {
    const k = makeVapidKeys(random);
    p.setProperties({ VAPID_PRIVATE_KEY: k.privateKey, VAPID_PUBLIC_KEY: k.publicKey });
  }
  photoFolder(); // 사진 일기 폴더 (처음 실행 때 드라이브 권한을 묻는다)
  for (const name of ['Sheet1', '시트1']) {
    const sh = ss.getSheetByName(name);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  }
  return '준비 끝';
}

export function onOpen() {
  SpreadsheetApp.getUi().createMenu('부부 캘린더').addItem('점검', 'check').addItem('새 서버로 옮기기', 'migrateToCloudflare').addItem('빠진 것 더 옮기기', 'migrateMissing').addToUi();
}

function fcmOk(json) {
  try {
    const a = JSON.parse(json);
    return !!(a.project_id && a.client_email && /BEGIN PRIVATE KEY/.test(a.private_key));
  } catch {
    return false;
  }
}

/** 설정 값이 다 들어갔는지 보여 준다 */
export function check() {
  const p = props();
  const mark = (ok) => (ok ? '✓' : '✗');
  const v = { publicKey: p.getProperty('VAPID_PUBLIC_KEY'), privateKey: p.getProperty('VAPID_PRIVATE_KEY') };
  const lines = [
    `${mark(!!p.getProperty('KAKAO_REST_KEY'))} KAKAO_REST_KEY`,
    `${p.getProperty('KAKAO_CLIENT_SECRET') ? '✓' : '–'} KAKAO_CLIENT_SECRET (카카오에서 '사용 안 함'이면 비워 둬요)`,
    `${mark(/^https:\/\/.+\/$/.test(p.getProperty('SITE_URL') || ''))} SITE_URL (끝이 / 로 끝나는 웹페이지 주소)`,
    `${mark(v.publicKey && vapidPairOk(v))} 웹 알림 키 (setup 이 만들어요)`,
    `${fcmOk(p.getProperty('FCM_SERVICE_ACCOUNT')) ? '✓' : '–'} FCM_SERVICE_ACCOUNT (앱 알림: 파이어베이스 서비스 계정 JSON 통째로)`,
    `${mark(!!p.getProperty('PHOTO_FOLDER'))} 사진 일기 드라이브 폴더 (setup 이 만들어요)`,
    `${mark(TABLES.every((t) => SpreadsheetApp.getActiveSpreadsheet().getSheetByName(t)))} 시트 탭 ${TABLES.length}개`,
  ];
  SpreadsheetApp.getUi().alert('부부 캘린더 점검', lines.join('\n'), SpreadsheetApp.getUi().ButtonSet.OK);
  return lines.join('\n');
}
