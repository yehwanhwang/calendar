// Apps Script 흉내: Code.gs 를 Node vm 안에서 돌린다. TextEncoder, atob, crypto 는 일부러 넣지 않는다.
import vm from 'node:vm';
import fs from 'node:fs';
import crypto from 'node:crypto';

/** 가짜 구글 드라이브: 올린 파일을 메모리에 둔다 */
export function fakeDrive() {
  const files = new Map();
  let n = 0;
  const handle = (url, o) => {
    if (!/^https:\/\/www\.googleapis\.com\/(upload\/)?drive\//.test(url)) return null;
    if (!String(o?.headers?.Authorization || '').startsWith('Bearer ')) return { code: 401, text: '' };
    if (url === 'https://www.googleapis.com/drive/v3/files?fields=id') {
      const meta = JSON.parse(o.payload);
      const id = `folder${String(++n).padStart(8, '0')}`;
      files.set(id, { meta, bytes: Buffer.alloc(0) });
      return { code: 200, text: JSON.stringify({ id }) };
    }
    if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart')) {
      const buf = Buffer.from(o.payload.map((b) => b & 255));
      const boundary = /boundary=(\S+)/.exec(o.contentType)[1];
      const parts = buf.toString('latin1').split(`--${boundary}`);
      const meta = JSON.parse(Buffer.from(parts[1].split('\r\n\r\n')[1].trim(), 'latin1').toString('utf8'));
      const start = buf.indexOf('\r\n\r\n', buf.indexOf('image/jpeg')) + 4;
      const end = buf.lastIndexOf(`\r\n--${boundary}--`);
      const id = `file${String(++n).padStart(10, '0')}`;
      files.set(id, { meta, bytes: buf.subarray(start, end), trashed: false });
      return { code: 200, text: JSON.stringify({ id }) };
    }
    const m = /^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/([^?]+)(\?alt=media)?$/.exec(url);
    if (m && files.has(m[1])) {
      const f = files.get(m[1]);
      if (m[2]) return { code: 200, bytes: f.bytes };
      if (o.method === 'patch') {
        Object.assign(f, JSON.parse(o.payload));
        return { code: 200, text: '{}' };
      }
    }
    return null;
  };
  return { files, handle };
}

export function fakeGas({ fetch } = {}) {
  const drive = fakeDrive();
  const sheets = new Map(); // name -> rows (2D array, 1-based rows in API)
  const props = new Map();
  const logs = [];
  const cache = new Map();
  let flushes = 0;
  const sheetApi = (name) => {
    const rows = sheets.get(name);
    const range = (r, c, nr = 1, nc = 1) => ({
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => rows[r - 1 + i]?.[c - 1 + j] ?? '')),
      setValues(v) {
        v.forEach((line, i) => {
          rows[r - 1 + i] = rows[r - 1 + i] || [];
          line.forEach((x, j) => (rows[r - 1 + i][c - 1 + j] = x));
        });
        return this;
      },
      setNumberFormat() {
        return this;
      },
      setFontWeight() {
        return this;
      },
    });
    return {
      getLastRow: () => rows.length,
      getRange: (a, b, c, d) => (typeof a === 'string' ? range(1, 1, 1, 1) : range(a, b, c, d)),
      setFrozenRows() {},
      setColumnWidth() {},
    };
  };
  const ss = {
    getSheetByName: (n) => (sheets.has(n) ? sheetApi(n) : null),
    insertSheet: (n) => {
      sheets.set(n, []);
      return sheetApi(n);
    },
    getSheets: () => [...sheets.keys()],
    deleteSheet() {},
  };
  const signed = (buf) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
  const wrap = (r) => ({ getResponseCode: () => r.code, getContentText: () => r.text ?? '', getContent: () => signed(r.bytes ?? Buffer.from(r.text ?? '')) });
  const ctx = {
    console: { log: (m) => logs.push(String(m)) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      flush: () => flushes++,
      getUi: () => ({ createMenu: () => ({ addItem() { return this; }, addToUi() {} }), alert() {}, ButtonSet: { OK: 1 } }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => props.set(k, String(v)),
        setProperties: (o) => Object.entries(o).forEach(([k, v]) => props.set(k, String(v))),
        deleteProperty: (k) => props.delete(k),
      }),
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, s) => signed(crypto.createHash('sha256').update(String(s)).digest()),
      getUuid: () => crypto.randomUUID(),
      base64Decode: (b64) => signed(Buffer.from(b64, 'base64')),
      base64Encode: (bytes) => Buffer.from(bytes.map((b) => b & 255)).toString('base64'),
      newBlob: (str) => ({ getBytes: () => signed(Buffer.from(String(str), 'utf8')) }),
      computeRsaSha256Signature: (input, pem) => signed(crypto.sign('sha256', Buffer.from(String(input)), pem)),
    },
    CacheService: {
      getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }),
    },
    UrlFetchApp: {
      fetch: (url, o) => wrap(drive.handle(url, o) ?? fetch(url, o)),
      fetchAll: (reqs) => reqs.map((q) => wrap(drive.handle(q.url, q) ?? fetch(q.url, q))),
    },
    ScriptApp: { getOAuthToken: () => 'ya29.script' },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({ content: s, setMimeType() { return this; } }),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8'), ctx);
  const call = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).content);
  return { ctx, call, sheets, props, logs, cache, drive, flushes: () => flushes };
}
