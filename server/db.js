import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(__dirname, '..', 'data');
export const DB_PATH = process.env.SHOWMANAGER_DB || path.join(DATA_DIR, 'showmanager.db');
export const MIGRATIONS_DIR = path.resolve(__dirname, '..', 'migrations', 'sqlite');

let db;

export function openDb(file = DB_PATH) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  // DELETE journal (no -wal side files) is safer inside OneDrive/Dropbox folders.
  db.exec('PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

/**
 * Applies every migrations/sqlite/NNN_name.sql file that has not run yet, in order.
 * Each file runs in its own transaction and is recorded in schema_migrations.
 * Returns the versions that were applied now.
 */
export function migrate(d, dir = MIGRATIONS_DIR) {
  d.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  const done = new Set(d.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
  const files = fs.readdirSync(dir).filter((f) => /^\d+_[\w-]+\.sql$/.test(f)).sort();
  const applied = [];
  for (const f of files) {
    const version = f.replace(/\.sql$/, '');
    if (done.has(version)) continue;
    d.exec('BEGIN');
    try {
      d.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
      d.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(version);
      d.exec('COMMIT');
      applied.push(version);
    } catch (e) {
      d.exec('ROLLBACK');
      throw new Error(`Migration ${f} failed: ${e.message}`);
    }
  }
  return applied;
}

export function getDb() {
  if (!db) openDb();
  return db;
}

/** node:sqlite cannot bind booleans/undefined - normalise. */
export function clean(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}

export function all(sql, ...params) { return getDb().prepare(sql).all(...params.map(clean)); }
export function get(sql, ...params) { return getDb().prepare(sql).get(...params.map(clean)); }
export function run(sql, ...params) { return getDb().prepare(sql).run(...params.map(clean)); }

export function tx(fn) {
  const d = getDb();
  d.exec('BEGIN');
  try {
    const r = fn();
    d.exec('COMMIT');
    return r;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
}

/** Insert or update a row using only whitelisted columns. */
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

// ---------------------------------------------------------------- business logic

/**
 * Exhibitor fee breakdown. Reconstructed from the Access INFO/UTSTILLER fields:
 * entry fee + animals x (senior|junior price) + catalogues x price
 * + postage (if catalogue is posted) + collections x price + manual adjustment.
 */
export function feeBreakdown(ex, s, counts) {
  const animals = counts?.animals ?? 0;
  const collections = counts?.collections ?? 0;
  const junior = String(ex.class || '').toUpperCase().startsWith('J');
  const lines = [];
  if (animals > 0 && s.entry_fee) lines.push({ key: 'entry', qty: 1, price: s.entry_fee });
  if (animals > 0) lines.push({ key: junior ? 'animals_jr' : 'animals_sr', qty: animals, price: junior ? s.price_junior : s.price_senior });
  if (ex.catalogs > 0) lines.push({ key: 'catalogs', qty: ex.catalogs, price: s.price_catalog });
  if (ex.send_catalog && s.postage) lines.push({ key: 'postage', qty: 1, price: s.postage });
  if (collections > 0 && s.price_collection) lines.push({ key: 'collections', qty: collections, price: s.price_collection });
  if (ex.extra_fee) lines.push({ key: 'extra', qty: 1, price: ex.extra_fee });
  for (const l of lines) l.total = round2((l.qty || 0) * (l.price || 0));
  const due = round2(lines.reduce((a, l) => a + l.total, 0));
  return { lines, due, paid: ex.paid || 0, balance: round2(due - (ex.paid || 0)) };
}

const round2 = (n) => Math.round(n * 100) / 100;

export function getSettings() {
  return get('SELECT * FROM settings WHERE id = 1');
}

/** All exhibitors with animal counts and fee totals. */
export function exhibitorsWithTotals(where = '', ...params) {
  const s = getSettings();
  const rows = all(`
    SELECT e.*, c.name AS club_name,
      (SELECT COUNT(*) FROM animals a WHERE a.exhibitor_id = e.id) AS animal_count,
      (SELECT COUNT(DISTINCT a.breed_id || '-' || IFNULL(a.color_id,'') || '-' || a.collection)
         FROM animals a WHERE a.exhibitor_id = e.id AND IFNULL(a.collection,'') <> '') AS collection_count
    FROM exhibitors e LEFT JOIN clubs c ON c.code = e.club
    ${where}
    ORDER BY e.last_name COLLATE NOCASE, e.first_name COLLATE NOCASE`, ...params);
  return rows.map((r) => {
    const f = feeBreakdown(r, s, { animals: r.animal_count, collections: r.collection_count });
    return { ...r, due: f.due, balance: f.balance, fee_lines: f.lines };
  });
}

export const ANIMAL_SELECT = `
  SELECT a.*, b.name AS breed_name, b.group_id, b.judging_note, g.name AS group_name,
    col.name AS color_name, v.name AS variant_name,
    e.last_name, e.first_name, e.class, e.club, e.country, cl.name AS club_name
  FROM animals a
  LEFT JOIN breeds b ON b.id = a.breed_id
  LEFT JOIN groups g ON g.id = b.group_id
  LEFT JOIN colors col ON col.id = a.color_id
  LEFT JOIN variants v ON v.id = a.variant_id AND a.variant_id <> 0
  LEFT JOIN exhibitors e ON e.id = a.exhibitor_id
  LEFT JOIN clubs cl ON cl.code = e.club`;

/**
 * Assign catalogue numbers. Same order as the Access query qryKatDyr:
 * group, breed, variant, color, sex (males 1,0 first), young first, then exhibitor (or random).
 */
export function generateCatalog({ start = 1, tiebreak = 'exhibitor' } = {}) {
  const order = tiebreak === 'random' ? 'r.rnd' : 'a.exhibitor_id, a.collection, a.id';
  return tx(() => {
    const rows = all(`
      WITH r AS (SELECT id, abs(random()) AS rnd FROM animals)
      SELECT a.id FROM animals a
      JOIN r ON r.id = a.id
      LEFT JOIN breeds b ON b.id = a.breed_id
      ORDER BY IFNULL(b.group_id, 9999), a.breed_id, IFNULL(a.variant_id,0), IFNULL(a.color_id,0),
               a.sex DESC, a.young DESC, ${order}`);
    const upd = getDb().prepare('UPDATE animals SET catalog_no = ? WHERE id = ?');
    let n = Number(start) || 1;
    for (const r of rows) upd.run(n++, r.id);
    run('UPDATE settings SET catalog_start = ? WHERE id = 1', Number(start) || 1);
    return { numbered: rows.length, first: Number(start) || 1, last: n - 1 };
  });
}

/** Min/max catalogue numbers and counts per breed (to help set judge ranges). */
export function breedRanges() {
  return all(`
    SELECT a.breed_id, b.name AS breed_name, b.group_id, g.name AS group_name,
      COUNT(*) AS animals, MIN(a.catalog_no) AS min_no, MAX(a.catalog_no) AS max_no
    FROM animals a LEFT JOIN breeds b ON b.id = a.breed_id LEFT JOIN groups g ON g.id = b.group_id
    GROUP BY a.breed_id ORDER BY MIN(IFNULL(a.catalog_no, 999999)), b.name`);
}
