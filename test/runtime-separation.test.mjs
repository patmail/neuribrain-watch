import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const server = fs.readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
const config = fs.readFileSync(new URL('../src/config.mjs', import.meta.url), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const producer = fs.readFileSync(new URL('../scripts/demo-producer-lib.mjs', import.meta.url), 'utf8');

test('le runtime WATCH ne charge ni seed ni producteur synthetique', () => {
  assert.doesNotMatch(server, /seed-demo|demo-producer|demoLocation|startDemoLive|demoSystemStatus/);
  assert.doesNotMatch(config, /OBSERVATORY_SEED_DEMO|seedDemo/);
  assert.doesNotMatch(packageJson.scripts.start, /seed|demo|produc/i);
  assert.match(server, /Metriques systeme indisponibles dans la demonstration/);
});

test('le producteur synthetique reste une commande explicite et separee', () => {
  assert.equal(packageJson.scripts['demo:produce'], 'node scripts/demo-producer.mjs');
  assert.doesNotMatch(producer, /\.unref\(\)/);
});
