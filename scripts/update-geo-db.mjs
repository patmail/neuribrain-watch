import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { open } from 'maxmind';

const target = process.env.OBSERVATORY_GEO_DB;
if (!target) throw new Error('OBSERVATORY_GEO_DB est requis');

const now = new Date();
const release = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
const url = `https://download.db-ip.com/free/dbip-city-lite-${release}.mmdb.gz`;
const directory = path.dirname(target);
const archive = `${target}.download`;
const candidate = `${target}.new`;
fs.mkdirSync(directory, { recursive: true, mode: 0o750 });

async function sha1(file) {
  const hash = crypto.createHash('sha1');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

try {
  const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(120000) });
  if (!response.ok || !response.body) throw new Error(`Telechargement DB-IP impossible (${response.status})`);
  await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(archive, { mode: 0o640 }));

  await pipeline(fs.createReadStream(archive), createGunzip(), fs.createWriteStream(candidate, { mode: 0o640 }));
  const digest = await sha1(candidate);
  const expected = (process.env.DBIP_EXPECTED_SHA1 || '').toLowerCase();
  if (expected && digest !== expected) throw new Error('Empreinte SHA-1 DB-IP inattendue');

  const reader = await open(candidate);
  if (!reader.get('8.8.8.8')) throw new Error('Base MMDB illisible');
  fs.renameSync(candidate, target);
  console.log(JSON.stringify({ release, bytes: fs.statSync(target).size, sha1: digest }));
} finally {
  fs.rmSync(archive, { force: true });
  fs.rmSync(candidate, { force: true });
}
