import fs from 'node:fs';
import { newId } from './store.js';
import { buildPdf } from './pdfmake.js';

const COLLEGE_FOLDERS = ['LEÇONS', 'EXERCICES', 'CORRECTIONS'];
const TROISIEME_FOLDERS = ['LEÇONS', 'EXERCICES', 'CORRECTIONS', 'SUJETS BEPC', 'CORRECTIONS BEPC'];
const SECONDE_FOLDERS = ['LEÇONS', 'EXERCICES', 'CORRECTIONS'];
const PREMIERE_FOLDERS = ['LEÇONS', 'EXERCICES', 'CORRECTIONS'];
const TERMINALE_FOLDERS = ['LEÇONS', 'EXERCICES', 'CORRECTIONS', 'SUJETS BAC', 'CORRIGÉS BAC'];

function addClass(db, category, name, order, streams = []) {
  const cls = { id: newId('cl'), category, name, order, streams };
  db.classes.push(cls);
  return cls;
}

function addStream(cls, name, order) {
  const stream = { id: newId('st'), name, order };
  cls.streams.push(stream);
  return stream;
}

function addSubject(db, cls, name, order, stream = null) {
  const subject = {
    id: newId('su'),
    classId: cls.id,
    streamId: stream ? stream.id : null,
    name,
    order,
  };
  db.subjects.push(subject);
  return subject;
}

function addFolders(db, subject, names) {
  const folders = [];
  names.forEach((name, index) => {
    const folder = { id: newId('fo'), subjectId: subject.id, name, order: index + 1 };
    db.folders.push(folder);
    folders.push(folder);
  });
  return folders;
}

function samplePages(title, subtitle, paragraphs) {
  return [
    { title, lines: [subtitle, '', ...paragraphs.slice(0, 12)] },
    { title: `${title} (suite)`, lines: ['', ...paragraphs.slice(12, 26)] },
    {
      title: `${title} - Exercices`,
      lines: [
        '',
        '1. Lisez attentivement la lecon precedente.',
        '2. Redigez une synthese de deux pages maximum.',
        '3. Verifiez vos reponses avec la correction proposee.',
        '',
        'MASOANDRO PDF - Amiko, Aminao, ary Amintsika ny Fahazavana.',
      ],
    },
  ];
}

function addPdf(db, dataDir, { folder, title, description, price, freeDownload, paragraphs }) {
  const storedName = `${newId('f')}.pdf`;
  const buffer = buildPdf(samplePages(title, description, paragraphs));
  fs.writeFileSync(`${dataDir}/pdfs/${storedName}`, buffer);
  const now = new Date().toISOString();
  const pdf = {
    id: newId('pdf'),
    folderId: folder.id,
    title,
    description,
    price,
    freeDownload: !!freeDownload,
    downloadEnabled: true,
    storedName,
    originalName: `${title}.pdf`,
    size: buffer.length,
    hasCover: false,
    createdAt: now,
    updatedAt: now,
  };
  db.pdfs.push(pdf);
  return pdf;
}

/**
 * Crée la structure des classes/matières/dossiers et quelques documents
 * d'exemple (réellement générés en PDF) au premier démarrage.
 */
