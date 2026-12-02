// In-browser version of server/index.js: the same /api routes, answered from the browser database.
// Only used by the static build (no server), e.g. on GitHub Pages.
import { all, get, run, tx, upsert, updateRow, openDb, save, exportBytes, restore } from './db.js';
import {
  SETTINGS_COLS, REF, EX_COLS, AN_COLS, ANIMAL_SELECT, feeBreakdown, applyResultsSheet, exportTable, fillSheet,
} from '../../server/shared.js';

const getSettings = () => get('SELECT * FROM settings WHERE id = 1');

function exhibitorsWithTotals(where = '', ...params) {
  const s = getSettings();
  return all(`
    SELECT e.*, c.name AS club_name,
      (SELECT COUNT(*) FROM animals a WHERE a.exhibitor_id = e.id) AS animal_count,
      (SELECT COUNT(DISTINCT a.breed_id || '-' || IFNULL(a.color_id,'') || '-' || a.collection)
         FROM animals a WHERE a.exhibitor_id = e.id AND IFNULL(a.collection,'') <> '') AS collection_count
    FROM exhibitors e LEFT JOIN clubs c ON c.code = e.club
    ${where}
    ORDER BY e.last_name COLLATE NOCASE, e.first_name COLLATE NOCASE`, ...params).map((r) => {
    const f = feeBreakdown(r, s, { animals: r.animal_count, collections: r.collection_count });
    return { ...r, due: f.due, balance: f.balance, fee_lines: f.lines };
  });
}

function generateCatalog({ start = 1, tiebreak = 'exhibitor' } = {}) {
  const order = tiebreak === 'random' ? 'r.rnd' : 'a.exhibitor_id, a.collection, a.id';
  return tx(() => {
    const rows = all(`
      WITH r AS (SELECT id, abs(random()) AS rnd FROM animals)
      SELECT a.id FROM animals a
      JOIN r ON r.id = a.id
      LEFT JOIN breeds b ON b.id = a.breed_id
      ORDER BY IFNULL(b.group_id, 9999), a.breed_id, IFNULL(a.variant_id,0), IFNULL(a.color_id,0),
               a.sex DESC, a.young DESC, ${order}`);
    let n = Number(start) || 1;
    for (const r of rows) run('UPDATE animals SET catalog_no = ? WHERE id = ?', n++, r.id);
    run('UPDATE settings SET catalog_start = ? WHERE id = 1', Number(start) || 1);
    return { numbered: rows.length, first: Number(start) || 1, last: n - 1 };
  });
}

const breedRanges = () => all(`
  SELECT a.breed_id, b.name AS breed_name, b.group_id, g.name AS group_name,
    COUNT(*) AS animals, MIN(a.catalog_no) AS min_no, MAX(a.catalog_no) AS max_no
  FROM animals a LEFT JOIN breeds b ON b.id = a.breed_id LEFT JOIN groups g ON g.id = b.group_id
  GROUP BY a.breed_id ORDER BY MIN(IFNULL(a.catalog_no, 999999)), b.name`);

const UNASSIGNED = `NOT EXISTS (SELECT 1 FROM judge_assignments j WHERE j.breed_id = a.breed_id
  AND IFNULL(a.catalog_no,0) BETWEEN IFNULL(j.from_no,0) AND IFNULL(j.to_no,999999))`;

// ------------------------------------------------------------ routes: [method, pattern, handler(params, query, body)]
const routes = [];
const on = (method, pattern, fn) => {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
  routes.push({ method, re, keys, fn });
};

on('GET', '/settings', () => getSettings());
on('PUT', '/settings', (p, q, body) => { updateRow('settings', SETTINGS_COLS, 1, body); return getSettings(); });

