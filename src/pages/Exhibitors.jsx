import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { money } from '../api.js';
import { useT } from '../i18n.jsx';
import { useApi, DownloadLink } from '../components/ui.jsx';

export default function Exhibitors() {
  const { t } = useT();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const filter = params.get('filter') || 'all';
  const [rows] = useApi('/exhibitors');
  const [settings] = useApi('/settings');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ key: 'last_name', dir: 1 });

  const shown = useMemo(() => {
    if (!rows) return [];
    const s = q.toLowerCase().trim();
    let out = rows.filter((r) => !s || `${r.id} ${r.first_name} ${r.last_name} ${r.city} ${r.club} ${r.club_name} ${r.email}`.toLowerCase().includes(s));
    if (filter === 'active') out = out.filter((r) => r.animal_count > 0);
    if (filter === 'unpaid') out = out.filter((r) => r.animal_count > 0 && r.balance > 0);
    if (filter === 'vaccination') out = out.filter((r) => r.animal_count > 0 && !r.vaccination_received);
    const k = sort.key;
    return [...out].sort((a, b) => {
      const x = a[k] ?? ''; const y = b[k] ?? '';
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'da')) * sort.dir;
    });
  }, [rows, q, filter, sort]);

  const newExhibitor = () => nav('/exhibitors/new');

  const th = (key, label, cls = '') => (
    <th className={`sortable ${cls}`} onClick={() => setSort((s) => ({ key, dir: s.key === key ? -s.dir : 1 }))}>
      {label}{sort.key === key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
    </th>
  );
  const cur = settings?.currency;

  return (
    <>
      <div className="page-head">
        <div><h1>{t('Exhibitors')}</h1><div className="muted">Click a row to open it and register animals.</div></div>
        <div className="row" style={{ flex: '0 0 auto' }}>
          <DownloadLink url="/export/exhibitors.xlsx">{t('Export to Excel')}</DownloadLink>
          <button className="primary auto" onClick={newExhibitor}>+ {t('New exhibitor')}</button>
        </div>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input autoFocus placeholder={`${t('Search…')} (name, no., club, city)`} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 380 }} />
        <div className="seg auto">
          {[['all', t('All')], ['active', 'With animals'], ['unpaid', t('Unpaid')], ['vaccination', t('Missing vaccination')]].map(([k, l]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setParams(k === 'all' ? {} : { filter: k })}>{l}</button>
          ))}
        </div>
        <span className="auto muted">{shown.length} {t('rows')}</span>
      </div>
      <div className="table-wrap">
        <table className="t">
          <thead>
            <tr>
              {th('id', t('No.'), 'num')}{th('last_name', t('Name'))}{th('club', t('Club'))}{th('city', t('City'))}
              {th('class', t('Class'))}{th('animal_count', t('Animals'), 'num')}{th('due', t('Due'), 'num')}
              {th('paid', t('Paid'), 'num')}{th('balance', t('Balance'), 'num')}<th>{t('Vaccination')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="click" onClick={() => nav(`/exhibitors/${r.id}`)}>
                <td className="num">{r.id}</td>
                <td><b>{r.last_name}</b>{r.first_name ? `, ${r.first_name}` : ''}</td>
                <td>{r.club} <span className="muted small">{r.club_name}</span></td>
                <td>{r.city}</td>
                <td>{r.class}</td>
                <td className="num">{r.animal_count}</td>
                <td className="num">{money(r.due, cur)}</td>
                <td className="num">{money(r.paid, cur)}</td>
                <td className="num">
                  {r.animal_count === 0 ? '' : r.balance > 0 ? <span className="badge bad">{money(r.balance, cur)}</span>
                    : r.balance < 0 ? <span className="badge warn">{money(r.balance, cur)}</span> : <span className="badge ok">OK</span>}
                </td>
                <td>{r.animal_count > 0 && (r.vaccination_received ? <span className="badge ok">✓</span> : <span className="badge warn">—</span>)}</td>
              </tr>
            ))}
            {rows && shown.length === 0 && <tr><td colSpan={10} className="muted center">{t('Nothing here yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
