import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createStore, newId } from './store.js';
import { seed } from './seed.js';

const PAYMENT = {
  beneficiary: 'Jean Van Albertino',
  numbers: ['0374048190', '0349555558'],
};

/* ------------------------------------------------------------------ */
/* Authentification administrateur                                     */
/* ------------------------------------------------------------------ */

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

/* Compare deux codes secrets sans révéler lequel des deux diffère. */
function secretMatches(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/* Code de configuration connu du seul propriétaire (réglages AppJet). */
const ownerSetupKey = () => String(process.env.ADMIN_SETUP_KEY || '').trim();

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function signToken(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function verifyToken(token, secret) {
  if (!token || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Application                                                         */
/* ------------------------------------------------------------------ */

export function createApp({ dataDir, distDir }) {
  const store = createStore(dataDir);
  const { db } = store;

  if (!db.settings.sessionSecret) {
    db.settings.sessionSecret = crypto.randomBytes(32).toString('hex');
  }
  // Le compte administrateur n'est jamais créé automatiquement : c'est le
  // propriétaire qui choisit son identifiant et son mot de passe via le
  // chemin discret de l'administration. La première création est verrouillée
  // par ADMIN_SETUP_KEY, un code secret que seul le propriétaire connaît.
  // Les comptes générés par les anciennes versions (adminUsername /
  // adminPasswordHash) sont retirés et les sessions ouvertes invalidées.
  if (db.settings.adminUsername || db.settings.adminPasswordHash) {
    delete db.settings.adminUsername;
    delete db.settings.adminPasswordHash;
    db.settings.sessionSecret = crypto.randomBytes(32).toString('hex');
  }
  store.save();

  seed(store);

  const secret = db.settings.sessionSecret;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  const tmpDir = store.path('tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  const upload = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => cb(null, tmpDir),
      filename: (req, file, cb) => cb(null, `${newId('up')}-${crypto.randomBytes(4).toString('hex')}`),
    }),
    limits: { fileSize: 80 * 1024 * 1024 },
  });

  const moveUploaded = (file, subdir, ext) => {
    const name = `${newId('f')}${ext}`;
    fs.renameSync(file.path, store.path(subdir, name));
    return name;
  };

  const removeFile = (subdir, name) => {
    if (!name) return;
    const p = store.path(subdir, name);
    fs.rmSync(p, { force: true });
  };

  const fileIsPdf = (p) => {
    const fd = fs.openSync(p, 'r');
    const buf = Buffer.alloc(5);
    const n = fs.readSync(fd, buf, 0, 5, 0);
    fs.closeSync(fd);
    return n === 5 && buf.toString('latin1') === '%PDF-';
  };

  /* --------------------------- helpers data -------------------------- */

  const find = (coll, id) => db[coll].find((x) => x.id === id);

  const sortedClasses = (category) =>
    db.classes
      .filter((c) => (category ? c.category === category : true))
      .sort((a, b) => a.order - b.order);

  const subjectBreadcrumb = (subject) => {
    const cls = find('classes', subject.classId);
    const stream = subject.streamId ? cls?.streams.find((s) => s.id === subject.streamId) : null;
    return { cls, stream };
  };

  const pdfCountForClass = (classId) => {
    const subjectIds = new Set(db.subjects.filter((s) => s.classId === classId).map((s) => s.id));
    const folderIds = new Set(db.folders.filter((f) => subjectIds.has(f.subjectId)).map((f) => f.id));
    return db.pdfs.filter((p) => folderIds.has(p.folderId)).length;
  };

  const pdfCard = (pdf) => ({
    id: pdf.id,
    title: pdf.title,
    description: pdf.description || '',
    price: pdf.price,
    freeDownload: !!pdf.freeDownload,
    downloadEnabled: !!pdf.downloadEnabled,
    hasCover: !!pdf.hasCover,
    coverUrl: pdf.hasCover ? `/api/pdfs/${pdf.id}/cover` : null,
    size: pdf.size,
    createdAt: pdf.createdAt,
  });

  const pdfFull = (pdf) => {
    const folder = find('folders', pdf.folderId);
    const subject = folder ? find('subjects', folder.subjectId) : null;
    const { cls, stream } = subject ? subjectBreadcrumb(subject) : { cls: null, stream: null };
    return {
      ...pdfCard(pdf),
      folder: folder ? { id: folder.id, name: folder.name } : null,
      subject: subject ? { id: subject.id, name: subject.name } : null,
      class: cls ? { id: cls.id, name: cls.name, category: cls.category } : null,
      stream: stream ? { id: stream.id, name: stream.name } : null,
      canDownloadFree: !!(pdf.freeDownload && pdf.downloadEnabled),
      readUrl: `/api/pdfs/${pdf.id}/read`,
    };
  };

  /* ----------------------- authentification admin -------------------- */

  const loginAttempts = new Map();

  const adminCookie = (req, res, token, maxAge = 7 * 24 * 3600) => {
    const secure = req.secure ? '; Secure' : '';
    res.setHeader(
      'Set-Cookie',
      `maso_admin=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`
    );
  };

  const requireAdmin = (req, res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const payload = verifyToken(cookies.maso_admin, secret);
    if (!payload || payload.role !== 'admin') {
      return res.status(401).json({ error: 'Accès administrateur requis' });
    }
    req.admin = payload;
    return next();
  };

  const normalizePhone = (v) => String(v || '').replace(/[^0-9+]/g, '');
  const cleanText = (v, max = 300) => String(v ?? '').trim().slice(0, max);

  /* ============================ ROUTES PUBLIQUES ====================== */

  app.get('/api/health', (req, res) => res.json({ ok: true, app: 'MASOANDRO PDF' }));

  app.get('/api/config', (req, res) => {
    res.json({
      appName: 'MASOANDRO PDF',
      slogan: 'Amiko, Aminao, ary Amintsika ny Fahazavana.',
      payment: PAYMENT,
    });
  });

  app.get('/api/structure', (req, res) => {
    const categories = [
      { key: 'college', name: 'COLLÈGE' },
      { key: 'lycee', name: 'LYCÉE' },
    ].map((cat) => ({
      ...cat,
      classes: sortedClasses(cat.key).map((c) => ({
        id: c.id,
        name: c.name,
        streams: (c.streams || [])
          .slice()
          .sort((a, b) => a.order - b.order)
          .map((s) => ({ id: s.id, name: s.name })),
        pdfCount: pdfCountForClass(c.id),
      })),
    }));
    res.json({ categories, totalPdfs: db.pdfs.length });
  });

  app.get('/api/classes/:id', (req, res) => {
    const cls = find('classes', req.params.id);
    if (!cls) return res.status(404).json({ error: 'Classe introuvable' });
    const subjects = db.subjects
      .filter((s) => s.classId === cls.id)
      .sort((a, b) => a.order - b.order)
      .map((s) => {
        const folders = db.folders.filter((f) => f.subjectId === s.id);
        const folderIds = new Set(folders.map((f) => f.id));
        return {
          id: s.id,
          name: s.name,
          streamId: s.streamId || null,
          folderNames: folders.sort((a, b) => a.order - b.order).map((f) => ({ id: f.id, name: f.name })),
          pdfCount: db.pdfs.filter((p) => folderIds.has(p.folderId)).length,
        };
      });
    res.json({
      class: {
        id: cls.id,
        name: cls.name,
        category: cls.category,
        streams: (cls.streams || [])
          .slice()
          .sort((a, b) => a.order - b.order)
          .map((s) => ({ id: s.id, name: s.name })),
      },
      subjects,
      pdfCount: pdfCountForClass(cls.id),
    });
  });

  app.get('/api/subjects/:id', (req, res) => {
    const subject = find('subjects', req.params.id);
    if (!subject) return res.status(404).json({ error: 'Matière introuvable' });
    const { cls, stream } = subjectBreadcrumb(subject);
    const folders = db.folders
      .filter((f) => f.subjectId === subject.id)
      .sort((a, b) => a.order - b.order)
      .map((f) => ({
        id: f.id,
        name: f.name,
        pdfs: db.pdfs.filter((p) => p.folderId === f.id).map(pdfCard),
      }));
    res.json({
      subject: { id: subject.id, name: subject.name },
      class: cls ? { id: cls.id, name: cls.name, category: cls.category } : null,
      stream: stream ? { id: stream.id, name: stream.name } : null,
      folders,
    });
  });

  app.get('/api/pdfs/:id', (req, res) => {
    const pdf = find('pdfs', req.params.id);
    if (!pdf) return res.status(404).json({ error: 'Document introuvable' });
    res.json({ pdf: pdfFull(pdf), payment: PAYMENT });
  });

  app.get('/api/pdfs/:id/cover', (req, res) => {
    const pdf = find('pdfs', req.params.id);
    if (!pdf || !pdf.hasCover || !pdf.coverName) return res.status(404).json({ error: 'Aucune couverture' });
    res.setHeader('Content-Type', pdf.coverMime || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(store.path('covers', pdf.coverName));
  });

  // Lecture intégrée : GRATUITE pour tous, sans compte ni paiement.
  app.get('/api/pdfs/:id/read', (req, res) => {
    const pdf = find('pdfs', req.params.id);
    if (!pdf) return res.status(404).json({ error: 'Document introuvable' });
    const file = store.path('pdfs', pdf.storedName);
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'Fichier manquant' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(file);
  });

  // Téléchargement : autorisé pour les documents gratuits, ou après
  // approbation explicite de l'administrateur (jeton individuel + appareil).
  app.get('/api/pdfs/:id/download', (req, res) => {
    const pdf = find('pdfs', req.params.id);
    if (!pdf) return res.status(404).json({ error: 'Document introuvable' });
    if (!pdf.downloadEnabled) {
      return res.status(403).json({ error: 'Le téléchargement de ce document est désactivé par l’administrateur' });
    }

    let request = null;
    if (pdf.freeDownload) {
      // autorisation libre
    } else {
      const token = String(req.query.token || '');
      const deviceId = String(req.headers['x-device-id'] || req.query.device || '');
      request = db.requests.find(
        (r) => r.pdfId === pdf.id && r.downloadToken && r.downloadToken === token
      );
      if (!request) {
        return res.status(403).json({
          error: 'Téléchargement non autorisé. Aucune approbation valide pour ce document.',
        });
      }
      if (request.status !== 'approved') {
        return res.status(403).json({ error: 'La demande de téléchargement n’est pas approuvée' });
      }
      if (request.deviceId !== deviceId) {
        return res.status(403).json({ error: 'Cette autorisation appartient à un autre appareil' });
      }
    }

    const file = store.path('pdfs', pdf.storedName);
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'Fichier manquant' });

    db.downloads.push({
      id: newId('dl'),
      pdfId: pdf.id,
      requestId: request ? request.id : null,
      free: !!pdf.freeDownload,
      at: new Date().toISOString(),
    });
    if (request) {
      request.downloadCount = (request.downloadCount || 0) + 1;
    }
    store.save();

    const safeName = `${pdf.title.replace(/[^\p{L}\p{N} _.-]+/gu, '').trim() || 'document'}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(safeName)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(file);
  });

  /* ------------------------ demandes de téléchargement --------------- */

  app.post(
    '/api/requests',
    upload.fields([{ name: 'receipt', maxCount: 1 }]),
    (req, res) => {
      const cleanup = () => {
        for (const list of Object.values(req.files || {})) for (const f of list) fs.rmSync(f.path, { force: true });
      };

      const pdf = find('pdfs', req.body.pdfId);
      if (!pdf) {
        cleanup();
        return res.status(404).json({ error: 'Document introuvable' });
      }
      if (!pdf.downloadEnabled) {
        cleanup();
        return res.status(403).json({ error: 'Le téléchargement de ce document est désactivé' });
      }
      if (pdf.freeDownload) {
        cleanup();
        return res.status(400).json({ error: 'Ce document est gratuit : le téléchargement est direct' });
      }
      if (!(pdf.price > 0)) {
        cleanup();
        return res.status(400).json({ error: 'Prix non défini par l’administrateur' });
      }

      const deviceId = cleanText(req.body.deviceId, 80);
      const payerName = cleanText(req.body.payerName, 120);
      const payerPhone = normalizePhone(req.body.payerPhone);
      const txnRef = cleanText(req.body.txnRef, 60);

      if (deviceId.length < 8) {
        cleanup();
        return res.status(400).json({ error: 'Identifiant de l’appareil manquant' });
      }
      if (payerName.length < 2) {
        cleanup();
        return res.status(400).json({ error: 'Veuillez indiquer votre nom ou identifiant' });
      }
      if (!/^[0-9+]{7,16}$/.test(payerPhone)) {
        cleanup();
        return res.status(400).json({ error: 'Numéro Mobile Money utilisé invalide' });
      }
      if (txnRef.length < 3) {
        cleanup();
        return res.status(400).json({ error: 'Référence de transaction invalide' });
      }

      const existing = db.requests.find(
        (r) => r.pdfId === pdf.id && r.deviceId === deviceId && r.status === 'approved'
      );
      if (existing) {
        cleanup();
        return res.json({ request: publicRequest(existing) });
      }
      const pending = db.requests.find(
        (r) => r.pdfId === pdf.id && r.deviceId === deviceId && r.status === 'pending'
      );
      if (pending) {
        cleanup();
        return res.json({ request: publicRequest(pending) });
      }

      let receiptName = null;
      let receiptMime = null;
      const receiptFile = req.files?.receipt?.[0];
      if (receiptFile) {
        const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
        const mime = receiptFile.mimetype;
        const ext = mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
        if (!allowed.includes(mime) || receiptFile.size > 8 * 1024 * 1024) {
          cleanup();
          return res.status(400).json({ error: 'La capture du reçu doit être une image (JPG/PNG/WEBP) ou un PDF de moins de 8 Mo' });
        }
        receiptName = moveUploaded(receiptFile, 'receipts', ext);
        receiptMime = mime;
      }
      cleanup();

      const request = {
        id: newId('req'),
        pdfId: pdf.id,
        pdfTitle: pdf.title,
        price: pdf.price,
        deviceId,
        payerName,
        payerPhone,
        txnRef,
        receiptName,
        receiptMime,
        status: 'pending',
        createdAt: new Date().toISOString(),
        decidedAt: null,
        adminNote: null,
        downloadToken: null,
        downloadCount: 0,
      };
      db.requests.push(request);
      store.save();
      return res.status(201).json({ request: publicRequest(request) });
    }
  );

  function publicRequest(r) {
    return {
      id: r.id,
      pdfId: r.pdfId,
      pdfTitle: r.pdfTitle,
      price: r.price,
      payerName: r.payerName,
      payerPhone: r.payerPhone,
      txnRef: r.txnRef,
      hasReceipt: !!r.receiptName,
      status: r.status,
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
      adminNote: r.adminNote,
      downloadToken: r.status === 'approved' ? r.downloadToken : null,
    };
  }

  app.get('/api/requests', (req, res) => {
    const deviceId = cleanText(req.query.deviceId, 80);
    if (deviceId.length < 8) return res.json({ requests: [] });
    const requests = db.requests
      .filter((r) => r.deviceId === deviceId)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .map((r) => {
        const pdf = find('pdfs', r.pdfId);
        return { ...publicRequest(r), downloadEnabled: pdf ? !!pdf.downloadEnabled : false };
      });
    res.json({ requests });
  });

  app.get('/api/requests/:id', (req, res) => {
    const request = find('requests', req.params.id);
    if (!request) return res.status(404).json({ error: 'Demande introuvable' });
    const deviceId = cleanText(req.query.deviceId, 80);
    if (request.deviceId !== deviceId) return res.status(403).json({ error: 'Accès refusé' });
    const pdf = find('pdfs', request.pdfId);
    res.json({
      request: {
        ...publicRequest(request),
        downloadEnabled: pdf ? !!pdf.downloadEnabled : false,
      },
    });
  });

  /* ============================ ROUTES ADMIN ========================= */

  app.post('/api/admin/login', (req, res) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const rec = loginAttempts.get(ip) || { count: 0, first: now };
    if (now - rec.first > 15 * 60 * 1000) {
      rec.count = 0;
      rec.first = now;
    }
    if (rec.count >= 8) {
      return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans 15 minutes.' });
    }
    const adminAccount = db.settings.admin;
    const username = cleanText(req.body.username, 60);
    const password = String(req.body.password || '');
    const ok =
      !!adminAccount &&
      username === adminAccount.username &&
      verifyPassword(password, adminAccount.passwordHash);
    if (!ok) {
      rec.count += 1;
      loginAttempts.set(ip, rec);
      return res.status(401).json({ error: 'Identifiant ou mot de passe incorrect' });
    }
    loginAttempts.delete(ip);
    const token = signToken({ role: 'admin', user: username, exp: Date.now() + 7 * 24 * 3600 * 1000 }, secret);
    adminCookie(req, res, token);
    res.json({ ok: true, username });
  });

  // Premier démarrage : seul le propriétaire peut créer son compte
  // administrateur, avec le code de configuration ADMIN_SETUP_KEY.
  app.get('/api/admin/setup-status', (req, res) => {
    res.json({
      setupRequired: !db.settings.admin,
      setupLocked: !ownerSetupKey(),
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    if (db.settings.admin) {
      return res.status(409).json({ error: 'Un compte administrateur existe déjà. Connectez-vous.' });
    }
    const expectedKey = ownerSetupKey();
    if (!expectedKey) {
      return res.status(503).json({
        error:
          'Création du compte administrateur verrouillée : le propriétaire doit d’abord définir la variable ADMIN_SETUP_KEY dans les réglages de l’application.',
      });
    }
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const rec = loginAttempts.get(ip) || { count: 0, first: now };
    if (now - rec.first > 15 * 60 * 1000) {
      rec.count = 0;
      rec.first = now;
    }
    if (rec.count >= 8) {
      return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans 15 minutes.' });
    }
    const providedKey = String(req.body?.setupKey || '').trim();
    if (!secretMatches(providedKey, expectedKey)) {
      rec.count += 1;
      loginAttempts.set(ip, rec);
      return res.status(403).json({ error: 'Code de configuration incorrect.' });
    }
    const username = cleanText(req.body?.username, 60);
    const password = String(req.body?.password || '');
    if (username.length < 3) {
      return res.status(400).json({ error: 'L’identifiant doit contenir au moins 3 caractères' });
    }
    if (!/^[A-Za-z0-9._-]+$/.test(username)) {
      return res.status(400).json({
        error: 'L’identifiant ne doit contenir que des lettres, chiffres, points, tirets ou underscores',
      });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères' });
    }
    loginAttempts.delete(ip);
    db.settings.admin = {
      username,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    store.save();
    const token = signToken({ role: 'admin', user: username, exp: Date.now() + 7 * 24 * 3600 * 1000 }, secret);
    adminCookie(req, res, token);
    return res.status(201).json({ ok: true, username });
  });

  app.post('/api/admin/logout', (req, res) => {
    adminCookie(req, res, '', 0);
    res.json({ ok: true });
  });

  app.get('/api/admin/session', requireAdmin, (req, res) => {
    res.json({ username: db.settings.admin?.username || req.admin.user });
  });

  app.post('/api/admin/password', requireAdmin, (req, res) => {
    const { current, next } = req.body || {};
    const adminAccount = db.settings.admin;
    if (!adminAccount || !verifyPassword(String(current || ''), adminAccount.passwordHash)) {
      return res.status(400).json({ error: 'Mot de passe actuel incorrect' });
    }
    if (String(next || '').length < 8) {
      return res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères' });
    }
    adminAccount.passwordHash = hashPassword(String(next));
    store.save();
    res.json({ ok: true });
  });

  app.get('/api/admin/stats', requireAdmin, (req, res) => {
    const approved = db.requests.filter((r) => r.status === 'approved');
    const pending = db.requests.filter((r) => r.status === 'pending');
    const rejected = db.requests.filter((r) => r.status === 'rejected');
    res.json({
      totalPdfs: db.pdfs.length,
      freePdfs: db.pdfs.filter((p) => p.freeDownload).length,
      paidPdfs: db.pdfs.filter((p) => !p.freeDownload).length,
      downloadDisabled: db.pdfs.filter((p) => !p.downloadEnabled).length,
      pendingRequests: pending.length,
      approvedRequests: approved.length,
      rejectedRequests: rejected.length,
      revenue: approved.reduce((sum, r) => sum + (Number(r.price) || 0), 0),
      downloads: db.downloads.length,
      classes: db.classes.length,
      subjects: db.subjects.length,
      folders: db.folders.length,
      recentRequests: db.requests
        .slice()
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        .slice(0, 6)
        .map(adminRequest),
    });
  });

  function adminRequest(r) {
    const pdf = find('pdfs', r.pdfId);
    const folder = pdf ? find('folders', pdf.folderId) : null;
    const subject = folder ? find('subjects', folder.subjectId) : null;
    const cls = subject ? find('classes', subject.classId) : null;
    return {
      id: r.id,
      pdfId: r.pdfId,
      pdfTitle: pdf ? pdf.title : r.pdfTitle,
      price: r.price,
      payerName: r.payerName,
      payerPhone: r.payerPhone,
      txnRef: r.txnRef,
      hasReceipt: !!r.receiptName,
      receiptUrl: r.receiptName ? `/api/admin/requests/${r.id}/receipt` : null,
      receiptMime: r.receiptMime,
      status: r.status,
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
      adminNote: r.adminNote,
      downloadCount: r.downloadCount || 0,
      deviceId: r.deviceId,
      className: cls ? cls.name : null,
      subjectName: subject ? subject.name : null,
      folderName: folder ? folder.name : null,
    };
  }

  app.get('/api/admin/requests', requireAdmin, (req, res) => {
    const status = req.query.status;
    let list = db.requests.slice();
    if (status && ['pending', 'approved', 'rejected'].includes(status)) {
      list = list.filter((r) => r.status === status);
    }
    list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    res.json({ requests: list.map(adminRequest) });
  });

  app.get('/api/admin/requests/:id/receipt', requireAdmin, (req, res) => {
    const r = find('requests', req.params.id);
    if (!r || !r.receiptName) return res.status(404).json({ error: 'Aucun reçu' });
    const file = store.path('receipts', r.receiptName);
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'Reçu introuvable' });
    res.setHeader('Content-Type', r.receiptMime || 'application/octet-stream');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(file);
  });

  app.post('/api/admin/requests/:id/approve', requireAdmin, (req, res) => {
    const r = find('requests', req.params.id);
    if (!r) return res.status(404).json({ error: 'Demande introuvable' });
    if (r.status === 'approved') return res.json({ request: adminRequest(r) });
    r.status = 'approved';
    r.decidedAt = new Date().toISOString();
    r.adminNote = cleanText(req.body?.note, 300) || null;
    r.downloadToken = crypto.randomBytes(24).toString('hex');
    store.save();
    res.json({ request: adminRequest(r) });
  });

  app.post('/api/admin/requests/:id/reject', requireAdmin, (req, res) => {
    const r = find('requests', req.params.id);
    if (!r) return res.status(404).json({ error: 'Demande introuvable' });
    r.status = 'rejected';
    r.decidedAt = new Date().toISOString();
    r.adminNote = cleanText(req.body?.note, 300) || null;
    r.downloadToken = null;
    store.save();
    res.json({ request: adminRequest(r) });
  });

  app.get('/api/admin/downloads', requireAdmin, (req, res) => {
    const downloads = db.downloads
      .slice(-200)
      .reverse()
      .map((d) => {
        const pdf = find('pdfs', d.pdfId);
        return { ...d, pdfTitle: pdf ? pdf.title : '(supprimé)' };
      });
    res.json({ downloads });
  });

  /* --------------------------- arborescence admin -------------------- */

  app.get('/api/admin/tree', requireAdmin, (req, res) => {
    res.json({
      classes: sortedClasses().map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        order: c.order,
        streams: (c.streams || []).slice().sort((a, b) => a.order - b.order),
        subjects: db.subjects
          .filter((s) => s.classId === c.id)
          .sort((a, b) => a.order - b.order)
          .map((s) => ({
            id: s.id,
            name: s.name,
            streamId: s.streamId || null,
            folders: db.folders
              .filter((f) => f.subjectId === s.id)
              .sort((a, b) => a.order - b.order)
              .map((f) => ({
                id: f.id,
                name: f.name,
                pdfCount: db.pdfs.filter((p) => p.folderId === f.id).length,
              })),
          })),
      })),
    });
  });

  /* ----------------------------- classes ----------------------------- */

  app.patch('/api/admin/classes/:id', requireAdmin, (req, res) => {
    const cls = find('classes', req.params.id);
    if (!cls) return res.status(404).json({ error: 'Classe introuvable' });
    const name = cleanText(req.body.name, 60);
    if (name.length < 1) return res.status(400).json({ error: 'Nom invalide' });
    cls.name = name;
    store.save();
    res.json({ class: cls });
  });

  app.post('/api/admin/classes/:id/streams', requireAdmin, (req, res) => {
    const cls = find('classes', req.params.id);
    if (!cls) return res.status(404).json({ error: 'Classe introuvable' });
    const name = cleanText(req.body.name, 40);
    if (!name) return res.status(400).json({ error: 'Nom de la sous-catégorie requis' });
    const stream = { id: newId('st'), name, order: (cls.streams?.length || 0) + 1 };
    cls.streams = [...(cls.streams || []), stream];
    store.save();
    res.status(201).json({ stream });
  });

  app.patch('/api/admin/streams/:classId/:streamId', requireAdmin, (req, res) => {
    const cls = find('classes', req.params.classId);
    const stream = cls?.streams?.find((s) => s.id === req.params.streamId);
    if (!stream) return res.status(404).json({ error: 'Sous-catégorie introuvable' });
    const name = cleanText(req.body.name, 40);
    if (!name) return res.status(400).json({ error: 'Nom invalide' });
    stream.name = name;
    store.save();
    res.json({ stream });
  });

  app.delete('/api/admin/streams/:classId/:streamId', requireAdmin, (req, res) => {
    const cls = find('classes', req.params.classId);
    if (!cls || !cls.streams?.some((s) => s.id === req.params.streamId)) {
      return res.status(404).json({ error: 'Sous-catégorie introuvable' });
    }
    const subjects = db.subjects.filter(
      (s) => s.classId === cls.id && s.streamId === req.params.streamId
    );
    if (subjects.length) {
      return res.status(400).json({ error: 'Supprimez d’abord les matières de cette sous-catégorie' });
    }
    cls.streams = cls.streams.filter((s) => s.id !== req.params.streamId);
    store.save();
    res.json({ ok: true });
  });

  /* ----------------------------- matières ---------------------------- */

  app.post('/api/admin/subjects', requireAdmin, (req, res) => {
    const cls = find('classes', req.body.classId);
    if (!cls) return res.status(400).json({ error: 'Classe introuvable' });
    const streamId = req.body.streamId || null;
    if (streamId && !cls.streams?.some((s) => s.id === streamId)) {
      return res.status(400).json({ error: 'Sous-catégorie introuvable' });
    }
    const name = cleanText(req.body.name, 80);
    if (!name) return res.status(400).json({ error: 'Nom de la matière requis' });
    const siblings = db.subjects.filter((s) => s.classId === cls.id && (s.streamId || null) === streamId);
    const subject = {
      id: newId('su'),
      classId: cls.id,
      streamId,
      name,
      order: siblings.length + 1,
    };
    db.subjects.push(subject);

    // Dossiers par défaut
    let defaults = ['LEÇONS', 'EXERCICES', 'CORRECTIONS'];
    if (cls.name.startsWith('3')) defaults = ['LEÇONS', 'EXERCICES', 'CORRECTIONS', 'SUJETS BEPC', 'CORRECTIONS BEPC'];
    if (cls.name.startsWith('Terminale')) defaults = ['LEÇONS', 'EXERCICES', 'CORRECTIONS', 'SUJETS BAC', 'CORRIGÉS BAC'];
    for (const [i, folderName] of defaults.entries()) {
      db.folders.push({ id: newId('fo'), subjectId: subject.id, name: folderName, order: i + 1 });
    }
    store.save();
    res.status(201).json({ subject });
  });

  app.patch('/api/admin/subjects/:id', requireAdmin, (req, res) => {
    const subject = find('subjects', req.params.id);
    if (!subject) return res.status(404).json({ error: 'Matière introuvable' });
    const name = cleanText(req.body.name, 80);
    if (!name) return res.status(400).json({ error: 'Nom invalide' });
    subject.name = name;
    store.save();
    res.json({ subject });
  });

  app.delete('/api/admin/subjects/:id', requireAdmin, (req, res) => {
    const subject = find('subjects', req.params.id);
    if (!subject) return res.status(404).json({ error: 'Matière introuvable' });
    const folderIds = db.folders.filter((f) => f.subjectId === subject.id).map((f) => f.id);
    for (const pdf of db.pdfs.filter((p) => folderIds.includes(p.folderId))) {
      removeFile('pdfs', pdf.storedName);
      removeFile('covers', pdf.coverName);
    }
    db.pdfs = db.pdfs.filter((p) => !folderIds.includes(p.folderId));
    db.folders = db.folders.filter((f) => f.subjectId !== subject.id);
    db.subjects = db.subjects.filter((s) => s.id !== subject.id);
    store.save();
    res.json({ ok: true });
  });

  /* ----------------------------- dossiers ---------------------------- */

  app.post('/api/admin/folders', requireAdmin, (req, res) => {
    const subject = find('subjects', req.body.subjectId);
    if (!subject) return res.status(400).json({ error: 'Matière introuvable' });
    const name = cleanText(req.body.name, 80);
    if (!name) return res.status(400).json({ error: 'Nom du dossier requis' });
    const siblings = db.folders.filter((f) => f.subjectId === subject.id);
    const folder = { id: newId('fo'), subjectId: subject.id, name, order: siblings.length + 1 };
    db.folders.push(folder);
    store.save();
    res.status(201).json({ folder });
  });

  app.patch('/api/admin/folders/:id', requireAdmin, (req, res) => {
    const folder = find('folders', req.params.id);
    if (!folder) return res.status(404).json({ error: 'Dossier introuvable' });
    const name = cleanText(req.body.name, 80);
    if (!name) return res.status(400).json({ error: 'Nom invalide' });
    folder.name = name;
    store.save();
    res.json({ folder });
  });

  app.delete('/api/admin/folders/:id', requireAdmin, (req, res) => {
    const folder = find('folders', req.params.id);
    if (!folder) return res.status(404).json({ error: 'Dossier introuvable' });
    for (const pdf of db.pdfs.filter((p) => p.folderId === folder.id)) {
      removeFile('pdfs', pdf.storedName);
      removeFile('covers', pdf.coverName);
    }
    db.pdfs = db.pdfs.filter((p) => p.folderId !== folder.id);
    db.folders = db.folders.filter((f) => f.id !== folder.id);
    store.save();
    res.json({ ok: true });
  });

  /* ------------------------------- PDF ------------------------------- */

  function adminPdf(pdf) {
    const folder = find('folders', pdf.folderId);
    const subject = folder ? find('subjects', folder.subjectId) : null;
    const cls = subject ? find('classes', subject.classId) : null;
    const stream = subject?.streamId ? cls?.streams?.find((s) => s.id === subject.streamId) : null;
    return {
      ...pdfCard(pdf),
      folderId: pdf.folderId,
      folderName: folder ? folder.name : '(dossier supprimé)',
      subjectName: subject ? subject.name : null,
      className: cls ? cls.name : null,
      streamName: stream ? stream.name : null,
      originalName: pdf.originalName,
      updatedAt: pdf.updatedAt,
    };
  }

  app.get('/api/admin/pdfs', requireAdmin, (req, res) => {
    res.json({ pdfs: db.pdfs.slice().reverse().map(adminPdf) });
  });

  function parseBool(v, fallback = false) {
    if (v === undefined || v === null || v === '') return fallback;
    return v === true || v === 'true' || v === '1' || v === 1;
  }

  app.post(
    '/api/admin/pdfs',
    requireAdmin,
    upload.fields([
      { name: 'file', maxCount: 1 },
      { name: 'cover', maxCount: 1 },
    ]),
    (req, res) => {
      const cleanup = () => {
        for (const list of Object.values(req.files || {})) {
          for (const f of list) fs.rmSync(f.path, { force: true });
        }
      };
      const file = req.files?.file?.[0];
      if (!file) {
        cleanup();
        return res.status(400).json({ error: 'Fichier PDF requis' });
      }
      if (!fileIsPdf(file.path)) {
        cleanup();
        return res.status(400).json({ error: 'Le fichier envoyé n’est pas un PDF valide' });
      }
      const folder = find('folders', req.body.folderId);
      if (!folder) {
        cleanup();
        return res.status(400).json({ error: 'Dossier de destination introuvable' });
      }
      const title = cleanText(req.body.title, 160);
      if (!title) {
        cleanup();
        return res.status(400).json({ error: 'Titre requis' });
      }
      const price = Math.max(0, Math.round(Number(req.body.price) || 0));
      const freeDownload = parseBool(req.body.freeDownload, false);
      if (!freeDownload && price <= 0) {
        cleanup();
        return res.status(400).json({ error: 'Indiquez un prix en Ariary (ou marquez le document comme gratuit)' });
      }

      const storedName = moveUploaded(file, 'pdfs', '.pdf');
      let coverName = null;
      let coverMime = null;
      const cover = req.files?.cover?.[0];
      if (cover) {
        if (!/^image\/(jpeg|png|webp)$/.test(cover.mimetype)) {
          fs.rmSync(cover.path, { force: true });
          removeFile('pdfs', storedName);
          return res.status(400).json({ error: 'La couverture doit être une image JPG, PNG ou WEBP' });
        }
        const ext = cover.mimetype === 'image/png' ? '.png' : cover.mimetype === 'image/webp' ? '.webp' : '.jpg';
        coverName = moveUploaded(cover, 'covers', ext);
        coverMime = cover.mimetype;
      }
      cleanup();

      const now = new Date().toISOString();
      const pdf = {
        id: newId('pdf'),
        folderId: folder.id,
        title,
        description: cleanText(req.body.description, 600),
        price: freeDownload ? 0 : price,
        freeDownload,
        downloadEnabled: parseBool(req.body.downloadEnabled, true),
        storedName,
        originalName: cleanText(file.originalname, 200),
        size: file.size,
        hasCover: !!coverName,
        coverName,
        coverMime,
        createdAt: now,
        updatedAt: now,
      };
      db.pdfs.push(pdf);
      store.save();
      res.status(201).json({ pdf: adminPdf(pdf) });
    }
  );

  app.patch('/api/admin/pdfs/:id', requireAdmin, (req, res) => {
    const pdf = find('pdfs', req.params.id);
    if (!pdf) return res.status(404).json({ error: 'Document introuvable' });
    const body = req.body || {};
    if (body.title !== undefined) {
      const title = cleanText(body.title, 160);
      if (!title) return res.status(400).json({ error: 'Titre invalide' });
      pdf.title = title;
    }
    if (body.description !== undefined) pdf.description = cleanText(body.description, 600);
    if (body.folderId !== undefined) {
      if (!find('folders', body.folderId)) return res.status(400).json({ error: 'Dossier introuvable' });
      pdf.folderId = body.folderId;
    }
    if (body.price !== undefined) pdf.price = Math.max(0, Math.round(Number(body.price) || 0));
    if (body.freeDownload !== undefined) pdf.freeDownload = parseBool(body.freeDownload);
    if (body.downloadEnabled !== undefined) pdf.downloadEnabled = parseBool(body.downloadEnabled);
    if (pdf.freeDownload) pdf.price = 0;
    if (!pdf.freeDownload && !(pdf.price > 0)) {
      return res.status(400).json({ error: 'Un document payant doit avoir un prix supérieur à 0 Ariary' });
    }
    pdf.updatedAt = new Date().toISOString();
    store.save();
    res.json({ pdf: adminPdf(pdf) });
  });

  app.put(
    '/api/admin/pdfs/:id/file',
    requireAdmin,
    upload.fields([{ name: 'file', maxCount: 1 }]),
    (req, res) => {
      const pdf = find('pdfs', req.params.id);
      if (!pdf) return res.status(404).json({ error: 'Document introuvable' });
      const file = req.files?.file?.[0];
      if (!file) return res.status(400).json({ error: 'Fichier PDF requis' });
      if (!fileIsPdf(file.path)) {
        fs.rmSync(file.path, { force: true });
        return res.status(400).json({ error: 'Le fichier envoyé n’est pas un PDF valide' });
      }
      const storedName = moveUploaded(file, 'pdfs', '.pdf');
      removeFile('pdfs', pdf.storedName);
      pdf.storedName = storedName;
      pdf.originalName = cleanText(file.originalname, 200);
      pdf.size = file.size;
      pdf.updatedAt = new Date().toISOString();
      store.save();
      res.json({ pdf: adminPdf(pdf) });
    }
  );

  app.put(
    '/api/admin/pdfs/:id/cover',
    requireAdmin,
    upload.fields([{ name: 'cover', maxCount: 1 }]),
    (req, res) => {
      const pdf = find('pdfs', req.params.id);
      if (!pdf) return res.status(404).json({ error: 'Document introuvable' });
      const cover = req.files?.cover?.[0];
      if (!cover) return res.status(400).json({ error: 'Image de couverture requise' });
      if (!/^image\/(jpeg|png|webp)$/.test(cover.mimetype)) {
        fs.rmSync(cover.path, { force: true });
        return res.status(400).json({ error: 'Format image non pris en charge (JPG, PNG, WEBP)' });
      }
      const ext = cover.mimetype === 'image/png' ? '.png' : cover.mimetype === 'image/webp' ? '.webp' : '.jpg';
      const coverName = moveUploaded(cover, 'covers', ext);
      removeFile('covers', pdf.coverName);
      pdf.coverName = coverName;
      pdf.coverMime = cover.mimetype;
      pdf.hasCover = true;
      pdf.updatedAt = new Date().toISOString();
      store.save();
      res.json({ pdf: adminPdf(pdf) });
    }
  );

  app.delete('/api/admin/pdfs/:id', requireAdmin, (req, res) => {
    const pdf = find('pdfs', req.params.id);
    if (!pdf) return res.status(404).json({ error: 'Document introuvable' });
    removeFile('pdfs', pdf.storedName);
    removeFile('covers', pdf.coverName);
    db.pdfs = db.pdfs.filter((p) => p.id !== pdf.id);
    db.requests = db.requests.filter((r) => r.pdfId !== pdf.id);
    store.save();
    res.json({ ok: true });
  });

  /* ============================ SPA STATIQUE ========================= */

  if (distDir && fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Gestion des erreurs (multer inclus)
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Fichier trop volumineux (limite 80 Mo)' });
    }
    if (err?.name === 'MulterError' || /fichiers PDF|fileFilter/i.test(err?.message || '')) {
      return res.status(400).json({ error: err.message || 'Téléversement invalide' });
    }
    console.error('[erreur]', err);
    return res.status(500).json({ error: 'Erreur interne du serveur' });
  });

  return { app, store };
}
