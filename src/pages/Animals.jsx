import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n.jsx';
import { useApi, useLookups, DownloadLink } from '../components/ui.jsx';

export default function Animals() {
  const { t } = useT();
  const lookups = useLookups();
  const [rows] = useApi('/animals');
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [limit, setLimit] = useState(300);

  const shown = useMemo(() => {
    if (!rows) return [];
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((a) => {
      if (group && String(a.group_id) !== group) return false;
      if (onlyMissing && a.catalog_no != null) return false;
      if (!terms.length) return true;
      const hay = `${a.catalog_no} ${a.breed_name} ${a.color_name} ${a.variant_name || ''} ${a.last_name} ${a.first_name} ${a.exhibitor_id} ${a.ring_no} ${a.sex}`.toLowerCase();
      return terms.every((x) => hay.includes(x));
    });
  }, [rows, q, group, onlyMissing]);

  return (
    <>
      <div className="page-head">
        <div><h1>{t('Animals')}</h1><div className="muted">All registered animals. Click the exhibitor to edit an animal.</div></div>
        <div className="row" style={{ flex: '0 0 auto' }}>
          <DownloadLink url="/export/animals.xlsx">{t('Export to Excel')}</DownloadLink>
          <DownloadLink url="/export/for-sale.xlsx">{t('For sale')} (Excel)</DownloadLink>
        </div>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input autoFocus placeholder={`${t('Search…')} (breed, colour, exhibitor, ring no.)`} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 380 }} />
        <select value={group} onChange={(e) => setGroup(e.target.value)} style={{ maxWidth: 220 }}>
          <option value="">{t('All')} {t('Groups').toLowerCase()}</option>
          {lookups?.groups.map((g) => <option key={g.id} value={g.id}>{g.id} {g.name}</option>)}
        </select>
        <label className="chk auto"><input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />{t('Animals without catalogue number')}</label>
        <span className="auto muted">{shown.length} {t('rows')}</span>
      </div>
      <div className="table-wrap">
        <table className="t">
          <thead><tr>
            <th className="num">{t('Catalogue no.')}</th><th>{t('Group')}</th><th>{t('Breed')}</th><th>{t('Colour')}</th><th>{t('Sex')}</th>
            <th>{t('Young')}</th><th>{t('Exhibitor')}</th><th>{t('Ring no.')}</th><th>{t('Points')}</th><th>{t('Prize 1')}</th>
          </tr></thead>
          <tbody>
            {shown.slice(0, limit).map((a) => (
              <tr key={a.id}>
                <td className="num">{a.catalog_no ?? <span className="badge warn">—</span>}</td>
                <td className="muted small">{a.group_name}</td>
                <td>{a.breed_name}</td>
                <td>{a.color_name}{a.variant_name ? ` · ${a.variant_name}` : ''}</td>
                <td>{a.sex}</td>
                <td>{a.young ? '✓' : ''}</td>
                <td><Link to={`/exhibitors/${a.exhibitor_id}`}>{a.exhibitor_id} {a.last_name}, {a.first_name}</Link></td>
                <td>{a.ring_no}</td>
                <td>{a.points}</td>
                <td>{a.prize1}</td>
              </tr>
            ))}
            {rows && shown.length === 0 && <tr><td colSpan={10} className="muted center">{t('Nothing here yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
      {shown.length > limit && <button style={{ marginTop: 8 }} onClick={() => setLimit((l) => l + 1000)}>Show more ({shown.length - limit})</button>}
    </>
  );
}
