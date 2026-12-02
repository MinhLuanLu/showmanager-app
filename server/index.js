import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  openDb, getDb, all, get, run, tx, upsert, updateRow, getSettings, feeBreakdown,
  exhibitorsWithTotals, ANIMAL_SELECT, generateCatalog, breedRanges, DATA_DIR, DB_PATH,
} from './db.js';
import { importResultsWorkbook, exportWorkbook } from './excel.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5174;

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  const h = (fn) => async (req, res) => {
    try {
      const out = await fn(req, res);
      if (out !== undefined && !res.headersSent) res.json(out);
    } catch (e) {
      console.error(e);
      res.status(400).json({ error: e.message });
    }
  };

  // ------------------------------------------------------------ settings
  const SETTINGS_COLS = ['show_name', 'show_dates', 'entry_fee', 'price_senior', 'price_junior', 'price_catalog',
    'postage', 'price_collection', 'young_year', 'catalog_start', 'cash_card_text', 'payment_info',
    'vaccination_text', 'email_subject', 'email_text', 'email_subject2', 'email_text2', 'email_subject3',
    'email_text3', 'currency'];
  app.get('/api/settings', h(() => getSettings()));
  app.put('/api/settings', h((req) => { updateRow('settings', SETTINGS_COLS, 1, req.body); return getSettings(); }));

  // ------------------------------------------------------------ reference tables (generic CRUD)
  const REF = {
    groups: { cols: ['id', 'name', 'name2', 'active'], order: 'id' },
    breeds: { cols: ['id', 'name', 'name2', 'group_id', 'judging_note', 'color_from', 'color_to'], order: 'name COLLATE NOCASE' },
    colors: { cols: ['id', 'name', 'name2'], order: 'name COLLATE NOCASE' },
    variants: { cols: ['id', 'name', 'name2'], order: 'id' },
    clubs: { cols: ['code', 'name'], order: 'code', pk: 'code' },
    judges: { cols: ['id', 'last_name', 'first_name', 'address', 'postcode', 'city', 'country', 'club', 'email', 'phone'], order: 'last_name COLLATE NOCASE, first_name COLLATE NOCASE' },
  };
  for (const [table, cfg] of Object.entries(REF)) {
    const pk = cfg.pk || 'id';
    app.get(`/api/${table}`, h(() => all(`SELECT * FROM ${table} ORDER BY ${cfg.order}`)));
    app.post(`/api/${table}`, h((req) => {
      const data = { ...req.body };
      if (pk === 'id' && (data.id === '' || data.id == null)) {
        data.id = (get(`SELECT IFNULL(MAX(id),0)+1 AS n FROM ${table}`).n);
      }
      if (data[pk] == null || data[pk] === '') throw new Error(`${pk} is required`);
      if (get(`SELECT 1 AS x FROM ${table} WHERE ${pk} = ?`, data[pk])) throw new Error(`${pk} ${data[pk]} already exists`);
      upsert(table, cfg.cols, data, pk);
      return get(`SELECT * FROM ${table} WHERE ${pk} = ?`, data[pk]);
    }));
    app.put(`/api/${table}/:id`, h((req) => {
      updateRow(table, cfg.cols, req.params.id, req.body, pk);
      return get(`SELECT * FROM ${table} WHERE ${pk} = ?`, req.params.id);
    }));
    app.delete(`/api/${table}/:id`, h((req) => {
      if (table === 'breeds' && get('SELECT 1 AS x FROM animals WHERE breed_id = ? LIMIT 1', req.params.id)) throw new Error('Breed is used by animals');
      if (table === 'colors' && get('SELECT 1 AS x FROM animals WHERE color_id = ? LIMIT 1', req.params.id)) throw new Error('Colour is used by animals');
      run(`DELETE FROM ${table} WHERE ${pk} = ?`, req.params.id);
      return { ok: true };
    }));
  }

  // ------------------------------------------------------------ exhibitors
  const EX_COLS = ['id', 'last_name', 'first_name', 'address', 'postcode', 'city', 'country', 'phone', 'email', 'club',
    'class', 'catalogs', 'send_catalog', 'boxes', 'transport', 'transport_out', 'transport_back', 'extra_fee', 'paid',
    'vaccination_received', 'cash_card_sent', 'notes'];

  app.get('/api/exhibitors', h(() => exhibitorsWithTotals()));
  app.get('/api/exhibitors/:id', h((req) => {
    const ex = exhibitorsWithTotals('WHERE e.id = ?', req.params.id)[0];
    if (!ex) throw new Error('Exhibitor not found');
    ex.animals = all(`${ANIMAL_SELECT} WHERE a.exhibitor_id = ? ORDER BY IFNULL(a.catalog_no, 999999), a.id`, req.params.id);
    ex.fees = feeBreakdown(ex, getSettings(), { animals: ex.animal_count, collections: ex.collection_count });
    return ex;
  }));
  app.post('/api/exhibitors', h((req) => {
    const data = { ...req.body };
    if (data.id === '' || data.id == null) data.id = get('SELECT IFNULL(MAX(id),0)+1 AS n FROM exhibitors').n;
    if (get('SELECT 1 AS x FROM exhibitors WHERE id = ?', data.id)) throw new Error(`Exhibitor number ${data.id} already exists`);
    upsert('exhibitors', EX_COLS, data);
    return { id: data.id };
  }));
  app.put('/api/exhibitors/:id', h((req) => { updateRow('exhibitors', EX_COLS, req.params.id, req.body); return { ok: true }; }));
  app.delete('/api/exhibitors/:id', h((req) => { run('DELETE FROM exhibitors WHERE id = ?', req.params.id); return { ok: true }; }));

  // ------------------------------------------------------------ animals
  const AN_COLS = ['catalog_no', 'sub_no', 'exhibitor_id', 'ring_no', 'breed_id', 'color_id', 'variant_id', 'sex', 'young',
    'own_breed', 'collection', 'aviary', 'price', 'note', 'points', 'certificate', 'group_winner', 'winner', 'prize1',
    'prize2', 'collection_points'];

  app.get('/api/animals', h((req) => {
    const w = []; const p = [];
    if (req.query.exhibitor) { w.push('a.exhibitor_id = ?'); p.push(req.query.exhibitor); }
    if (req.query.breed) { w.push('a.breed_id = ?'); p.push(req.query.breed); }
    if (req.query.judge) {
      w.push(`EXISTS (SELECT 1 FROM judge_assignments j WHERE j.judge_id = ? AND j.breed_id = a.breed_id
               AND a.catalog_no BETWEEN IFNULL(j.from_no, 0) AND IFNULL(j.to_no, 999999))`);
      p.push(req.query.judge);
    }
    if (req.query.from) { w.push('a.catalog_no >= ?'); p.push(Number(req.query.from)); }
    if (req.query.to) { w.push('a.catalog_no <= ?'); p.push(Number(req.query.to)); }
    return all(`${ANIMAL_SELECT} ${w.length ? 'WHERE ' + w.join(' AND ') : ''}
      ORDER BY IFNULL(a.catalog_no, 999999), a.id`, ...p);
  }));
  app.get('/api/animals/by-catalog/:no', h((req) => get(`${ANIMAL_SELECT} WHERE a.catalog_no = ?`, Number(req.params.no)) || null));

  app.post('/api/animals', h((req) => {
    const { count = 1, ...data } = req.body;
    if (!data.exhibitor_id) throw new Error('Exhibitor is required');
    if (!data.breed_id) throw new Error('Breed is required');
    const n = Math.min(Math.max(Number(count) || 1, 1), 50);
    const ids = tx(() => {
      const out = [];
      for (let i = 0; i < n; i++) { const r = upsert('animals', AN_COLS, data); out.push(Number(r.lastInsertRowid)); }
      return out;
    });
    return { ids };
  }));
  app.put('/api/animals/:id', h((req) => {
    updateRow('animals', AN_COLS, req.params.id, req.body);
    return get(`${ANIMAL_SELECT} WHERE a.id = ?`, req.params.id);
  }));
  app.delete('/api/animals/:id', h((req) => { run('DELETE FROM animals WHERE id = ?', req.params.id); return { ok: true }; }));

  // ------------------------------------------------------------ catalogue + judges
  app.post('/api/catalog/generate', h((req) => generateCatalog(req.body || {})));
  app.post('/api/catalog/clear', h(() => { run('UPDATE animals SET catalog_no = NULL'); return { ok: true }; }));
  app.get('/api/catalog/ranges', h(() => breedRanges()));

  app.get('/api/assignments', h(() => all(`
    SELECT j.*, b.name AS breed_name, d.last_name, d.first_name,
      (SELECT COUNT(*) FROM animals a WHERE a.breed_id = j.breed_id
         AND a.catalog_no BETWEEN IFNULL(j.from_no,0) AND IFNULL(j.to_no,999999)) AS animals
    FROM judge_assignments j LEFT JOIN breeds b ON b.id = j.breed_id LEFT JOIN judges d ON d.id = j.judge_id
    ORDER BY IFNULL(j.from_no, 0), b.name`)));
  app.post('/api/assignments', h((req) => {
    const { judge_id, breed_id, from_no, to_no } = req.body;
    if (!judge_id || !breed_id) throw new Error('Judge and breed are required');
    const r = run('INSERT INTO judge_assignments (judge_id, breed_id, from_no, to_no) VALUES (?,?,?,?)',
      judge_id, breed_id, from_no === '' ? null : from_no, to_no === '' ? null : to_no);
    return { id: Number(r.lastInsertRowid) };
  }));
  app.put('/api/assignments/:id', h((req) => {
    updateRow('judge_assignments', ['judge_id', 'breed_id', 'from_no', 'to_no'], req.params.id, req.body);
    return { ok: true };
  }));
  app.delete('/api/assignments/:id', h((req) => { run('DELETE FROM judge_assignments WHERE id = ?', req.params.id); return { ok: true }; }));
  app.get('/api/assignments/unassigned', h(() => all(`${ANIMAL_SELECT}
    WHERE NOT EXISTS (SELECT 1 FROM judge_assignments j WHERE j.breed_id = a.breed_id
      AND IFNULL(a.catalog_no,0) BETWEEN IFNULL(j.from_no,0) AND IFNULL(j.to_no,999999))
    ORDER BY IFNULL(a.catalog_no, 999999)`)));

  // ------------------------------------------------------------ everything for reports
  app.get('/api/report-data', h(() => ({
    settings: getSettings(),
    animals: all(`${ANIMAL_SELECT} ORDER BY IFNULL(a.catalog_no, 999999), a.id`),
    exhibitors: exhibitorsWithTotals(),
    judges: all('SELECT * FROM judges ORDER BY last_name COLLATE NOCASE'),
    assignments: all(`SELECT j.*, b.name AS breed_name FROM judge_assignments j LEFT JOIN breeds b ON b.id = j.breed_id ORDER BY IFNULL(j.from_no,0)`),
    groups: all('SELECT * FROM groups ORDER BY id'),
  })));

  app.get('/api/stats', h(() => {
    const ex = exhibitorsWithTotals();
    const active = ex.filter((e) => e.animal_count > 0);
    return {
      settings: getSettings(),
      exhibitors: ex.length,
      activeExhibitors: active.length,
      animals: get('SELECT COUNT(*) AS n FROM animals').n,
      numbered: get('SELECT COUNT(*) AS n FROM animals WHERE catalog_no IS NOT NULL').n,
      judged: get("SELECT COUNT(*) AS n FROM animals WHERE IFNULL(points,'') <> ''").n,
      unassigned: get(`SELECT COUNT(*) AS n FROM animals a WHERE NOT EXISTS (SELECT 1 FROM judge_assignments j
        WHERE j.breed_id = a.breed_id AND IFNULL(a.catalog_no,0) BETWEEN IFNULL(j.from_no,0) AND IFNULL(j.to_no,999999))`).n,
      assignments: get('SELECT COUNT(*) AS n FROM judge_assignments').n,
      due: active.reduce((a, e) => a + e.due, 0),
      paid: ex.reduce((a, e) => a + (e.paid || 0), 0),
      unpaid: active.filter((e) => e.balance > 0).length,
      missingVaccination: active.filter((e) => !e.vaccination_received).length,
      byGroup: all(`SELECT g.id, g.name, COUNT(*) AS n FROM animals a LEFT JOIN breeds b ON b.id = a.breed_id
        LEFT JOIN groups g ON g.id = b.group_id GROUP BY g.id ORDER BY g.id`),
      refCounts: {
        breeds: get('SELECT COUNT(*) AS n FROM breeds').n,
        colors: get('SELECT COUNT(*) AS n FROM colors').n,
        clubs: get('SELECT COUNT(*) AS n FROM clubs').n,
        judges: get('SELECT COUNT(*) AS n FROM judges').n,
      },
    };
  }));

  // ------------------------------------------------------------ Excel
  app.post('/api/results/import', express.raw({ type: () => true, limit: '20mb' }), h(async (req) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Error('No file received');
    return importResultsWorkbook(req.body, String(req.query.name || 'upload.xlsx'));
  }));
  app.get('/api/export/:what.xlsx', h(async (req, res) => {
    const buf = await exportWorkbook(req.params.what);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.what}.xlsx"`);
    res.end(Buffer.from(buf));
  }));

  // ------------------------------------------------------------ backup / new show
  const backupDir = () => process.env.SHOWMANAGER_BACKUP_DIR || path.join(DATA_DIR, 'backups');
  const backup = (label = 'backup') => {
    const dir = backupDir();
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const file = path.join(dir, `showmanager-${label}-${stamp}.db`);
    getDb().exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
    return file;
  };
  app.get('/api/backup', h((req, res) => {
    const file = backup('download');
    res.download(file, path.basename(file));
  }));
  app.get('/api/backups', h(() => {
    const dir = backupDir();
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith('.db')).sort().reverse()
      .map((f) => ({ name: f, size: fs.statSync(path.join(dir, f)).size }));
  }));
  app.post('/api/new-show', h((req) => {
    const { keepExhibitors = true } = req.body || {};
    const file = backup('before-new-show');
    tx(() => {
      run('DELETE FROM animals');
      run('DELETE FROM judge_assignments');
      if (keepExhibitors) {
        run(`UPDATE exhibitors SET catalogs = 0, send_catalog = 0, boxes = 1, transport = '', transport_out = 0,
          transport_back = 0, extra_fee = 0, paid = 0, vaccination_received = 0, cash_card_sent = 0`);
      } else run('DELETE FROM exhibitors');
    });
    return { ok: true, backup: path.basename(file) };
  }));

  // ------------------------------------------------------------ static client
  const dist = path.resolve(__dirname, '..', 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  openDb();
  createApp().listen(PORT, '127.0.0.1', () => {
    console.log(`ShowManager running at http://localhost:${PORT}`);
    console.log(`Database: ${DB_PATH}`);
  });
}
