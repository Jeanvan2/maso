import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Lecteur PDF intégré (pdf.js) : navigation, zoom, rotation et recherche.
 * La lecture est toujours gratuite et ne nécessite aucun compte.
 */
export default function PdfReader({ url, title }) {
  const [doc, setDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1.1);
  const [rotation, setRotation] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState(null);
  const [pageInput, setPageInput] = useState('1');

  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const textCache = useRef(new Map());
  const renderTaskRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDoc(null);
    setNumPages(0);
    setPage(1);
    setResults(null);
    setRotation(0);
    textCache.current = new Map();

    const task = pdfjsLib.getDocument({ url, withCredentials: false });
    task.promise
      .then((d) => {
        if (cancelled) {
          d.destroy();
          return;
        }
        setDoc(d);
        setNumPages(d.numPages);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Impossible de charger le document PDF.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
      task.destroy();
    };
  }, [url]);

  useEffect(() => {
    setPageInput(String(page));
  }, [page]);

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    (async () => {
      try {
        const p = await doc.getPage(page);
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = p.getViewport({ scale, rotation });
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            /* ignore */
          }
        }
        const ctx = canvas.getContext('2d');
        const task = p.render({
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null,
        });
        renderTaskRef.current = task;
        await task.promise;
        if (cancelled) return;
        setError(null);
      } catch (e) {
        if (e && e.name === 'RenderingCancelledException') return;
        if (!cancelled) setError('Impossible d’afficher cette page.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, page, scale, rotation]);

  const fitWidth = useCallback(async () => {
    if (!doc || !wrapRef.current) return;
    try {
      const p = await doc.getPage(page);
      const base = p.getViewport({ scale: 1, rotation });
      const width = wrapRef.current.clientWidth - 24;
      if (width > 100) setScale(Math.min(3, Math.max(0.4, width / base.width)));
    } catch {
      /* ignore */
    }
  }, [doc, page, rotation]);

  const runSearch = async (event) => {
    event?.preventDefault();
    const q = query.trim().toLowerCase();
    if (!doc || q.length < 2) {
      setResults(null);
      return;
    }
    setSearching(true);
    try {
      const pages = [];
      let total = 0;
      for (let i = 1; i <= doc.numPages; i += 1) {
        let txt = textCache.current.get(i);
        if (txt === undefined) {
          const p = await doc.getPage(i);
          const content = await p.getTextContent();
          txt = content.items
            .map((it) => it.str || '')
            .join(' ')
            .toLowerCase();
          textCache.current.set(i, txt);
        }
        const count = txt.split(q).length - 1;
        if (count > 0) {
          pages.push({ page: i, count });
          total += count;
        }
      }
      setResults({ total, pages, query: query.trim() });
      if (pages.length > 0) setPage(pages[0].page);
    } finally {
      setSearching(false);
    }
  };

  const goTo = (n) => {
    const target = Math.min(numPages, Math.max(1, Number(n) || 1));
    setPage(target);
  };

  return (
    <div className="reader">
      <div className="reader-toolbar">
        <div className="reader-group">
          <button className="tool" onClick={() => goTo(page - 1)} disabled={page <= 1} aria-label="Page précédente">
            ‹
          </button>
          <span className="page-indicator">
            <input
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value.replace(/[^0-9]/g, ''))}
              onKeyDown={(e) => e.key === 'Enter' && goTo(pageInput)}
              onBlur={() => goTo(pageInput)}
              aria-label="Numéro de page"
            />
            <span>/ {numPages || '…'}</span>
          </span>
          <button className="tool" onClick={() => goTo(page + 1)} disabled={page >= numPages} aria-label="Page suivante">
            ›
          </button>
        </div>
        <div className="reader-group">
          <button className="tool" onClick={() => setScale((s) => Math.max(0.4, +(s - 0.15).toFixed(2)))} aria-label="Zoom arrière">
            −
          </button>
          <span className="zoom-value">{Math.round(scale * 100)} %</span>
          <button className="tool" onClick={() => setScale((s) => Math.min(3, +(s + 0.15).toFixed(2)))} aria-label="Zoom avant">
            +
          </button>
          <button className="tool text" onClick={fitWidth}>
            Ajuster
          </button>
          <button className="tool" onClick={() => setRotation((r) => (r + 90) % 360)} aria-label="Faire pivoter">
            ↻
          </button>
        </div>
        <form className="reader-search" onSubmit={runSearch}>
          <input
            type="search"
            placeholder="Rechercher dans le document…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Rechercher du texte dans le PDF"
          />
          <button className="tool text" type="submit" disabled={searching}>
            {searching ? '…' : 'Rechercher'}
          </button>
        </form>
      </div>

      {results && (
        <div className="reader-results">
          {results.total === 0 ? (
            <span>Aucun résultat pour « {results.query} ».</span>
          ) : (
            <span>
              {results.total} résultat(s) pour « {results.query} » :
              {results.pages.map((r) => (
                <button key={r.page} className="chip" onClick={() => goTo(r.page)}>
                  page {r.page} ({r.count})
                </button>
              ))}
            </span>
          )}
        </div>
      )}

      <div className="reader-stage" ref={wrapRef}>
        {loading && (
          <div className="reader-loading">
            <span className="spinner" /> Chargement du document…
          </div>
        )}
        {error && <div className="reader-error">{error}</div>}
        <canvas ref={canvasRef} className="reader-canvas" aria-label={title || 'Document PDF'} />
      </div>
      <p className="reader-note">Lecture gratuite — aucun paiement n’est requis pour consulter ce document.</p>
    </div>
  );
}
