// Fills an EMPTY database with invented demo data so you can try ShowManager without the old Access files.
//
//   npm run demo            (refuses to run if the database already has data)
//   npm run demo -- --force (wipes the database first)
//
// All people, addresses and emails below are made up.
import fs from 'node:fs';
import { openDb, get, run, tx, generateCatalog, DB_PATH } from '../server/db.js';

const force = process.argv.includes('--force');
if (force && fs.existsSync(DB_PATH)) fs.rmSync(DB_PATH);
openDb();

// A new database already holds the default breeds/colours (migration 002) - that is fine, the demo replaces them.
// Refuse only when there is real work in it: exhibitors or judges.
const used = get('SELECT (SELECT COUNT(*) FROM judges) + (SELECT COUNT(*) FROM exhibitors) AS n').n;
if (used > 0) {
  console.error(`The database already has data: ${DB_PATH}\nUse "npm run demo -- --force" to replace it with demo data.`);
  process.exit(1);
}

const GROUPS = [[1, 'Large fowl'], [2, 'Bantams'], [3, 'Waterfowl'], [7, 'Pigeons']];
const BREEDS = [
  [101, 'Leghorn', 1, 1, 6], [102, 'Brahma', 1, 7, 10], [103, 'Plymouth Rock', 1, 1, 10], [104, 'Orpington', 1, 1, 6],
  [201, 'Pekin Bantam', 2, 1, 10], [202, 'Wyandotte Bantam', 2, 1, 10], [301, 'Pekin Duck', 3, 1, 3], [302, 'Embden Goose', 3, 1, 3],
  [701, 'Fantail', 7, 11, 16], [702, 'Racing Homer', 7, 11, 16],
];
const COLORS = [[1, 'White'], [2, 'Black'], [3, 'Buff'], [4, 'Brown'], [5, 'Blue'], [6, 'Silver'], [7, 'Light'], [8, 'Dark'],
  [9, 'Partridge'], [10, 'Barred'], [11, 'White'], [12, 'Blue bar'], [13, 'Red check'], [14, 'Black'], [15, 'Yellow'], [16, 'Mealy']];
const CLUBS = [['01', 'North Poultry Club'], ['02', 'Riverside Fanciers'], ['03', 'Hillside Pigeon Society'], ['04', 'Coast Breeders']];
const JUDGES = [[1, 'Morgan', 'Alex'], [2, 'Rivera', 'Sam'], [3, 'Chen', 'Robin']];
const PEOPLE = [
  ['Andersen', 'Kim', 'SR', '01'], ['Berg', 'Lee', 'SR', '02'], ['Carlsen', 'Jo', 'JR', '01'], ['Dahl', 'Noor', 'SR', '03'],
  ['Eriksen', 'Max', 'SR', '04'], ['Frost', 'Ida', 'JR', '02'], ['Grove', 'Ash', 'SR', '03'], ['Holm', 'Taylor', 'SR', '04'],
];

tx(() => {
  for (const t of ['groups', 'breeds', 'colors', 'variants', 'clubs']) run(`DELETE FROM ${t}`);
  run(`UPDATE settings SET show_name='Demo Poultry & Pigeon Show', show_dates='14-16 November', entry_fee=50, price_senior=50,
    price_junior=30, price_catalog=75, postage=25, price_collection=0, young_year='26',
    cash_card_text='Animals must be in the show hall by Thursday 20:00. Bring your vaccination certificate.',
    payment_info='Please pay to account 0000 0000000 (demo).', currency='kr' WHERE id=1`);
  for (const [id, name] of GROUPS) run('INSERT INTO groups (id,name,active) VALUES (?,?,1)', id, name);
  for (const [id, name, g, from, to] of BREEDS) run('INSERT INTO breeds (id,name,group_id,color_from,color_to) VALUES (?,?,?,?,?)', id, name, g, from, to);
  for (const [id, name] of COLORS) run('INSERT INTO colors (id,name) VALUES (?,?)', id, name);
  for (const [code, name] of CLUBS) run('INSERT INTO clubs (code,name) VALUES (?,?)', code, name);
  for (const [id, ln, fn] of JUDGES) run('INSERT INTO judges (id,last_name,first_name,country) VALUES (?,?,?,?)', id, ln, fn, 'Demo');

  // deterministic pseudo-random so the demo looks the same every time
  let seed = 7;
  const rnd = (n) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor((seed / 233280) * n); };

  PEOPLE.forEach(([ln, fn, cls, club], i) => {
    const id = i + 1;
    run(`INSERT INTO exhibitors (id,last_name,first_name,address,postcode,city,country,email,club,class,catalogs,paid,vaccination_received)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, ln, fn, `${10 + i} Example Street`, `${1000 + i * 10}`, 'Demo Town', 'Demo',
      `${fn.toLowerCase()}@example.com`, club, cls, i % 2, i % 3 === 0 ? 0 : 200, i % 4 === 0 ? 0 : 1);
    const breeds = BREEDS.filter((b) => (club === '03' ? b[2] === 7 : b[2] !== 7));
    for (let k = 0; k < 2 + (i % 2); k++) {
      const [bid, , , from, to] = breeds[rnd(breeds.length)];
      const color = from + rnd(to - from + 1);
      for (const sex of ['1,0', '0,1', '0,1']) {
        run('INSERT INTO animals (exhibitor_id,breed_id,color_id,sex,young,collection) VALUES (?,?,?,?,?,?)',
          id, bid, color, sex, rnd(2), k === 0 ? 'A' : '');
      }
    }
  });
});

const cat = generateCatalog({ start: 1 });
// a judge per group, and some results so the result reports have something to show
const ranges = (await import('../server/db.js')).breedRanges();
for (const r of ranges) run('INSERT INTO judge_assignments (judge_id,breed_id,from_no,to_no) VALUES (?,?,?,?)', ((r.group_id ?? 1) % 3) + 1, r.breed_id, r.min_no, r.max_no);
run(`UPDATE animals SET points = CAST(90 + (catalog_no * 7) % 8 AS TEXT) WHERE catalog_no <= ?`, Math.ceil(cat.last * 0.6));
run(`UPDATE animals SET prize1 = 'HP' WHERE points = '97'`);
run(`UPDATE animals SET certificate = 1 WHERE points IN ('96','97')`);

console.log(`Demo data written to ${DB_PATH}`);
console.log(`  ${PEOPLE.length} exhibitors, ${cat.numbered} animals (catalogue ${cat.first}-${cat.last}), ${ranges.length} judge assignments`);
