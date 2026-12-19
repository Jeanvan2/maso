import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';

const TEST_SETUP_KEY = 'code-test-proprietaire-2026';

/* Démarre une instance isolée (données temporaires) et retourne des helpers HTTP. */
async function startApp() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'masoandro-test-'));
  const previousSetupKey = process.env.ADMIN_SETUP_KEY;
  process.env.ADMIN_SETUP_KEY = TEST_SETUP_KEY;
  const { app } = createApp({ dataDir, distDir: null });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '0.0.0.0', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  const req = async (method, url, { body, headers = {}, form } = {}) => {
    const opts = { method, headers: { ...headers } };
    if (form) {
      opts.body = form;
    } else if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(base + url, opts);
    const ct = res.headers.get('content-type') || '';
    let data = null;
    if (ct.includes('application/json')) data = await res.json();
    return { res, data, status: res.status };
  };

  // Création du compte admin par le propriétaire (comme depuis /admin), puis connexion
  const setupAdmin = async (username = 'admin', password = 'TestPass123!') => {
    const r = await req('POST', '/api/admin/setup', { body: { username, password, setupKey: TEST_SETUP_KEY } });
    assert.equal(r.status, 201);
    return r;
  };

  const loginAdmin = async () => {
    const status = await req('GET', '/api/admin/setup-status');
    if (status.data.setupRequired) await setupAdmin();
    const r = await req('POST', '/api/admin/login', { body: { username: 'admin', password: 'TestPass123!' } });
    assert.equal(r.status, 200);
    const cookies = r.res.headers.getSetCookie();
    const cookie = cookies.map((c) => c.split(';')[0]).join('; ');
    assert.ok(cookie.includes('maso_admin='));
    return { Cookie: cookie };
  };

  const close = async () => {
    await new Promise((resolve) => server.close(resolve));
    if (previousSetupKey === undefined) delete process.env.ADMIN_SETUP_KEY;
    else process.env.ADMIN_SETUP_KEY = previousSetupKey;
    fs.rmSync(dataDir, { recursive: true, force: true });
  };

  return { base, req, setupAdmin, loginAdmin, close, dataDir };
}

/* Parcourt la structure publique pour trouver des PDF d'exemple. */
async function findSamplePdfs(req) {
  const structure = (await req('GET', '/api/structure')).data;
  const all = [];
  for (const cat of structure.categories) {
    for (const cls of cat.classes) {
      const clsRes = (await req('GET', `/api/classes/${cls.id}`)).data;
      for (const subject of clsRes.subjects) {
        const subRes = (await req('GET', `/api/subjects/${subject.id}`)).data;
        for (const folder of subRes.folders) {
          for (const pdf of folder.pdfs) all.push({ ...pdf, folderName: folder.name, subjectName: subject.name });
        }
      }
    }
  }
  return { structure, all };
}

const minimalPdf = Buffer.from(
  '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n' +
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n' +
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >> endobj\n' +
    'trailer << /Root 1 0 R >>\n%%EOF\n'
);

