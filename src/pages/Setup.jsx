import { useEffect, useState } from 'react';
import { api, STATIC } from '../api.js';
import { useT } from '../i18n.jsx';
import { Field, useApi, useToast, DownloadLink } from '../components/ui.jsx';

export default function Setup() {
  const { t } = useT();
  const toast = useToast();
  const [settings] = useApi('/settings');
  const [backups, reloadBackups] = useApi('/backups');
  const [s, setS] = useState(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (settings) setS(settings); }, [settings]);
  if (!s) return <p className="muted">Loading…</p>;

  const up = (k, v) => { setS((x) => ({ ...x, [k]: v })); setDirty(true); };
  const save = async () => {
    try { setS(await api.put('/settings', s)); setDirty(false); toast(t('Saved')); }
    catch (e) { toast(e.message, true); }
  };
  const txt = (k, label, props = {}) => (
    <Field label={label}><input value={s[k] ?? ''} onChange={(e) => up(k, props.type === 'number' ? Number(e.target.value) : e.target.value)} {...props} /></Field>
  );
  const area = (k, label, rows = 4) => (
    <Field label={label}><textarea rows={rows} value={s[k] ?? ''} onChange={(e) => up(k, e.target.value)} /></Field>
  );
  const newShow = async () => {
    const keep = confirm('Start a new show?\n\nAll animals, catalogue numbers, results and judge assignments will be removed. ' + (STATIC ? 'Download a backup first if you want to keep them.' : 'A backup is made first.') + '\n\nOK = keep exhibitor addresses (recommended)\nCancel = do nothing');
    if (!keep) return;
    try {
      const r = await api.post('/new-show', { keepExhibitors: true });
      toast(`New show started. Backup: ${r.backup}`);
      reloadBackups();
    } catch (e) { toast(e.message, true); }
  };

  return (
    <>
      <div className="page-head">
        <div><h1>{t('Show setup')}</h1><div className="muted">Basic information about this year's show.</div></div>
        <button className="primary" disabled={!dirty} onClick={save}>{t('Save')}</button>
      </div>

      <div className="grid2">
        <div className="card">
          <h2>{t('Settings')}</h2>
          {txt('show_name', t('Show name'))}
          <div className="row">{txt('show_dates', t('Dates'))}{txt('young_year', t('Young animal year'))}</div>
          <div className="row">{txt('currency', 'Currency')}{txt('catalog_start', t('Start number'), { type: 'number' })}</div>
        </div>
        <div className="card">
          <h2>{t('Prices')}</h2>
          <div className="row">{txt('entry_fee', t('Entry fee'), { type: 'number', step: '0.01' })}{txt('price_catalog', t('Price per catalogue'), { type: 'number', step: '0.01' })}</div>
          <div className="row">{txt('price_senior', t('Price per animal, senior'), { type: 'number', step: '0.01' })}{txt('price_junior', t('Price per animal, junior'), { type: 'number', step: '0.01' })}</div>
          <div className="row">{txt('postage', t('Postage'), { type: 'number', step: '0.01' })}{txt('price_collection', t('Price per collection'), { type: 'number', step: '0.01' })}</div>
          <p className="muted small">Fee = entry fee + animals × price (senior/junior) + catalogues × price + postage (if catalogue is posted) + collections × price + manual adjustment.</p>
        </div>
      </div>

      <div className="card">
        <h2>{t('Texts')}</h2>
        <div className="grid3">
          {area('cash_card_text', `${t('Cash card text')} (printed on cash cards)`)}
          {area('payment_info', `${t('Payment info')} (printed on cash cards)`)}
          {area('vaccination_text', t('Vaccination reminder text'))}
        </div>
      </div>

      <div className="card">
        <h2>{t('Email texts')}</h2>
        <div className="grid3">
          <div>{txt('email_subject', `${t('Subject')} – cash card`)}{area('email_text', t('Text'), 6)}</div>
          <div>{txt('email_subject2', `${t('Subject')} – registration confirmation`)}{area('email_text2', t('Text'), 6)}</div>
          <div>{txt('email_subject3', `${t('Subject')} – judge catalogue`)}{area('email_text3', t('Text'), 6)}</div>
        </div>
      </div>

      <div className="card">
        <h2>{t('Backup & new show')}</h2>
        <div className="row" style={{ marginBottom: 10 }}>
          <DownloadLink className="btn auto primary" url="/backup">⬇ {t('Download backup')}</DownloadLink>
          <button className="auto danger" onClick={newShow}>{t('Start a new show')}…</button>
        </div>
        {STATIC ? (
          <>
            <p className="muted small"><b>Test version:</b> there is no server. All data is saved only in this web browser on this computer.
              Clearing the browser's site data deletes it, and other people or devices do not see it. Download a backup to keep it.</p>
            <label className="btn auto">⬆ Restore backup (.db)
              <input type="file" accept=".db,.sqlite" style={{ display: 'none' }} onChange={async (e) => {
                const f = e.target.files[0]; e.target.value = '';
                if (!f || !confirm(`Replace ALL data in this browser with ${f.name}?`)) return;
                try { await api.restoreBackup(f); location.reload(); } catch (err) { toast(err.message, true); }
              }} />
            </label>
          </>
        ) : (
          <p className="muted small">All data lives in one file: <code>showmanager-app/data/showmanager.db</code>. Copy it to back up or move to another PC.
            Backups made automatically before starting a new show are kept in <code>data/backups</code>.</p>
        )}
        {backups?.length > 0 && (
          <table className="t dense" style={{ maxWidth: 600 }}>
            <tbody>{backups.slice(0, 10).map((b) => <tr key={b.name}><td>{b.name}</td><td className="num muted">{Math.round(b.size / 1024)} KB</td></tr>)}</tbody>
          </table>
        )}
      </div>
      {dirty && <div style={{ position: 'sticky', bottom: 16, textAlign: 'right' }}><button className="primary" onClick={save}>{t('Save')}</button></div>}
    </>
  );
}
