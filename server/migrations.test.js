// Checks the SQL files in migrations/. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { migrate, MIGRATIONS_DIR } from './db.js';

const PG_DIR = path.resolve(MIGRATIONS_DIR, '..', 'postgres');
const sqlFiles = (dir) => fs.readdirSync(dir).filter((f) => /^\d+_[\w-]+\.sql$/.test(f)).sort();

test('sqlite migrations apply to a new database and are not re-applied', () => {
  const d = new DatabaseSync(':memory:');
  const first = migrate(d);
  assert.deepEqual(first, sqlFiles(MIGRATIONS_DIR).map((f) => f.replace('.sql', '')));
  assert.deepEqual(migrate(d), []); // second run: nothing to do
  const tables = d.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
  assert.deepEqual(tables, ['animals', 'breeds', 'clubs', 'colors', 'exhibitors', 'groups', 'judge_assignments', 'judges', 'schema_migrations', 'settings', 'variants']);
  assert.equal(d.prepare('SELECT COUNT(*) AS n FROM settings').get().n, 1);
});

test('a broken migration is rolled back and reported', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  fs.writeFileSync(path.join(dir, '001_ok.sql'), 'CREATE TABLE a (x INTEGER);');
  fs.writeFileSync(path.join(dir, '002_bad.sql'), 'CREATE TABLE b (y INTEGER); THIS IS NOT SQL;');
  const d = new DatabaseSync(':memory:');
  assert.throws(() => migrate(d, dir), /002_bad\.sql failed/);
  assert.deepEqual(d.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version), ['001_ok']);
  assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'b'").get().n, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('002 fills a new database with the default data', () => {
  const d = new DatabaseSync(':memory:');
  migrate(d);
  const n = (t) => d.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
  assert.deepEqual([n('groups'), n('breeds'), n('colors'), n('clubs')], [16, 347, 830, 97]);
  assert.equal(n('judges'), 0, 'judges are personal data and must not be seeded');
  assert.equal(d.prepare('SELECT name FROM groups WHERE id = 2').get().name, 'Dværghøns'); // æ/ø survive
  assert.notEqual(d.prepare('SELECT show_name FROM settings').get().show_name, '');
});

test('002 never overwrites data that is already there', () => {
  const only001 = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  fs.copyFileSync(path.join(MIGRATIONS_DIR, '001_initial_schema.sql'), path.join(only001, '001_initial_schema.sql'));
  const d = new DatabaseSync(':memory:');
  migrate(d, only001);
  d.exec(`INSERT INTO groups (id, name) VALUES (1, 'My own group');
          UPDATE settings SET show_name = 'My show', entry_fee = 99 WHERE id = 1;`);
  assert.deepEqual(migrate(d), ['002_default_data']);
  assert.equal(d.prepare('SELECT name FROM groups WHERE id = 1').get().name, 'My own group');
  assert.deepEqual({ ...d.prepare('SELECT show_name, entry_fee FROM settings').get() }, { show_name: 'My show', entry_fee: 99 });
  assert.equal(d.prepare('SELECT COUNT(*) AS n FROM groups').get().n, 16); // the other 15 were added
  fs.rmSync(only001, { recursive: true, force: true });
});

/** table -> sorted column names, read from CREATE TABLE statements in a folder of migrations */
function columnsFromSql(dir) {
  const out = {};
  for (const f of sqlFiles(dir)) {
    const sql = fs.readFileSync(path.join(dir, f), 'utf8').replace(/--.*$/gm, '');
    for (const m of sql.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\n\);/g)) {
      out[m[1]] = m[2].split('\n').map((l) => l.trim().match(/^(\w+)\s/)?.[1]).filter(Boolean).sort();
    }
    for (const m of sql.matchAll(/ALTER TABLE (\w+) ADD COLUMN (?:IF NOT EXISTS )?(\w+)/g)) {
      out[m[1]] = [...(out[m[1]] || []), m[2]].sort();
    }
  }
  return out;
}

test('postgres migrations define the same tables and columns as sqlite', () => {
  assert.deepEqual(sqlFiles(PG_DIR), sqlFiles(MIGRATIONS_DIR), 'every sqlite migration needs a postgres twin with the same name');
  const lite = columnsFromSql(MIGRATIONS_DIR);
  const pg = columnsFromSql(PG_DIR);
  delete pg.schema_migrations; // created by the runner in sqlite, by the file in postgres
  assert.deepEqual(pg, lite);
  // and the parsed sqlite columns match what SQLite really created
  const d = new DatabaseSync(':memory:');
  migrate(d);
  for (const [table, cols] of Object.entries(lite)) {
    const real = d.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name).sort();
    assert.deepEqual(real, cols, table);
  }
});
