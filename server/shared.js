// Pure logic shared by the Node server and the browser-only build (src/local/).
// No Node imports here: this file is bundled into the frontend too.

export const SETTINGS_COLS = ['show_name', 'show_dates', 'entry_fee', 'price_senior', 'price_junior', 'price_catalog',
  'postage', 'price_collection', 'young_year', 'catalog_start', 'cash_card_text', 'payment_info',
  'vaccination_text', 'email_subject', 'email_text', 'email_subject2', 'email_text2', 'email_subject3',
  'email_text3', 'currency'];

export const REF = {
  groups: { cols: ['id', 'name', 'name2', 'active'], order: 'id' },
  breeds: { cols: ['id', 'name', 'name2', 'group_id', 'judging_note', 'color_from', 'color_to'], order: 'name COLLATE NOCASE' },
  colors: { cols: ['id', 'name', 'name2'], order: 'name COLLATE NOCASE' },
  variants: { cols: ['id', 'name', 'name2'], order: 'id' },
  clubs: { cols: ['code', 'name'], order: 'code', pk: 'code' },
  judges: { cols: ['id', 'last_name', 'first_name', 'address', 'postcode', 'city', 'country', 'club', 'email', 'phone'], order: 'last_name COLLATE NOCASE, first_name COLLATE NOCASE' },
};

export const EX_COLS = ['id', 'last_name', 'first_name', 'address', 'postcode', 'city', 'country', 'phone', 'email', 'club',
  'class', 'catalogs', 'send_catalog', 'boxes', 'transport', 'transport_out', 'transport_back', 'extra_fee', 'paid',
  'vaccination_received', 'cash_card_sent', 'notes'];

export const AN_COLS = ['catalog_no', 'sub_no', 'exhibitor_id', 'ring_no', 'breed_id', 'color_id', 'variant_id', 'sex', 'young',
  'own_breed', 'collection', 'aviary', 'price', 'note', 'points', 'certificate', 'group_winner', 'winner', 'prize1',
  'prize2', 'collection_points'];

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

const round2 = (n) => Math.round(n * 100) / 100;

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

// ---------------------------------------------------------------- Excel

export const norm = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

// Accepts the same columns as the old "ExcelPoengImport" table (KatalogNr, Poeng, Premie1, Premie2, Sert, RegNr)
// plus English names.
export const HEADER_MAP = {
  katalognr: 'catalog_no', katnr: 'catalog_no', catalogno: 'catalog_no', catalog: 'catalog_no', nr: 'catalog_no',
  poeng: 'points', point: 'points', points: 'points', score: 'points',
  premie1: 'prize1', prize1: 'prize1', praemie1: 'prize1',
  premie2: 'prize2', prize2: 'prize2', praemie2: 'prize2',
  sert: 'certificate', sertifikat: 'certificate', certificate: 'certificate', cert: 'certificate',
  regnr: 'ring_no', ringnr: 'ring_no', ringno: 'ring_no', ring: 'ring_no',
  vinner: 'winner', winner: 'winner', vinder: 'winner',
  gruppevinner: 'group_winner', groupwinner: 'group_winner',
};

export function cellText(v) {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((r) => r.text).join('');
    if ('result' in v) return String(v.result ?? '');
    if (v.text) return String(v.text);
  }
  return String(v).trim();
}

/** Applies the first sheet of a results workbook. findAnimal(no) -> {id}|undefined, update(id, set). */
export function applyResultsSheet(ws, findAnimal, update) {
  const header = ws.getRow(1).values.map(cellText);
  const cols = {};
  header.forEach((hname, i) => { const k = HEADER_MAP[norm(hname)]; if (k && !(k in cols)) cols[k] = i; });
  if (!('catalog_no' in cols)) throw new Error('Could not find a catalogue number column (e.g. "KatalogNr")');
  let updated = 0; const missing = [];
  ws.eachRow((row, i) => {
    if (i === 1) return;
    const no = parseInt(cellText(row.getCell(cols.catalog_no).value), 10);
    if (!no) return;
    const a = findAnimal(no);
    if (!a) { missing.push(no); return; }
    const set = {};
    for (const [k, ci] of Object.entries(cols)) {
      if (k === 'catalog_no') continue;
      const txt = cellText(row.getCell(ci).value);
      if (k === 'certificate') set[k] = /^(s|x|1|ja|yes|true|sert)/i.test(txt) ? 1 : 0;
      else if (txt !== '' || k === 'points') set[k] = txt;
    }
    if (!Object.keys(set).length) return;
    update(a.id, set);
    updated++;
  });
  return { updated, missing, columns: Object.keys(cols) };
}

/** Columns + rows for an export. animals/exhibitors are loaded lazily by the caller's functions. */
export function exportTable(what, loadAnimals, loadExhibitors) {
  if (what === 'animals' || what === 'results-template' || what === 'for-sale') {
    let data = loadAnimals();
    if (what === 'for-sale') data = data.filter((a) => a.price > 0);
    if (what === 'results-template') {
      return {
        columns: ['KatalogNr', 'Poeng', 'Premie1', 'Premie2', 'Sert', 'RegNr', 'Rase', 'Farve', 'Køn'],
        rows: data.map((a) => [a.catalog_no, a.points, a.prize1, a.prize2, a.certificate ? 's' : '', a.ring_no,
          a.breed_name, a.color_name, a.sex]),
      };
    }
    return {
      columns: ['Catalog no', 'Exhibitor no', 'Exhibitor', 'Club', 'Group', 'Breed', 'Colour', 'Variant', 'Sex', 'Young',
        'Own breed', 'Collection', 'Ring no', 'Price', 'Points', 'Prize 1', 'Prize 2', 'Certificate', 'Winner', 'Group winner', 'Note'],
      rows: data.map((a) => [a.catalog_no, a.exhibitor_id, `${a.last_name}, ${a.first_name}`, a.club, a.group_name,
        a.breed_name, a.color_name, a.variant_name, a.sex, a.young ? 'x' : '', a.own_breed ? 'x' : '', a.collection,
        a.ring_no, a.price, a.points, a.prize1, a.prize2, a.certificate ? 'x' : '', a.winner, a.group_winner, a.note]),
    };
  }
  if (what === 'exhibitors') {
    return {
      columns: ['No', 'Last name', 'First name', 'Address', 'Postcode', 'City', 'Country', 'Phone', 'Email', 'Club',
        'Class', 'Animals', 'Catalogues', 'Due', 'Paid', 'Balance', 'Vaccination'],
      rows: loadExhibitors().map((e) => [e.id, e.last_name, e.first_name, e.address, e.postcode, e.city, e.country,
        e.phone, e.email, e.club, e.class, e.animal_count, e.catalogs, e.due, e.paid, e.balance, e.vaccination_received ? 'x' : '']),
    };
  }
  throw new Error('Unknown export');
}

/** Fills an ExcelJS worksheet with a header row + rows. */
export function fillSheet(ws, { columns, rows }) {
  ws.addRow(columns).font = { bold: true };
  rows.forEach((r) => ws.addRow(r));
  ws.columns.forEach((c, i) => { c.width = Math.min(40, Math.max(8, String(columns[i]).length + 4)); });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}
