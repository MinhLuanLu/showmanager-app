import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import './styles.css';
import { I18nProvider, useT } from './i18n.jsx';
import { ToastProvider, useApi } from './components/ui.jsx';
import { STATIC } from './api.js';
import Dashboard from './pages/Dashboard.jsx';
import Exhibitors from './pages/Exhibitors.jsx';
import ExhibitorDetail from './pages/ExhibitorDetail.jsx';
import Animals from './pages/Animals.jsx';
import Catalog from './pages/Catalog.jsx';
import Judges from './pages/Judges.jsx';
import Results from './pages/Results.jsx';
import Reports from './pages/Reports.jsx';
import Setup from './pages/Setup.jsx';
import RefData from './pages/RefData.jsx';
import PrintView from './reports/PrintView.jsx';

function Layout({ children }) {
  const { t, lang, setLang } = useT();
  const [settings] = useApi('/settings');
  // On phones the sidebar is a slide-in menu; close it whenever the page changes.
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setMenuOpen(false); }, [pathname]);
  const steps = [
    ['/setup', t('Show setup')],
    ['/exhibitors', t('Exhibitors')],
    ['/catalog', t('Catalogue')],
    ['/judges', t('Judges')],
    ['/results', t('Results')],
  ];
  return (
    <div className={`app ${menuOpen ? 'menu-open' : ''}`}>
      <header className="topbar">
        <button className="menu-btn" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>☰</button>
        <div className="topbar-title">🐓 {settings?.show_name || 'ShowManager'}</div>
      </header>
      <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
      <aside className="sidebar">
        <div className="brand">🐓 ShowManager</div>
        <div className="brand-sub">{settings?.show_name || '—'}<br />{settings?.show_dates}</div>
        <nav className="nav">
          <NavLink to="/" end><span className="step">⌂</span>{t('Dashboard')}</NavLink>
          <div className="nav-sep">{t('Workflow')}</div>
          {steps.map(([to, label], i) => (
            <NavLink key={to} to={to}><span className="step">{i + 1}</span>{label}</NavLink>
          ))}
          <NavLink to="/reports"><span className="step">🖨</span>{t('Reports & printing')}</NavLink>
          <div className="nav-sep">{t('Data')}</div>
          <NavLink to="/animals"><span className="step">≡</span>{t('Animals')}</NavLink>
          <NavLink to="/reference"><span className="step">⚙</span>{t('Reference data')}</NavLink>
        </nav>
        <div className="sidebar-foot">
          {t('Language')}:{' '}
          <select value={lang} onChange={(e) => setLang(e.target.value)} style={{ width: 'auto', padding: '2px 6px' }}>
            <option value="en">English</option>
            <option value="da">Dansk</option>
          </select>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/print/:report" element={<PrintView />} />
      <Route path="*" element={
        <Layout>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/setup" element={<Setup />} />
            <Route path="/exhibitors" element={<Exhibitors />} />
            <Route path="/exhibitors/:id" element={<ExhibitorDetail />} />
            <Route path="/animals" element={<Animals />} />
            <Route path="/catalog" element={<Catalog />} />
            <Route path="/judges" element={<Judges />} />
            <Route path="/results" element={<Results />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/reference" element={<RefData />} />
          </Routes>
        </Layout>
      } />
    </Routes>
  );
}

// The static build (GitHub Pages) has no server to send every path to index.html, so it uses #/ URLs.
const Router = STATIC ? HashRouter : BrowserRouter;

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <I18nProvider>
      <ToastProvider>
        <Router>
          <App />
        </Router>
      </ToastProvider>
    </I18nProvider>
  </React.StrictMode>,
);
