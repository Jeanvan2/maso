import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

function InlineEdit({ value, onSave, label }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);

  useEffect(() => {
    setText(value);
  }, [value]);

  if (!editing) {
    return (
      <span className="inline-name">
        {value}
        <button
          type="button"
          className="mini"
          title={`Renommer ${label}`}
          onClick={() => setEditing(true)}
        >
          ✎
        </button>
      </span>
    );
  }

  const save = () => {
    const next = text.trim();
    setEditing(false);
    if (next && next !== value) onSave(next);
    else setText(value);
  };

  return (
    <span className="inline-form">
      <input
        value={text}
        autoFocus
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') {
            setText(value);
            setEditing(false);
          }
        }}
      />
      <button type="button" className="mini ok" title="Enregistrer" onClick={save}>
        ✓
      </button>
      <button
        type="button"
        className="mini"
        title="Annuler"
        onClick={() => {
          setText(value);
          setEditing(false);
        }}
      >
        ✕
      </button>
    </span>
  );
}

function AddForm({ placeholder, onAdd, label }) {
  const [name, setName] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const value = name.trim();
    if (!value) return;
    const ok = await onAdd(value);
    if (ok) setName('');
  };
  return (
    <form className="add-inline" onSubmit={submit}>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
      />
      <button className="btn primary small" type="submit">
        + Ajouter
      </button>
    </form>
  );
}

