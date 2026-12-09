// Apps Script 에 붙는 부분: 시트 저장소, 잠금, 설정 값, 인터넷, 메뉴.
/* global SpreadsheetApp, PropertiesService, LockService, UrlFetchApp, Utilities, ContentService, CacheService */
import { createApp, makeVapidKeys, TABLES, vapidPairOk } from './core.js';
import { fcmAccessToken } from './fcm.js';

const HEADER = ['id', 'rev', '지움', '요약', 'data'];
const props = () => PropertiesService.getScriptProperties();

function sheetStore(ss) {
  const cache = {};
  let writeRev = null;
  const p = props();
  const rev = () => Number(p.getProperty('REV') || 0);

  function load(name) {
    if (cache[name]) return cache[name];
    const sh = ss.getSheetByName(name);
    if (!sh) throw new Error(`시트 '${name}'이 없어요. setup 을 다시 실행해 주세요.`);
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
    log: (m) => console.log(m),
  };
}

const json = (obj) => ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);

export function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch {
    return json({ ok: false, error: 'bad_request' });
  }
  return json(createApp(env()).handle(body));
}

export function doGet() {
  return ContentService.createTextOutput('부부 캘린더 서버가 동작 중이에요.');
}

/** 처음 한 번: 탭을 만들고 알림 키를 만든다. 다시 실행해도 안전하다. */
export function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  for (const name of TABLES) {
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.getRange(1, 1, 1, 5).setValues([HEADER]).setFontWeight('bold');
      sh.setFrozenRows(1);
      sh.getRange('A:E').setNumberFormat('@');
      sh.setColumnWidth(4, 260);
      sh.setColumnWidth(5, 420);
    }
  }
  const p = props();
  if (!p.getProperty('REV')) p.setProperty('REV', '0');
  if (!p.getProperty('VAPID_PRIVATE_KEY')) {
    const k = makeVapidKeys(random);
    p.setProperties({ VAPID_PRIVATE_KEY: k.privateKey, VAPID_PUBLIC_KEY: k.publicKey });
  }
  for (const name of ['Sheet1', '시트1']) {
    const sh = ss.getSheetByName(name);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  }
  return '준비 끝';
}

export function onOpen() {
  SpreadsheetApp.getUi().createMenu('부부 캘린더').addItem('점검', 'check').addToUi();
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
    `${mark(TABLES.every((t) => SpreadsheetApp.getActiveSpreadsheet().getSheetByName(t)))} 시트 탭 ${TABLES.length}개`,
  ];
  SpreadsheetApp.getUi().alert('부부 캘린더 점검', lines.join('\n'), SpreadsheetApp.getUi().ButtonSet.OK);
  return lines.join('\n');
}
