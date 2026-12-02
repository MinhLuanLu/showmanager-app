import { Link } from 'react-router-dom';
import { money } from '../api.js';
import { useT } from '../i18n.jsx';
import { useApi } from '../components/ui.jsx';

export default function Dashboard() {
  const { t } = useT();
  const [s] = useApi('/stats');
  if (!s) return <p className="muted">Loading…</p>;
  const cur = s.settings.currency;

  const steps = [
    { done: !!s.settings.show_name, to: '/setup', title: t('Show setup'), text: 'Show name, dates, prices and texts for cash cards and emails.' },
    { done: s.animals > 0, to: '/exhibitors', title: t('Exhibitors') + ' & ' + t('Animals').toLowerCase(), text: `${s.activeExhibitors} exhibitors with ${s.animals} animals registered.` },
    { done: s.animals > 0 && s.numbered === s.animals, to: '/catalog', title: t('Generate catalogue numbers'), text: `${s.numbered} of ${s.animals} animals have a catalogue number.` },
    { done: s.animals > 0 && s.unassigned === 0, to: '/judges', title: t('Judge assignments'), text: s.unassigned ? `${s.unassigned} animals have no judge yet.` : `${s.assignments} assignments.` },
    { done: false, to: '/reports', title: t('Reports & printing'), text: 'Catalogue, cash cards, judge catalogues, score cards, cage labels.' },
    { done: s.animals > 0 && s.judged === s.animals, to: '/results', title: t('Enter results'), text: `${s.judged} of ${s.animals} animals judged.` },
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{s.settings.show_name || 'ShowManager'}</h1>
          <div className="muted">{s.settings.show_dates}</div>
        </div>
      </div>

      <div className="stats">
        <div className="stat"><div className="v">{s.activeExhibitors}</div><div className="l">{t('Exhibitors')} ({s.exhibitors} total)</div></div>
        <div className="stat"><div className="v">{s.animals}</div><div className="l">{t('Total animals')}</div></div>
        <div className="stat"><div className="v">{money(s.due, cur)}</div><div className="l">{t('Total due')}</div></div>
        <div className="stat"><div className="v">{money(s.paid, cur)}</div><div className="l">{t('Paid')}</div></div>
        <Link to="/exhibitors?filter=unpaid" className={`stat ${s.unpaid ? 'warn' : ''}`} style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="v">{s.unpaid}</div><div className="l">{t('Unpaid')}</div></Link>
        <Link to="/exhibitors?filter=vaccination" className={`stat ${s.missingVaccination ? 'warn' : ''}`} style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="v">{s.missingVaccination}</div><div className="l">{t('Missing vaccination')}</div></Link>
      </div>

      <div className="grid2">
        <div className="card">
          <h2>{t('Workflow')}</h2>
          <ol className="steps">
            {steps.map((st, i) => (
              <li key={i}>
                <span className={`dot ${st.done ? 'done' : ''}`}>{st.done ? '✓' : i + 1}</span>
                <div className="txt"><b>{st.title}</b><div className="muted small">{st.text}</div></div>
                <Link className="btn" to={st.to}>{t('Open')} →</Link>
              </li>
            ))}
          </ol>
        </div>
        <div className="card">
          <h2>{t('Animals')} / {t('Group').toLowerCase()}</h2>
          {s.byGroup.length === 0 ? <p className="muted">{t('No animals yet.')}</p> : (
            <table className="t">
              <tbody>
                {s.byGroup.map((g) => (
                  <tr key={g.id ?? 'none'}><td>{g.name || '—'}</td><td className="num">{g.n}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="muted small" style={{ marginTop: 14 }}>
            Reference data: {s.refCounts.breeds} breeds · {s.refCounts.colors} colours · {s.refCounts.clubs} clubs · {s.refCounts.judges} judges
          </p>
        </div>
      </div>
    </>
  );
}
