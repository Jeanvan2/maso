import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const dataDir = process.env.DATA_DIR || path.join(root, 'data');
const distDir = path.join(root, 'dist');
const port = Number(process.env.PORT) || 3000;
const host = '0.0.0.0';

const { app, generatedAdminPassword } = createApp({ dataDir, distDir });

if (generatedAdminPassword) {
  console.log('====================================================================');
  console.log('Compte administrateur initial (affiché une seule fois au 1er démarrage)');
  console.log(`  Identifiant : ${process.env.ADMIN_USERNAME || 'admin'}`);
  console.log(`  Mot de passe : ${generatedAdminPassword}`);
  console.log('Définissez ADMIN_PASSWORD dans Settings pour choisir ce mot de passe,');
  console.log('ou changez-le dans Admin > Paramètres après la première connexion.');
  console.log('====================================================================');
}

app.listen(port, host, () => {
  console.log(`MASOANDRO PDF en écoute sur http://${host}:${port}`);
  console.log(`Données stockées dans ${dataDir}`);
});
