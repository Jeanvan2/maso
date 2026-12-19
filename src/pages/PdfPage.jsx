import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, getDeviceId, formatAr, formatDate } from '../api.js';
import PdfReader from '../components/PdfReader.jsx';

async function fetchDownload(url, filename) {
  const res = await fetch(url, {
    headers: { 'X-Device-Id': getDeviceId() },
    credentials: 'same-origin',
  });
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
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}

function PaymentModal({ pdf, payment, request, onClose, onSubmitted }) {
  const [payerName, setPayerName] = useState(request?.payerName || '');
  const [payerPhone, setPayerPhone] = useState(request?.payerPhone || '');
  const [txnRef, setTxnRef] = useState(request?.txnRef || '');
  const [receipt, setReceipt] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('pdfId', pdf.id);
      form.append('deviceId', getDeviceId());
      form.append('payerName', payerName);
      form.append('payerPhone', payerPhone);
      form.append('txnRef', txnRef);
      if (receipt) form.append('receipt', receipt);
      const data = await api('/api/requests', { method: 'POST', body: form });
      onSubmitted(data.request);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Paiement Mobile Money">
      <div className="modal">
        <button className="modal-close" onClick={onClose} aria-label="Fermer">
          ✕
        </button>
        <h2>Paiement Mobile Money</h2>
        <p className="muted">
          Pour télécharger <strong>{pdf.title}</strong>, effectuez le paiement Mobile Money du montant
          ci-dessous, puis envoyez votre demande. La lecture reste gratuite.
        </p>

        <div className="pay-price">
          <span>Prix exact du document</span>
          <strong>{formatAr(pdf.price)}</strong>
        </div>

        <div className="pay-info">
          <p>
            <span>Nom du bénéficiaire</span>
            <strong>{payment.beneficiary}</strong>
          </p>
          <p>
            <span>Numéros Mobile Money</span>
            <strong>{payment.numbers.join(' / ')}</strong>
          </p>
        </div>

        <form className="form" onSubmit={submit}>
          <label>
            Votre nom ou identifiant
            <input
              value={payerName}
              onChange={(e) => setPayerName(e.target.value)}
              placeholder="Ex. : Rakoto Jean"
              required
              minLength={2}
            />
          </label>
          <label>
            Numéro Mobile Money utilisé pour payer
            <input
              value={payerPhone}
              onChange={(e) => setPayerPhone(e.target.value)}
              placeholder="Ex. : 0341234567"
              inputMode="tel"
              required
            />
          </label>
          <label>
            Référence de transaction
            <input
              value={txnRef}
              onChange={(e) => setTxnRef(e.target.value)}
              placeholder="Ex. : MP24061234567"
              required
              minLength={3}
            />
          </label>
          <label>
            Capture d’écran du reçu (facultative mais recommandée)
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setReceipt(e.target.files?.[0] || null)}
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <button className="btn gold full" type="submit" disabled={sending}>
            {sending ? 'Envoi en cours…' : 'Envoyer la demande de validation'}
          </button>
          <p className="muted small">
            Le téléchargement n’est pas immédiat : il devient disponible après approbation par
            l’administrateur.
          </p>
        </form>
      </div>
    </div>
  );
}

