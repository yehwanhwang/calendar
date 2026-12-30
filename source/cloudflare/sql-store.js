// Durable Object 의 SQLite 에 줄을 둔다. 저장소 모양은 store-memory.js 와 같다(id|rev|지움|요약|data).
/** tombstones=false 면 지울 때 줄을 바로 없앤다(디렉터리: 동기화가 없어서 지운 표시가 필요 없다) */
export function sqlStore(sql, { tombstones = true } = {}) {
  sql.exec(`CREATE TABLE IF NOT EXISTS rows (tbl TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, deleted INTEGER NOT NULL, summary TEXT, data TEXT, PRIMARY KEY (tbl, id))`);
  sql.exec(`CREATE INDEX IF NOT EXISTS rows_rev ON rows (tbl, rev)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)`);
  let writeRev = null;
  const rev = () => Number(sql.exec(`SELECT v FROM meta WHERE k = 'rev'`).toArray()[0]?.v ?? 0);
  const next = () => {
    if (writeRev == null) writeRev = rev() + 1;
    return writeRev;
  };
  const row = (r) => ({ id: r.id, rev: r.rev, deleted: r.deleted === 1, data: r.data == null ? null : JSON.parse(r.data) });
  return {
    rows: (t) => sql.exec(`SELECT id, rev, deleted, data FROM rows WHERE tbl = ?`, t).toArray().map(row),
    /** rev 보다 나중에 바뀐 줄만(지운 표시도) */
    since: (t, n) => sql.exec(`SELECT id, rev, deleted, data FROM rows WHERE tbl = ? AND rev > ?`, t, n).toArray().map(row),
    /** 그 표에서 가장 나중 번호 */
    lastRev: (t) => Number(sql.exec(`SELECT MAX(rev) AS n FROM rows WHERE tbl = ?`, t).toArray()[0]?.n ?? 0),
    /** keep 밖 표의 지운 표시를 없앤다 */
    vacuum(keep) {
      sql.exec(`DELETE FROM rows WHERE deleted = 1 AND tbl NOT IN (${keep.map(() => '?').join(',')})`, ...keep);
    },
    get(t, id) {
      const r = sql.exec(`SELECT id, rev, deleted, data FROM rows WHERE tbl = ? AND id = ?`, t, id).toArray()[0];
      return r ? row(r) : null;
    },
    put(t, id, data, summary) {
      sql.exec(`INSERT OR REPLACE INTO rows (tbl, id, rev, deleted, summary, data) VALUES (?, ?, ?, 0, ?, ?)`, t, id, next(), String(summary ?? '').slice(0, 100), JSON.stringify(data));
    },
    remove(t, id) {
      const has = sql.exec(`SELECT 1 FROM rows WHERE tbl = ? AND id = ?`, t, id).toArray().length > 0;
      if (!has) return;
      if (tombstones) sql.exec(`UPDATE rows SET rev = ?, deleted = 1, summary = '', data = NULL WHERE tbl = ? AND id = ?`, next(), t, id);
      else sql.exec(`DELETE FROM rows WHERE tbl = ? AND id = ?`, t, id);
    },
    /** 내용은 그대로 두고 번호만 올린다(지운 표시도) */
    touch(t, id) {
      sql.exec(`UPDATE rows SET rev = ? WHERE tbl = ? AND id = ?`, next(), t, id);
    },
    rev,
    setRev(n) {
      sql.exec(`INSERT OR REPLACE INTO meta (k, v) VALUES ('rev', ?)`, String(n));
    },
    /** 영구 삭제: 지운 표시도 남기지 않는다 */
    clear() {
      sql.exec(`DELETE FROM rows`);
      writeRev = null;
    },
    flush() {
      if (writeRev == null) return;
      sql.exec(`INSERT OR REPLACE INTO meta (k, v) VALUES ('rev', ?)`, String(writeRev));
      writeRev = null;
    },
  };
}
