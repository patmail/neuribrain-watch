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

test('le graphique expose cinq series, des axes et des infobulles accessibles', () => {
  for (const name of ['human', 'robot', 'scanner', 'automation', 'error']) assert.match(app, new RegExp(`className: '${name}'`));
  assert.match(app, /chart-axis-label/);
  assert.match(app, /chart-tooltip/);
  assert.match(app, /requêtes \/ intervalle/);
});

test('la carte utilise le rendu vectoriel local et des marqueurs detailles en demonstration', () => {
  assert.match(html, /maplibre-gl\.css/);
  assert.match(app, /clusterRadius/);
  assert.match(app, /Natural Earth · rendu local/);
  assert.doesNotMatch(html, /leaflet\.css/);
  assert.match(app, /clusterProperties/);
  assert.match(app, /singleColor/);
  assert.match(app, /cluster: !demoMarkers/);
});

test('la demonstration expose des scenarios guidés avec analyse préchargée', () => {
  assert.match(app, /data-demo-scenario/);
  assert.match(app, /exploreScenario/);
  assert.match(app, /api\/demo\/scenarios/);
  assert.match(html, /id="ai-history"/);
  assert.match(html, /id="history-dialog"/);
});

test('les filtres rejoignent la carte sur la vue ensemble', () => {
  assert.match(html, /id="dashboard-filters"/);
  assert.match(app, /id="map-filter-slot"/);
  assert.match(app, /append\(filterBar\)/);
});

test('le futur assistant GPT dispose de son emplacement sans interaction active', () => {
  assert.match(html, /ai-prompt-preview/);
  assert.match(html, /Interrogez vos données avec GPT-5\.6/);
  assert.match(html, /ai-prompt-button" type="button" disabled/);
});

test('l accueil se limite aux indicateurs puis a la carte', () => {
  assert.match(app, /if \(showMap\) return `\$\{metrics\}\$\{mapPanel\(\)\}`/);
  assert.match(app, /traffic-layout/);
  assert.match(app, /ip-view-layout/);
});

test('chaque indicateur expose une explication au survol et au clavier', () => {
  assert.match(app, /class="metric-help/);
  assert.match(app, /data-tooltip/);
  assert.match(app, /tabindex="0"/);
});

test('la fiche IP place l analyse sous les indicateurs et filtre sa chronologie', () => {
  assert.match(app, /metricSection\.after\(analystSection\)/);
  assert.match(app, /id="ip-event-search"/);
  assert.match(app, /id="ip-event-sort"/);
  assert.match(app, /renderIpEvents/);
  assert.match(app, /candidate\.querySelector\('table'\)/);
});

test('la demonstration actualise uniquement les donnees visibles en direct', () => {
  assert.match(app, /function refreshLiveData/);
  assert.match(app, /getSource\('traffic'\)\?\.setData/);
  assert.match(app, /setInterval\(refreshLiveData, 4000\)/);
  assert.doesNotMatch(app, /refreshLiveData[\s\S]{0,2500}load\(\)/);
  assert.match(app, /tone-warning/);
  assert.match(app, /tone-critical/);
});
