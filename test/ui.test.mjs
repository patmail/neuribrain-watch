import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('les natures visibles sont selectionnees par defaut', () => {
  const inputs = [...html.matchAll(/name="classification"[^>]*>/g)].map((match) => match[0]);
  assert.equal(inputs.length, 5);
  assert.equal(inputs.every((input) => input.includes(' checked')), true);
});

test('la page ne recharge plus globalement toutes les trente secondes', () => {
  assert.equal(app.includes('setInterval(() => { state.session = null; load(); }, 30000)'), false);
});

test('le journal expose le domaine et les commandes de tri', () => {
  assert.match(app, /data-event-sort/);
  assert.match(app, /site-badge/);
  assert.match(app, /sort: state\.eventSort/);
});
