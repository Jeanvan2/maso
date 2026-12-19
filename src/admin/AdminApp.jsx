import React, { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { api } from '../api.js';
import { Logo } from '../App.jsx';
import { ADMIN_PATH, adminUrl } from '../adminPath.js';
import AdminOverview from './AdminOverview.jsx';
import AdminCatalog from './AdminCatalog.jsx';
import AdminPdfs from './AdminPdfs.jsx';
import AdminRequests from './AdminRequests.jsx';
import AdminSettings from './AdminSettings.jsx';

function AdminSetup({ onLogin, locked }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    if (username.trim().length < 3) {
      setError('L’identifiant doit contenir au moins 3 caractères.');
      return;
    }
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (password !== confirm) {
      setError('Les deux mots de passe ne sont pas identiques.');
      return;
    }
    setBusy(true);
    try {
      const data = await api('/api/admin/setup', {
        method: 'POST',
        body: { username: username.trim(), password, setupKey },
      });
      onLogin({ username: data.username });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (locked) {
    return (
      <div className="admin-login">
        <div className="login-card">
          <div className="login-logo">
            <Logo size={64} />
          </div>
          <h1>Création du compte administrateur verrouillée</h1>
          <p className="muted">
            Seul le propriétaire peut créer le compte administrateur. Définissez d’abord la variable{' '}
            <code>ADMIN_SETUP_KEY</code> dans les réglages de l’application (Variables d’environnement), avec un
            code secret de votre choix, puis rechargez cette page.
          </p>
          <Link to="/" className="link">
            ← Retour à l’application publique
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-login">
      <div className="login-card">
        <div className="login-logo">
          <Logo size={64} />
        </div>
        <h1>Créer le compte administrateur</h1>
        <p className="muted">
          Aucun compte administrateur n’existe encore. Choisissez vous-même votre identifiant et votre mot de passe.
          Saisissez aussi le code de configuration que vous avez défini dans les réglages de l’application.
        </p>
        <form className="form" onSubmit={submit}>
          <label>
            Identifiant administrateur
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              minLength={3}
              required
            />
          </label>
          <label>
            Mot de passe (8 caractères minimum)
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          <label>
            Confirmer le mot de passe
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          <label>
            Code de configuration (ADMIN_SETUP_KEY)
            <input
              type="password"
              value={setupKey}
              onChange={(e) => setSetupKey(e.target.value)}
              autoComplete="off"
              required
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <button className="btn primary full" type="submit" disabled={busy}>
            {busy ? 'Création…' : 'Créer mon compte administrateur'}
          </button>
        </form>
        <Link to="/" className="link">
          ← Retour à l’application publique
        </Link>
      </div>
    </div>
  );
}

function AdminLogin({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await api('/api/admin/login', {
        method: 'POST',
        body: { username, password },
      });
      onLogin({ username: data.username });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-login">
      <div className="login-card">
        <div className="login-logo">
          <Logo size={64} />
        </div>
        <h1>Espace administrateur</h1>
        <p className="muted">MASOANDRO PDF — accès réservé</p>
        <form className="form" onSubmit={submit}>
          <label>
            Identifiant administrateur
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </label>
          <label>
            Mot de passe
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <button className="btn primary full" type="submit" disabled={busy}>
            {busy ? 'Connexion…' : 'Se connecter'}
          </button>
        </form>
        <Link to="/" className="link">
          ← Retour à l’application publique
        </Link>
      </div>
    </div>
  );
}

export default function AdminApp() {
  const [session, setSession] = useState(undefined);
  const [setupRequired, setSetupRequired] = useState(false);
  const [setupLocked, setSetupLocked] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const status = await api('/api/admin/setup-status');
        if (status.setupRequired) {
          setSetupRequired(true);
          setSetupLocked(!!status.setupLocked);
          setSession(null);
          return;
        }
        const d = await api('/api/admin/session');
        setSession(d);
      } catch {
        setSession(null);
      }
    })();
  }, []);

  if (session === undefined) {
    return (
      <div className="state-box">
        <span className="spinner" />
        <p>Vérification de la session…</p>
      </div>
    );
  }

  if (!session && setupRequired) {
    return (
      <AdminSetup
        locked={setupLocked}
        onLogin={(s) => {
          setSetupRequired(false);
          setSession(s);
        }}
      />
    );
  }

  if (!session) {
    return <AdminLogin onLogin={setSession} />;
  }

  const logout = async () => {
    try {
      await api('/api/admin/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    setSession(null);
  };

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="container header-inner">
          <Link to={ADMIN_PATH} className="brand">
            <Logo size={38} />
            <span className="brand-text">
              <strong>MASOANDRO PDF</strong>
              <small>Tableau de bord administrateur</small>
            </span>
          </Link>
          <div className="admin-user">
            <span className="muted small">Connecté : {session.username}</span>
            <Link to="/" className="btn ghost small">
              Voir le site
            </Link>
            <button className="btn ghost small" onClick={logout}>
              Déconnexion
            </button>
          </div>
        </div>
        <nav className="admin-nav">
          <div className="container admin-nav-inner">
            <NavLink to={ADMIN_PATH} end>
              Aperçu
            </NavLink>
            <NavLink to={adminUrl('demandes')}>
              Demandes de téléchargement <span className="nav-pulse">!</span>
            </NavLink>
            <NavLink to={adminUrl('documents')}>Documents PDF</NavLink>
            <NavLink to={adminUrl('catalogue')}>Classes & matières</NavLink>
            <NavLink to={adminUrl('parametres')}>Paramètres</NavLink>
          </div>
        </nav>
      </header>
      <main className="container admin-main">
        <Routes>
          <Route path="/" element={<AdminOverview />} />
          <Route path="/demandes" element={<AdminRequests />} />
          <Route path="/documents" element={<AdminPdfs />} />
          <Route path="/catalogue" element={<AdminCatalog />} />
          <Route path="/parametres" element={<AdminSettings />} />
        </Routes>
      </main>
    </div>
  );
}