export function seed(store) {
  const { db, dataDir } = store;
  if (db.classes.length > 0) return;

  // --- COLLÈGE ---
  const c6 = addClass(db, 'college', '6ème', 1);
  const c5 = addClass(db, 'college', '5ème', 2);
  const c4 = addClass(db, 'college', '4ème', 3);
  const c3 = addClass(db, 'college', '3ème', 4);

  // --- LYCÉE ---
  const seconde = addClass(db, 'lycee', 'Seconde', 1);
  const premiere = addClass(db, 'lycee', 'Première', 2);
  const pS = addStream(premiere, 'S', 1);
  const pL = addStream(premiere, 'L', 2);
  const pOSE = addStream(premiere, 'OSE', 3);
  const terminale = addClass(db, 'lycee', 'Terminale', 3);
  const tS = addStream(terminale, 'S', 1);
  const tL = addStream(terminale, 'L', 2);
  const tOSE = addStream(terminale, 'OSE', 3);

  const all = {};

  for (const cls of [c6, c5, c4, c3]) {
    const folders = cls.id === c3.id ? TROISIEME_FOLDERS : COLLEGE_FOLDERS;
    for (const [i, name] of ['Mathématiques', 'Français', 'Anglais', 'Histoire-Géographie'].entries()) {
      const subject = addSubject(db, cls, name, i + 1);
      all[`${cls.name}|${name}`] = addFolders(db, subject, folders);
    }
  }

  for (const [i, name] of ['Mathématiques', 'Français', 'Anglais', 'Physique-Chimie'].entries()) {
    const subject = addSubject(db, seconde, name, i + 1);
    all[`Seconde|${name}`] = addFolders(db, subject, SECONDE_FOLDERS);
  }

  const firstSubjects = {
    S: ['Mathématiques', 'Physique-Chimie', 'Sciences de la Vie et de la Terre'],
    L: ['Français', 'Philosophie', 'Histoire-Géographie'],
    OSE: ['Mathématiques', 'Économie', 'Anglais'],
  };
  for (const stream of [pS, pL, pOSE]) {
    for (const [i, name] of firstSubjects[stream.name].entries()) {
      const subject = addSubject(db, premiere, name, i + 1, stream);
      all[`Première ${stream.name}|${name}`] = addFolders(db, subject, PREMIERE_FOLDERS);
    }
  }
  for (const stream of [tS, tL, tOSE]) {
    for (const [i, name] of firstSubjects[stream.name].entries()) {
      const subject = addSubject(db, terminale, name, i + 1, stream);
      all[`Terminale ${stream.name}|${name}`] = addFolders(db, subject, TERMINALE_FOLDERS);
    }
  }

  const folder = (key, name) => all[key].find((f) => f.name === name);

  const lecon = (theme, extra) => [
    `Objectifs : a la fin de cette lecon, l'eleve doit maitriser ${theme}.`,
    '',
    'I. Introduction',
    `Cette lecon presente les notions essentielles de ${theme} au programme officiel de Madagascar.`,
    'Elle est redigee de facon simple, avec des exemples concrets adaptes au niveau de la classe.',
    '',
    'II. Definitions et proprietes',
    "1. Definition principale : on rappelle la notion de base et on l'illustre par un exemple chiffre.",
    '2. Proprietes : elles permettent de resoudre les exercices types des devoirs et des examens.',
    '3. Methodes : chaque methode est suivie d'une application directe pour faciliter la comprehension.',
    '',
    'III. Exemples traites',
    'Exemple 1 : application directe de la definition avec verification du resultat.',
    'Exemple 2 : cas particulier rencontres dans les sujets d'examen des annees precedentes.',
    '',
    'IV. Resume et remarques',
    ...(extra || []),
    '',
    'A retenir : cette lecon est la base des exercices et des corrections disponibles dans les dossiers suivants.',
    'Travaillez regulierement : relisez la lecon, puis faites les exercices avant de consulter la correction.',
    '',
    'V. Exercices d application',
    'Exercice 1 : appliquer la definition du cours sur un exemple simple.',
    'Exercice 2 : utiliser les proprietes pour demontrer un resultat.',
    'Exercice 3 : resoudre un probleme de synthese inspire des examens officiels.',
    '',
    'Remarque importante : la lecture de tous les documents MASOANDRO PDF est entierement gratuite.',
    'Seul le telechargement des documents payants necessite un paiement Mobile Money valide par un administrateur.',
    '',
    'MASOANDRO PDF - Lecons, exercices et corrections pour tous les eleves de Madagascar.',
    '',
    'Pour approfondir, consultez le dossier EXERCICES de la meme matiere puis le dossier CORRECTIONS.',
    'Les sujets d examen officiels sont classes dans SUJETS BEPC, SUJETS BAC et leurs corriges.',
    '',
    'Bon courage et bonne reussite scolaire !',
    'Amiko, Aminao, ary Amintsika ny Fahazavana.',
  ];

  addPdf(db, dataDir, {
    folder: folder('6ème|Mathématiques', 'LEÇONS'),
    title: 'Les nombres décimaux - Leçon complète',
    description: 'Cours complet, exemples et exercices d’application pour la classe de 6ème.',
    price: 0,
    freeDownload: true,
    paragraphs: lecon('les nombres decimaux'),
  });

  addPdf(db, dataDir, {
    folder: folder('6ème|Mathématiques', 'EXERCICES'),
    title: 'Exercices sur les fractions',
    description: 'Série d’exercices progressifs sur les fractions.',
    price: 2000,
    freeDownload: false,
    paragraphs: lecon('les fractions'),
  });

  addPdf(db, dataDir, {
    folder: folder('3ème|Mathématiques', 'LEÇONS'),
    title: 'Théorème de Pythagore - Leçon',
    description: 'Leçon complète et démonstration pour la classe de 3ème.',
    price: 3000,
    freeDownload: false,
    paragraphs: lecon('le theoreme de Pythagore'),
  });

  addPdf(db, dataDir, {
    folder: folder('3ème|Mathématiques', 'SUJETS BEPC'),
    title: 'Sujet BEPC 2024 - Mathématiques',
    description: 'Sujet officiel de mathématiques du BEPC 2024.',
    price: 5000,
    freeDownload: false,
    paragraphs: lecon('les sujets du BEPC'),
  });

  addPdf(db, dataDir, {
    folder: folder('3ème|Mathématiques', 'CORRECTIONS BEPC'),
    title: 'Corrigé BEPC 2024 - Mathématiques',
    description: 'Corrigé détaillé du sujet de mathématiques du BEPC 2024.',
    price: 5000,
    freeDownload: false,
    paragraphs: lecon('la correction detaillee du BEPC'),
  });

  addPdf(db, dataDir, {
    folder: folder('Seconde|Mathématiques', 'LEÇONS'),
    title: 'Fonctions polynômes du second degré',
    description: 'Leçon de Seconde : forme canonique, discriminant et applications.',
    price: 3000,
    freeDownload: false,
    paragraphs: lecon('les fonctions polynomes du second degre'),
  });

  addPdf(db, dataDir, {
    folder: folder('Première S|Mathématiques', 'LEÇONS'),
    title: 'Suites numériques - Leçon',
    description: 'Suites arithmétiques et géométriques pour la Première S.',
    price: 3000,
    freeDownload: false,
    paragraphs: lecon('les suites numeriques'),
  });

  addPdf(db, dataDir, {
    folder: folder('Terminale S|Mathématiques', 'SUJETS BAC'),
    title: 'Sujet BAC S 2024 - Mathématiques',
    description: 'Sujet du baccalauréat série S, session 2024.',
    price: 6000,
    freeDownload: false,
    paragraphs: lecon('les sujets du baccalaureat serie S'),
  });

  addPdf(db, dataDir, {
    folder: folder('Terminale S|Mathématiques', 'CORRIGÉS BAC'),
    title: 'Corrigé BAC S 2024 - Mathématiques',
    description: 'Corrigé détaillé et barème du sujet BAC S 2024.',
    price: 6000,
    freeDownload: false,
    paragraphs: lecon('la correction du baccalaureat serie S'),
  });

  addPdf(db, dataDir, {
    folder: folder('Terminale L|Philosophie', 'LEÇONS'),
    title: 'Le sujet et la liberté - Philosophie TL',
    description: 'Leçon de philosophie pour la Terminale L.',
    price: 0,
    freeDownload: true,
    paragraphs: lecon('le sujet et la liberte'),
  });

  addPdf(db, dataDir, {
    folder: folder('Seconde|Anglais', 'LEÇONS'),
    title: 'Present perfect tense - Grammar lesson',
    description: 'Leçon de grammaire anglaise pour la Seconde.',
    price: 2500,
    freeDownload: false,
    paragraphs: lecon('the present perfect tense'),
  });

  store.save();
}
