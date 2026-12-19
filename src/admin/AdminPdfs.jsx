import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, formatAr } from '../api.js';

function flattenFolders(tree) {
  const out = [];
  for (const cls of tree.classes || []) {
    const streamById = Object.fromEntries((cls.streams || []).map((s) => [s.id, s]));
    for (const subject of cls.subjects || []) {
      const stream = subject.streamId ? streamById[subject.streamId] : null;
      for (const folder of subject.folders || []) {
        out.push({
          folderId: folder.id,
          label: `${cls.name}${stream ? ' ' + stream.name : ''} → ${subject.name} → ${folder.name}`,
        });
      }
    }
  }
  return out;
}

const EMPTY_FORM = {
  folderId: '',
  title: '',
  description: '',
  price: '',
  freeDownload: false,
  downloadEnabled: true,
};

function EditModal({ pdf, folders, onClose, onSaved }) {
  const [title, setTitle] = useState(pdf.title);
  const [description, setDescription] = useState(pdf.description || '');
  const [folderId, setFolderId] = useState(pdf.folderId || '');
  const [price, setPrice] = useState(String(pdf.price ?? 0));
  const [freeDownload, setFreeDownload] = useState(!!pdf.freeDownload);
  const [downloadEnabled, setDownloadEnabled] = useState(pdf.downloadEnabled !== false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/pdfs/${pdf.id}`, {
        method: 'PATCH',
        body: {
          title,
          description,
          folderId,
          price: freeDownload ? 0 : Number(price) || 0,
          freeDownload,
          downloadEnabled,
        },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Modifier le document">
      <div className="modal">
        <button className="modal-close" onClick={onClose} aria-label="Fermer">
          ✕
        </button>
        <h2>Modifier le document</h2>
        <form className="form" onSubmit={save}>
          <label>
            Titre
            <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} />
          </label>
          <label>
            Description
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              maxLength={600}
            />
          </label>
          <label>
            Dossier de destination
            <select value={folderId} onChange={(e) => setFolderId(e.target.value)} required>
              {folders.map((f) => (
                <option key={f.folderId} value={f.folderId}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <div className="form-row">
            <label>
              Prix en Ariary
              <input
                type="number"
                min="0"
                step="100"
                value={price}
                disabled={freeDownload}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={freeDownload}
              onChange={(e) => setFreeDownload(e.target.checked)}
            />
            Téléchargement gratuit (prix 0 Ar)
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={downloadEnabled}
              onChange={(e) => setDownloadEnabled(e.target.checked)}
            />
            Autoriser le téléchargement de ce document
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="modal-actions">
            <button className="btn ghost" type="button" onClick={onClose}>
              Annuler
            </button>
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AdminPdfs() {
  const [pdfs, setPdfs] = useState(null);
  const [tree, setTree] = useState(null);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [file, setFile] = useState(null);
  const [cover, setCover] = useState(null);
  const [inputKey, setInputKey] = useState(0);
  const [edit, setEdit] = useState(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      const [p, t] = await Promise.all([api('/api/admin/pdfs'), api('/api/admin/tree')]);
      setPdfs(p.pdfs);
      setTree(t);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const folders = useMemo(() => (tree ? flattenFolders(tree) : []), [tree]);

  const setField = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    if (!form.folderId) return setError('Choisissez un dossier de destination.');
    if (!file) return setError('Choisissez un fichier PDF à téléverser.');
    if (!form.title.trim()) return setError('Le titre est obligatoire.');
    if (!form.freeDownload && !(Number(form.price) > 0)) {
      return setError('Indiquez un prix en Ariary ou marquez le document comme gratuit.');
    }
    const fd = new FormData();
    fd.append('folderId', form.folderId);
    fd.append('title', form.title.trim());
    fd.append('description', form.description.trim());
    fd.append('price', String(form.price || 0));
    fd.append('freeDownload', String(form.freeDownload));
    fd.append('downloadEnabled', String(form.downloadEnabled));
    fd.append('file', file);
    if (cover) fd.append('cover', cover);
    setBusy(true);
    try {
      await api('/api/admin/pdfs', { method: 'POST', body: fd });
      setForm(EMPTY_FORM);
      setFile(null);
      setCover(null);
      setInputKey((k) => k + 1);
      await load();
      setMsg('Document PDF ajouté au catalogue.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const replaceFile = async (pdf, f, input) => {
    if (!f) return;
    setError(null);
    setMsg(null);
    const fd = new FormData();
    fd.append('file', f);
    try {
      await api(`/api/admin/pdfs/${pdf.id}/file`, { method: 'PUT', body: fd });
      await load();
      setMsg(`Fichier PDF remplacé pour « ${pdf.title} ».`);
    } catch (err) {
      setError(err.message);
    } finally {
      if (input) input.value = '';
    }
  };

  const replaceCover = async (pdf, f, input) => {
    if (!f) return;
    setError(null);
    setMsg(null);
    const fd = new FormData();
    fd.append('cover', f);
    try {
      await api(`/api/admin/pdfs/${pdf.id}/cover`, { method: 'PUT', body: fd });
      await load();
      setMsg(`Couverture mise à jour pour « ${pdf.title} ».`);
    } catch (err) {
      setError(err.message);
    } finally {
      if (input) input.value = '';
    }
  };

  const remove = async (pdf) => {
    if (!window.confirm(`Supprimer définitivement « ${pdf.title} » et ses demandes associées ?`)) return;
    setError(null);
    setMsg(null);
    try {
      await api(`/api/admin/pdfs/${pdf.id}`, { method: 'DELETE' });
      await load();
      setMsg('Document supprimé.');
    } catch (err) {
      setError(err.message);
    }
  };

  if (error && !pdfs) return <p className="form-error">{error}</p>;
  if (!pdfs || !tree) {
    return (
      <div className="state-box">
        <span className="spinner" />
        <p>Chargement des documents…</p>
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const visible = q
    ? pdfs.filter((p) =>
        [p.title, p.className, p.subjectName, p.folderName]
          .filter(Boolean)
          .some((v) => v.toLowerCase().includes(q))
      )
    : pdfs;

  return (
    <div className="admin-page">
      <h1 className="page-title">Documents PDF</h1>
      <p className="muted">
        Ajoutez des fichiers PDF depuis votre téléphone ou votre ordinateur, définissez leur prix,
        leur couverture et leurs conditions de téléchargement. La lecture reste gratuite pour tous.
      </p>

      {error && <p className="form-error">{error}</p>}
      {msg && <p className="form-ok">{msg}</p>}

      <section className="card add-pdf-card">
        <h2>Ajouter un document PDF</h2>
        <form className="form pdf-form" onSubmit={submit}>
          <label className="span-2">
            Dossier de destination
            <select
              value={form.folderId}
              onChange={(e) => setField('folderId', e.target.value)}
              required
            >
              <option value="">— Choisir une classe, matière et un dossier —</option>
              {folders.map((f) => (
                <option key={f.folderId} value={f.folderId}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Titre du document
            <input
              value={form.title}
              onChange={(e) => setField('title', e.target.value)}
              placeholder="Ex. : Leçon 3 – Les fractions"
              required
              maxLength={160}
            />
          </label>
          <label>
            Prix en Ariary
            <input
              type="number"
              min="0"
              step="100"
              value={form.price}
              disabled={form.freeDownload}
              onChange={(e) => setField('price', e.target.value)}
              placeholder="Ex. : 2000"
            />
          </label>
          <label className="span-2">
            Description
            <textarea
              value={form.description}
              onChange={(e) => setField('description', e.target.value)}
              rows={2}
              maxLength={600}
              placeholder="Courte description affichée aux élèves…"
            />
          </label>
          <label>
            Fichier PDF
            <input
              key={`file-${inputKey}`}
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              required
            />
          </label>
          <label>
            Couverture / image de présentation (facultative)
            <input
              key={`cover-${inputKey}`}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => setCover(e.target.files?.[0] || null)}
            />
          </label>
          <div className="checks span-2">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.freeDownload}
                onChange={(e) => setField('freeDownload', e.target.checked)}
              />
              Téléchargement gratuit (sans paiement ni approbation)
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.downloadEnabled}
                onChange={(e) => setField('downloadEnabled', e.target.checked)}
              />
              Autoriser le téléchargement de ce document
            </label>
          </div>
          <div className="span-2">
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? 'Téléversement…' : 'Ajouter le document'}
            </button>
          </div>
        </form>
      </section>

      <section className="card">
        <div className="card-head-row">
          <h2>Documents en ligne ({pdfs.length})</h2>
          <input
            className="search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un titre, une classe…"
            aria-label="Rechercher un document"
          />
        </div>
        {visible.length === 0 ? (
          <p className="muted">Aucun document trouvé.</p>
        ) : (
          <div className="admin-pdf-list">
            {visible.map((p) => (
              <article className="admin-pdf-row" key={p.id}>
                <div className="admin-pdf-cover">
                  {p.hasCover ? (
                    <img src={`/api/pdfs/${p.id}/cover`} alt="" loading="lazy" />
                  ) : (
                    <div className="pdf-cover-placeholder">
                      <span>PDF</span>
                    </div>
                  )}
                </div>
                <div className="admin-pdf-info">
                  <h3>{p.title}</h3>
                  <p className="muted small">
                    {[p.className, p.streamName, p.subjectName, p.folderName]
                      .filter(Boolean)
                      .join(' / ')}
                  </p>
                  {p.description && <p className="muted small">{p.description}</p>}
                  <div className="admin-pdf-badges">
                    {p.freeDownload ? (
                      <span className="badge green">Gratuit</span>
                    ) : (
                      <span className="badge gold">{formatAr(p.price)}</span>
                    )}
                    <span className={`badge ${p.downloadEnabled !== false ? 'blue' : 'grey'}`}>
                      {p.downloadEnabled !== false
                        ? 'Téléchargement activé'
                        : 'Téléchargement désactivé'}
                    </span>
                    <span className="badge grey">⬇ {p.downloadCount ?? 0} téléchargement(s)</span>
                  </div>
                </div>
                <div className="admin-pdf-actions">
                  <button className="btn ghost small" onClick={() => setEdit(p)}>
                    Modifier
                  </button>
                  <label className="btn ghost small">
                    Remplacer PDF
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      hidden
                      onChange={(e) => replaceFile(p, e.target.files?.[0], e.target)}
                    />
                  </label>
                  <label className="btn ghost small">
                    Couverture
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      hidden
                      onChange={(e) => replaceCover(p, e.target.files?.[0], e.target)}
                    />
                  </label>
                  <button className="btn danger small" onClick={() => remove(p)}>
                    Supprimer
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {edit && (
        <EditModal
          pdf={edit}
          folders={folders}
          onClose={() => setEdit(null)}
          onSaved={async () => {
            setEdit(null);
            await load();
            setMsg('Document mis à jour.');
          }}
        />
      )}
    </div>
  );
}
