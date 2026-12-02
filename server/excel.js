import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { all, getDb, tx, exhibitorsWithTotals } from './db.js';
import { ANIMAL_SELECT, applyResultsSheet, exportTable, fillSheet } from './shared.js';

export async function importResultsWorkbook(buffer, name) {
  const wb = new ExcelJS.Workbook();
  if (/\.csv$/i.test(name)) await wb.csv.read(Readable.from(buffer));
  else await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('The file has no sheets');

  const findStmt = getDb().prepare('SELECT id FROM animals WHERE catalog_no = ?');
  return tx(() => applyResultsSheet(ws, (no) => findStmt.get(no), (id, set) => {
    const keys = Object.keys(set);
    getDb().prepare(`UPDATE animals SET ${keys.map((k) => `${k} = ?`).join(',')} WHERE id = ?`)
      .run(...keys.map((k) => set[k]), id);
  }));
}

export async function exportWorkbook(what) {
  const table = exportTable(what,
    () => all(`${ANIMAL_SELECT} ORDER BY IFNULL(a.catalog_no, 999999), a.id`),
    () => exhibitorsWithTotals());
  const wb = new ExcelJS.Workbook();
  fillSheet(wb.addWorksheet(what), table);
  return wb.xlsx.writeBuffer();
}
