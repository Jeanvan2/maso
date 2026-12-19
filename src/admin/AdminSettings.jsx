import React, { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function AdminSettings() {
  const [session, setSession] = useState(null);
  const [config, setConfig] = useState(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/api/admin/session')
      .then(setSession)
      .catch(() => {});
    api('/api/config')
      .then(setConfig)
      .catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    if (next.length < 8) return setError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
    if (next !== confirm) return setError('Les deux nouveaux mots de passe ne correspondent pas.');
    setBusy(true);
    try {
      await api('/api/admin/password', { method: 'POST', body: { current, next } });
      setCurrent('');
      setNext('');
      setConfirm('');
      setMsg('Mot de passe administrateur modifié.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-page">
      <h1 className="page-title">Paramètres</h1>

      <div className="admin-split">
        <section className="card">
          <h2>Sécurité du compte administrateur</h2>
          <p className="muted small">
            Identifiant actuel : <strong>{session?.username || '…'}</strong>
          </p>
          <form className="form" onSubmit={submit}>
            <label>
              Mot de passe actuel
              <input
                type="password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
            <label>
              Nouveau mot de passe (8 caractères minimum)
              <input
                type="password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>
            <label>
              Confirmer le nouveau mot de passe
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>
            {error && <p className="form-error">{error}</p>}
            {msg && <p className="form-ok">{msg}</p>}
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? 'Modification…' : 'Modifier le mot de passe'}
            </button>
          </form>
        </section>

        <section className="card">
          <h2>Paiement Mobile Money</h2>
          <p className="muted small">
            Ces informations sont affichées aux utilisateurs au moment de demander le téléchargement
            d’un document payant.
          </p>
          {config ? (
            <div className="info-list">
              <p>
                <span>Nom du bénéficiaire</span>
                <strong>{config.payment.beneficiary}</strong>
              </p>
              <p>
                <span>Numéros Mobile Money</span>
                <strong>{config.payment.numbers.join(' / ')}</strong>
              </p>
            </div>
          ) : (
            <p className="muted">Chargement…</p>
          )}
          <p className="muted small">
            Les demandes de téléchargement sont validées depuis la rubrique « Demandes de
            téléchargement » après vérification du paiement reçu.
          </p>
        </section>
      </div>
    </div>
  );
}
