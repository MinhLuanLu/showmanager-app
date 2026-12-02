// One-time migration from the old ShowManager Access files into SQLite.
//
//   npm run import -- "C:\path\showmanager_db.accdb" ["C:\path\ShowManager_Texts.accdb"]
//
// With no arguments it looks for the files in the folder above this app.
// Existing reference data (groups, breeds, colours, variants, clubs, judges) is replaced.
// Exhibitors / animals / judge assignments are imported too if the Access file has any.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, run, tx, DATA_DIR, DB_PATH } from '../server/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const parent = path.resolve(__dirname, '..', '..');
const mainDb = process.argv[2] || path.join(parent, 'showmanager_db.accdb');
const textDb = process.argv[3] || path.join(path.dirname(mainDb), 'ShowManager_Texts.accdb');

if (!fs.existsSync(mainDb)) {
  console.error(`Access database not found: ${mainDb}`);
  process.exit(1);
}

function dump(file, sub) {
  const out = path.join(DATA_DIR, 'import-tmp', sub);
  fs.rmSync(out, { recursive: true, force: true });
  console.log(`Reading ${file} ...`);
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    path.join(__dirname, 'export-access.ps1'), '-Database', file, '-OutDir', out], { stdio: 'inherit' });
  const tables = {};
  for (const f of fs.readdirSync(out)) {
    let txt = fs.readFileSync(path.join(out, f), 'utf8');
    if (txt.charCodeAt(0) === 0xfeff) txt = txt.slice(1);
    const parsed = JSON.parse(txt || '[]');
    tables[path.basename(f, '.json').toUpperCase()] = Array.isArray(parsed) ? parsed : [parsed];
  }
  return tables;
}

const src = dump(mainDb, 'main');
const texts = fs.existsSync(textDb) ? dump(textDb, 'texts') : {};
const T = (name) => src[name.toUpperCase()] || [];

const s = (v) => (v == null ? '' : String(v).trim());
const n = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const b = (v) => (v === true || v === -1 || v === 1 || v === 'True' ? 1 : 0);
const sex = (v) => (s(v).startsWith('0') ? '0,1' : '1,0');

openDb();
console.log(`\nWriting to ${DB_PATH}`);

