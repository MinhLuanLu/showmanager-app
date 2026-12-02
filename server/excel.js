import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { all, getDb, tx, exhibitorsWithTotals, ANIMAL_SELECT } from './db.js';

const norm = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

// Accepts the same columns as the old "ExcelPoengImport" table (KatalogNr, Poeng, Premie1, Premie2, Sert, RegNr)
// plus English names.
const HEADER_MAP = {
  katalognr: 'catalog_no', katnr: 'catalog_no', catalogno: 'catalog_no', catalog: 'catalog_no', nr: 'catalog_no',
  poeng: 'points', point: 'points', points: 'points', score: 'points',
  premie1: 'prize1', prize1: 'prize1', praemie1: 'prize1',
  premie2: 'prize2', prize2: 'prize2', praemie2: 'prize2',
  sert: 'certificate', sertifikat: 'certificate', certificate: 'certificate', cert: 'certificate',
  regnr: 'ring_no', ringnr: 'ring_no', ringno: 'ring_no', ring: 'ring_no',
  vinner: 'winner', winner: 'winner', vinder: 'winner',
  gruppevinner: 'group_winner', groupwinner: 'group_winner',
};

function cellText(v) {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((r) => r.text).join('');
    if ('result' in v) return String(v.result ?? '');
    if (v.text) return String(v.text);
  }
  return String(v).trim();
}

export async function importResultsWorkbook(buffer, name) {
  const wb = new ExcelJS.Workbook();
  if (/\.csv$/i.test(name)) await wb.csv.read(Readable.from(buffer));
  else await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('The file has no sheets');

  const header = ws.getRow(1).values.map(cellText);
  const cols = {};
  header.forEach((hname, i) => { const k = HEADER_MAP[norm(hname)]; if (k && !(k in cols)) cols[k] = i; });
  if (!('catalog_no' in cols)) throw new Error('Could not find a catalogue number column (e.g. "KatalogNr")');

  const findStmt = getDb().prepare('SELECT id FROM animals WHERE catalog_no = ?');
  let updated = 0; const missing = [];
  tx(() => {
    ws.eachRow((row, i) => {
      if (i === 1) return;
      const no = parseInt(cellText(row.getCell(cols.catalog_no).value), 10);
      if (!no) return;
      const a = findStmt.get(no);
      if (!a) { missing.push(no); return; }
      const set = {};
      for (const [k, ci] of Object.entries(cols)) {
        if (k === 'catalog_no') continue;
        const txt = cellText(row.getCell(ci).value);
        if (k === 'certificate') set[k] = /^(s|x|1|ja|yes|true|sert)/i.test(txt) ? 1 : 0;
        else if (txt !== '' || k === 'points') set[k] = txt;
      }
      const keys = Object.keys(set);
      if (!keys.length) return;
      getDb().prepare(`UPDATE animals SET ${keys.map((k) => `${k} = ?`).join(',')} WHERE id = ?`)
        .run(...keys.map((k) => set[k]), a.id);
      updated++;
    });
  });
  return { updated, missing, columns: Object.keys(cols) };
}

export async function exportWorkbook(what) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(what);
  let columns; let rows;
  if (what === 'animals' || what === 'results-template' || what === 'for-sale') {
    let data = all(`${ANIMAL_SELECT} ORDER BY IFNULL(a.catalog_no, 999999), a.id`);
    if (what === 'for-sale') data = data.filter((a) => a.price > 0);
    if (what === 'results-template') {
      columns = ['KatalogNr', 'Poeng', 'Premie1', 'Premie2', 'Sert', 'RegNr', 'Rase', 'Farve', 'Køn'];
      rows = data.map((a) => [a.catalog_no, a.points, a.prize1, a.prize2, a.certificate ? 's' : '', a.ring_no,
        a.breed_name, a.color_name, a.sex]);
    } else {
      columns = ['Catalog no', 'Exhibitor no', 'Exhibitor', 'Club', 'Group', 'Breed', 'Colour', 'Variant', 'Sex', 'Young',
        'Own breed', 'Collection', 'Ring no', 'Price', 'Points', 'Prize 1', 'Prize 2', 'Certificate', 'Winner', 'Group winner', 'Note'];
      rows = data.map((a) => [a.catalog_no, a.exhibitor_id, `${a.last_name}, ${a.first_name}`, a.club, a.group_name,
        a.breed_name, a.color_name, a.variant_name, a.sex, a.young ? 'x' : '', a.own_breed ? 'x' : '', a.collection,
        a.ring_no, a.price, a.points, a.prize1, a.prize2, a.certificate ? 'x' : '', a.winner, a.group_winner, a.note]);
    }
  } else if (what === 'exhibitors') {
    columns = ['No', 'Last name', 'First name', 'Address', 'Postcode', 'City', 'Country', 'Phone', 'Email', 'Club',
      'Class', 'Animals', 'Catalogues', 'Due', 'Paid', 'Balance', 'Vaccination'];
    rows = exhibitorsWithTotals().map((e) => [e.id, e.last_name, e.first_name, e.address, e.postcode, e.city, e.country,
      e.phone, e.email, e.club, e.class, e.animal_count, e.catalogs, e.due, e.paid, e.balance, e.vaccination_received ? 'x' : '']);
  } else throw new Error('Unknown export');

  ws.addRow(columns).font = { bold: true };
  rows.forEach((r) => ws.addRow(r));
  ws.columns.forEach((c, i) => { c.width = Math.min(40, Math.max(8, String(columns[i]).length + 4)); });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  return wb.xlsx.writeBuffer();
}
