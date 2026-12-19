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
- **Site public uniquement visible par les visiteurs** : aucune trace ni formulaire de l'espace administrateur dans l'interface publique ; `/admin` redirige vers l'accueil.
- **Espace administrateur discret** (chemin secret `/masoandro-admin-4k7p`, non lié sur le site public et sans aucun autre raccourci), protégé par identifiant et mot de passe : catalogue, PDF (ajout/remplacement/couverture/prix/gratuit/activé), demandes de téléchargement, statistiques (nombre de PDF, demandes en attente, téléchargements approuvés, refus, chiffre d'affaires déclaré), changement de mot de passe.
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

- URL discrète : `/masoandro-admin-4k7p`, à garder privée. Le chemin `/admin` redirige vers l'accueil public : aucun formulaire de connexion n'est affiché aux visiteurs.
- **Création réservée au propriétaire** : la première création du compte est verrouillée par la variable `ADMIN_SETUP_KEY` (code secret choisi par le propriétaire dans les réglages de l'application, rubrique Variables d'environnement). Sans ce code, l'écran admin reste verrouillé et refuse toute création de compte. Une fois le code saisi sur le chemin secret, le propriétaire choisit son identifiant et son mot de passe (8 caractères minimum). La création n'est possible qu'une seule fois ; ensuite le chemin secret demande la connexion.
- Le mot de passe peut être changé à tout moment dans **Admin → Paramètres**.

Le mot de passe est stocké haché (scrypt + sel). La session admin utilise un cookie `HttpOnly` signé (HMAC).

## Variables d'environnement

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `PORT` | Port d'écoute HTTP | `3000` |
| `DATA_DIR` | Répertoire de stockage persistant | `./data` |
| `ADMIN_SETUP_KEY` | Code secret du propriétaire exigé pour créer le premier compte administrateur (sans lui, la création est verrouillée) | non défini |

## Tests

```bash
npm test
```

La suite couvre : structure des classes, lecture gratuite sans compte, demande Mobile Money, blocage avant approbation, approbation/refus admin, téléchargement contrôlé par jeton + appareil, CRUD admin et modification des prix.

## Application Android

L'application est une **PWA installable** : sur Chrome Android, « Ajouter à l'écran d'accueil » (ou la bannière d'installation) installe MASOANDRO PDF en plein écran avec son icône. La génération d'un APK signé nécessite un SDK Android (non disponible dans cet environnement de build web) ; la PWA couvre l'installation sur Android sans fichier APK.
