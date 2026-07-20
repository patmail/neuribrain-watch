import path from 'node:path';
import { openDatabase } from '../src/database.mjs';
import { ensureDemoCatalog, ensureDemoLocations } from './seed-demo-lib.mjs';
import { startDemoLive } from './demo-producer-lib.mjs';

if (process.env.OBSERVATORY_DEMO_PRODUCER !== 'true') {
  throw new Error('Le producteur synthetique exige OBSERVATORY_DEMO_PRODUCER=true');
}

const root = path.resolve(import.meta.dirname, '..');
const databasePath = path.resolve(process.env.OBSERVATORY_DB_PATH || path.join(root, '.data', 'observatory.sqlite'));
const database = openDatabase(databasePath);
ensureDemoLocations(database);
ensureDemoCatalog(database);
const producer = startDemoLive(database, {
  intervalMs: Math.max(250, Number(process.env.OBSERVATORY_DEMO_INTERVAL_MS) || 1300)
});

console.log(`Producteur synthetique actif sur ${databasePath}`);

function shutdown() {
  producer.stop();
  database.close();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
