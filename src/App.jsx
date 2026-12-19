import React, { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Home, CategoryPage, ClassPage, SubjectPage } from './pages/Browse.jsx';
import PdfPage from './pages/PdfPage.jsx';
import MyRequests from './pages/MyRequests.jsx';
import AdminApp from './admin/AdminApp.jsx';
import { ADMIN_PATH } from './adminPath.js';

export function Logo({ size = 40 }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className="logo-svg">
      <defs>
        <linearGradient id="lgGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffd54a" />
          <stop offset="100%" stopColor="#e8a800" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="14" r="7" fill="url(#lgGold)" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <rect
          key={deg}
          x="31"
          y="1"
          width="2"
          height="6"
          rx="1"
          fill="url(#lgGold)"
          transform={`rotate(${deg} 32 14)`}
        />
      ))}
      <path
        d="M10 30c6-3 12-3 18 1v22c-6-4-12-4-18-1V30zm44 0c-6-3-12-3-18 1v22c6-4 12-4 18-1V30z"
        fill="#ffffff"
      />
      <path d="M32 31v22" stroke="#0b2a5b" strokeWidth="2" />
    </svg>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function Layout({ children }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const taps = useRef({ count: 0, last: 0 });
  useEffect(() => setOpen(false), [pathname]);

  // Entrée discrète de l'administrateur : 5 clics rapides sur le logo.
  const onBrandClick = (e) => {
    const now = Date.now();
    if (now - taps.current.last > 1500) taps.current.count = 0;
    taps.current.last = now;
    taps.current.count += 1;
    if (taps.current.count >= 5) {
      taps.current.count = 0;
      e.preventDefault();
      navigate(ADMIN_PATH);
    }
  };

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand" onClick={onBrandClick}>
            <Logo size={38} />
            <span className="brand-text">
              <strong>MASOANDRO PDF</strong>
              <small>Amiko, Aminao, ary Amintsika ny Fahazavana.</small>
            </span>
          </Link>
          <button
            className="nav-toggle"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            ☰
          </button>
          <nav className={`site-nav ${open ? 'open' : ''}`}>
            <Link to="/" className={pathname === '/' ? 'active' : ''}>
              Accueil
            </Link>
            <Link to="/mes-demandes" className={pathname.startsWith('/mes-demandes') ? 'active' : ''}>
              Mes demandes
            </Link>
          </nav>
        </div>
      </header>
      <main className="site-main">{children}</main>
      <footer className="site-footer">
        <div className="container footer-inner">
          <div>
            <strong>MASOANDRO PDF</strong>
            <p>« Amiko, Aminao, ary Amintsika ny Fahazavana. »</p>
          </div>
          <div className="footer-note">
            <p>Lecture gratuite pour tous les élèves de Madagascar.</p>
            <p>© {new Date().getFullYear()} MASOANDRO PDF</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/admin/*" element={<Navigate to="/" replace />} />
        <Route path={`${ADMIN_PATH}/*`} element={<AdminApp />} />
        <Route
          path="*"
          element={
            <Layout>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/categorie/:key" element={<CategoryPage />} />
                <Route path="/classe/:id" element={<ClassPage />} />
                <Route path="/matiere/:id" element={<SubjectPage />} />
                <Route path="/pdf/:id" element={<PdfPage />} />
                <Route path="/mes-demandes" element={<MyRequests />} />
                <Route
                  path="*"
                  element={
                    <div className="container page">
                      <h1>Page introuvable</h1>
                      <p>La page demandée n’existe pas.</p>
                      <Link className="btn primary" to="/">
                        Retour à l’accueil
                      </Link>
                    </div>
                  }
                />
              </Routes>
            </Layout>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
