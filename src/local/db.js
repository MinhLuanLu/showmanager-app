// Browser-only database: the same SQLite schema and migrations as the server, run with sql.js (WebAssembly)
// and saved in this browser's IndexedDB. Used by the static build (npm run build:static).
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';

const MIGRATIONS = import.meta.glob('../../migrations/sqlite/*.sql', { query: '?raw', import: 'default', eager: true });

const IDB_NAME = 'showmanager';
const IDB_STORE = 'files';
const IDB_KEY = 'showmanager.db';

let db;

function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(IDB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(IDB_STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbDo(mode, fn) {
  const conn = await idb();
  return new Promise((resolve, reject) => {
    const t = conn.transaction(IDB_STORE, mode);
    const req = fn(t.objectStore(IDB_STORE));
    t.oncomplete = () => { conn.close(); resolve(req.result); };
    t.onerror = () => { conn.close(); reject(t.error); };
  });
}

function migrate(d) {
  d.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  const done = new Set(d.exec('SELECT version FROM schema_migrations')[0]?.values.map((r) => r[0]) ?? []);
  const files = Object.keys(MIGRATIONS).map((p) => p.split('/').pop()).filter((f) => /^\d+_[\w-]+\.sql$/.test(f)).sort();
  for (const f of files) {
    const version = f.replace(/\.sql$/, '');
    if (done.has(version)) continue;
    d.exec('BEGIN');
    try {
      d.exec(MIGRATIONS[`../../migrations/sqlite/${f}`]);
      d.run('INSERT INTO schema_migrations (version) VALUES (?)', [version]);
      d.exec('COMMIT');
    } catch (e) {
      d.exec('ROLLBACK');
      throw new Error(`Migration ${f} failed: ${e.message}`);
    }
  }
}

let ready;
export function openDb() {
  ready ||= (async () => {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    const saved = await idbDo('readonly', (s) => s.get(IDB_KEY));
    db = saved ? new SQL.Database(new Uint8Array(saved)) : new SQL.Database();
    db.exec('PRAGMA foreign_keys = ON;');
    migrate(db);
    if (!saved) await save();
    return db;
  })();
  return ready;
}

/** Writes the whole database to IndexedDB. Called after every change. */
export async function save() {
  const bytes = db.export();
  db.exec('PRAGMA foreign_keys = ON;'); // export() can reset connection pragmas
  await idbDo('readwrite', (s) => s.put(bytes, IDB_KEY));
}

/** Replaces the database with an uploaded .db file (a backup from the server version or from this page). */
export async function restore(bytes) {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const next = new SQL.Database(new Uint8Array(bytes));
  next.exec('PRAGMA foreign_keys = ON;');
  migrate(next);
  db?.close();
  db = next;
  await save();
}

export async function wipe() {
  db?.close();
  db = null;
  ready = null;
  await idbDo('readwrite', (s) => s.delete(IDB_KEY));
}

export const exportBytes = () => db.export();

/** node:sqlite cannot bind booleans/undefined - normalise (same as the server). */
const clean = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);

function query(sql, params) {
  const st = db.prepare(sql);
  try {
    st.bind(params.map(clean));
    const rows = [];
    while (st.step()) rows.push(st.getAsObject());
    return rows;
  } finally { st.free(); }
}

export const all = (sql, ...params) => query(sql, params);
export const get = (sql, ...params) => query(sql, params)[0];
export function run(sql, ...params) {
  db.run(sql, params.map(clean));
  return {
    changes: db.getRowsModified(),
    lastInsertRowid: db.exec('SELECT last_insert_rowid()')[0].values[0][0],
  };
}

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function upsert(table, cols, data, pk = 'id') {
  const keys = cols.filter((c) => c in data);
  if (!keys.length) throw new Error('No fields to save');
  const sql = `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})
    ON CONFLICT(${pk}) DO UPDATE SET ${keys.filter((k) => k !== pk).map((k) => `${k}=excluded.${k}`).join(',') || `${pk}=${pk}`}`;
  return run(sql, ...keys.map((k) => data[k]));
}

export function updateRow(table, cols, pkValue, data, pk = 'id') {
  const keys = cols.filter((c) => c in data && c !== pk);
  if (!keys.length) return;
  run(`UPDATE ${table} SET ${keys.map((k) => `${k}=?`).join(',')} WHERE ${pk}=?`, ...keys.map((k) => data[k]), pkValue);
}
