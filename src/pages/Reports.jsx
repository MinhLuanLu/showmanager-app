import { Link } from 'react-router-dom';
import { useT } from '../i18n.jsx';
import { REPORTS } from '../reports/PrintView.jsx';
import { DownloadLink } from '../components/ui.jsx';

const SECTIONS = [
  ['Before the show', ['catalog', 'exhibitor-list', 'confirmation', 'cashcards', 'judge-catalog', 'judge-list', 'score-cards', 'labels', 'transport', 'by-club']],
  ['Money & paperwork', ['accounts', 'unpaid', 'vaccination', 'for-sale']],
  ['Results', ['winners', 'top-points', 'group-winners', 'best-pair', 'best-collection', 'statistics']],
];

export default function Reports() {
  const { t } = useT();
  return (
    <>
      <div className="page-head">
        <div><h1>{t('Reports & printing')}</h1><div className="muted">Each report opens as a print preview. Use <b>Print / Save as PDF</b> to print or email it.</div></div>
        <div className="row" style={{ flex: '0 0 auto' }}>
          <DownloadLink url="/export/animals.xlsx">{t('Animals')} → Excel</DownloadLink>
          <DownloadLink url="/export/exhibitors.xlsx">{t('Exhibitors')} → Excel</DownloadLink>
        </div>
      </div>
      {SECTIONS.map(([title, keys]) => (
        <div key={title} style={{ marginBottom: 22 }}>
          <h2>{title}</h2>
          <div className="report-list">
            {keys.map((k) => (
              <Link key={k} className="report-item" to={`/print/${k}`} target="_blank">
                <b>🖨 {REPORTS[k].title}</b><span>{REPORTS[k].desc}</span>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