export default function PdfPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [request, setRequest] = useState(null);
  const [error, setError] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const pollTimer = useRef(null);

  const loadRequest = useCallback(async () => {
    try {
      const res = await api(`/api/requests?deviceId=${encodeURIComponent(getDeviceId())}`);
      const mine = res.requests.find((r) => r.pdfId === id);
      setRequest(mine || null);
      return mine || null;
    } catch {
      return null;
    }
  }, [id]);

  useEffect(() => {
    setData(null);
    setError(null);
    setRequest(null);
    api(`/api/pdfs/${id}`)
      .then(async (res) => {
        setData(res);
        const mine = await loadRequest();
        if (params.get('dl') === '1') {
          if (res.pdf.canDownloadFree) {
            setActionError(null);
          } else if (!mine || mine.status !== 'approved') {
            setModalOpen(true);
          }
        }
      })
      .catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    if (!request || request.status !== 'pending') return undefined;
    pollTimer.current = setInterval(() => {
      loadRequest();
    }, 12000);
    return () => clearInterval(pollTimer.current);
  }, [request, loadRequest]);

  const download = async (target = data?.pdf, currentRequest = request) => {
    if (!target) return;
    setActionError(null);
    setDownloading(true);
    try {
      const url = target.canDownloadFree
        ? `/api/pdfs/${target.id}/download`
        : `/api/pdfs/${target.id}/download?token=${encodeURIComponent(currentRequest?.downloadToken || '')}`;
      await fetchDownload(url, `${target.title.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.pdf`);
      setParams((p) => {
        const next = new URLSearchParams(p);
        next.delete('dl');
        return next;
      });
    } catch (e) {
      setActionError(e.message);
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadClick = async () => {
    if (!data) return;
    if (data.pdf.canDownloadFree) {
      await download();
      return;
    }
    const mine = await loadRequest();
    if (mine?.status === 'approved') {
      await download(data.pdf, mine);
    } else {
      setModalOpen(true);
    }
  };

  if (error) {
    return (
      <div className="container page">
        <div className="state-box error">
          <p>{error}</p>
          <Link className="btn primary" to="/">
            Retour à l’accueil
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="container page">
        <div className="state-box">
          <span className="spinner" />
          <p>Chargement du document…</p>
        </div>
      </div>
    );
  }

  const { pdf, payment } = data;
  const status = request?.status;

  return (
    <div className="container page pdf-page">
      <nav className="breadcrumb">
        <Link to="/">Accueil</Link>
        <span>/</span>
        {pdf.class && (
          <>
            <Link to={`/categorie/${pdf.class.category}`}>
              {pdf.class.category === 'college' ? 'COLLÈGE' : 'LYCÉE'}
            </Link>
            <span>/</span>
            <Link to={`/classe/${pdf.class.id}`}>{pdf.class.name}</Link>
            <span>/</span>
          </>
        )}
        {pdf.subject && (
          <>
            <Link to={`/matiere/${pdf.subject.id}`}>{pdf.subject.name}</Link>
            <span>/</span>
          </>
        )}
        <strong>{pdf.folder ? pdf.folder.name : 'Document'}</strong>
      </nav>

      <div className="pdf-layout">
        <div className="pdf-main">
          <div className="card pdf-head">
            <div className="pdf-head-info">
              <h1>{pdf.title}</h1>
              {pdf.description && <p className="muted">{pdf.description}</p>}
              <div className="meta-row">
                <span className="tag">{pdf.class?.name || 'Classe'}</span>
                <span className="tag">{pdf.subject?.name || 'Matière'}</span>
                <span className="tag">{pdf.folder?.name || 'Dossier'}</span>
              </div>
            </div>
            {pdf.coverUrl && (
              <img className="pdf-head-cover" src={pdf.coverUrl} alt={`Couverture : ${pdf.title}`} />
            )}
          </div>

          <PdfReader url={pdf.readUrl} title={pdf.title} />
        </div>

        <aside className="pdf-side">
          <div className="card side-card">
            <h2>Document</h2>
            <dl className="info-list">
              <div>
                <dt>Classe</dt>
                <dd>{pdf.class ? `${pdf.class.name}${pdf.stream ? ` ${pdf.stream.name}` : ''}` : '—'}</dd>
              </div>
              <div>
                <dt>Matière</dt>
                <dd>{pdf.subject ? pdf.subject.name : '—'}</dd>
              </div>
              <div>
                <dt>Dossier</dt>
                <dd>{pdf.folder ? pdf.folder.name : '—'}</dd>
              </div>
              <div>
                <dt>Prix</dt>
                <dd>{pdf.freeDownload ? 'Gratuit' : formatAr(pdf.price)}</dd>
              </div>
            </dl>

            <div className="side-actions">
              <span className="btn primary full as-label">Lire gratuitement</span>
              {pdf.downloadEnabled ? (
                <button className="btn gold full" onClick={handleDownloadClick} disabled={downloading}>
                  {downloading
                    ? 'Préparation…'
                    : pdf.canDownloadFree
                      ? 'Télécharger gratuitement'
                      : status === 'approved'
                        ? 'Télécharger maintenant'
                        : 'Télécharger'}
                </button>
              ) : (
                <span className="badge grey full">Téléchargement désactivé</span>
              )}
            </div>

            {actionError && <p className="form-error">{actionError}</p>}

            {!pdf.freeDownload && !pdf.downloadEnabled && (
              <p className="muted small">Le téléchargement de ce document a été désactivé par l’administrateur.</p>
            )}

            {!pdf.freeDownload && pdf.downloadEnabled && status === 'pending' && (
              <div className="status pending">
                <strong>PAIEMENT EN ATTENTE DE VALIDATION</strong>
                <p className="small">
                  Demande envoyée le {formatDate(request.createdAt)}. Référence : {request.txnRef}.
                </p>
                <button className="btn ghost small" onClick={loadRequest}>
                  Actualiser le statut
                </button>
              </div>
            )}

            {!pdf.freeDownload && status === 'approved' && pdf.downloadEnabled && (
              <div className="status approved">
                <strong>PAIEMENT APPROUVÉ</strong>
                <p className="small">
                  Téléchargement autorisé le {formatDate(request.decidedAt)}. Cette autorisation est
                  liée à cet appareil et à ce document uniquement.
                </p>
              </div>
            )}

            {status === 'rejected' && (
              <div className="status rejected">
                <strong>PAIEMENT REFUSÉ</strong>
                <p className="small">
                  {request.adminNote || 'Votre paiement n’a pas été validé par l’administrateur.'}
                </p>
                <button className="btn gold small" onClick={() => setModalOpen(true)}>
                  Envoyer une nouvelle demande
                </button>
              </div>
            )}

            {!pdf.freeDownload && pdf.downloadEnabled && !status && (
              <p className="muted small">
                Le téléchargement nécessite un paiement Mobile Money validé par l’administrateur.
              </p>
            )}
            <Link to="/mes-demandes" className="link">
              Voir mes demandes
            </Link>
          </div>
        </aside>
      </div>

      {modalOpen && (
        <PaymentModal
          pdf={pdf}
          payment={payment}
          request={request}
          onClose={() => setModalOpen(false)}
          onSubmitted={(r) => {
            setRequest(r);
            setModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