test('compte admin : aucun compte par défaut, création unique par le propriétaire puis connexion', async () => {
  const ctx = await startApp();
  try {
    // Aucun compte n'existe au départ
    const before = await ctx.req('GET', '/api/admin/setup-status');
    assert.equal(before.status, 200);
    assert.equal(before.data.setupRequired, true);
    const noAccountLogin = await ctx.req('POST', '/api/admin/login', {
      body: { username: 'admin', password: 'TestPass123!' },
    });
    assert.equal(noAccountLogin.status, 401);
    const noAccountSession = await ctx.req('GET', '/api/admin/session');
    assert.equal(noAccountSession.status, 401);

    // Sans ADMIN_SETUP_KEY configurée côté serveur, la création est verrouillée
    delete process.env.ADMIN_SETUP_KEY;
    const lockedStatus = await ctx.req('GET', '/api/admin/setup-status');
    assert.equal(lockedStatus.data.setupRequired, true);
    assert.equal(lockedStatus.data.setupLocked, true);
    const locked = await ctx.req('POST', '/api/admin/setup', {
      body: { username: 'admin', password: 'TestPass123!', setupKey: TEST_SETUP_KEY },
    });
    assert.equal(locked.status, 503);
    process.env.ADMIN_SETUP_KEY = TEST_SETUP_KEY;
    assert.equal((await ctx.req('GET', '/api/admin/setup-status')).data.setupLocked, false);

    // Code de configuration obligatoire : sans code ou avec un mauvais code, refus
    const noKey = await ctx.req('POST', '/api/admin/setup', { body: { username: 'admin', password: 'TestPass123!' } });
    assert.equal(noKey.status, 403);
    const wrongKey = await ctx.req('POST', '/api/admin/setup', {
      body: { username: 'admin', password: 'TestPass123!', setupKey: 'mauvais-code' },
    });
    assert.equal(wrongKey.status, 403);
    assert.equal((await ctx.req('GET', '/api/admin/setup-status')).data.setupRequired, true);

    // Validations
    const shortName = await ctx.req('POST', '/api/admin/setup', {
      body: { username: 'ab', password: 'TestPass123!', setupKey: TEST_SETUP_KEY },
    });
    assert.equal(shortName.status, 400);
    const badName = await ctx.req('POST', '/api/admin/setup', {
      body: { username: 'ad min!', password: 'TestPass123!', setupKey: TEST_SETUP_KEY },
    });
    assert.equal(badName.status, 400);
    const shortPass = await ctx.req('POST', '/api/admin/setup', {
      body: { username: 'admin', password: 'court', setupKey: TEST_SETUP_KEY },
    });
    assert.equal(shortPass.status, 400);
    assert.equal((await ctx.req('GET', '/api/admin/setup-status')).data.setupRequired, true);

    // Création par le propriétaire avec ses propres identifiant et mot de passe
    const created = await ctx.req('POST', '/api/admin/setup', {
      body: { username: 'rakoto.admin', password: 'MonMotDePasse2026!', setupKey: TEST_SETUP_KEY },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.username, 'rakoto.admin');

    // Une seule création possible
    const again = await ctx.req('POST', '/api/admin/setup', { body: { username: 'autre', password: 'AutrePass123!' } });
    assert.equal(again.status, 409);
    const after = await ctx.req('GET', '/api/admin/setup-status');
    assert.equal(after.data.setupRequired, false);

    // Connexion avec le compte choisi
    const login = await ctx.req('POST', '/api/admin/login', {
      body: { username: 'rakoto.admin', password: 'MonMotDePasse2026!' },
    });
    assert.equal(login.status, 200);
    const cookie = login.res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const session = await ctx.req('GET', '/api/admin/session', { headers: { Cookie: cookie } });
    assert.equal(session.status, 200);
    assert.equal(session.data.username, 'rakoto.admin');
  } finally {
    await ctx.close();
  }
});

test('santé, configuration et identité MASOANDRO PDF', async () => {
  const ctx = await startApp();
  try {
    const health = await ctx.req('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);

    const cfg = await ctx.req('GET', '/api/config');
    assert.equal(cfg.data.appName, 'MASOANDRO PDF');
    assert.equal(cfg.data.slogan, 'Amiko, Aminao, ary Amintsika ny Fahazavana.');
    assert.equal(cfg.data.payment.beneficiary, 'Jean Van Albertino');
    assert.deepEqual(cfg.data.payment.numbers, ['0374048190', '0349555558']);
  } finally {
    await ctx.close();
  }
});

test('structure : Collège (6ème à 3ème) et Lycée (Seconde, Première/Terminale S, L, OSE)', async () => {
  const ctx = await startApp();
  try {
    const { structure } = await findSamplePdfs(ctx.req);
    const college = structure.categories.find((c) => c.key === 'college');
    const lycee = structure.categories.find((c) => c.key === 'lycee');
    assert.deepEqual(
      college.classes.map((c) => c.name),
      ['6ème', '5ème', '4ème', '3ème']
    );
    assert.deepEqual(
      lycee.classes.map((c) => c.name),
      ['Seconde', 'Première', 'Terminale']
    );
    const premiere = lycee.classes.find((c) => c.name === 'Première');
    const terminale = lycee.classes.find((c) => c.name === 'Terminale');
    assert.deepEqual(premiere.streams.map((s) => s.name), ['S', 'L', 'OSE']);
    assert.deepEqual(terminale.streams.map((s) => s.name), ['S', 'L', 'OSE']);
    assert.ok(structure.totalPdfs > 0, 'des PDF d’exemple sont fournis');

    // La 3ème contient SUJETS BEPC et CORRECTIONS BEPC ; la Terminale S contient SUJETS BAC et CORRIGÉS BAC
    const c3 = college.classes.find((c) => c.name === '3ème');
    const c3Res = (await ctx.req('GET', `/api/classes/${c3.id}`)).data;
    const math3 = c3Res.subjects.find((s) => s.name === 'Mathématiques');
    const folderNames3 = math3.folderNames.map((f) => f.name);
    assert.ok(folderNames3.includes('SUJETS BEPC'));
    assert.ok(folderNames3.includes('CORRECTIONS BEPC'));

    const tS = terminale.streams.find((s) => s.name === 'S');
    const termRes = (await ctx.req('GET', `/api/classes/${terminale.id}`)).data;
    const mathTS = termRes.subjects.find((s) => s.streamId === tS.id && s.name === 'Mathématiques');
    const folderNamesT = mathTS.folderNames.map((f) => f.name);
    assert.ok(folderNamesT.includes('SUJETS BAC'));
    assert.ok(folderNamesT.includes('CORRIGÉS BAC'));
  } finally {
    await ctx.close();
  }
});

test('lecture gratuite sans compte ni paiement pour tous les PDF (y compris payants)', async () => {
  const ctx = await startApp();
  try {
    const { all } = await findSamplePdfs(ctx.req);
    const paid = all.find((p) => !p.freeDownload && p.downloadEnabled);
    assert.ok(paid, 'un PDF payant d’exemple existe');

    const detail = await ctx.req('GET', `/api/pdfs/${paid.id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.data.pdf.canDownloadFree, false);
    assert.equal(detail.data.payment.beneficiary, 'Jean Van Albertino');

    // Lecture : aucun cookie, aucun jeton, aucun paiement
    const read = await fetch(`${ctx.base}/api/pdfs/${paid.id}/read`);
    assert.equal(read.status, 200);
    assert.match(read.headers.get('content-type') || '', /application\/pdf/);
    const buf = Buffer.from(await read.arrayBuffer());
    assert.equal(buf.subarray(0, 5).toString('latin1'), '%PDF-');

    // Téléchargement d'un PDF payant : refusé sans approbation
    const dl = await fetch(`${ctx.base}/api/pdfs/${paid.id}/download`);
    assert.equal(dl.status, 403);
  } finally {
    await ctx.close();
  }
});

test('parcours Mobile Money : demande en attente → approbation admin → téléchargement contrôlé', async () => {
  const ctx = await startApp();
  try {
    const { all } = await findSamplePdfs(ctx.req);
    const paid = all.find((p) => !p.freeDownload && p.downloadEnabled);
    assert.ok(paid);
    const deviceId = 'device-test-123456';

    // 1. Soumission d'une demande avec reçu (image PNG)
    const form = new FormData();
    form.append('pdfId', paid.id);
    form.append('deviceId', deviceId);
    form.append('payerName', 'Rakoto Test');
    form.append('payerPhone', '0374048190');
    form.append('txnRef', 'REF-2025-0001');
    form.append('receipt', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }), 'recu.png');
    const created = await ctx.req('POST', '/api/requests', { form });
    assert.equal(created.status, 201);
    assert.equal(created.data.request.status, 'pending');
    assert.equal(created.data.request.hasReceipt, true);
    assert.equal(created.data.request.downloadToken, null);
    const reqId = created.data.request.id;

    // 2. Tant que la demande est en attente, le téléchargement reste bloqué
    const attempt1 = await ctx.req('GET', `/api/pdfs/${paid.id}/download`, {
      headers: { 'X-Device-Id': deviceId },
    });
    assert.equal(attempt1.status, 403);

    // 3. Un visiteur ne peut ni approuver ni accéder aux routes admin
    const noAuth = await ctx.req('POST', `/api/admin/requests/${reqId}/approve`, { body: {} });
    assert.equal(noAuth.status, 401);
    const badLogin = await ctx.req('POST', '/api/admin/login', { body: { username: 'admin', password: 'mauvais' } });
    assert.equal(badLogin.status, 401);

    // 4. Connexion admin + consultation de la demande
    const adminHeaders = await ctx.loginAdmin();
    const list = await ctx.req('GET', '/api/admin/requests?status=pending', { headers: adminHeaders });
    assert.equal(list.status, 200);
    const found = list.data.requests.find((r) => r.id === reqId);
    assert.ok(found);
    assert.equal(found.payerName, 'Rakoto Test');
    assert.equal(found.payerPhone, '0374048190');
    assert.equal(found.txnRef, 'REF-2025-0001');
    assert.equal(found.hasReceipt, true);

    const receipt = await fetch(ctx.base + found.receiptUrl, { headers: adminHeaders });
    assert.equal(receipt.status, 200);

    // 5. Approbation par l'administrateur
    const approved = await ctx.req('POST', `/api/admin/requests/${reqId}/approve`, { headers: adminHeaders, body: { note: 'Reçu vérifié' } });
    assert.equal(approved.status, 200);
    assert.equal(approved.data.request.status, 'approved');

    // 6. L'utilisateur récupère son jeton individuel via son identifiant d'appareil
    const mine = await ctx.req('GET', `/api/requests?deviceId=${deviceId}`);
    const myReq = mine.data.requests.find((r) => r.id === reqId);
    assert.equal(myReq.status, 'approved');
    assert.ok(myReq.downloadToken);

    // 7. Téléchargement approuvé : OK avec le bon jeton + bon appareil
    const dl = await fetch(`${ctx.base}/api/pdfs/${paid.id}/download?token=${myReq.downloadToken}`, {
      headers: { 'X-Device-Id': deviceId },
    });
    assert.equal(dl.status, 200);
    assert.match(dl.headers.get('content-disposition') || '', /attachment/);
    const file = Buffer.from(await dl.arrayBuffer());
    assert.equal(file.subarray(0, 5).toString('latin1'), '%PDF-');

    // 8. Le même jeton sur un autre appareil ou sans jeton : refusé
    const otherDevice = await fetch(`${ctx.base}/api/pdfs/${paid.id}/download?token=${myReq.downloadToken}`, {
      headers: { 'X-Device-Id': 'autre-appareil-999999' },
    });
    assert.equal(otherDevice.status, 403);
    const otherPdf = all.find((p) => p.id !== paid.id && !p.freeDownload);
    if (otherPdf) {
      const cross = await fetch(`${ctx.base}/api/pdfs/${otherPdf.id}/download?token=${myReq.downloadToken}`, {
        headers: { 'X-Device-Id': deviceId },
      });
      assert.equal(cross.status, 403, 'le jeton ne doit ouvrir que le PDF approuvé');
    }

    // 9. Statistiques admin : CA déclaré = prix du PDF approuvé
    const stats = await ctx.req('GET', '/api/admin/stats', { headers: adminHeaders });
    assert.equal(stats.status, 200);
    assert.equal(stats.data.approvedRequests, 1);
    assert.equal(stats.data.revenue, paid.price);
    assert.ok(stats.data.downloads >= 1);
  } finally {
    await ctx.close();
  }
});

test('refus admin : PAIEMENT REFUSÉ et téléchargement bloqué', async () => {
  const ctx = await startApp();
  try {
    const { all } = await findSamplePdfs(ctx.req);
    const paid = all.find((p) => !p.freeDownload);
    const deviceId = 'device-reject-8888';
    const form = new FormData();
    form.append('pdfId', paid.id);
    form.append('deviceId', deviceId);
    form.append('payerName', 'Rabe Refus');
    form.append('payerPhone', '0349555558');
    form.append('txnRef', 'REF-REFUS');
    const created = await ctx.req('POST', '/api/requests', { form });
    assert.equal(created.status, 201);
    const reqId = created.data.request.id;

    const adminHeaders = await ctx.loginAdmin();
    const rejected = await ctx.req('POST', `/api/admin/requests/${reqId}/reject`, {
      headers: adminHeaders,
      body: { note: 'Transaction non trouvée' },
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.request.status, 'rejected');

    const mine = await ctx.req('GET', `/api/requests?deviceId=${deviceId}`);
    const myReq = mine.data.requests.find((r) => r.id === reqId);
    assert.equal(myReq.status, 'rejected');
    assert.equal(myReq.downloadToken, null);
    const dl = await fetch(`${ctx.base}/api/pdfs/${paid.id}/download`, { headers: { 'X-Device-Id': deviceId } });
    assert.equal(dl.status, 403);
  } finally {
    await ctx.close();
  }
});

test('admin : création matière/dossier, téléversement PDF, prix modifiable, gratuit, suppression', async () => {
  const ctx = await startApp();
  try {
    const adminHeaders = await ctx.loginAdmin();
    const tree = (await ctx.req('GET', '/api/admin/tree', { headers: adminHeaders })).data;
    const classe = tree.classes.find((c) => c.name === 'Seconde');

    // Matière + dossier personnalisés
    const subjectRes = await ctx.req('POST', '/api/admin/subjects', {
      headers: adminHeaders,
      body: { classId: classe.id, name: 'Informatique' },
    });
    assert.equal(subjectRes.status, 201);
    const subjectId = subjectRes.data.subject.id;
    const folderRes = await ctx.req('POST', '/api/admin/folders', {
      headers: adminHeaders,
      body: { subjectId, name: 'TP' },
    });
    assert.equal(folderRes.status, 201);
    const folderId = folderRes.data.folder.id;

    // Téléversement d'un PDF payant
    const mkForm = (opts) => {
      const f = new FormData();
      f.append('folderId', folderId);
      f.append('title', opts.title);
      f.append('description', 'Document de test');
      f.append('price', String(opts.price));
      if (opts.freeDownload) f.append('freeDownload', 'true');
      f.append('file', new Blob([minimalPdf], { type: 'application/pdf' }), 'test.pdf');
      return f;
    };
    const up = await ctx.req('POST', '/api/admin/pdfs', { headers: adminHeaders, form: mkForm({ title: 'Réseaux - TP 1', price: 4000 }) });
    assert.equal(up.status, 201);
    const pdfId = up.data.pdf.id;
    assert.equal(up.data.pdf.price, 4000);
    assert.equal(up.data.pdf.freeDownload, false);

    // Lecture gratuite du nouveau document
    const read = await fetch(`${ctx.base}/api/pdfs/${pdfId}/read`);
    assert.equal(read.status, 200);
    // Téléchargement payant bloqué sans approbation
    const dl = await fetch(`${ctx.base}/api/pdfs/${pdfId}/download`);
    assert.equal(dl.status, 403);

    // Modification du prix
    const patch = await ctx.req('PATCH', `/api/admin/pdfs/${pdfId}`, {
      headers: adminHeaders,
      body: { price: 7500 },
    });
    assert.equal(patch.status, 200);
    assert.equal(patch.data.pdf.price, 7500);
    const publicDetail = (await ctx.req('GET', `/api/pdfs/${pdfId}`)).data.pdf;
    assert.equal(publicDetail.price, 7500);

    // Passer en gratuit au téléchargement → téléchargement direct autorisé
    const patchFree = await ctx.req('PATCH', `/api/admin/pdfs/${pdfId}`, {
      headers: adminHeaders,
      body: { freeDownload: true },
    });
    assert.equal(patchFree.status, 200);
    assert.equal(patchFree.data.pdf.freeDownload, true);
    assert.equal(patchFree.data.pdf.price, 0);
    const freeDl = await fetch(`${ctx.base}/api/pdfs/${pdfId}/download`);
    assert.equal(freeDl.status, 200);

    // Rendre payant sans prix → refus
    const bad = await ctx.req('PATCH', `/api/admin/pdfs/${pdfId}`, {
      headers: adminHeaders,
      body: { freeDownload: false, price: 0 },
    });
    assert.equal(bad.status, 400);

    // Suppression
    const del = await ctx.req('DELETE', `/api/admin/pdfs/${pdfId}`, { headers: adminHeaders });
    assert.equal(del.status, 200);
    const gone = await ctx.req('GET', `/api/pdfs/${pdfId}`);
    assert.equal(gone.status, 404);
  } finally {
    await ctx.close();
  }
});
