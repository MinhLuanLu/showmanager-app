// Run with: npm test   (uses an in-memory database, never touches data/showmanager.db)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, run } from './db.js';
import { createApp } from './index.js';
import { bestPairs, bestCollections, pts } from '../src/reports/compute.js';

let server; let base;
const call = async (method, url, body, raw) => {
  const res = await fetch(base + url, {
    method,
    headers: raw ? {} : { 'Content-Type': 'application/json' },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
};

before(async () => {
  process.env.SHOWMANAGER_BACKUP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-test-'));
  openDb(':memory:');
  // start from empty reference tables (migration 002 fills them with the default data)
  for (const t of ['groups', 'breeds', 'colors', 'variants', 'clubs', 'judges']) run(`DELETE FROM ${t}`);
  run(`UPDATE settings SET entry_fee=50, price_senior=50, price_junior=30, price_catalog=75, postage=24, price_collection=10 WHERE id=1`);
  run(`INSERT INTO groups (id,name) VALUES (1,'Høns'),(2,'Dværghøns')`);
  run(`INSERT INTO breeds (id,name,group_id,color_from,color_to) VALUES (10,'Italiener',1,1,5),(20,'Brahma',1,0,0),(30,'Dv-Wyandotter',2,0,0)`);
  run(`INSERT INTO colors (id,name) VALUES (1,'Brun'),(2,'Hvid'),(9,'Sort')`);
  run(`INSERT INTO judges (id,last_name,first_name) VALUES (1,'Hansen','Ole'),(2,'Berg','Kari')`);
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => {
  server.close();
  fs.rmSync(process.env.SHOWMANAGER_BACKUP_DIR, { recursive: true, force: true });
});

test('exhibitor creation, auto number and duplicate check', async () => {
  const a = await call('POST', '/exhibitors', { first_name: 'Anne', last_name: 'Ås', class: 'SR', catalogs: 1, send_catalog: true });
  assert.equal(a.id, 1);
  const b = await call('POST', '/exhibitors', { id: 900001, first_name: 'Bo', last_name: 'Berg', class: 'JR' });
  assert.equal(b.id, 900001);
  await assert.rejects(call('POST', '/exhibitors', { id: 1, last_name: 'Dup' }), /already exists/);
});

test('animals: add with count, validation', async () => {
  // Anne: Italiener brown 2 males (old), 1 young female; Brahma 1 female. Dværg 1 male.
  await call('POST', '/animals', { exhibitor_id: 1, breed_id: 10, color_id: 1, sex: '1,0', young: 0, count: 2 });
  await call('POST', '/animals', { exhibitor_id: 1, breed_id: 10, color_id: 1, sex: '0,1', young: 1, collection: 'A' });
  await call('POST', '/animals', { exhibitor_id: 1, breed_id: 20, color_id: 9, sex: '0,1' });
  await call('POST', '/animals', { exhibitor_id: 1, breed_id: 30, color_id: 2, sex: '1,0' });
  // Bo (junior): Italiener brown young male (should be numbered before old males), female
  await call('POST', '/animals', { exhibitor_id: 900001, breed_id: 10, color_id: 1, sex: '1,0', young: true });
  await call('POST', '/animals', { exhibitor_id: 900001, breed_id: 10, color_id: 1, sex: '0,1', young: false });
  await assert.rejects(call('POST', '/animals', { exhibitor_id: 1 }), /Breed is required/);
  await assert.rejects(call('POST', '/animals', { exhibitor_id: 1, breed_id: 10, sex: 'x' }), /CHECK/);
  const all = await call('GET', '/animals');
  assert.equal(all.length, 7);
});

test('fees follow settings (entry + animals x price + catalogue + postage + collections)', async () => {
  const anne = await call('GET', '/exhibitors/1');
  // 50 entry + 5 animals*50 + 1 catalogue*75 + 24 postage + 1 collection*10 = 409
  assert.equal(anne.animal_count, 5);
  assert.equal(anne.fees.due, 409);
  assert.equal(anne.fees.balance, 409);
  const bo = await call('GET', '/exhibitors/900001');
  assert.equal(bo.fees.due, 50 + 2 * 30); // junior price
  await call('PUT', '/exhibitors/1', { paid: 409 });
  assert.equal((await call('GET', '/exhibitors/1')).fees.balance, 0);
});

test('catalogue numbering follows group > breed > colour > sex > young > exhibitor', async () => {
  const r = await call('POST', '/catalog/generate', { start: 101 });
  assert.deepEqual([r.numbered, r.first, r.last], [7, 101, 107]);
  const list = await call('GET', '/animals');
  const seq = list.map((a) => `${a.catalog_no}:${a.breed_id}:${a.sex}:${a.young}:${a.exhibitor_id}`);
  assert.deepEqual(seq, [
    '101:10:1,0:1:900001', // Italiener: young male first
    '102:10:1,0:0:1', '103:10:1,0:0:1', // old males
    '104:10:0,1:1:1', // young female
    '105:10:0,1:0:900001', // old female
    '106:20:0,1:0:1', // Brahma
    '107:30:1,0:0:1', // group 2 last
  ]);
});

test('judge assignments, unassigned list, judge filter', async () => {
  await call('POST', '/assignments', { judge_id: 1, breed_id: 10, from_no: 101, to_no: 103 });
  await call('POST', '/assignments', { judge_id: 2, breed_id: 10, from_no: 104, to_no: 105 });
  const un = await call('GET', '/assignments/unassigned');
  assert.deepEqual(un.map((a) => a.breed_id).sort(), [20, 30]);
  const forJudge1 = await call('GET', '/animals?judge=1');
  assert.deepEqual(forJudge1.map((a) => a.catalog_no), [101, 102, 103]);
  const asg = await call('GET', '/assignments');
  assert.deepEqual(asg.map((a) => a.animals), [3, 2]);
});

test('results import from Excel (old ExcelPoengImport column names)', async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Resultat');
  ws.addRow(['KatalogNr', 'Poeng', 'Premie1', 'Premie2', 'Sert', 'RegNr']);
  ws.addRow([101, 95, 'PR', '', 's', 'DK-123']);
  ws.addRow([102, '93', '', '', '', '']);
  ws.addRow([104, 96, 'ÆP', 'EB', '', '']);
  ws.addRow([105, 94, '', '', '', '']);
  ws.addRow([999, 90, '', '', '', '']);
  const buf = await wb.xlsx.writeBuffer();
  const r = await call('POST', '/results/import?name=r.xlsx', null, Buffer.from(buf));
  assert.equal(r.updated, 4);
  assert.deepEqual(r.missing, [999]);
  const a = await call('GET', '/animals/by-catalog/101');
  assert.equal(a.points, '95');
  assert.equal(a.certificate, 1);
  assert.equal(a.ring_no, 'DK-123');
  assert.equal((await call('GET', '/animals/by-catalog/104')).prize1, 'ÆP');
});

test('excel export works', async () => {
  const res = await fetch(`${base}/export/animals.xlsx`);
  assert.equal(res.status, 200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await res.arrayBuffer()));
  assert.equal(wb.worksheets[0].rowCount, 8);
});

test('best pair / best collection calculations', () => {
  const A = (id, ex, sex, p, color = 1) => ({ id, catalog_no: id, exhibitor_id: ex, breed_id: 10, breed_name: 'Italiener', color_id: color, sex, points: String(p) });
  const animals = [A(1, 1, '1,0', 95), A(2, 1, '1,0', 93), A(3, 1, '0,1', 96), A(4, 1, '0,1', 94),
    A(5, 2, '1,0', 97), A(6, 2, '0,1', 92), A(7, 3, '1,0', 96), { ...A(8, 3, '0,1', 0), points: 'IM' }];
  assert.equal(pts({ points: 'IM' }), 0);
  const pairs = bestPairs(animals);
  assert.deepEqual(pairs.map((p) => [p.exhibitor_id, p.total]), [[1, 191], [2, 189]]);
  const coll = bestCollections(animals);
  assert.equal(coll.length, 1);
  assert.equal(coll[0].type, '(1,2)'); // 95+96+94 = 285 beats 95+93+96 = 284
  assert.equal(coll[0].total, 285);
});

test('new show clears animals but keeps exhibitors', async () => {
  // don't write backups into the real data folder during tests: VACUUM INTO works on :memory: too, so just check the effect
  const r = await call('POST', '/new-show', { keepExhibitors: true });
  assert.ok(r.backup);
  assert.equal((await call('GET', '/animals')).length, 0);
  const ex = await call('GET', '/exhibitors');
  assert.equal(ex.length, 2);
  assert.equal(ex.find((e) => e.id === 1).paid, 0);
});
