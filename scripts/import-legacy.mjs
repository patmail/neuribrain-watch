import fs from 'node:fs';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { openDatabase } from '../src/database.mjs';
import { normalizeEvent } from '../src/classify.mjs';

const databasePath = process.env.OBSERVATORY_DB_PATH;

const month = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
function parseNginxDate(value) {
  const match = /^(\d{2})\/([A-Z][a-z]{2})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/.exec(value);
  if (!match) return Date.now();
  const utc = Date.UTC(Number(match[3]), month[match[2]], Number(match[1]), Number(match[4]), Number(match[5]), Number(match[6]));
  const offset = (Number(match[8]) * 60 + Number(match[9])) * 60000 * (match[7] === '+' ? 1 : -1);
  return utc - offset;
}

export function parseCombinedLine(line) {
  const match = /^(\S+) \S+ \S+ \[([^\]]+)\] "([A-Z]+) ([^ ]+) [^"]+" (\d{3}) (\d+|-) "[^"]*" "([^"]*)"/.exec(line);
  if (!match) return null;
  return normalizeEvent({
    occurredAt: parseNginxDate(match[2]), host: 'legacy', ip: match[1], method: match[3],
    path: match[4], status: Number(match[5]), bytes: match[6] === '-' ? 0 : Number(match[6]),
    userAgent: match[7], country: 'XX'
  });
}

async function importFile(database, filePath) {
  const source = fs.createReadStream(filePath);
  const input = filePath.endsWith('.gz') ? source.pipe(zlib.createGunzip()) : source;
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  let batch = [], accepted = 0, rejected = 0;
  for await (const line of lines) {
    const event = parseCombinedLine(line);
    if (event) batch.push(event); else rejected += 1;
    if (batch.length >= 1000) { database.insertMany(batch); accepted += batch.length; batch = []; }
  }
  if (batch.length) { database.insertMany(batch); accepted += batch.length; }
  return { file: filePath, accepted, rejected };
}

if (process.argv[1] === new URL(import.meta.url).pathname.replace(/^\/(.:\/)/, '$1')) {
  if (!databasePath) throw new Error('OBSERVATORY_DB_PATH requis');
  const files = process.argv.slice(2);
  if (!files.length) throw new Error('Indique au moins un journal Nginx');
  const database = openDatabase(databasePath);
  try {
    for (const file of files) console.log(JSON.stringify(await importFile(database, file)));
  } finally { database.close(); }
}