tx(() => {
  // reference data
  run('DELETE FROM groups');
  for (const r of T('GRUPPE')) run('INSERT OR REPLACE INTO groups (id,name,name2,active) VALUES (?,?,?,?)', n(r.Nr), s(r.Tekst), s(r.Tekst2), b(r.Aktiv));
  run('DELETE FROM breeds');
  for (const r of T('RASE')) run('INSERT OR REPLACE INTO breeds (id,name,name2,group_id,judging_note,color_from,color_to) VALUES (?,?,?,?,?,?,?)',
    n(r.Nr), s(r.Tekst), s(r.Tekst2), n(r.GruppeNr), s(r['Bedømming']), n(r.FargeNr_Fra), n(r.FargeNr_Til));
  run('DELETE FROM colors');
  for (const r of T('FARGE')) if (n(r.Nr) != null) run('INSERT OR REPLACE INTO colors (id,name,name2) VALUES (?,?,?)', n(r.Nr), s(r.Tekst), s(r.Tekst2));
  run('DELETE FROM variants');
  for (const r of T('KJENNETEGN')) if (n(r.Nr) != null) run('INSERT OR REPLACE INTO variants (id,name,name2) VALUES (?,?,?)', n(r.Nr), s(r.Tekst), s(r.Tekst2));
  run('DELETE FROM clubs');
  for (const r of T('FORENING')) if (s(r.Forening)) run('INSERT OR REPLACE INTO clubs (code,name) VALUES (?,?)', s(r.Forening), s(r.Navn));
  run('DELETE FROM judge_assignments');
  run('DELETE FROM judges');
  for (const r of T('DOMMER')) run(`INSERT OR REPLACE INTO judges (id,last_name,first_name,address,postcode,city,country,club,email)
    VALUES (?,?,?,?,?,?,?,?,?)`, n(r.nr), s(r.etternavn), s(r.fornavn), s(r.adresse), s(r.postnr), s(r.poststed), s(r.land), s(r.forening), s(r.email));

  // show settings
  const info = T('INFO')[0];
  if (info) run(`UPDATE settings SET show_name=?, show_dates=?, entry_fee=?, price_senior=?, price_junior=?, price_catalog=?,
    young_year=?, postage=?, price_collection=? WHERE id=1`, s(info.Utstilling), s(info.Dato), n(info.UtsGebyr) ?? 0,
    n(info.PrisSen) ?? 0, n(info.PrisJr) ?? 0, n(info.Priskatalog) ?? 0, s(info['ÅrsDyr']), n(info.Porto) ?? 0, n(info.PrisKolleksjon) ?? 0);
  const tx1 = (texts.TEKST || [])[0] || T('Tekst')[0];
  if (tx1) {
    const pick = (k) => s(tx1[k]).replace(/<Brukes ikke[^>]*>\s*/g, '').trim();
    run(`UPDATE settings SET cash_card_text=?, payment_info=?, vaccination_text=?, email_subject=?, email_text=?,
      email_subject2=?, email_text2=?, email_subject3=?, email_text3=? WHERE id=1`,
      pick('KassekortTekst'), pick('BetalingsInfo'), pick('VaksinasjonsInfo') || pick('VaksinasjonsTekst'),
      pick('eMailSubject'), pick('eMailTekst'), pick('eMailSubject2'), pick('eMailTekst2'), pick('eMailSubject3'), pick('eMailTekst3'));
  }

  // show data (only if present)
  const exhibitors = T('UTSTILLER');
  const animals = T('DYR');
  if (exhibitors.length || animals.length) {
    run('DELETE FROM animals');
    run('DELETE FROM exhibitors');
    for (const r of exhibitors) run(`INSERT OR REPLACE INTO exhibitors (id,last_name,first_name,address,postcode,city,country,phone,email,club,class,
      catalogs,send_catalog,boxes,transport,transport_out,transport_back,paid,vaccination_received,cash_card_sent)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      n(r.UtstillerNr), s(r.Etternavn), s(r.Fornavn), s(r.Adresse), s(r.Postnr), s(r.Poststed), s(r.Land), s(r.Telefon),
      s(r.eMail), s(r.Forening), s(r.Sen_Jr).toUpperCase().startsWith('J') ? 'JR' : 'SR', n(r.Antall_Kataloger) ?? 0,
      b(r.Sende_katalog), n(r.Antall_Kasser) ?? 1, s(r.Transport), b(r.Transport_frem), b(r.Transport_tilbake),
      n(r.Innbetalt) ?? 0, b(r.Mottatt_Vaksinasjon), b(r.Kassekort_Sendt));
    for (const r of animals) {
      if (!n(r.UtstillerNr) || !n(r.RaseNr)) continue;
      run('INSERT OR IGNORE INTO exhibitors (id, last_name) VALUES (?, ?)', n(r.UtstillerNr), `#${n(r.UtstillerNr)}`);
      run(`INSERT INTO animals (catalog_no,sub_no,exhibitor_id,ring_no,breed_id,color_id,variant_id,sex,young,own_breed,collection,
        aviary,price,note,points,certificate,group_winner,winner,prize1,prize2,collection_points)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        n(r.KatalogNr) || null, s(r.b_Nr), n(r.UtstillerNr), s(r.RegNr), n(r.RaseNr), n(r.FargeNr), n(r.KjennetegnNr),
        sex(r['Kjønn']), b(r['Årsavl']), b(r.EgetAvl), s(r.Kolleksjon), s(r.Voliere), n(r.Pris), s(r.Merknad), s(r.Poeng),
        b(r.Sertifikat), s(r.Gruppevinner), s(r.Vinner), s(r.Premie1), s(r.Premie2), s(r.PoengsumKolleksjon));
    }
    for (const r of T('DØMMER')) run('INSERT INTO judge_assignments (judge_id,breed_id,from_no,to_no) VALUES (?,?,?,?)',
      n(r.DommerNr), n(r.RaseNr), n(r.Fra_KatalogNr), n(r.Til_KatalogNr));
  }
});

fs.rmSync(path.join(DATA_DIR, 'import-tmp'), { recursive: true, force: true });
const count = (t) => openDb().prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
console.log('\nImported:');
for (const t of ['groups', 'breeds', 'colors', 'variants', 'clubs', 'judges', 'exhibitors', 'animals', 'judge_assignments']) {
  console.log(`  ${t.padEnd(18)} ${count(t)}`);
}
