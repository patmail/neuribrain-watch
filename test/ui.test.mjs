import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const server = fs.readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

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
  assert.match(app, /eventSort/);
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
  assert.match(app, /const clusterColor = \['case'/);
  assert.match(app, /cluster: !demoMarkers/);
});

test('la demonstration expose des scenarios guidés avec analyse préchargée', () => {
  assert.match(app, /data-demo-scenario/);
  assert.match(app, /exploreScenario/);
  assert.match(app, /api\/demo\/scenarios/);
  assert.match(html, /id="ai-history"/);
  assert.match(html, /id="history-dialog"/);
});

test('la carte utilise une periode visuelle et sa legende comme filtre', () => {
  assert.match(html, /id="dashboard-filters"/);
  assert.match(app, /data-map-range/);
  assert.match(app, /data-map-custom-range/);
  assert.match(html, /id="period-dialog"/);
  assert.match(app, /<div class="map-stage"><div id="world-map"[^>]*><\/div>\$\{mapPeriodControls\(\)\}/);
  assert.match(css, /\.map-period \{ position: absolute;/);
  assert.match(css, /\.map-period \{[^}]*flex-direction: column;/);
  assert.match(server, /normalizeRange\(url\.searchParams\.get\('range'\)\)/);
  assert.match(app, /data-map-classification/);
  assert.match(app, /function applyMapClassificationFilter/);
  assert.match(app, /getSource\('traffic'\)\?\.setData\(visible\)/);
  assert.match(app, /Tout afficher/);
  assert.match(app, /filterHome\.hidden = true/);
  assert.doesNotMatch(app, /map-filter-slot[\s\S]{0,200}append\(filterBar\)/);
});

test('les vues métier ouvrent un troisième niveau actionnable', () => {
  assert.match(html, /id="signal-dialog"/);
  assert.match(app, /data-signal-open/);
  assert.match(app, /data-signal-ack-item/);
  assert.match(app, /data-signal-ack-all/);
  assert.match(app, /acknowledgedSignals/);
  assert.match(app, /signal-help/);
  assert.match(app, /function actionableSignalDisplay/);
  assert.match(app, /non pris en compte/);
  assert.match(app, /data-signal-item-open/);
  assert.match(app, /Pourquoi WATCH l’a signalé/);
  assert.match(app, /Journal des événements correspondants/);
  assert.match(app, /function signalRecommendations/);
  assert.match(app, /signalItemAcknowledged/);
  assert.match(server, /numericTime\('from'\)/);
  for (const topic of ['traffic', 'errors', 'latency', 'threats', 'automation', 'origins']) assert.match(app, new RegExp(`${topic}-`));
});

test('la veille GPT rassure et conserve la question en direct', () => {
  assert.match(html, /ai-prompt-preview/);
  assert.match(html, /GPT-5\.6 veille sur votre système/);
  assert.match(html, /Question en direct/);
  assert.match(html, /Planification des rapports/);
  assert.match(html, /id="ai-history"[^>]*>[\s\S]*?<span>Rapports<\/span>/);
  assert.match(html, /id="ai-reports"[^>]*>[\s\S]*?<span>Planifier<\/span>/);
  assert.match(html, /ai-send-button" type="button" disabled/);
});

test('les rapports dangereux restent visibles jusqu a leur acquittement', () => {
  assert.match(app, /pendingReports/);
  assert.match(app, /data-report-ack/);
  assert.match(app, /Prendre en compte/);
  assert.match(app, /reportAcknowledgementKey/);
  assert.match(app, /report-list/);
  assert.match(server, /analysis: cached\?\.analysis/);
  assert.match(app, /function currentWatchReport/);
  assert.match(app, /pendingDashboardSignals/);
  assert.match(app, /Exécuter ces actions/);
  assert.match(app, /Démonstration sécurisée/);
  assert.match(html, /id="action-dialog"/);
  assert.match(app, /function reportStatus/);
  for (const icon of ['octagon-alert', 'triangle-alert', 'circle-check', 'check-circle-2']) assert.match(app, new RegExp(icon));
  assert.match(css, /report-detail-head > \.report-row-status \{ align-self: start; \}/);
});

test('le compteur de carte ouvre le classement des pays', () => {
  assert.match(app, /updateCountryRanking/);
  assert.match(app, /countryFlag/);
  assert.match(app, /vendor\/flags/);
  assert.match(html, /id="country-dialog"/);
  assert.match(html, /Pays les plus actifs/);
});

test('l accueil se limite aux indicateurs puis a la carte', () => {
  assert.match(app, /if \(showMap\) return `\$\{metrics\}\$\{mapPanel\(\)\}`/);
  assert.match(app, /subject-grid/);
  for (const view of ['trafficView', 'errorsView', 'latencyView', 'threatsView', 'automationView', 'ipView']) assert.match(app, new RegExp(`function ${view}`));
});

test('les six tuiles ouvrent six pages metier sans les anciens filtres globaux', () => {
  for (const route of ['traffic', 'errors', 'latency', 'threats', 'automation', 'origins']) {
    assert.match(html, new RegExp(`data-view="${route}"`));
  }
  assert.match(app, /function periodNavigator/);
  assert.match(app, /data-subject-custom/);
  assert.match(html, /id="filters-home" hidden/);
});

test('les six vues metier utilisent une navigation de periode verticale', () => {
  assert.match(app, /const subjectViews = \['traffic', 'errors', 'latency', 'threats', 'automation', 'origins'\];/);
  assert.match(app, /classList\.toggle\('subject-view', subjectViews\.includes\(state\.view\)\)/);
  assert.match(css, /\.subject-view #view \{[^}]*grid-template-columns: 118px minmax\(0, 1fr\)/);
  assert.match(css, /\.subject-view \.subject-ranges \{[^}]*flex-direction: column/);
});

test('chaque indicateur expose une explication au survol et au clavier', () => {
  assert.match(app, /class="metric-help/);
  assert.match(app, /data-tooltip/);
  assert.match(app, /tabindex="0"/);
  assert.match(css, /home-metrics \.metric:first-child \.metric-help::after/);
});

test('les indicateurs d accueil utilisent des signaux actionnables et ouvrent leur détail', () => {
  for (const label of ['Trafic', 'Taux d’erreur', 'Latence p95', 'Menaces actives', 'Trafic automatisé', 'Nouvelles origines']) {
    assert.match(app, new RegExp(label));
  }
  assert.match(app, /data-metric-focus/);
  assert.match(app, /previous_total/);
  assert.match(app, /p95_ms/);
  assert.match(app, /automationView/);
  assert.match(app, /threatsView/);
});

test('la fiche IP place l analyse sous les indicateurs et filtre sa chronologie', () => {
  assert.match(app, /metricSection\.after\(analystSection\)/);
  assert.match(app, /id="ip-event-search"/);
  assert.match(app, /id="ip-event-sort"/);
  assert.match(app, /renderIpEvents/);
  assert.match(app, /candidate\.querySelector\('table'\)/);
});

test('les instances privee et de demonstration actualisent uniquement les donnees visibles', () => {
  assert.match(app, /function refreshLiveData/);
  assert.doesNotMatch(app, /liveRefreshBusy \|\| !state\.session\?\.demo/);
  assert.match(app, /api\('\/api\/session'\)/);
  assert.match(app, /updateSync\(session\.collector, session\.demo\)/);
  assert.match(app, /getSource\('traffic'\)\?\.setData/);
  assert.match(app, /setInterval\(refreshLiveData, 4000\)/);
  assert.doesNotMatch(app, /refreshLiveData[\s\S]{0,2500}load\(\)/);
  assert.match(app, /tone-warning/);
  assert.match(app, /tone-critical/);
});

test('les tuiles separent le live fixe des incidents archives', () => {
  assert.match(app, /const liveRange = '5m'/);
  assert.match(app, /liveDashboard/);
  assert.match(app, /data-live-value/);
  assert.match(app, /Incidents ouverts/);
  assert.match(app, /function topicIncidentStatus/);
  assert.match(app, /function signalIncidentStatus/);
  assert.match(app, /'backend-outage': 'errors-rate'/);
  assert.match(app, /reportTopics\(scenario\)\[0\] === topic/);
  assert.match(app, /signalIncidentStatus\(signal\)/);
  assert.match(app, /query\(\{ range: liveRange, classifications: allClassifications \}\)/);
  assert.match(app, /state\.liveDashboard \|\| api/);
  assert.match(app, /Graphiques et listes/);
  assert.doesNotMatch(app, /\['1h', 'Live'\]/);
  assert.match(css, /\.incident-strip/);
  assert.match(css, /\.signal-card > div \{[^}]*grid-template-rows/);
  assert.match(css, /\.metric-link \.incident-strip \{[^}]*margin-right: 18px/);
  assert.match(css, /\.subject-view main \{ padding-top: 12px; \}/);
  assert.match(css, /body\.overview-view, body\.subject-view \{ overflow-x: hidden; overflow-y: scroll; \}/);
  assert.match(server, /database\.getIpLocation\(ip\) \|\| geoLocator\.lookup\(ip\)/);
  assert.doesNotMatch(server, /demoLocation|startDemoLive|seedDemoData/);
});

test('le p99 ne parait pas plus sain que le p95 a valeur egale', () => {
  assert.match(app, /latencyTone\(s\.p99_ms, 700, 1500\)/);
  assert.match(app, /p99_ms \|\| 0\) >= 1500[\s\S]*p99_ms \|\| 0\) >= 700/);
});

test('l instance privee ne presente aucun rapport simule comme reel', () => {
  assert.match(app, /WATCH surveille vos données réelles/);
  assert.match(app, /Aucun rapport automatique enregistré/);
  assert.match(app, /Aucune tâche automatique ni donnée simulée n’est active/);
});

test('le bandeau de synchronisation reste masque pour agrandir la carte', () => {
  assert.match(app, /banner\.hidden = true/);
  assert.doesNotMatch(app, /banner\.hidden = false/);
  assert.match(app, /side-status/);
  assert.match(html, /id="server-health-chip"/);
  assert.match(app, /Serveur & collecte actifs/);
  assert.match(app, /Date\.now\(\) - Number\(collector\.lastCollectedAt\) > 30_000/);
});

test('la carte live est bornee et anime les nouvelles requetes', () => {
  assert.match(app, /maxBounds: \[\[-179\.8, -60\], \[179\.8, 82\]\]/);
  assert.match(app, /renderWorldCopies: false/);
  assert.match(app, /live-pulse-rings/);
  assert.match(app, /animateMapPulses\(state\.map, pulseFeatures\)/);
  assert.match(app, /worldGraticule/);
});

test('le fond cartographique decoupe les polygones a l antimeridien', () => {
  const mapEntry = fs.readFileSync(new URL('../scripts/map-entry.js', import.meta.url), 'utf8');
  assert.match(mapEntry, /splitWorldSeam/);
  assert.match(mapEntry, /clipVertical/);
});

test('le header WATCH ne propose plus de rechargement manuel', () => {
  assert.match(html, /WATCH Center/);
  assert.doesNotMatch(html, /id="refresh"/);
});

test('l accueil desktop tient dans le viewport et ses indicateurs sont navigables', () => {
  assert.match(css, /body\.overview-view, body\.subject-view \{ overflow-x: hidden; overflow-y: scroll; \}/);
  assert.match(css, /height: calc\(100vh - 76px\)/);
  assert.match(app, /data-metric-view/);
  assert.match(app, /data-metric-classification/);
  assert.match(app, /document\.body\.classList\.toggle\('overview-view'/);
});

test('une nouvelle analyse payante exige une confirmation explicite', () => {
  assert.match(html, /id="analysis-consent-dialog"/);
  assert.match(html, /Cette action peut engendrer des frais d’API/);
  assert.match(app, /function requestAnalysisConsent/);
  assert.match(app, /cost_confirmation: true/);
  assert.match(app, /classList\.contains\('cached'\).*loadCachedAnalysis/);
  assert.match(server, /Confirmation des frais API requise/);
  assert.match(server, /body\.cost_confirmation !== true/);
  assert.doesNotMatch(html, /sk-[A-Za-z0-9]/);
});
