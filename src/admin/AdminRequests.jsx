import React, { useCallback, useEffect, useState } from 'react';
import { api, formatAr, formatDate } from '../api.js';

const STATUS_LABEL = {
  pending: 'PAIEMENT EN ATTENTE DE VALIDATION',
  approved: 'PAIEMENT APPROUVÉ',
  rejected: 'PAIEMENT REFUSÉ',
};

const FILTERS = [
  { key: 'pending', label: 'En attente' },
  { key: 'approved', label: 'Approuvées' },
  { key: 'rejected', label: 'Refusées' },
  { key: 'all', label: 'Toutes' },
];

export default function AdminRequests() {
  const [requests, setRequests] = useState(null);
  const [filter, setFilter] = useState('pending');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [notes, setNotes] = useState({});
  const [receiptOpen, setReceiptOpen] = useState(null);

  const load = useCallback(async () => {
    try {
      const data = await api('/api/admin/requests');
      setRequests(data.requests);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [load]);

  const decide = async (r, action) => {
    const label = action === 'approve' ? 'APPROUVER' : 'REFUSER';
    if (!window.confirm(`${label} la demande de « ${r.payerName} » pour « ${r.pdfTitle} » ?`)) return;
    setBusy(r.id + action);
    setError(null);
    try {
      await api(`/api/admin/requests/${r.id}/${action}`, {
        method: 'POST',
        body: { note: (notes[r.id] || '').trim() },
      });
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  if (error && !requests) return <p className="form-error">{error}</p>;
  if (!requests) {
    return (
      <div className="state-box">
        <span className="spinner" />
        <p>Chargement des demandes…</p>
      </div>
    );
  }

  const visible = requests.filter((r) => filter === 'all' || r.status === filter);
  const countFor = (key) => (key === 'all' ? requests.length : requests.filter((r) => r.status === key).length);

  return (
    <div className="admin-page">
      <h1 className="page-title">Demandes de téléchargement</h1>
      <p className="muted">
        Vérifiez le paiement Mobile Money reçu, puis approuvez ou refusez chaque demande. Seul
        l’administrateur peut valider un téléchargement payant.
      </p>

      <div className="filter-tabs">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            className={`filter-tab ${filter === f.key ? 'active' : ''}`}
            onClick={() => setFilter(f.key)}
          >
            {f.label} <span className="filter-count">{countFor(f.key)}</span>
          </button>
        ))}
      </div>

      {error && <p className="form-error">{error}</p>}

      {visible.length === 0 ? (
        <div className="card empty-card">
          <p className="muted">Aucune demande dans cette catégorie.</p>
        </div>
      ) : (
        <div className="request-list">
          {visible.map((r) => (
            <article key={r.id} className={`card admin-request status-border-${r.status}`}>
              <div className="admin-request-head">
                <div>
                  <h2>{r.pdfTitle}</h2>
                  <p className="muted small">
                    {[r.className, r.subjectName, r.folderName].filter(Boolean).join(' / ')}
                  </p>
                </div>
                <div className="admin-request-price">
                  <span className="muted small">Prix</span>
                  <strong>{formatAr(r.price)}</strong>
                  <span className={`badge ${r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'gold'}`}>
                    {STATUS_LABEL[r.status]}
                  </span>
                </div>
              </div>

              <div className="request-details">
                <p>
                  <span>Demandeur</span>
                  <strong>{r.payerName}</strong>
                </p>
                <p>
                  <span>Numéro Mobile Money utilisé</span>
                  <strong>{r.payerPhone}</strong>
                </p>
                <p>
                  <span>Référence de transaction</span>
                  <strong>{r.txnRef}</strong>
                </p>
                <p>
                  <span>Date de la demande</span>
                  <strong>{formatDate(r.createdAt)}</strong>
                </p>
                <p>
                  <span>Identifiant appareil</span>
                  <strong className="mono">{r.deviceId}</strong>
                </p>
                {r.decidedAt && (
                  <p>
                    <span>Traitée le</span>
                    <strong>{formatDate(r.decidedAt)}</strong>
                  </p>
                )}
                {r.downloadCount > 0 && (
                  <p>
                    <span>Téléchargements</span>
                    <strong>{r.downloadCount}</strong>
                  </p>
                )}
              </div>

              <div className="receipt-zone">
                <span className="detail-label">Capture du reçu de paiement</span>
                {r.hasReceipt ? (
                  <>
                    <div className="receipt-actions">
                      <button
                        className="btn ghost small"
                        onClick={() => setReceiptOpen(r.id === receiptOpen ? null : r.id)}
                      >
                        {receiptOpen === r.id ? 'Masquer le reçu' : 'Voir la capture'}
                      </button>
                      <a
                        className="btn ghost small"
                        href={`/api/admin/requests/${r.id}/receipt`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Ouvrir dans un onglet ↗
                      </a>
                    </div>
                    {receiptOpen === r.id && (
                      <div className="receipt-preview">
                        {r.receiptMime === 'application/pdf' ? (
                          <iframe
                            title={`Reçu ${r.payerName}`}
                            src={`/api/admin/requests/${r.id}/receipt`}
                          />
                        ) : (
                          <img
                            src={`/api/admin/requests/${r.id}/receipt`}
                            alt={`Reçu de paiement de ${r.payerName}`}
                          />
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="muted small">Aucune capture n’a été jointe par le demandeur.</p>
                )}
              </div>

              {r.adminNote && <p className="muted small">Note : {r.adminNote}</p>}

              {r.status === 'pending' && (
                <div className="decision-zone">
                  <input
                    value={notes[r.id] || ''}
                    onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                    placeholder="Note facultative (motif du refus, référence reçue…)"
                    aria-label="Note administrateur"
                  />
                  <div className="decision-buttons">
                    <button
                      className="btn green"
                      disabled={!!busy}
                      onClick={() => decide(r, 'approve')}
                    >
                      {busy === r.id + 'approve' ? 'Validation…' : 'APPROUVER'}
                    </button>
                    <button
                      className="btn danger"
                      disabled={!!busy}
                      onClick={() => decide(r, 'reject')}
                    >
                      {busy === r.id + 'reject' ? 'Refus…' : 'REFUSER'}
                    </button>
                  </div>
                </div>
              )}
              {r.status === 'approved' && (
                <p className="muted small">
                  Autorisation individuelle générée — disponible uniquement sur l’appareil du
                  demandeur, pour ce document uniquement.
                </p>
              )}
              {r.status === 'rejected' && (
                <p className="muted small">Téléchargement bloqué pour cette demande.</p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
