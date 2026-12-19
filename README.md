# MASOANDRO PDF

> « Amiko, Aminao, ary Amintsika ny Fahazavana. »

Plateforme de consultation gratuite et de vente de documents scolaires PDF à Madagascar (Collège et Lycée), installable en PWA sur Android, tablette et ordinateur.

## Fonctionnalités

- **Accès public sans inscription** : consultation gratuite de tous les PDF (leçons, exercices, corrections, sujets BEPC/BAC), même ceux dont le téléchargement est payant.
- **Lecteur PDF intégré** : zoom +/-, rotation, navigation entre pages, recherche de texte, plein écran (pdf.js).
- **Organisation** :
  - **COLLÈGE** : 6ème, 5ème, 4ème, 3ème (la 3ème inclut `SUJETS BEPC` et `CORRECTIONS BEPC`).
  - **LYCÉE** : Seconde ; Première et Terminale avec sous-catégories `S`, `L`, `OSE` (Terminale : `SUJETS BAC`, `CORRIGÉS BAC`).
  - Matières, dossiers et PDF créés librement par l'administrateur.
- **Téléchargement payant Mobile Money** : le demandeur envoie son nom, le numéro utilisé, la référence de transaction et une capture du reçu. Bénéficiaire affiché : **Jean Van Albertino** — `0374048190` / `0349555558`.
- **Approbation obligatoire de l'administrateur** : statut `PAIEMENT EN ATTENTE DE VALIDATION`, puis `APPROUVÉ` (jeton individuel lié à l'appareil, valable uniquement pour le PDF approuvé) ou `PAIEMENT REFUSÉ`.
- **Espace administrateur séparé** (`/admin`), protégé par identifiant et mot de passe : catalogue, PDF (ajout/remplacement/couverture/prix/gratuit/activé), demandes de téléchargement, statistiques (nombre de PDF, demandes en attente, téléchargements approuvés, refus, chiffre d'affaires déclaré), changement de mot de passe.
- **PWA** : manifest, service worker, icônes, mode plein écran.

## Stack

- Node.js (Express 5) — API + service de l'application compilée sur `0.0.0.0:$PORT`.
- React 19 + Vite + React Router, pdf.js pour le lecteur.
- Stockage persistant sur disque : `DATA_DIR` (par défaut `./data`) avec `db.json`, `pdfs/`, `covers/`, `receipts/`.

## Démarrage local

```bash
npm install
npm run build
npm start            # http://localhost:3000
```

Développement (serveur + Vite avec proxy `/api`) :

```bash
npm run dev:server
npm run dev          # http://localhost:5173
```

## Accès administrateur

- URL : `/admin`
- Identifiant par défaut : `admin` (ou `ADMIN_USERNAME`)
- Mot de passe : défini par la variable d'environnement `ADMIN_PASSWORD` (Settings → Environment variables). En son absence, un mot de passe aléatoire est généré au premier démarrage et affiché une seule fois dans les journaux du serveur (aucun mot de passe par défaut codé en dur). Il peut ensuite être changé dans **Admin → Paramètres**.

Le mot de passe est stocké haché (scrypt + sel). La session admin utilise un cookie `HttpOnly` signé (HMAC).

## Variables d'environnement

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `PORT` | Port d'écoute HTTP | `3000` |
| `DATA_DIR` | Répertoire de stockage persistant | `./data` |
| `ADMIN_USERNAME` | Identifiant admin initial | `admin` |
| `ADMIN_PASSWORD` | Mot de passe admin initial (sinon aléatoire au 1er démarrage) | — |

## Tests

```bash
npm test
```

La suite couvre : structure des classes, lecture gratuite sans compte, demande Mobile Money, blocage avant approbation, approbation/refus admin, téléchargement contrôlé par jeton + appareil, CRUD admin et modification des prix.

## Application Android

L'application est une **PWA installable** : sur Chrome Android, « Ajouter à l'écran d'accueil » (ou la bannière d'installation) installe MASOANDRO PDF en plein écran avec son icône. La génération d'un APK signé nécessite un SDK Android (non disponible dans cet environnement de build web) ; la PWA couvre l'installation sur Android sans fichier APK.
