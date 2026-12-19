import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function newId(prefix) {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

/**
 * Base de données persistante (fichier JSON écrit de façon atomique).
 * Suffisamment rapide pour un catalogue scolaire (quelques milliers de PDF).
 */
export function createStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  for (const sub of ['pdfs', 'covers', 'receipts']) {
    fs.mkdirSync(path.join(dataDir, sub), { recursive: true });
  }
  const dbFile = path.join(dataDir, 'db.json');

  const empty = {
    classes: [],
    subjects: [],
    folders: [],
    pdfs: [],
    requests: [],
    downloads: [],
    settings: {},
  };

  let db = empty;
  if (fs.existsSync(dbFile)) {
    try {
      db = { ...empty, ...JSON.parse(fs.readFileSync(dbFile, 'utf8')) };
    } catch (err) {
      console.error('[store] db.json illisible, sauvegarde de secours', err.message);
      fs.copyFileSync(dbFile, `${dbFile}.broken-${Date.now()}`);
      db = empty;
    }
  }

  function save() {
    const tmp = `${dbFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    fs.renameSync(tmp, dbFile);
  }

  return {
    dataDir,
    db,
    save,
    path(...parts) {
      return path.join(dataDir, ...parts);
    },
  };
}
