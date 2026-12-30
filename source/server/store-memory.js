// 테스트와 개발 서버용 저장소: 일꾼의 SQLite(cloudflare/sql-store.js) 대신 메모리에 둔다.
export function memoryStore(db = { rev: 0, tables: {} }) {
  let writeRev = null;
  const t = (name) => {
    if (!db.tables[name]) db.tables[name] = new Map();
    return db.tables[name];
  };
  const nextRev = () => {
    if (writeRev == null) writeRev = db.rev + 1;
    return writeRev;
  };
  return {
    db,
    rows: (name) => [...t(name).values()].map((r) => ({ ...r, data: r.data == null ? null : JSON.parse(JSON.stringify(r.data)) })),
    since: (name, n) => [...t(name).values()].filter((r) => r.rev > n).map((r) => ({ ...r, data: r.data == null ? null : JSON.parse(JSON.stringify(r.data)) })),
    lastRev: (name) => [...t(name).values()].reduce((m, r) => Math.max(m, r.rev), 0),
    vacuum(keep) {
      for (const name of Object.keys(db.tables)) if (!keep.includes(name)) for (const [id, r] of t(name)) if (r.deleted) t(name).delete(id);
    },
    get: (name, id) => {
      const r = t(name).get(id);
      return r ? { ...r, data: r.data == null ? null : JSON.parse(JSON.stringify(r.data)) } : null;
    },
    put(name, id, data) {
      t(name).set(id, { id, rev: nextRev(), deleted: false, data: JSON.parse(JSON.stringify(data)) });
    },
    remove(name, id) {
      if (!t(name).has(id)) return;
      t(name).set(id, { id, rev: nextRev(), deleted: true, data: null });
    },
    /** 내용은 그대로 두고 번호만 올린다(지운 표시도) */
    touch(name, id) {
      const r = t(name).get(id);
      if (r) r.rev = nextRev();
    },
    rev: () => db.rev,
    setRev(n) {
      db.rev = n;
    },
    clear() {
      for (const name of Object.keys(db.tables)) for (const id of [...t(name).keys()]) this.remove(name, id);
    },
    flush() {
      if (writeRev != null) db.rev = writeRev;
      writeRev = null;
    },
  };
}
