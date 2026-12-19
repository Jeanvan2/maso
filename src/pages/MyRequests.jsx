import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getDeviceId, formatAr, formatDate } from '../api.js';

const LABELS = {
  pending: 'PAIEMENT EN ATTENTE DE VALIDATION',
  approved: 'PAIEMENT APPROUVÉ',
  rejected: 'PAIEMENT REFUSÉ',
};

export default function MyRequests() {
  const [requests, setRequests] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await api(`/api/requests?deviceId=${encodeURIComponent(getDeviceId())}`);
      setRequests(res.requests);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [load]);

  const download = async (request) => {
    setBusy(request.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/pdfs/${request.pdfId}/download?token=${encodeURIComponent(request.downloadToken)}`,
        { headers: { 'X-Device-Id': getDeviceId() }, credentials: 'same-origin' }
      );
      if (!res.ok) {
        let message = 'Téléchargement impossible.';
        try {
          const data = await res.json();
          message = data.error || message;
        } catch {
          /* ignore */
        }
        throw new Error(message);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${request.pdfTitle.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="container page">
      <h1 className="page-title">Mes demandes de téléchargement</h1>
      <p className="muted">
        Retrouvez ici l’état de vos demandes. Le téléchargement devient possible uniquement après
        approbation de l’administrateur.
      </p>
      {error && <p className="form-error">{error}</p>}
      {!requests && !error && (
        <div className="state-box">
          <span className="spinner" />
          <p>Chargement…</p>
        </div>
      )}
      {requests && requests.length === 0 && (
        <div className="card empty-card">
          <p>Aucune demande pour le moment.</p>
          <Link className="btn primary" to="/">
            Parcourir les documents
          </Link>
        </div>
      )}
      <div className="request-list">
        {requests?.map((r) => (
          <div key={r.id} className="card request-card">
            <div className="request-head">
              <h2>{r.pdfTitle}</h2>
              <span className={`badge ${r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'gold'}`}>
                {LABELS[r.status]}
              </span>
            </div>
            <div className="request-meta">
              <span>Prix : {formatAr(r.price)}</span>
              <span>Référence : {r.txnRef}</span>
              <span>Envoyée le : {formatDate(r.createdAt)}</span>
              {r.decidedAt && <span>Traitée le : {formatDate(r.decidedAt)}</span>}
            </div>
            {r.adminNote && <p className="muted small">Note de l’administrateur : {r.adminNote}</p>}
            <div className="request-actions">
              <Link className="btn ghost small" to={`/pdf/${r.pdfId}`}>
                Lire le document
              </Link>
              {r.status === 'approved' && (
                <button className="btn gold small" disabled={busy === r.id} onClick={() => download(r)}>
                  {busy === r.id ? 'Préparation…' : 'Télécharger le PDF'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