for (const [table, cfg] of Object.entries(REF)) {
  const pk = cfg.pk || 'id';
  on('GET', `/${table}`, () => all(`SELECT * FROM ${table} ORDER BY ${cfg.order}`));
  on('POST', `/${table}`, (p, q, body) => {
    const data = { ...body };
    if (pk === 'id' && (data.id === '' || data.id == null)) data.id = get(`SELECT IFNULL(MAX(id),0)+1 AS n FROM ${table}`).n;
    if (data[pk] == null || data[pk] === '') throw new Error(`${pk} is required`);
    if (get(`SELECT 1 AS x FROM ${table} WHERE ${pk} = ?`, data[pk])) throw new Error(`${pk} ${data[pk]} already exists`);
    upsert(table, cfg.cols, data, pk);
    return get(`SELECT * FROM ${table} WHERE ${pk} = ?`, data[pk]);
  });
  on('PUT', `/${table}/:id`, ({ id }, q, body) => {
    updateRow(table, cfg.cols, id, body, pk);
    return get(`SELECT * FROM ${table} WHERE ${pk} = ?`, id);
  });
  on('DELETE', `/${table}/:id`, ({ id }) => {
    if (table === 'breeds' && get('SELECT 1 AS x FROM animals WHERE breed_id = ? LIMIT 1', id)) throw new Error('Breed is used by animals');
    if (table === 'colors' && get('SELECT 1 AS x FROM animals WHERE color_id = ? LIMIT 1', id)) throw new Error('Colour is used by animals');
    run(`DELETE FROM ${table} WHERE ${pk} = ?`, id);
    return { ok: true };
  });
}

on('GET', '/exhibitors', () => exhibitorsWithTotals());
on('GET', '/exhibitors/:id', ({ id }) => {
  const ex = exhibitorsWithTotals('WHERE e.id = ?', id)[0];
  if (!ex) throw new Error('Exhibitor not found');
  ex.animals = all(`${ANIMAL_SELECT} WHERE a.exhibitor_id = ? ORDER BY IFNULL(a.catalog_no, 999999), a.id`, id);
  ex.fees = feeBreakdown(ex, getSettings(), { animals: ex.animal_count, collections: ex.collection_count });
  return ex;
});
on('POST', '/exhibitors', (p, q, body) => {
  const data = { ...body };
  if (data.id === '' || data.id == null) data.id = get('SELECT IFNULL(MAX(id),0)+1 AS n FROM exhibitors').n;
  if (get('SELECT 1 AS x FROM exhibitors WHERE id = ?', data.id)) throw new Error(`Exhibitor number ${data.id} already exists`);
  upsert('exhibitors', EX_COLS, data);
  return { id: data.id };
});
on('PUT', '/exhibitors/:id', ({ id }, q, body) => { updateRow('exhibitors', EX_COLS, id, body); return { ok: true }; });
on('DELETE', '/exhibitors/:id', ({ id }) => { run('DELETE FROM exhibitors WHERE id = ?', id); return { ok: true }; });

on('GET', '/animals', (p, q) => {
  const w = []; const params = [];
  if (q.get('exhibitor')) { w.push('a.exhibitor_id = ?'); params.push(q.get('exhibitor')); }
  if (q.get('breed')) { w.push('a.breed_id = ?'); params.push(q.get('breed')); }
  if (q.get('judge')) {
    w.push(`EXISTS (SELECT 1 FROM judge_assignments j WHERE j.judge_id = ? AND j.breed_id = a.breed_id
             AND a.catalog_no BETWEEN IFNULL(j.from_no, 0) AND IFNULL(j.to_no, 999999))`);
    params.push(q.get('judge'));
  }
  if (q.get('from')) { w.push('a.catalog_no >= ?'); params.push(Number(q.get('from'))); }
  if (q.get('to')) { w.push('a.catalog_no <= ?'); params.push(Number(q.get('to'))); }
  return all(`${ANIMAL_SELECT} ${w.length ? 'WHERE ' + w.join(' AND ') : ''}
    ORDER BY IFNULL(a.catalog_no, 999999), a.id`, ...params);
});
on('GET', '/animals/by-catalog/:no', ({ no }) => get(`${ANIMAL_SELECT} WHERE a.catalog_no = ?`, Number(no)) || null);
on('POST', '/animals', (p, q, body) => {
  const { count = 1, ...data } = body;
  if (!data.exhibitor_id) throw new Error('Exhibitor is required');
  if (!data.breed_id) throw new Error('Breed is required');
  const n = Math.min(Math.max(Number(count) || 1, 1), 50);
  const ids = tx(() => Array.from({ length: n }, () => Number(upsert('animals', AN_COLS, data).lastInsertRowid)));
  return { ids };
});
on('PUT', '/animals/:id', ({ id }, q, body) => {
  updateRow('animals', AN_COLS, id, body);
  return get(`${ANIMAL_SELECT} WHERE a.id = ?`, id);
});
on('DELETE', '/animals/:id', ({ id }) => { run('DELETE FROM animals WHERE id = ?', id); return { ok: true }; });

