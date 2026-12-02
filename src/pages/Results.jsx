import { useRef, useState } from 'react';
import { api, sortName, pageHref } from '../api.js';
import { useT } from '../i18n.jsx';
import { Field, useApi, useLookups, useToast, DownloadLink } from '../components/ui.jsx';

const FIELDS = ['points', 'prize1', 'prize2', 'winner', 'group_winner'];

export default function Results() {
  const { t } = useT();
  const toast = useToast();
  const lookups = useLookups();
  const [assignments] = useApi('/assignments');
  const [judge, setJudge] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const qs = new URLSearchParams(Object.entries({ judge, from, to }).filter(([, v]) => v)).toString();
  const [rows, reload, , setRows] = useApi(`/animals${qs ? `?${qs}` : ''}`);
  const [importing, setImporting] = useState(false);
  const tableRef = useRef();

  const judgesWithWork = lookups ? lookups.judges.filter((j) => assignments?.some((a) => a.judge_id === j.id)) : [];
  const numbered = (rows || []).filter((a) => a.catalog_no != null);
  const done = numbered.filter((a) => a.points !== '' && a.points != null).length;

  const save = async (a, k, v) => {
    if (String(a[k] ?? '') === String(v ?? '')) return;
    try {
      const updated = await api.put(`/animals/${a.id}`, { [k]: v });
      setRows((rs) => rs.map((r) => (r.id === a.id ? updated : r)));
    } catch (e) { toast(e.message, true); }
  };

  // Enter = save + jump to the same column on the next row
  const onKey = (e, rowIdx, col) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const next = rowIdx + (e.key === 'ArrowUp' ? -1 : 1);
    const el = tableRef.current?.querySelector(`[data-cell="${next}-${col}"]`);
    if (el) { el.focus(); el.select?.(); } else e.target.blur();
  };

  const upload = async (file) => {
    if (!file) return;
    setImporting(true);
    try {
      const r = await api.upload('/results/import', file);
      toast(`${r.updated} animals updated${r.missing.length ? ` · ${r.missing.length} catalogue numbers not found` : ''}`);
      if (r.missing.length) alert(`Catalogue numbers not found:\n${r.missing.join(', ')}`);
      reload();
    } catch (e) { toast(e.message, true); }
    setImporting(false);
  };

  return (
    <>
      <div className="page-head">
        <div><h1>{t('Enter results')}</h1><div className="muted">Type points and press <b>Enter</b> — it saves and moves to the next animal.</div></div>
        <div className="row" style={{ flex: '0 0 auto' }}>
          <a className="btn auto" href={pageHref('/print/winners')} target="_blank" rel="noreferrer">🖨 Prize list</a>
          <a className="btn auto" href={pageHref('/print/catalog?results=1')} target="_blank" rel="noreferrer">🖨 Catalogue with results</a>
        </div>
      </div>

      <div className="grid2">
        <div className="card">
          <h2>Filter</h2>
          <div className="row">
            <Field label={t('Judge')}>
              <select value={judge} onChange={(e) => setJudge(e.target.value)}>
                <option value="">{t('All judges')}</option>
                {judgesWithWork.map((j) => <option key={j.id} value={j.id}>{sortName(j)}</option>)}
              </select>
            </Field>
            <Field label={`${t('Catalogue no.')} ${t('From').toLowerCase()}`} className="auto"><input type="number" style={{ width: 100 }} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label={t('To')} className="auto"><input type="number" style={{ width: 100 }} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          </div>
          <div className="muted">{done} / {numbered.length} {t('Judged').toLowerCase()}</div>
        </div>
        <div className="card">
          <h2>{t('Import from Excel')}</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            Columns: <code>KatalogNr, Poeng, Premie1, Premie2, Sert, RegNr</code> (same as the old program). Sert = "s" gives a certificate.
          </p>
          <div className="row">
            <input className="auto" type="file" accept=".xlsx,.csv" disabled={importing} onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} />
            <DownloadLink url="/export/results-template.xlsx">{t('Download Excel template')}</DownloadLink>
          </div>
        </div>
      </div>

      <div className="table-wrap" ref={tableRef} style={{ maxHeight: '70vh' }}>
        <table className="t dense">
          <thead><tr>
            <th className="num">{t('Catalogue no.')}</th><th>{t('Breed')}</th><th>{t('Colour')}</th><th>{t('Sex')}</th><th>{t('Young')}</th>
            <th>{t('Exhibitor')}</th><th>{t('Ring no.')}</th><th>{t('Points')}</th><th>{t('Prize 1')}</th><th>{t('Prize 2')}</th>
            <th>{t('Certificate')}</th><th>{t('Winner')}</th><th>{t('Group winner')}</th>
          </tr></thead>
          <tbody>
            {numbered.map((a, i) => (
              <tr key={a.id} style={a.points ? { background: '#f6fbf8' } : undefined}>
                <td className="num"><b>{a.catalog_no}</b></td>
                <td>{a.breed_name}</td>
                <td>{a.color_name}</td>
                <td>{a.sex}</td>
                <td>{a.young ? '✓' : ''}</td>
                <td className="small">{a.last_name}, {a.first_name}</td>
                <td><input data-cell={`${i}-ring_no`} defaultValue={a.ring_no || ''} key={`r${a.id}${a.ring_no}`} style={{ width: 110 }}
                  onBlur={(e) => save(a, 'ring_no', e.target.value)} onKeyDown={(e) => onKey(e, i, 'ring_no')} /></td>
                {FIELDS.slice(0, 3).map((k) => (
                  <td key={k}><input data-cell={`${i}-${k}`} defaultValue={a[k] || ''} key={`${k}${a.id}${a[k]}`} style={{ width: k === 'points' ? 60 : 80 }}
                    onBlur={(e) => save(a, k, e.target.value.trim())} onKeyDown={(e) => onKey(e, i, k)} /></td>
                ))}
                <td className="center"><input type="checkbox" checked={!!a.certificate} onChange={(e) => save(a, 'certificate', e.target.checked ? 1 : 0)} /></td>
                {FIELDS.slice(3).map((k) => (
                  <td key={k}><input data-cell={`${i}-${k}`} defaultValue={a[k] || ''} key={`${k}${a.id}${a[k]}`} style={{ width: 50 }}
                    onBlur={(e) => save(a, k, e.target.value.trim())} onKeyDown={(e) => onKey(e, i, k)} /></td>
                ))}
              </tr>
            ))}
            {rows && numbered.length === 0 && <tr><td colSpan={13} className="muted center">No numbered animals here. Generate catalogue numbers first.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
