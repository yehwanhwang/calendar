// Apps Script 흉내: Code.gs 를 Node vm 안에서 돌린다. TextEncoder, atob, crypto 는 일부러 넣지 않는다.
import vm from 'node:vm';
import fs from 'node:fs';
import crypto from 'node:crypto';

export function fakeGas({ fetch } = {}) {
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
      }),
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, s) => signed(crypto.createHash('sha256').update(String(s)).digest()),
      getUuid: () => crypto.randomUUID(),
      computeRsaSha256Signature: (input, pem) => signed(crypto.sign('sha256', Buffer.from(String(input)), pem)),
    },
    CacheService: {
      getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }),
    },
    UrlFetchApp: {
      fetch: (url, o) => {
        const r = fetch(url, o);
        return { getResponseCode: () => r.code, getContentText: () => r.text ?? '' };
      },
      fetchAll: (reqs) => reqs.map((q) => {
        const r = fetch(q.url, q);
        return { getResponseCode: () => r.code, getContentText: () => r.text ?? '' };
      }),
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({ content: s, setMimeType() { return this; } }),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8'), ctx);
  const call = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).content);
  return { ctx, call, sheets, props, logs, cache, flushes: () => flushes };
}
