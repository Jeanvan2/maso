import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatAr } from '../api.js';
import { Logo } from '../App.jsx';

function Loader({ label = 'Chargement…' }) {
  return (
    <div className="state-box">
      <span className="spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

function ErrorBox({ message, onRetry }) {
  return (
    <div className="state-box error">
      <p>{message}</p>
      {onRetry && (
        <button className="btn ghost" onClick={onRetry}>
          Réessayer
        </button>
      )}
    </div>
  );
}

export function PdfCard({ pdf }) {
  const badge = pdf.freeDownload ? (
    <span className="badge gold">Téléchargement gratuit</span>
  ) : pdf.downloadEnabled ? (
    <span className="badge blue">{formatAr(pdf.price)}</span>
  ) : (
    <span className="badge grey">Téléchargement désactivé</span>
  );
  return (
    <article className="pdf-card">
      <Link to={`/pdf/${pdf.id}`} className="pdf-cover">
        {pdf.coverUrl ? (
          <img src={pdf.coverUrl} alt={`Couverture : ${pdf.title}`} loading="lazy" />
        ) : (
          <div className="pdf-cover-placeholder">
            <Logo size={42} />
            <span>PDF</span>
          </div>
        )}
      </Link>
      <div className="pdf-card-body">
        <div className="pdf-card-head">
          <h3>{pdf.title}</h3>
          {badge}
        </div>
        {pdf.description && <p className="muted">{pdf.description}</p>}
        <div className="pdf-card-actions">
          <Link to={`/pdf/${pdf.id}`} className="btn primary small">
            Lire gratuitement
          </Link>
          <Link to={`/pdf/${pdf.id}?dl=1`} className="btn gold small">
            Télécharger
          </Link>
        </div>
      </div>
    </article>
  );
}

export function Home() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    api('/api/structure')
      .then(setData)
      .catch((e) => setError(e.message));
  }, [refresh]);

  return (
    <>
      <section className="hero">
        <div className="container hero-inner">
          <div className="hero-logo">
            <Logo size={92} />
          </div>
          <h1>MASOANDRO PDF</h1>
          <p className="slogan">« Amiko, Aminao, ary Amintsika ny Fahazavana. »</p>
          <p className="hero-sub">
            Consultez gratuitement vos leçons, exercices, corrections et sujets d’examen. Téléchargez
            vos documents après validation du paiement Mobile Money.
          </p>
          <div className="hero-stats">
            <span>{data ? `${data.totalPdfs} documents disponibles` : 'Documents disponibles'}</span>
            <span>Lecture 100 % gratuite</span>
            <span>Sans inscription</span>
          </div>
        </div>
      </section>

      <section className="container page">
        <h2 className="section-title">Choisissez votre niveau</h2>
        {error && <ErrorBox message={error} onRetry={() => setRefresh((r) => r + 1)} />}
        {!data && !error && <Loader />}
        {data && (
          <div className="category-grid">
            {data.categories.map((cat) => (
              <Link key={cat.key} to={`/categorie/${cat.key}`} className="category-card">
                <div className="category-icon">{cat.key === 'college' ? '📘' : '🎓'}</div>
                <div>
                  <h3>{cat.name}</h3>
                  <p className="muted">
                    {cat.classes.map((c) => c.name).join(' · ')}
                  </p>
                  <span className="category-count">{cat.classes.length} classes</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

export function CategoryPage() {
  const { key } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/api/structure')
      .then(setData)
      .catch((e) => setError(e.message));
  }, [key]);

  const cat = data?.categories.find((c) => c.key === key);

  return (
    <div className="container page">
      <nav className="breadcrumb">
        <Link to="/">Accueil</Link>
        <span>/</span>
        <strong>{cat ? cat.name : key}</strong>
      </nav>
      {error && <ErrorBox message={error} />}
      {!data && <Loader />}
      {data && !cat && <p>Catégorie introuvable.</p>}
      {cat && (
        <>
          <h1 className="page-title">{cat.name}</h1>
          <p className="muted">Sélectionnez une classe pour accéder aux matières et aux documents.</p>
          <div className="class-grid">
            {cat.classes.map((c) => (
              <Link key={c.id} to={`/classe/${c.id}`} className="class-card">
                <h3>{c.name}</h3>
                {c.streams.length > 0 && (
                  <p className="stream-tags">
                    {c.streams.map((s) => (
                      <span key={s.id} className="tag">
                        {s.name}
                      </span>
                    ))}
                  </p>
                )}
                <span className="muted">{c.pdfCount} document(s)</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function ClassPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api(`/api/classes/${id}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [id]);

  const grouped = {};
  if (data) {
    const withStreams = data.class.streams.length > 0;
    const groups = withStreams
      ? data.class.streams.map((s) => ({ stream: s, subjects: data.subjects.filter((x) => x.streamId === s.id) }))
      : [{ stream: null, subjects: data.subjects }];
    for (const g of groups) grouped[g.stream ? g.stream.id : 'none'] = g;
  }

  return (
    <div className="container page">
      {data && (
        <nav className="breadcrumb">
          <Link to="/">Accueil</Link>
          <span>/</span>
          <Link to={`/categorie/${data.class.category}`}>
            {data.class.category === 'college' ? 'COLLÈGE' : 'LYCÉE'}
          </Link>
          <span>/</span>
          <strong>{data.class.name}</strong>
        </nav>
      )}
      {error && <ErrorBox message={error} />}
      {!data && !error && <Loader />}
      {data && (
        <>
          <h1 className="page-title">{data.class.name}</h1>
          <p className="muted">{data.subjects.length} matière(s) · {data.pdfCount} document(s)</p>
          {data.class.streams.length > 0 ? (
            data.class.streams.map((s) => (
              <section key={s.id} className="stream-section">
                <h2 className="section-subtitle">
                  Sous-catégorie <span className="tag big">{s.name}</span>
                </h2>
                {grouped[s.id].subjects.length === 0 ? (
                  <p className="muted">Aucune matière dans cette sous-catégorie pour le moment.</p>
                ) : (
                  <div className="subject-grid">
                    {grouped[s.id].subjects.map((sub) => (
                      <Link key={sub.id} to={`/matiere/${sub.id}`} className="subject-card">
                        <h3>{sub.name}</h3>
                        <p className="muted small">
                          {sub.folderNames.map((f) => f.name).join(' · ') || 'Aucun dossier'}
                        </p>
                        <span className="muted">{sub.pdfCount} document(s)</span>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            ))
          ) : data.subjects.length === 0 ? (
            <p className="muted">Aucune matière pour le moment.</p>
          ) : (
            <div className="subject-grid">
              {data.subjects.map((sub) => (
                <Link key={sub.id} to={`/matiere/${sub.id}`} className="subject-card">
                  <h3>{sub.name}</h3>
                  <p className="muted small">{sub.folderNames.map((f) => f.name).join(' · ')}</p>
                  <span className="muted">{sub.pdfCount} document(s)</span>
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function SubjectPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api(`/api/subjects/${id}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [id]);

  return (
    <div className="container page">
      {data && (
        <nav className="breadcrumb">
          <Link to="/">Accueil</Link>
          <span>/</span>
          <Link to={`/categorie/${data.class.category}`}>
            {data.class.category === 'college' ? 'COLLÈGE' : 'LYCÉE'}
          </Link>
          <span>/</span>
          <Link to={`/classe/${data.class.id}`}>{data.class.name}</Link>
          {data.stream && (
            <>
              <span>/</span>
              <span className="tag">{data.stream.name}</span>
            </>
          )}
          <span>/</span>
          <strong>{data.subject.name}</strong>
        </nav>
      )}
      {error && <ErrorBox message={error} />}
      {!data && !error && <Loader />}
      {data && (
        <>
          <h1 className="page-title">
            {data.subject.name}
            {data.stream ? ` — ${data.class.name} ${data.stream.name}` : ` — ${data.class.name}`}
          </h1>
          <p className="muted">La lecture de tous les documents est entièrement gratuite.</p>
          {data.folders.length === 0 && <p className="muted">Aucun dossier pour le moment.</p>}
          {data.folders.map((folder) => (
            <section key={folder.id} className="folder-section">
              <h2 className="section-subtitle">
                {folder.name} <span className="muted">{folder.pdfs.length} document(s)</span>
              </h2>
              {folder.pdfs.length === 0 ? (
                <p className="muted small">Aucun document dans ce dossier.</p>
              ) : (
                <div className="pdf-grid">
                  {folder.pdfs.map((pdf) => (
                    <PdfCard key={pdf.id} pdf={pdf} />
                  ))}
                </div>
              )}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