on('POST', '/catalog/generate', (p, q, body) => generateCatalog(body || {}));
on('POST', '/catalog/clear', () => { run('UPDATE animals SET catalog_no = NULL'); return { ok: true }; });
on('GET', '/catalog/ranges', () => breedRanges());

on('GET', '/assignments', () => all(`
  SELECT j.*, b.name AS breed_name, d.last_name, d.first_name,
    (SELECT COUNT(*) FROM animals a WHERE a.breed_id = j.breed_id
       AND a.catalog_no BETWEEN IFNULL(j.from_no,0) AND IFNULL(j.to_no,999999)) AS animals
  FROM judge_assignments j LEFT JOIN breeds b ON b.id = j.breed_id LEFT JOIN judges d ON d.id = j.judge_id
  ORDER BY IFNULL(j.from_no, 0), b.name`));
on('POST', '/assignments', (p, q, { judge_id, breed_id, from_no, to_no }) => {
  if (!judge_id || !breed_id) throw new Error('Judge and breed are required');
  const r = run('INSERT INTO judge_assignments (judge_id, breed_id, from_no, to_no) VALUES (?,?,?,?)',
    judge_id, breed_id, from_no === '' ? null : from_no, to_no === '' ? null : to_no);
  return { id: Number(r.lastInsertRowid) };
});
on('PUT', '/assignments/:id', ({ id }, q, body) => {
  updateRow('judge_assignments', ['judge_id', 'breed_id', 'from_no', 'to_no'], id, body);
  return { ok: true };
});
on('DELETE', '/assignments/:id', ({ id }) => { run('DELETE FROM judge_assignments WHERE id = ?', id); return { ok: true }; });
on('GET', '/assignments/unassigned', () => all(`${ANIMAL_SELECT} WHERE ${UNASSIGNED} ORDER BY IFNULL(a.catalog_no, 999999)`));

on('GET', '/report-data', () => ({
  settings: getSettings(),
  animals: all(`${ANIMAL_SELECT} ORDER BY IFNULL(a.catalog_no, 999999), a.id`),
  exhibitors: exhibitorsWithTotals(),
  judges: all('SELECT * FROM judges ORDER BY last_name COLLATE NOCASE'),
  assignments: all('SELECT j.*, b.name AS breed_name FROM judge_assignments j LEFT JOIN breeds b ON b.id = j.breed_id ORDER BY IFNULL(j.from_no,0)'),
  groups: all('SELECT * FROM groups ORDER BY id'),
}));

