import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminUrl } from '../adminPath.js';
import { api, formatAr, formatDate } from '../api.js';

const STATUS_LABEL = {
  pending: 'En attente',
  approved: 'Approuvée',
  rejected: 'Refusée',
};

export default function AdminOverview() {
  const [stats, setStats] = useState(null);
  const [downloads, setDownloads] = useState([]);
  const [error, setError] = useState(null);

  const load = async () => {
    try {
      const [s, d] = await Promise.all([api('/api/admin/stats'), api('/api/admin/downloads')]);
      setStats(s);
      setDownloads(d.downloads || []);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (error) return <p className="form-error">{error}</p>;
  if (!stats) {
    return (
      <div className="state-box">
        <span className="spinner" />
        <p>Chargement des statistiques…</p>
      </div>
    );
  }

  const cards = [
    { label: 'PDF au total', value: stats.totalPdfs, note: `${stats.freePdfs} gratuits · ${stats.paidPdfs} payants`, tone: 'blue' },
    { label: 'Demandes en attente', value: stats.pendingRequests, note: 'à valider', tone: 'gold', link: adminUrl('demandes') },
    { label: 'Téléchargements approuvés', value: stats.approvedRequests, note: `${stats.downloads} téléchargement(s) effectué(s)`, tone: 'green', link: adminUrl('demandes') },
    { label: 'Paiements refusés', value: stats.rejectedRequests, note: 'demandes rejetées', tone: 'red', link: adminUrl('demandes') },
    { label: 'Chiffre d’affaires déclaré', value: formatAr(stats.revenue), note: 'somme des demandes approuvées', tone: 'navy' },
    { label: 'Téléchargement désactivé', value: stats.downloadDisabled, note: 'documents non téléchargeables', tone: 'grey' },
  ];

  return (
    <div className="admin-page">
      <h1 className="page-title">Aperçu du tableau de bord</h1>
      <p className="muted">
        {stats.classes} classes · {stats.subjects} matières · {stats.folders} dossiers
      </p>

      <div className="stat-grid">
        {cards.map((c) => (
          <div key={c.label} className={`stat-card tone-${c.tone}`}>
            <span className="stat-label">{c.label}</span>
            <strong className="stat-value">{c.value}</strong>
            <span className="stat-note">{c.note}</span>
            {c.link && (
              <Link className="stat-link" to={c.link}>
                Voir →
              </Link>
            )}
          </div>
        ))}
      </div>

      <div className="admin-split">
        <section className="card">
          <div className="card-head-row">
            <h2>Dernières demandes de téléchargement</h2>
            <Link className="btn primary small" to={adminUrl('demandes')}>
              Tout gérer
            </Link>
          </div>
          {stats.recentRequests.length === 0 ? (
            <p className="muted">Aucune demande pour le moment.</p>
          ) : (
            <div className="table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>PDF</th>
                    <th>Demandeur</th>
                    <th>Prix</th>
                    <th>Date</th>
                    <th>Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentRequests.map((r) => (
                    <tr key={r.id}>
                      <td>{r.pdfTitle}</td>
                      <td>
                        {r.payerName}
                        <br />
                        <span className="muted small">{r.payerPhone}</span>
                      </td>
                      <td>{formatAr(r.price)}</td>
                      <td>{formatDate(r.createdAt)}</td>
                      <td>
                        <span className={`badge ${r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'gold'}`}>
                          {STATUS_LABEL[r.status]}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <h2>Journal des téléchargements</h2>
          {downloads.length === 0 ? (
            <p className="muted">Aucun téléchargement enregistré.</p>
          ) : (
            <ul className="simple-list">
              {downloads.slice(0, 12).map((d) => (
                <li key={d.id}>
                  <span>
                    <strong>{d.pdfTitle}</strong>
                    <br />
                    <span className="muted small">
                      {d.free ? 'Document gratuit' : 'Autorisation approuvée'}
                    </span>
                  </span>
                  <span className="muted small">{formatDate(d.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
