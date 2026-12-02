import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, pageHref } from '../api.js';
import { useT } from '../i18n.jsx';
import { Field, useApi, useToast } from '../components/ui.jsx';

export default function Catalog() {
  const { t } = useT();
  const toast = useToast();
  const [settings] = useApi('/settings');
  const [ranges, reload] = useApi('/catalog/ranges');
  const [start, setStart] = useState(null);
  const [tiebreak, setTiebreak] = useState('exhibitor');
  const [busy, setBusy] = useState(false);

  const total = ranges?.reduce((a, r) => a + r.animals, 0) ?? 0;
  const numbered = ranges?.some((r) => r.min_no != null);
  const startNo = start ?? settings?.catalog_start ?? 1;

  const generate = async () => {
    if (numbered && !confirm('Renumber ALL animals? Existing catalogue numbers (and printed lists) will change. Judge ranges may need updating.')) return;
    setBusy(true);
    try {
      const r = await api.post('/catalog/generate', { start: Number(startNo) || 1, tiebreak });
      toast(`${r.numbered} animals numbered ${r.first}–${r.last}`);
      reload();
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  };
  const clear = async () => {
    if (!confirm('Remove all catalogue numbers?')) return;
    await api.post('/catalog/clear');
    reload();
  };

  let lastGroup = null;
  return (
    <>
      <div className="page-head">
        <div><h1>{t('Catalogue')}</h1><div className="muted">Give every animal its catalogue number once registration is closed.</div></div>
        <div className="row" style={{ flex: '0 0 auto' }}>
          <a className="btn auto" href={pageHref('/print/catalog')} target="_blank" rel="noreferrer">🖨 {t('Print')} {t('Catalogue').toLowerCase()}</a>
        </div>
      </div>

      <div className="card">
        <h2>{t('Generate catalogue numbers')}</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Animals are sorted by <b>group → breed → variant → colour → males (1,0) before females (0,1) → young before old</b>,
          then by exhibitor (or randomly), and numbered from the start number. This is the same order the old Access program used.
        </p>
        <div className="row" style={{ maxWidth: 720 }}>
          <Field label={t('Start number')} className="auto">
            <input type="number" min={1} value={startNo} onChange={(e) => setStart(e.target.value)} style={{ width: 120 }} />
          </Field>
          <Field label={t('Order within same colour/sex')} className="auto">
            <div className="seg">
              <button className={tiebreak === 'exhibitor' ? 'on' : ''} onClick={() => setTiebreak('exhibitor')}>{t('By exhibitor')}</button>
              <button className={tiebreak === 'random' ? 'on' : ''} onClick={() => setTiebreak('random')}>{t('Random')}</button>
            </div>
          </Field>
          <div className="auto" style={{ marginBottom: 10, display: 'flex', gap: 6 }}>
            <button className="primary" disabled={busy || !total} onClick={generate}>{t('Generate')} ({total})</button>
            {numbered && <button className="danger" onClick={clear}>{t('Clear numbers')}</button>}
          </div>
        </div>
      </div>

      <div className="card">
        <h2>{t('Breeds in catalogue')}</h2>
        {!ranges?.length ? <p className="muted">{t('No animals yet.')}</p> : (
          <div className="table-wrap" style={{ maxHeight: '60vh' }}>
            <table className="t dense">
              <thead><tr><th>{t('Group')}</th><th>{t('Breed')}</th><th className="num">{t('Animals')}</th><th className="num">{t('From')}</th><th className="num">{t('To')}</th></tr></thead>
              <tbody>
                {ranges.map((r) => {
                  const showGroup = r.group_name !== lastGroup; lastGroup = r.group_name;
                  return (
                    <tr key={r.breed_id}>
                      <td>{showGroup ? <b>{r.group_name}</b> : ''}</td>
                      <td>{r.breed_name}</td>
                      <td className="num">{r.animals}</td>
                      <td className="num">{r.min_no ?? '—'}</td>
                      <td className="num">{r.max_no ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">Next step: <Link to="/judges">assign judges</Link> to these catalogue ranges.</p>
      </div>
    </>
  );
}