on('GET', '/stats', () => {
  const ex = exhibitorsWithTotals();
  const active = ex.filter((e) => e.animal_count > 0);
  const n = (sql) => get(sql).n;
  return {
    settings: getSettings(),
    exhibitors: ex.length,
    activeExhibitors: active.length,
    animals: n('SELECT COUNT(*) AS n FROM animals'),
    numbered: n('SELECT COUNT(*) AS n FROM animals WHERE catalog_no IS NOT NULL'),
    judged: n("SELECT COUNT(*) AS n FROM animals WHERE IFNULL(points,'') <> ''"),
    unassigned: n(`SELECT COUNT(*) AS n FROM animals a WHERE ${UNASSIGNED}`),
    assignments: n('SELECT COUNT(*) AS n FROM judge_assignments'),
    due: active.reduce((a, e) => a + e.due, 0),
    paid: ex.reduce((a, e) => a + (e.paid || 0), 0),
    unpaid: active.filter((e) => e.balance > 0).length,
    missingVaccination: active.filter((e) => !e.vaccination_received).length,
    byGroup: all(`SELECT g.id, g.name, COUNT(*) AS n FROM animals a LEFT JOIN breeds b ON b.id = a.breed_id
      LEFT JOIN groups g ON g.id = b.group_id GROUP BY g.id ORDER BY g.id`),
    refCounts: {
      breeds: n('SELECT COUNT(*) AS n FROM breeds'),
      colors: n('SELECT COUNT(*) AS n FROM colors'),
      clubs: n('SELECT COUNT(*) AS n FROM clubs'),
      judges: n('SELECT COUNT(*) AS n FROM judges'),
    },
  };
});

// Backups live in the browser: there is no backup folder, the "Download backup" button gives the .db file.
on('GET', '/backups', () => []);
on('POST', '/new-show', (p, q, body) => {
  const { keepExhibitors = true } = body || {};
  tx(() => {
    run('DELETE FROM animals');
    run('DELETE FROM judge_assignments');
    if (keepExhibitors) {
      run(`UPDATE exhibitors SET catalogs = 0, send_catalog = 0, boxes = 1, transport = '', transport_out = 0,
        transport_back = 0, extra_fee = 0, paid = 0, vaccination_received = 0, cash_card_sent = 0`);
    } else run('DELETE FROM exhibitors');
  });
  return { ok: true, backup: 'none (download one first)' };
});

on('POST', '/results/import', async (p, q, file) => {
  if (!(file instanceof Blob) || !file.size) throw new Error('No file received');
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const name = q.get('name') || 'upload.xlsx';
  if (/\.csv$/i.test(name)) {
    // ExcelJS cannot read CSV in the browser - parse it here (comma or semicolon separated).
    const ws = wb.addWorksheet('csv');
    for (const line of (await file.text()).split(/\r?\n/)) {
      if (line.trim()) ws.addRow(line.split(/[;,]/).map((c) => c.trim().replace(/^"(.*)"$/, '$1')));
    }
  } else await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('The file has no sheets');
  return tx(() => applyResultsSheet(ws,
    (no) => get('SELECT id FROM animals WHERE catalog_no = ?', no),
    (id, set) => updateRow('animals', Object.keys(set), id, set)));
});

// ------------------------------------------------------------ dispatcher

let chain = Promise.resolve();

/** Same contract as fetch('/api' + url): resolves to the JSON body, rejects with Error(message). */
export function request(method, url, body) {
  // Run requests one at a time so a save never interleaves with another request.
  const result = chain.then(async () => {
    await openDb();
    const u = new URL(url, 'http://local');
    const path = decodeURIComponent(u.pathname);
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(path);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]]));
      const out = await r.fn(params, u.searchParams, body);
      if (method !== 'GET') await save();
      return out;
    }
    throw new Error(`Not found: ${method} ${path}`);
  });
  chain = result.catch(() => {});
  return result;
}

// ------------------------------------------------------------ downloads (the server sends these as files)

function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export async function download(path) {
  await openDb();
  if (path === '/backup') {
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    downloadBlob(new Blob([exportBytes()], { type: 'application/x-sqlite3' }), `showmanager-download-${stamp}.db`);
    return;
  }
  const m = /^\/export\/([\w-]+)\.xlsx$/.exec(path);
  if (!m) throw new Error(`Unknown download: ${path}`);
  const what = m[1];
  const table = exportTable(what,
    () => all(`${ANIMAL_SELECT} ORDER BY IFNULL(a.catalog_no, 999999), a.id`),
    () => exhibitorsWithTotals());
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  fillSheet(wb.addWorksheet(what), table);
  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${what}.xlsx`);
}

export async function restoreBackup(file) {
  await openDb();
  await restore(await file.arrayBuffer());
}
