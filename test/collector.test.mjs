import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCollector, parseJsonLines } from '../src/collector.mjs';

test('le parseur rejette une ligne invalide sans perdre les autres', () => {
  const result = parseJsonLines('{"path":"/","status":200}\nnot-json\n{"path":"/.env?secret=1","status":404}\n');
  assert.equal(result.events.length, 2);
  assert.equal(result.rejected, 1);
  assert.equal(result.events[1].path, '/.env');
  assert.equal(result.events[1].classification, 'scanner');
});

test('le collecteur ignore le trafic du dashboard Watch', async (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-collector-test-'));
  const logPath = path.join(directory, 'access.log');
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.writeFileSync(logPath, [
    JSON.stringify({ host: 'watch.neuribrain.com', ip: '192.0.2.1', path: '/api/dashboard', status: 200 }),
    JSON.stringify({ host: 'neuribrain.com', ip: '192.0.2.55', path: '/api/duplicate/version', status: 200 }),
    JSON.stringify({ host: 'neuribrain.com', ip: '192.0.2.9', path: '/health', status: 200, userAgent: 'Neuribrain-Infra-Audit/1.0' }),
    JSON.stringify({ host: 'neuribrain.com', ip: '192.0.2.2', path: '/loto/', status: 200 })
  ].join('\n') + '\n');
  const metadata = new Map();
  const inserted = [];
  const database = {
    getMeta: (key) => metadata.get(key),
    setMeta: (key, value) => metadata.set(key, String(value)),
    insertMany: (events) => inserted.push(...events)
  };
  const collector = createCollector({ database, logPath, ignoredHosts: ['watch.neuribrain.com'], ignoredIps: ['192.0.2.55'], ignoredUserAgents: ['Neuribrain-Infra-Audit/1.0'] });
  await collector.collect();
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].host, 'neuribrain.com');
  assert.equal(collector.state.ignored, 3);
});