export default function AdminCatalog() {
  const [tree, setTree] = useState(null);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState(null);
  const [newStream, setNewStream] = useState({});

  const load = useCallback(async () => {
    try {
      const data = await api('/api/admin/tree');
      setTree(data);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn, okMsg) => {
    setError(null);
    setMsg(null);
    try {
      await fn();
      await load();
      if (okMsg) setMsg(okMsg);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };

  if (error && !tree) return <p className="form-error">{error}</p>;
  if (!tree) {
    return (
      <div className="state-box">
        <span className="spinner" />
        <p>Chargement de l’arborescence…</p>
      </div>
    );
  }

  const addStream = (classId) => (e) => {
    e.preventDefault();
    const name = (newStream[classId] || '').trim();
    if (!name) return;
    run(async () => {
      await api(`/api/admin/classes/${classId}/streams`, { method: 'POST', body: { name } });
      setNewStream((s) => ({ ...s, [classId]: '' }));
    }, `Sous-catégorie « ${name} » créée.`);
  };

  return (
    <div className="admin-page">
      <h1 className="page-title">Classes, matières et dossiers</h1>
      <p className="muted">
        Créez, renommez et supprimez librement les matières, sous-catégories et dossiers. Chaque
        matière reçoit des dossiers par défaut (LEÇONS, EXERCICES, CORRECTIONS, et SUJETS BAC pour
        la Terminale) que vous pouvez modifier ou compléter.
      </p>
      {error && <p className="form-error">{error}</p>}
      {msg && <p className="form-ok">{msg}</p>}

      <div className="tree-list">
        {tree.classes.map((cls) => {
          const streams = cls.streams || [];
          const noStreamSubjects = cls.subjects.filter((s) => !s.streamId);
          const groups = streams.length
            ? streams.map((st) => ({
                stream: st,
                subjects: cls.subjects.filter((s) => s.streamId === st.id),
              }))
            : [{ stream: null, subjects: cls.subjects }];
          if (streams.length && noStreamSubjects.length) {
            groups.push({ stream: null, subjects: noStreamSubjects });
          }

          return (
            <section key={cls.id} className="card tree-class">
              <header className="tree-class-head">
                <h2>
                  <InlineEdit
                    value={cls.name}
                    label="la classe"
                    onSave={(name) => run(() => api(`/api/admin/classes/${cls.id}`, { method: 'PATCH', body: { name } }), 'Classe renommée.')}
                  />
                </h2>
                <span className={`badge ${cls.category === 'college' ? 'blue' : 'gold'}`}>
                  {cls.category === 'college' ? 'COLLÈGE' : 'LYCÉE'}
                </span>
              </header>

              <div className="streams-block">
                <h3>Sous-catégories</h3>
                {streams.length === 0 && <p className="muted small">Aucune sous-catégorie.</p>}
                <ul className="stream-list">
                  {streams.map((st) => (
                    <li key={st.id}>
                      <InlineEdit
                        value={st.name}
                        label="la sous-catégorie"
                        onSave={(name) => run(() => api(`/api/admin/streams/${cls.id}/${st.id}`, { method: 'PATCH', body: { name } }), 'Sous-catégorie renommée.')}
                      />
                      <button
                        className="mini danger"
                        title="Supprimer la sous-catégorie"
                        onClick={() => {
                          if (!window.confirm(`Supprimer la sous-catégorie « ${st.name} » ?`)) return;
                          run(() => api(`/api/admin/streams/${cls.id}/${st.id}`, { method: 'DELETE' }), 'Sous-catégorie supprimée.');
                        }}
                      >
                        🗑
                      </button>
                    </li>
                  ))}
                </ul>
                <form className="add-inline" onSubmit={addStream(cls.id)}>
                  <input
                    value={newStream[cls.id] || ''}
                    onChange={(e) => setNewStream((s) => ({ ...s, [cls.id]: e.target.value }))}
                    placeholder="Nouvelle sous-catégorie (ex. : S, L, OSE)"
                    aria-label={`Nouvelle sous-catégorie pour ${cls.name}`}
                  />
                  <button className="btn ghost small" type="submit">
                    + Sous-catégorie
                  </button>
                </form>
              </div>

              <div className="groups">
                {groups.map((group) => (
                  <div key={group.stream ? group.stream.id : 'none'} className="stream-group">
                    <h3 className="group-title">
                      {group.stream ? (
                        <>
                          Sous-catégorie <span className="tag big">{group.stream.name}</span>
                        </>
                      ) : (
                        'Matières'
                      )}
                    </h3>
                    {group.subjects.length === 0 && (
                      <p className="muted small">Aucune matière pour le moment.</p>
                    )}
                    <div className="subject-cards">
                      {group.subjects.map((subject) => (
                        <article key={subject.id} className="subject-admin-card">
                          <header>
                            <h4>
                              <InlineEdit
                                value={subject.name}
                                label="la matière"
                                onSave={(name) => run(() => api(`/api/admin/subjects/${subject.id}`, { method: 'PATCH', body: { name } }), 'Matière renommée.')}
                              />
                            </h4>
                            <button
                              className="mini danger"
                              title="Supprimer la matière"
                              onClick={() => {
                                if (
                                  !window.confirm(
                                    `Supprimer la matière « ${subject.name} » et tous ses dossiers/PDF ?`
                                  )
                                )
                                  return;
                                run(() => api(`/api/admin/subjects/${subject.id}`, { method: 'DELETE' }), 'Matière supprimée.');
                              }}
                            >
                              🗑
                            </button>
                          </header>
                          <ul className="folder-list">
                            {subject.folders.map((folder) => (
                              <li key={folder.id}>
                                <InlineEdit
                                  value={folder.name}
                                  label="le dossier"
                                  onSave={(name) => run(() => api(`/api/admin/folders/${folder.id}`, { method: 'PATCH', body: { name } }), 'Dossier renommé.')}
                                />
                                <span className="muted small">({folder.pdfCount} PDF)</span>
                                <button
                                  className="mini danger"
                                  title="Supprimer le dossier"
                                  onClick={() => {
                                    if (
                                      !window.confirm(
                                        `Supprimer le dossier « ${folder.name} » (${folder.pdfCount} PDF) ?`
                                      )
                                    )
                                      return;
                                    run(() => api(`/api/admin/folders/${folder.id}`, { method: 'DELETE' }), 'Dossier supprimé.');
                                  }}
                                >
                                  🗑
                                </button>
                              </li>
                            ))}
                          </ul>
                          <AddForm
                            label={`Nouveau dossier pour ${subject.name}`}
                            placeholder="Nouveau dossier (ex. : ANNALES)"
                            onAdd={(name) =>
                              run(() => api('/api/admin/folders', { method: 'POST', body: { subjectId: subject.id, name } }), `Dossier « ${name} » créé.`)
                            }
                          />
                        </article>
                      ))}
                    </div>
                    <AddForm
                      label="Nouvelle matière"
                      placeholder={
                        group.stream
                          ? `Nouvelle matière en ${group.stream.name}…`
                          : `Nouvelle matière en ${cls.name}…`
                      }
                      onAdd={(name) =>
                        run(
                          () =>
                            api('/api/admin/subjects', {
                              method: 'POST',
                              body: { classId: cls.id, streamId: group.stream ? group.stream.id : null, name },
                            }),
                          `Matière « ${name} » créée avec ses dossiers par défaut.`
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
