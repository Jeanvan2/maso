import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const dataDir = process.env.DATA_DIR || path.join(root, 'data');
const distDir = path.join(root, 'dist');
const port = Number(process.env.PORT) || 3000;
const host = '0.0.0.0';

const { app } = createApp({ dataDir, distDir });

app.listen(port, host, () => {
  console.log(`MASOANDRO PDF en écoute sur http://${host}:${port}`);
  console.log(`Données stockées dans ${dataDir}`);
  console.log('Compte administrateur : à créer vous-même sur /admin (première visite).');
});
