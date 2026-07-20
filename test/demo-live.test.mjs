import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { openDatabase } from '../src/database.mjs';
import { createDemoLiveEvent, pruneDemoLive } from '../scripts/demo-producer-lib.mjs';

test('le flux live varie les natures sans utiliser de vraies adresses IP', () => {
  const events = Array.from({ length: 21 }, (_, index) => createDemoLiveEvent(index, 1_700_000_000_000 + index));
  assert.ok(new Set(events.map((event) => event.classification)).size >= 5);
  assert.equal(events.every((event) => /^(192\.0\.2|198\.51\.100|203\.0\.113)\./.test(event.ip)), true);
  assert.equal(events.every((event) => event.cfRay.startsWith('demo-live-')), true);
});

test('la purge live ne supprime jamais les evenements historiques', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-live-'));
  const database = openDatabase(path.join(directory, 'test.sqlite'));
  try {
    const now = 1_700_000_000_000;
    const oldLive = createDemoLiveEvent(1, now - 7 * 3600e3);
    const historic = { ...createDemoLiveEvent(2, now - 7 * 3600e3), cfRay: 'seed-history' };
    database.insertMany([oldLive, historic]);
    assert.equal(Number(pruneDemoLive(database, now)), 1);
    assert.equal(Number(database.raw.prepare('SELECT COUNT(*) count FROM events').get().count), 1);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
