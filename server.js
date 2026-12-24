import { createApp } from './src/app.js';
import { openDb } from './src/db.js';

const dataDir = process.env.DATA_DIR || 'data';
const port = Number(process.env.PORT) || 3000;

const db = openDb(dataDir, {
  ownerPassword: process.env.OWNER_PASSWORD,
  developerPassword: process.env.DEVELOPER_PASSWORD,
});

createApp(db, { dataDir, trustProxy: process.env.TRUST_PROXY === '1' }).listen(port, (err) => {
  if (err) throw err;
  console.log(`Laman berjalan di http://localhost:${port}`);
});
