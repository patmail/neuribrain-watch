const allClassifications = ['unknown', 'robot', 'scanner', 'automation', 'error'];
const subjectViews = ['traffic', 'errors', 'latency', 'threats', 'automation', 'origins'];
const liveRange = '5m';
const reportAcknowledgementKey = 'neuribrain-watch-acknowledged-reports-v1';
const signalAcknowledgementKey = 'neuribrain-watch-acknowledged-signals-v1';
function readAcknowledgedReports() {
  try { return new Set(JSON.parse(localStorage.getItem(reportAcknowledgementKey) || '[]').filter((value) => typeof value === 'string')); }
  catch { return new Set(); }
}
function readAcknowledgedSignals() {
  try { return new Set(JSON.parse(localStorage.getItem(signalAcknowledgementKey) || '[]').filter((value) => typeof value === 'string')); }
  catch { return new Set(); }
}
const state = { view: location.hash.slice(1) || 'overview', range: '24h', host: '', classifications: [...allClassifications], search: '', eventSort: 'occurred_at', eventOrder: 'desc', dashboard: null, liveDashboard: null, session: null, scenarios: null, map: null, mapGeojson: null, analysisTarget: null, pendingAnalysisConsent: null, acknowledgedReports: readAcknowledgedReports(), acknowledgedSignals: readAcknowledgedSignals(), activeSignal: '', activeSignalItem: '', signalSourceEvents: [], signalSourceLoading: false, focus: '' };
const titles = {
  overview: ['WATCH Center', 'Veille intelligente'],
  traffic: ['Trafic', 'Charge et évolution des requêtes'],
  errors: ['Erreurs', 'Impact, codes et chemins défaillants'],
  latency: ['Latence', 'Temps de réponse et points de ralentissement'],
  threats: ['Menaces', 'Signaux prioritaires et sources à examiner'],
  automation: ['Automatisation', 'Robots, crawlers et clients techniques'],
  origins: ['Origines', 'Sources nouvelles, actives et géographiques']
};
const labels = { human: 'Humain', unknown: 'Humain', robot: 'Robot', scanner: 'Suspect', automation: 'Automatisation', error: 'Erreur' };
const icons = { traffic: 'activity', origins: 'network', automation: 'bot', threats: 'shield-alert', errors: 'triangle-alert', latency: 'timer' };
const view = document.querySelector('#view');
const number = new Intl.NumberFormat('fr-FR');
const bytes = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
const countries = new Intl.DisplayNames(['fr'], { type: 'region' });
const deviceLabels = { desktop: 'PC', mobile: 'Mobile', tablet: 'Tablette', technical: 'Client technique', unknown: 'Inconnu' };
const appBase = new URL('.', document.baseURI).pathname.replace(/\/$/, '');
const presetRanges = new Set(['1h', '6h', '24h', '7d', '30d', '90d', '365d']);
let customPeriodUnit = 'd';

function esc(value) { return String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]); }
function fmtDate(value, options = {}) {
  const { short, ...formatOptions } = options;
  const defaults = short ? {} : { dateStyle: 'short', timeStyle: 'short' };
  return new Intl.DateTimeFormat('fr-FR', { ...defaults, ...formatOptions }).format(new Date(Number(value)));
}
function fmtBytes(value) { const units = ['o', 'Ko', 'Mo', 'Go', 'To']; let v = Number(value) || 0; let i = 0; while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; } return `${bytes.format(v)} ${units[i]}`; }
function rangeParts(value) {
  const match = String(value || '').match(/^(\d+)(m|h|d|mo)$/);
  return match ? { amount: Number(match[1]), unit: match[2] } : { amount: 24, unit: 'h' };
}
function rangeDurationMs(value) {
  const { amount, unit } = rangeParts(value);
  return amount * ({ m: 60e3, h: 3600e3, d: 86400e3, mo: 2592000e3 }[unit]);
}
function rangeLabel(value) {
  const { amount, unit } = rangeParts(value);
  const labelsByUnit = { m: ['minute', 'minutes'], h: ['heure', 'heures'], d: ['jour', 'jours'], mo: ['mois', 'mois'] };
  return `${number.format(amount)} ${labelsByUnit[unit][amount > 1 ? 1 : 0]}`;
}
function syncRangeControl() {
  const select = document.querySelector('#range');
  const custom = document.querySelector('#range-custom-option');
  if (!select || !custom) return;
  if (presetRanges.has(state.range)) {
    custom.hidden = true;
    custom.value = '';
  } else {
    custom.hidden = false;
    custom.value = state.range;
    custom.textContent = `Personnalisée · ${rangeLabel(state.range)}`;
  }
  select.value = state.range;
}
function formatBucket(value) {
  const minutes = Number(value) / 60000;
  if (minutes < 60) return `de ${number.format(minutes)} min`;
  const hours = minutes / 60;
  if (hours < 24) return `de ${number.format(hours)} h`;
  return `de ${number.format(hours / 24)} j`;
}
function countryName(code) { try { return countries.of(code) || code || 'Pays inconnu'; } catch { return code || 'Pays inconnu'; } }
function deviceName(client) { return deviceLabels[client?.type] || deviceLabels.unknown; }
function deviceDetail(client) { return [client?.browser, client?.os, client?.model].filter(Boolean).join(' · '); }
function siteName(host) {
  const value = String(host || '').toLowerCase();
  if (value === 'neuribrain.com' || value.endsWith('.neuribrain.com')) return 'Neuribrain';
  if (value === 'truemoment.fr' || value.endsWith('.truemoment.fr')) return 'TrueMoment';
  return host || 'Inconnu';
}
function locationName(item) {
  const location = item.location;
  if (!location) return countryName(item.country);
  return [location.city, location.region, location.countryName || countryName(location.countryCode || item.country)].filter(Boolean).join(', ');
}
function query(extra = {}) {
  const { classifications, classification, ...values } = extra;
  const params = new URLSearchParams({ range: state.range, ...values });
  if (state.host) params.set('host', state.host);
  const selected = classifications ?? (classification ? [classification] : state.classifications);
  for (const value of selected) params.append('classification', value);
  return params;
}
async function api(path, options = {}) {
  const headers = { accept: 'application/json', ...(options.headers || {}) };
  if (options.method && !['GET', 'HEAD'].includes(options.method)) headers['x-csrf-token'] = state.session?.csrfToken || '';
  const endpoint = path.startsWith('/api/') ? `${appBase}${path}` : path;
  const response = await fetch(endpoint, { ...options, headers, cache: 'no-store' });
  if (!response.ok) {
    let detail = '';
    try { detail = String((await response.json())?.error || '').slice(0, 160); } catch {}
    const error = new Error(detail || (response.status === 401 ? 'Session refusee' : response.status === 403 ? 'Modification refusee' : 'Donnees indisponibles'));
    error.status = response.status;
    throw error;
  }
  return response.json();
}
function hideAuthGate() {
  document.querySelector('#auth-gate').hidden = true;
  document.body.classList.remove('auth-checking', 'auth-required');
}
async function showAuthGate() {
  document.body.classList.remove('auth-checking');
  document.body.classList.add('auth-required');
  const gate = document.querySelector('#auth-gate');
  gate.hidden = false;
  let status = null;
  try {
    const response = await fetch(`${appBase}/api/auth/status`, { headers: { accept: 'application/json' }, cache: 'no-store' });
    if (response.ok) status = await response.json();
  } catch { /* Le formulaire explique comment retenter depuis le VPS. */ }
  const feedback = document.querySelector('#auth-feedback');
  const description = document.querySelector('#auth-description');
  if (status?.pairing?.available) {
    const remaining = Math.max(1, Math.ceil((Number(status.pairing.expiresAt) - Date.now()) / 60_000));
    description.textContent = `Le code console est disponible pendant encore environ ${remaining} minute${remaining > 1 ? 's' : ''}. Il ne pourra servir qu\u2019une seule fois.`;
    feedback.textContent = `${status.pairing.attemptsRemaining} tentative${status.pairing.attemptsRemaining > 1 ? 's' : ''} restante${status.pairing.attemptsRemaining > 1 ? 's' : ''}.`;
  } else {
    description.textContent = 'Aucun code valide n\u2019est actuellement disponible. G\u00e9n\u00e9rez un nouvel appairage depuis la console du VPS.';
    feedback.textContent = 'Le dashboard reste verrouill\u00e9.';
  }
  document.querySelector('#auth-code').focus();
  activateIcons();
}
function activateIcons() {
  try {
    const kit = globalThis.lucide;
    if (kit?.createIcons && kit?.icons) kit.createIcons({ icons: kit.icons, attrs: { 'aria-hidden': 'true' } });
  } catch (error) {
    console.warn('icons-unavailable', error?.message || 'unknown');
  }
}

function metric(label, value, detail, icon, tone = '', help = detail, key = '') {
  const targets = {
    traffic: ['traffic', '', 'traffic'], origins: ['origins', '', 'origins'], automation: ['automation', '', 'automation'],
    threats: ['threats', '', 'threats'], errors: ['errors', '', 'errors'], latency: ['latency', '', 'latency']
  };
  const metricKey = key;
  const metricTone = tone || (metricKey ? state.metricTones?.[metricKey] : '');
  const incident = metricKey ? topicIncidentStatus(metricKey) : null;
  const target = metricKey ? targets[metricKey] : null;
  const navigation = target ? `role="button" tabindex="0" data-metric-view="${target[0]}" ${target[1] ? `data-metric-classification="${target[1]}"` : ''} data-metric-focus="${target[2]}" aria-label="${esc(label)}, ouvrir le détail"` : '';
  return `<article class="metric ${metricTone ? `tone-${metricTone}` : ''} ${target ? 'metric-link' : ''}" ${metricKey ? `data-metric="${esc(metricKey)}"` : ''} ${navigation}><div class="metric-head"><span>${esc(label)}</span><span class="metric-help" tabindex="0" data-tooltip="${esc(help)}" aria-label="${esc(help)}"><i data-lucide="${icon}"></i></span></div>${metricKey ? '<span class="live-window"><i></i>Live 5 min</span>' : ''}<strong data-live-value>${esc(value)}</strong><small data-live-detail>${esc(detail)}</small>${incident ? `<div class="incident-strip tone-${incident.tone}" data-incident-count="${incident.count}"><span>Incidents ouverts</span><b>${number.format(incident.count)}</b></div>` : ''}${target ? '<i class="metric-arrow" data-lucide="chevron-right"></i>' : ''}</article>`;
}

function rawMetricTones(data) {
  const s = data.summary;
  const totals = (data.timeline || []).map((row) => Number(row.humans || 0) + Number(row.robots || 0) + Number(row.scanners || 0) + Number(row.automations || 0) + Number(row.errors || 0));
  const sorted = [...totals].sort((a, b) => a - b), median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  const peakRatio = median ? Math.max(...totals) / median : 1;
  const ratio = (value) => Number(value || 0) / Math.max(1, Number(s.total || 0));
  const trafficDelta = Number(s.previous_total || 0) ? (Number(s.total || 0) - Number(s.previous_total)) / Number(s.previous_total) : 0;
  return {
    traffic: peakRatio >= 4 || Math.abs(trafficDelta) >= 1 ? 'critical' : peakRatio >= 2 || Math.abs(trafficDelta) >= .4 ? 'warning' : 'good',
    origins: Number(s.new_origins || 0) >= Math.max(20, Number(s.unique_ips || 0) * .35) ? 'warning' : 'good',
    automation: ratio(Number(s.robots || 0) + Number(s.automations || 0)) >= .65 ? 'critical' : ratio(Number(s.robots || 0) + Number(s.automations || 0)) >= .35 ? 'warning' : 'good',
    threats: ratio(s.scanners) >= .12 ? 'critical' : ratio(s.scanners) >= .03 ? 'warning' : 'good',
    errors: ratio(s.errors) >= .05 ? 'critical' : ratio(s.errors) >= .01 ? 'warning' : 'good',
    latency: Number(s.p95_ms || 0) >= 1500 ? 'critical' : Number(s.p95_ms || 0) >= 700 ? 'warning' : 'good'
  };
}

function reportTone(scenario) {
  const severity = String(scenario?.analysis?.severity || '').toLowerCase();
  if (severity === 'critique' || severity === 'élevée') return 'critical';
  if (severity === 'modérée') return 'warning';
  return 'good';
}

function dangerousReports() {
  return (state.scenarios?.scenarios || []).filter((scenario) => ['critical', 'warning'].includes(reportTone(scenario)));
}

function pendingReports() {
  return dangerousReports().filter((scenario) => !state.acknowledgedReports.has(scenario.id));
}

function reportTopics(scenario) {
  const topics = {
    'night-scanner': ['threats'],
    'backend-outage': ['errors', 'latency'],
    'distributed-scraping': ['automation']
  };
  return Array.isArray(scenario?.topics) ? scenario.topics : (topics[scenario?.id] || []);
}

function reportPrimarySignal(scenario) {
  const signals = {
    'night-scanner': 'threats-active',
    'backend-outage': 'errors-rate',
    'distributed-scraping': 'automation-share'
  };
  return typeof scenario?.primarySignal === 'string' ? scenario.primarySignal : (signals[scenario?.id] || '');
}

function incidentStatus(reports) {
  const tone = reports.some((scenario) => reportTone(scenario) === 'critical') ? 'critical' : reports.length ? 'warning' : 'good';
  return { count: reports.length, tone };
}

function topicIncidentStatus(topic) {
  return incidentStatus(pendingReports().filter((scenario) => reportTopics(scenario)[0] === topic));
}

function signalIncidentStatus(signal) {
  return incidentStatus(pendingReports().filter((scenario) => reportPrimarySignal(scenario) === signal));
}

function pendingDashboardSignals(data = state.liveDashboard) {
  if (!data?.summary) return [];
  const tones = rawMetricTones(data);
  return Object.entries(primaryTopicSignal).flatMap(([topic, signal]) => tones[topic] === 'good'
    ? []
    : [{ topic, signal, items: signalInvestigation(signal, data).items.filter((item) => item.severity !== 'good'), tone: tones[topic] }]);
}

function currentWatchReport() {
  const alerts = pendingDashboardSignals();
  if (!alerts.length) return null;
  const critical = alerts.some((alert) => alert.tone === 'critical');
  const facts = alerts.map((alert) => {
    const dossier = signalInvestigation(alert.signal, state.liveDashboard);
    return `${dossier.title} : seuil d’alerte dépassé, détail disponible en temps réel dans l’indicateur associé`;
  });
  return {
    id: 'watch-current-summary', badge: 'Analyse continue', icon: critical ? 'shield-alert' : 'triangle-alert',
    title: 'Synthèse de la veille actuelle', summary: `GPT-5.6 a regroupé ${alerts.length} indicateur${alerts.length > 1 ? 's' : ''} nécessitant votre attention.`,
    eventCount: Number(state.liveDashboard?.summary?.total || 0), analyzedAt: Date.now(), liveSummary: true,
    analysis: {
      severity: critical ? 'critique' : 'modérée', confidence: 'élevée', verdict: critical ? 'Anomalies prioritaires détectées' : 'Points de vigilance détectés',
      summary: 'Cette synthèse relie directement les alertes du WATCH Center aux preuves disponibles dans les écrans détaillés.', facts,
      impact: critical ? 'Au moins un indicateur dépasse un seuil critique et mérite une vérification immédiate.' : 'Les seuils de vigilance sont dépassés sans preuve d’une interruption générale du service.',
      recommendation: 'Examiner chaque indicateur signalé, confirmer la cause dans le journal associé, puis appliquer uniquement les actions validées avec contrôle et possibilité de retour arrière.'
    }
  };
}

function reportCatalog() {
  const scenarios = [...(state.scenarios?.scenarios || [])];
  const current = currentWatchReport();
  return current ? [current, ...scenarios] : scenarios;
}

function reportStatus(tone, acknowledged = false) {
  const label = acknowledged ? 'Pris en compte' : tone === 'critical' ? 'Prioritaire' : tone === 'warning' ? 'À surveiller' : 'RAS';
  const icon = acknowledged ? 'check-circle-2' : tone === 'critical' ? 'octagon-alert' : tone === 'warning' ? 'triangle-alert' : 'circle-check';
  return `<span class="report-row-status"><i data-lucide="${icon}"></i>${label}</span>`;
}

function saveAcknowledgedReports() {
  try { localStorage.setItem(reportAcknowledgementKey, JSON.stringify([...state.acknowledgedReports])); } catch { /* Demo acknowledgement remains in memory. */ }
}

function updateAiWatch() {
  const banner = document.querySelector('#ai-prompt-preview');
  const title = document.querySelector('#ai-watch-title');
  const detail = document.querySelector('#ai-watch-detail');
  if (!banner || !title || !detail) return;
  if (!state.session?.demo) {
    banner.classList.remove('tone-warning', 'tone-critical');
    banner.classList.add('tone-good');
    title.textContent = 'WATCH surveille vos données réelles';
    detail.textContent = 'Les indicateurs sont calculés en direct à partir des journaux de votre VPS.';
    return;
  }
  const dashboardSignals = pendingDashboardSignals();
  const storedReports = pendingReports();
  const attentionCount = dashboardSignals.length + storedReports.length;
  const watchTone = dashboardSignals.some((signal) => signal.tone === 'critical') || storedReports.some((report) => reportTone(report) === 'critical')
    ? 'critical' : attentionCount ? 'warning' : 'good';
  banner.classList.remove('tone-good', 'tone-warning', 'tone-critical');
  banner.classList.add(`tone-${watchTone}`);
  title.textContent = attentionCount
    ? `GPT-5.6 veille : ${attentionCount} point${attentionCount > 1 ? 's' : ''} à examiner`
    : 'GPT-5.6 veille : votre système est sous contrôle';
  detail.textContent = attentionCount
    ? `${dashboardSignals.length} indicateur${dashboardSignals.length > 1 ? 's' : ''} actif${dashboardSignals.length > 1 ? 's' : ''} et ${storedReports.length} rapport${storedReports.length > 1 ? 's' : ''} mémorisé${storedReports.length > 1 ? 's' : ''} demandent votre attention.`
    : 'Tous les rapports prioritaires ont été consultés et pris en compte.';
}

function chart(rows) {
  if (!rows.length) return '<div class="empty">Aucune activite sur cette periode</div>';
  const width = 920, height = 270, left = 54, right = 16, top = 14, bottom = 42;
  const series = [
    { classification: 'unknown', key: 'humans', label: 'Humain', className: 'human' },
    { classification: 'robot', key: 'robots', label: 'Robot', className: 'robot' },
    { classification: 'scanner', key: 'scanners', label: 'Suspect', className: 'scanner' },
    { classification: 'automation', key: 'automations', label: 'Automatisation', className: 'automation' },
    { classification: 'error', key: 'errors', label: 'Erreur', className: 'error' }
  ].filter((item) => state.classifications.includes(item.classification));
  const maxValue = Math.max(1, ...rows.flatMap((row) => series.map((item) => Number(row[item.key] || 0))));
  const magnitude = 10 ** Math.floor(Math.log10(maxValue));
  const step = Math.max(1, Math.ceil(maxValue / magnitude / 4) * magnitude);
  const yMax = Math.ceil(maxValue / step) * step;
  const x = (index) => left + index * (width - left - right) / Math.max(1, rows.length - 1);
  const y = (value) => top + (yMax - Number(value || 0)) * (height - top - bottom) / yMax;
  const yTicks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, index) => index * step);
  const xIndexes = [...new Set(Array.from({ length: Math.min(6, rows.length) }, (_, index) => Math.round(index * (rows.length - 1) / Math.max(1, Math.min(6, rows.length) - 1))))];
  const duration = rangeDurationMs(state.range);
  const xLabel = (value) => new Intl.DateTimeFormat('fr-FR', duration <= 21600e3
    ? { hour: '2-digit', minute: '2-digit' }
    : duration <= 604800e3
      ? { weekday: 'short', hour: '2-digit' }
      : { day: '2-digit', month: 'short' }).format(new Date(Number(value)));
  const yGrid = yTicks.map((value) => `<g><line class="chart-grid" x1="${left}" y1="${y(value)}" x2="${width - right}" y2="${y(value)}"/><text class="chart-axis-label" x="${left - 9}" y="${y(value) + 4}" text-anchor="end">${number.format(value)}</text></g>`).join('');
  const xGrid = xIndexes.map((index) => `<g><line class="chart-tick" x1="${x(index)}" y1="${height - bottom}" x2="${x(index)}" y2="${height - bottom + 5}"/><text class="chart-axis-label" x="${x(index)}" y="${height - 16}" text-anchor="middle">${esc(xLabel(rows[index].bucket))}</text></g>`).join('');
  const paths = series.map((item) => `<polyline class="chart-series ${item.className}" points="${rows.map((row, index) => `${x(index)},${y(row[item.key])}`).join(' ')}"/>`).join('');
  const targets = series.flatMap((item) => rows.map((row, index) => `<circle class="chart-target" cx="${x(index)}" cy="${y(row[item.key])}" r="7" tabindex="0" data-series="${esc(item.label)}" data-value="${Number(row[item.key] || 0)}" data-time="${Number(row.bucket)}"><title>${esc(item.label)} : ${number.format(row[item.key] || 0)} requêtes · ${esc(xLabel(row.bucket))}</title></circle>`)).join('');
  return `<div class="chart-shell"><svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="activity-chart-title activity-chart-desc"><title id="activity-chart-title">Requêtes par nature dans le temps</title><desc id="activity-chart-desc">Séries humaines, robots, suspectes, automatisées et erreurs selon les filtres actifs.</desc>${yGrid}${xGrid}<line class="chart-axis" x1="${left}" y1="${top}" x2="${left}" y2="${height - bottom}"/><line class="chart-axis" x1="${left}" y1="${height - bottom}" x2="${width - right}" y2="${height - bottom}"/>${paths}${targets}<text class="chart-unit" x="${left}" y="10">requêtes / intervalle</text></svg><div class="chart-tooltip" role="status" hidden></div></div><div class="chart-legend">${series.map((item) => `<span class="${item.className}">${item.label}</span>`).join('')}</div>`;
}

function distribution(rows) {
  const max = Math.max(1, ...rows.map((row) => Number(row.count)));
  return `<div class="distribution">${rows.map((row) => `<div class="bar-row"><span>${esc(labels[row.name] || row.name)}</span><div class="track"><div class="fill ${esc(row.name)}" style="width:${Math.max(2, Number(row.count) / max * 100)}%"></div></div><strong>${number.format(row.count)}</strong></div>`).join('')}</div>`;
}

function risk(value) { const score = Number(value); return `<span class="${score >= 70 ? 'risk-high' : score >= 30 ? 'risk-mid' : ''}">${score}</span>`; }
function status(value) { return `<span class="status ${esc(value)}">${esc(labels[value] || value)}</span>`; }
function ipIdentity(item, compact = false) {
  const label = item.label ? `<strong class="ip-tag">${esc(item.label)}</strong>` : '';
  const address = `<button class="ip-button" data-ip="${esc(item.ip)}">${esc(item.ip || 'inconnue')}</button>`;
  return `<span class="ip-identity ${compact ? 'compact' : ''}">${label}${address}</span>`;
}
function sortHeader(key, label, className = '') {
  const active = state.eventSort === key;
  const direction = active ? state.eventOrder : 'none';
  const icon = active ? (state.eventOrder === 'asc' ? 'arrow-up' : 'arrow-down') : 'arrow-up-down';
  return `<th class="${className}" aria-sort="${direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none'}"><button class="sort-button" type="button" data-event-sort="${key}"><span>${label}</span><i data-lucide="${icon}"></i></button></th>`;
}

function eventRows(events, analyzable = false, sortable = false) {
  const analysisHeader = analyzable ? '<th>Analyse</th>' : '';
  const analysisButton = (event) => {
    const cached = Boolean(event.analysis_cached);
    const label = cached ? 'Voir' : 'Analyser';
    const title = cached ? 'Voir l’analyse mémorisée' : 'Analyser cette requête avec Bernard';
    const enabled = state.session?.analyst?.configured && (!state.session?.demo || cached);
    return `<button class="analysis-button ${cached ? 'cached' : ''}" type="button" data-analysis-event="${esc(event.id)}" ${enabled ? '' : 'disabled'} title="${title}"><i data-lucide="${cached ? 'file-search' : 'sparkles'}"></i><span>${label}</span></button>`;
  };
  const analysisCell = (event) => analyzable ? `<td>${analysisButton(event)}</td>` : '';
  const analysisMobile = (event) => analyzable ? analysisButton(event) : '';
  const header = sortable
    ? `${sortHeader('occurred_at', 'Heure')}${sortHeader('host', 'Domaine')}${sortHeader('classification', 'Nature')}${sortHeader('ip', 'Identité IP')}${sortHeader('user_agent', 'Appareil')}${sortHeader('path', 'Requete')}${sortHeader('status', 'Code')}${sortHeader('request_ms', 'Temps', 'num')}${sortHeader('risk_score', 'Risque', 'num')}`
    : '<th>Heure</th><th>Domaine</th><th>Nature</th><th>Identité IP</th><th>Appareil</th><th>Requete</th><th>Code</th><th class="num">Temps</th><th class="num">Risque</th>';
  const table = `<div class="table-wrap desktop-table"><table><thead><tr>${header}${analysisHeader}</tr></thead><tbody>${events.map((event) => `<tr><td>${fmtDate(event.occurred_at, { short: true, hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td><td><span class="site-badge" title="${esc(event.host)}">${esc(siteName(event.host))}</span></td><td>${status(event.classification)}</td><td>${ipIdentity(event)}</td><td>${esc(deviceName(event.client))}</td><td><code>${esc(event.method)} ${esc(event.path)}</code></td><td>${esc(event.status)}</td><td class="num">${number.format(event.request_ms)} ms</td><td class="num">${risk(event.risk_score)}</td>${analysisCell(event)}</tr>`).join('')}</tbody></table></div>`;
  const mobile = `<div class="mobile-events">${events.map((event) => `<article class="event-card"><header>${status(event.classification)}<time>${fmtDate(event.occurred_at, { short: true, hour: '2-digit', minute: '2-digit' })}</time></header><div class="event-site"><span class="site-badge" title="${esc(event.host)}">${esc(siteName(event.host))}</span></div><code>${esc(event.method)} ${esc(event.path)}</code><div class="event-meta">${ipIdentity(event)}<span>${esc(deviceName(event.client))}</span><span>HTTP ${esc(event.status)}</span><span>${number.format(event.request_ms)} ms</span><span>Risque ${esc(event.risk_score)}</span></div>${analysisMobile(event)}</article>`).join('')}</div>`;
  return table + mobile;
}

function analysisList(items) {
  return items?.length ? `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : '<p class="analysis-muted">Aucun élément notable.</p>';
}

function renderAnalysisReport(payload, target) {
  const report = payload.analysis;
  const sources = report.sources?.length ? `<div class="analysis-sources"><h3>Sources réseau</h3>${report.sources.map((source) => `<a href="${esc(source.url)}" target="_blank" rel="noreferrer">${esc(source.title)}</a>`).join('')}</div>` : '';
  const scope = target.kind === 'ip' ? `IP complète · période ${esc(target.range)}` : 'Requête précise';
  const refresh = target.kind === 'ip'
    ? `data-analysis-ip="${esc(target.ip)}" data-analysis-range="${esc(target.range)}" data-analysis-refresh="true"`
    : `data-analysis-event="${esc(target.id)}" data-analysis-refresh="true"`;
  const stale = payload.stale ? '<div class="analysis-stale"><strong>Données plus récentes disponibles</strong><span>Ce rapport reste consultable, mais de nouvelles requêtes sont arrivées sur la période. Actualise-le pour les intégrer.</span></div>' : '';
  const remediation = report.recommendation ? `<div class="analysis-remediation"><span>GPT-5.6 propose une remédiation contrôlée</span><button class="command-button action-command" type="button" data-action-title="${esc(report.verdict)}" data-action-text="${esc(report.recommendation)}"><i data-lucide="wand-sparkles"></i>Exécuter ces actions</button></div>` : '';
  return `<div class="analysis-report">${remediation}
    <div class="analysis-scope">${scope}</div>${stale}
    <div class="analysis-verdict"><div><span class="analysis-severity ${esc(report.severity)}">${esc(report.severity)}</span><h3>${esc(report.verdict)}</h3><p>${esc(report.summary)}</p></div><span class="confidence">Confiance ${esc(report.confidence)}</span></div>
    <div class="analysis-grid"><section><h3>Faits déterminants</h3>${analysisList(report.facts)}</section><section><h3>Contradictions</h3>${analysisList(report.contradictions)}</section><section><h3>Hypothèses</h3>${analysisList(report.hypotheses)}</section><section><h3>Contexte réseau</h3><p>${esc(report.network_context)}</p></section></div>
    <div class="analysis-conclusion"><section><h3>Impact observé</h3><p>${esc(report.impact)}</p></section><section><h3>Action recommandée</h3><p>${esc(report.recommendation)}</p></section></div>
    <details><summary>Limites de l’analyse</summary>${analysisList(report.limitations)}</details>${sources}
    <footer><span>${payload.cached ? 'Analyse mémorisée' : 'Nouvelle analyse'} · ${esc(payload.model)} · ${number.format(payload.usage?.total_tokens || 0)} jetons</span>${state.session?.demo ? '<span>Démonstration en lecture seule</span>' : `<button class="command-button" type="button" ${refresh}><i data-lucide="refresh-cw"></i>Actualiser l’analyse</button>`}</footer>
  </div>`;
}

async function waitForAnalysis(endpoint, result) {
  for (let attempt = 0; result.state === 'pending' && attempt < 95; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    result = await api(endpoint);
  }
  if (result.state === 'pending') throw new Error('L’analyse prend exceptionnellement plus de trois minutes. Elle continue peut-être côté serveur.');
  if (result.state === 'failed') throw new Error(result.error || 'Analyse temporairement indisponible');
  if (result.state !== 'complete') throw new Error('Aucune analyse mémorisée pour cette cible');
  return result;
}

async function analyzeEvent(eventId, refresh = false) {
  const body = document.querySelector('#analysis-body');
  if (!body) return;
  const targetKey = `event:${eventId}`;
  state.analysisTarget = targetKey;
  const buttons = document.querySelectorAll(`[data-analysis-event="${CSS.escape(String(eventId))}"]`);
  buttons.forEach((button) => { button.disabled = true; });
  body.innerHTML = '<div class="analysis-loading"><i data-lucide="loader-circle"></i><span>Bernard analyse en arrière-plan. Tu peux laisser cette fiche ouverte...</span></div>';
  activateIcons();
  try {
    let result = await api(`/api/events/${encodeURIComponent(eventId)}/analysis`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh, cost_confirmation: true })
    });
    result = await waitForAnalysis(`/api/events/${encodeURIComponent(eventId)}/analysis`, result);
    if (state.analysisTarget !== targetKey) return;
    body.innerHTML = renderAnalysisReport(result, { kind: 'event', id: eventId });
    buttons.forEach((button) => {
      button.classList.add('cached');
      button.title = 'Voir l’analyse mémorisée';
      const label = button.querySelector('span');
      if (label) label.textContent = 'Voir';
    });
    activateIcons();
  } catch (error) {
    if (state.analysisTarget === targetKey) body.innerHTML = `<div class="analysis-error"><strong>Analyse indisponible</strong><span>${esc(error.message)}</span></div>`;
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function loadCachedAnalysis(eventId) {
  const body = document.querySelector('#analysis-body');
  if (!body) return;
  const targetKey = `event:${eventId}`;
  state.analysisTarget = targetKey;
  body.innerHTML = '<div class="analysis-loading"><i data-lucide="loader-circle"></i><span>Chargement de l’analyse mémorisée...</span></div>';
  activateIcons();
  try {
    const result = await api(`/api/events/${encodeURIComponent(eventId)}/analysis`);
    if (result.state === 'complete' && state.analysisTarget === targetKey) {
      body.innerHTML = renderAnalysisReport(result, { kind: 'event', id: eventId });
      activateIcons();
    } else if (result.state === 'pending') {
      const completed = await waitForAnalysis(`/api/events/${encodeURIComponent(eventId)}/analysis`, result);
      if (state.analysisTarget === targetKey) {
        body.innerHTML = renderAnalysisReport(completed, { kind: 'event', id: eventId });
        activateIcons();
      }
    } else {
      body.innerHTML = '<div class="analysis-empty">Choisis une requête dans la chronologie.</div>';
    }
  } catch {
    body.innerHTML = '<div class="analysis-empty">Choisis une requête dans la chronologie.</div>';
  }
}

async function analyzeIp(ip, range, refresh = false, start = true) {
  const body = document.querySelector('#analysis-body');
  if (!body) return false;
  const targetKey = `ip:${ip}:${range}`;
  const endpoint = `/api/ip/${encodeURIComponent(ip)}/analysis?range=${encodeURIComponent(range)}`;
  state.analysisTarget = targetKey;
  const buttons = document.querySelectorAll(`[data-analysis-ip="${CSS.escape(String(ip))}"]`);
  buttons.forEach((button) => { button.disabled = true; });
  body.innerHTML = `<div class="analysis-loading"><i data-lucide="loader-circle"></i><span>${start ? 'Bernard analyse toute l’activité de cette IP en arrière-plan...' : 'Chargement de l’analyse IP mémorisée...'}</span></div>`;
  activateIcons();
  try {
    let result = start ? await api(endpoint, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh, cost_confirmation: true })
    }) : await api(endpoint);
    if (!start && result.state === 'idle') {
      body.innerHTML = '<div class="analysis-empty"><strong>Analyse toute l’IP</strong><span>Toutes les requêtes de la période contribueront au diagnostic.</span></div>';
      return false;
    }
    result = await waitForAnalysis(endpoint, result);
    if (state.analysisTarget !== targetKey) return false;
    body.innerHTML = renderAnalysisReport(result, { kind: 'ip', ip, range });
    buttons.forEach((button) => {
      button.classList.add('cached');
      const label = button.querySelector('span');
      if (label) label.textContent = result.stale ? 'Actualiser l’IP' : 'Voir l’analyse IP';
    });
    activateIcons();
    return true;
  } catch (error) {
    if (state.analysisTarget === targetKey) body.innerHTML = `<div class="analysis-error"><strong>Analyse IP indisponible</strong><span>${esc(error.message)}</span></div>`;
    return false;
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function closeAnalysisConsent() {
  state.pendingAnalysisConsent = null;
  const dialog = document.querySelector('#analysis-consent-dialog');
  if (dialog?.open) dialog.close();
}

function requestAnalysisConsent(target) {
  if (!state.session?.analyst?.configured || state.session?.demo) return;
  state.pendingAnalysisConsent = target;
  const scope = target.kind === 'ip'
    ? `Adresse IP ${target.ip} · ${rangeLabel(target.range)}`
    : `Requête #${target.id}${target.refresh ? ' · actualisation' : ''}`;
  document.querySelector('#analysis-consent-scope').textContent = scope;
  document.querySelector('#analysis-consent-model').textContent = state.session.analyst.model || 'Modèle configuré';
  document.querySelector('#analysis-consent-key').textContent = state.session.analyst.configured ? 'Configurée et protégée sur le VPS' : 'Non configurée';
  const dialog = document.querySelector('#analysis-consent-dialog');
  if (!dialog.open) dialog.showModal();
  activateIcons();
}

function confirmAnalysisConsent() {
  const target = state.pendingAnalysisConsent;
  closeAnalysisConsent();
  if (!target) return;
  if (target.kind === 'ip') analyzeIp(target.ip, target.range, target.refresh, true);
  else analyzeEvent(target.id, target.refresh);
}

function panel(title, subtitle, content, side = '') { return `<section class="panel"><header class="panel-header"><div><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>${side}</header>${content.startsWith('<div class="table') || content.startsWith('<div class="mobile') ? content : `<div class="panel-body">${content}</div>`}</section>`; }

function mapPeriodControls() {
  const ranges = [['1h', '1 h'], ['6h', '6 h'], ['24h', '24 h'], ['7d', '7 j'], ['30d', '30 j'], ['90d', '90 j'], ['365d', '1 an']];
  const custom = !presetRanges.has(state.range);
  return `<div class="map-period" aria-label="Période de la carte"><span><i data-lucide="calendar-range"></i>Période</span><div>${ranges.map(([value, label]) => `<button type="button" data-map-range="${value}" class="${state.range === value ? 'active' : ''}" aria-pressed="${state.range === value}">${label}</button>`).join('')}<button type="button" class="map-period-custom ${custom ? 'active' : ''}" data-map-custom-range aria-pressed="${custom}"><i data-lucide="sliders-horizontal"></i>${custom ? rangeLabel(state.range) : 'Personnaliser'}</button></div></div>`;
}

function mapLegend() {
  const entries = [['unknown', 'human', 'Humain'], ['robot', 'robot', 'Robot'], ['scanner', 'scanner', 'Suspect'], ['automation', 'automation', 'Automatisation'], ['error', 'error', 'Erreur']];
  return `<div class="map-legend" aria-label="Filtres d'affichage de la carte"><strong class="map-legend-title"><i data-lucide="list-filter"></i>Afficher</strong>${entries.map(([value, className, label]) => `<button type="button" class="${className} ${state.classifications.includes(value) ? 'active' : ''}" data-map-classification="${value}" aria-pressed="${state.classifications.includes(value)}"><i data-lucide="${state.classifications.includes(value) ? 'check' : 'plus'}"></i><span></span>${label}</button>`).join('')}<button type="button" class="map-legend-all" data-map-classification-all><i data-lucide="check-check"></i>Tout afficher</button></div>`;
}

function applyMapClassificationFilter(live = false) {
  const all = state.mapGeojson || { type: 'FeatureCollection', features: [] };
  const visible = { ...all, features: all.features.filter((feature) => state.classifications.includes(feature.properties.classification)) };
  state.map?.getSource('traffic')?.setData(visible);
  document.querySelectorAll('[data-map-classification]').forEach((button) => {
    const active = state.classifications.includes(button.dataset.mapClassification);
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    const icon = button.querySelector('svg');
    if (icon) icon.outerHTML = `<i data-lucide="${active ? 'check' : 'plus'}"></i>`;
  });
  const count = document.querySelector('#map-count span');
  if (count) count.textContent = `${number.format(visible.features.length)} origine${visible.features.length > 1 ? 's' : ''}${live ? ' · live' : ''}`;
  const empty = document.querySelector('#map-empty');
  if (empty) empty.hidden = visible.features.length !== 0;
  activateIcons();
  return visible;
}

function mapPanel() {
  return `<section class="panel map-panel"><div class="map-stage"><div id="world-map" aria-label="Carte mondiale interactive des adresses IP"></div>${mapPeriodControls()}<button class="map-count map-count-overlay" id="map-count" type="button" aria-haspopup="dialog"><span>0 origine</span><i data-lucide="chevron-right"></i></button><div class="map-empty" id="map-empty" hidden>Aucune IP geolocalisable avec ces filtres</div>${mapLegend()}</div></section>`;
}

function countryFlag(code, name) {
  const value = String(code || '').toLowerCase();
  return /^[a-z]{2}$/.test(value)
    ? `<img src="${appBase}/vendor/flags/${value}.svg" alt="Drapeau : ${esc(name)}" loading="lazy">`
    : '<i data-lucide="globe-2" aria-hidden="true"></i>';
}

function updateCountryRanking(mapData) {
  const countriesByCode = new Map();
  for (const point of mapData?.points || []) {
    const code = point.location?.countryCode || point.country || 'XX';
    const current = countriesByCode.get(code) || { code, requests: 0, origins: 0, name: point.location?.countryName || countryName(code) };
    current.requests += Number(point.requests) || 0;
    current.origins += 1;
    countriesByCode.set(code, current);
  }
  state.countryRanking = [...countriesByCode.values()].sort((left, right) => right.requests - left.requests);
  const target = document.querySelector('#country-ranking');
  if (!target) return;
  const max = Math.max(1, ...state.countryRanking.map((item) => item.requests));
  target.innerHTML = state.countryRanking.slice(0, 10).map((item, index) => `<article class="country-row"><span class="country-rank">${index + 1}</span><span class="country-flag">${countryFlag(item.code, item.name)}</span><span><strong>${esc(item.name)}</strong><small>${number.format(item.origins)} origine${item.origins > 1 ? 's' : ''}</small></span><div class="country-track"><span style="width:${Math.max(4, item.requests / max * 100)}%"></span></div><b>${number.format(item.requests)}</b></article>`).join('') || '<div class="empty compact">Aucun pays disponible.</div>';
  activateIcons();
}

function scenarioHistory(catalog) {
  const visibleReports = reportCatalog();
  if (!visibleReports.length) return '<div class="empty"><strong>Aucun rapport disponible</strong><span>La prochaine veille automatique alimentera cet historique.</span></div>';
  catalog = { ...(catalog || {}), scenarios: visibleReports, eventCount: catalog?.eventCount || state.dashboard?.summary?.total || 0 };
  const pending = pendingReports();
  const priority = { critical: 0, warning: 1, good: 2 };
  const ordered = [...visibleReports].sort((left, right) => {
    const leftAck = state.acknowledgedReports.has(left.id), rightAck = state.acknowledgedReports.has(right.id);
    return Number(leftAck) - Number(rightAck) || priority[reportTone(left)] - priority[reportTone(right)] || Number(right.analyzedAt || 0) - Number(left.analyzedAt || 0);
  });
  const rows = ordered.map((scenario) => {
    const acknowledged = state.acknowledgedReports.has(scenario.id), tone = reportTone(scenario);
    return `<button class="report-row tone-${tone} ${acknowledged ? 'acknowledged' : ''}" type="button" data-report-open="${esc(scenario.id)}"><span class="report-row-icon"><i data-lucide="${esc(scenario.icon || 'file-search')}"></i></span><span class="report-row-main"><span><b>${esc(scenario.title)}</b><small>${esc(scenario.analysis?.verdict || scenario.badge)}</small></span><em>${esc(scenario.summary)}</em></span><span class="report-row-meta"><strong>${number.format(scenario.eventCount)}</strong><small>événements</small></span>${reportStatus(tone, acknowledged)}<i data-lucide="chevron-right"></i></button>`;
  }).join('');
  const attentionCount = pending.length + pendingDashboardSignals().length;
  return `<div class="history-intro"><strong>${catalog.scenarios.length} rapports GPT-5.6</strong><span>${attentionCount} point${attentionCount > 1 ? 's' : ''} à examiner · ${number.format(catalog.eventCount)} événements analysés</span></div><div class="report-list">${rows}</div>`;
}

function reportDetail(scenario) {
  const report = scenario?.analysis || {};
  const acknowledged = state.acknowledgedReports.has(scenario.id);
  const tone = reportTone(scenario);
  const dataButton = scenario.liveSummary
    ? '<button class="command-button" type="button" data-report-dashboard><i data-lucide="layout-dashboard"></i>Voir les indicateurs</button>'
    : `<button class="command-button" type="button" data-demo-scenario="${esc(scenario.id)}"><i data-lucide="activity"></i>Voir les données</button>`;
  const actionButton = report.recommendation
    ? `<button class="command-button action-command" type="button" data-action-plan="${esc(scenario.id)}"><i data-lucide="wand-sparkles"></i>Exécuter ces actions</button>` : '';
  const acknowledgement = scenario.liveSummary
    ? '<span class="report-acknowledged"><i data-lucide="info"></i>À traiter depuis les indicateurs</span>'
    : tone === 'good' || acknowledged
      ? `<span class="report-acknowledged"><i data-lucide="check-circle-2"></i>${acknowledged ? 'Rapport pris en compte' : 'Aucune action requise'}</span>`
      : `<button class="command-button primary" type="button" data-report-ack="${esc(scenario.id)}"><i data-lucide="check"></i>Prendre en compte</button>`;
  return `<div class="report-detail"><button class="report-back" type="button" data-report-back><i data-lucide="arrow-left"></i>Rapports</button><div class="report-detail-head tone-${tone}"><span class="report-row-icon"><i data-lucide="${esc(scenario.icon || 'file-search')}"></i></span><div><span>${esc(scenario.badge)}</span><h3>${esc(report.verdict || scenario.title)}</h3><p>${esc(report.summary || scenario.summary)}</p></div>${reportStatus(tone, acknowledged)}</div><div class="report-detail-grid"><section><h4>Faits observés</h4>${analysisList(report.facts)}</section><section><h4>Impact</h4><p>${esc(report.impact || 'Aucun impact notable identifié.')}</p></section><section><h4>Recommandation</h4><p>${esc(report.recommendation || 'Poursuivre la surveillance.')}</p></section><section><h4>Cadre de l’analyse</h4><p>${number.format(scenario.eventCount)} événements · confiance ${esc(report.confidence || 'non précisée')}</p></section></div><footer><div class="report-footer-actions">${dataButton}${actionButton}</div>${acknowledgement}</footer></div>`;
}

function actionPlanSteps(recommendation) {
  return ['Valider le diagnostic et les preuves associées', recommendation || 'Appliquer la recommandation validée', 'Contrôler le résultat et préparer le retour arrière'];
}

function openActionPlan(title, recommendation) {
  const dialog = document.querySelector('#action-dialog');
  document.querySelector('#action-dialog-title').textContent = title || 'Plan d’action';
  document.querySelector('#action-dialog-content').innerHTML = `<div class="action-safety"><i data-lucide="shield-check"></i><div><strong>Démonstration sécurisée</strong><span>Aucune infrastructure réelle ne sera modifiée. Cette simulation montre le circuit d’approbation destiné à Codex.</span></div></div><ol class="action-steps">${actionPlanSteps(recommendation).map((step, index) => `<li data-action-step="${index}"><span>${index + 1}</span><div><strong>${esc(step)}</strong><small>En attente de validation</small></div><i data-lucide="circle-dashed"></i></li>`).join('')}</ol><div class="action-guardrails"><strong>Contrôles avant exécution réelle</strong><span>Périmètre borné · sauvegarde · commandes proposées · approbation humaine · vérification · rollback</span></div><footer><button class="command-button" type="button" data-action-cancel>Annuler</button><button class="command-button primary" type="button" data-action-simulate><i data-lucide="play"></i>Simuler l’exécution sécurisée</button></footer>`;
  dialog.showModal();
  activateIcons();
}

async function simulateActionPlan(button) {
  button.disabled = true;
  const steps = [...document.querySelectorAll('[data-action-step]')];
  for (const step of steps) {
    step.classList.add('running');
    step.querySelector('small').textContent = 'Contrôle par Codex…';
    await new Promise((resolve) => setTimeout(resolve, 420));
    step.classList.remove('running'); step.classList.add('complete');
    step.querySelector('small').textContent = 'Étape simulée et vérifiée';
  }
  button.innerHTML = '<i data-lucide="check-check"></i>Simulation terminée';
  activateIcons();
}

function scheduledReportAlerts() {
  const pending = pendingReports();
  if (!pending.length) return '<div class="scheduled-clear"><i data-lucide="check-circle-2"></i><div><strong>Aucun rapport prioritaire en attente</strong><span>Toutes les alertes ont été prises en compte.</span></div></div>';
  return `<div class="scheduled-alert-head"><strong>${pending.length} rapport${pending.length > 1 ? 's' : ''} demande${pending.length > 1 ? 'nt' : ''} votre attention</strong><span>Ouvrez un rapport pour consulter les preuves.</span></div>${pending.map((scenario) => `<button type="button" class="scheduled-alert tone-${reportTone(scenario)}" data-report-open="${esc(scenario.id)}"><i data-lucide="${esc(scenario.icon || 'triangle-alert')}"></i><span><strong>${esc(scenario.title)}</strong><small>${esc(scenario.analysis?.verdict || scenario.summary)}</small></span><i data-lucide="chevron-right"></i></button>`).join('')}`;
}

function refreshReportViews() {
  const historyContent = document.querySelector('#history-content');
  if (historyContent && state.scenarios) historyContent.innerHTML = scenarioHistory(state.scenarios);
  const scheduledAlerts = document.querySelector('#scheduled-report-alerts');
  if (scheduledAlerts) scheduledAlerts.innerHTML = scheduledReportAlerts();
  document.querySelectorAll('[data-metric]').forEach((card) => updateIncidentStrip(card, card.dataset.metric));
  document.querySelectorAll('[data-signal-card]').forEach((card) => updateIncidentStrip(card, card.dataset.signalCard));
  updateAiWatch();
  activateIcons();
}

function updateIncidentStrip(card, key) {
  const strip = card?.querySelector('.incident-strip');
  if (!strip || !key) return;
  const incident = card.dataset.signalCard ? signalIncidentStatus(key) : topicIncidentStatus(key);
  strip.classList.remove('tone-good', 'tone-warning', 'tone-critical');
  strip.classList.add(`tone-${incident.tone}`);
  strip.dataset.incidentCount = String(incident.count);
  const count = strip.querySelector('b');
  if (count) count.textContent = number.format(incident.count);
}

function percent(value, digits = 1) {
  return new Intl.NumberFormat('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number(value || 0) * 100) + ' %';
}

function dashboardSignals(data, range = state.range) {
  const s = data.summary;
  const total = Math.max(1, Number(s.total || 0));
  const durationMinutes = Math.max(1, rangeDurationMs(range) / 60000);
  const requestRate = Number(s.total || 0) / durationMinutes;
  const previousTotal = Number(s.previous_total || 0);
  const trafficDelta = previousTotal ? (Number(s.total || 0) - previousTotal) / previousTotal : null;
  const automationTotal = Number(s.robots || 0) + Number(s.automations || 0);
  return {
    requestRate,
    trafficDelta,
    errorRate: Number(s.errors || 0) / total,
    automationTotal,
    automationRate: automationTotal / total,
    threatRate: Number(s.scanners || 0) / total
  };
}

const signalDefinitions = {
  'traffic-rate': ['Débit moyen', 'Compare la cadence actuelle à la période précédente pour détecter une hausse ou une chute inhabituelle.', 'traffic'],
  'traffic-peak': ['Cadence live', 'Classe les cinq dernières minutes, à la même granularité d’une minute que la courbe courte.', 'traffic'],
  'traffic-volume': ['Volume transféré', 'Mesure la quantité totale de données servies pendant la fenêtre observée.', 'traffic'],
  'traffic-paths': ['Chemins actifs', 'Compte et classe les routes HTTP les plus sollicitées.', 'traffic'],
  'errors-rate': ['Taux d’erreur 5xx', 'Part des requêtes terminées par une erreur serveur HTTP 5xx.', 'errors'],
  'errors-origins': ['Origines touchées', 'Nombre d’adresses distinctes ayant reçu au moins une erreur serveur.', 'errors'],
  'errors-paths': ['Chemins défaillants', 'Routes concentrant les réponses 5xx sur la période.', 'errors'],
  'errors-success': ['Réussite HTTP', 'Part des requêtes qui ne se terminent pas par une erreur serveur.', 'errors'],
  'latency-p50': ['Médiane p50', 'Une requête sur deux est plus rapide que cette valeur.', 'latency'],
  'latency-p95': ['Latence p95', '95 % des requêtes sont plus rapides ; elle révèle les lenteurs vécues par une minorité significative.', 'latency'],
  'latency-p99': ['Latence p99', 'Mesure la queue de distribution et les cas les plus lents.', 'latency'],
  'latency-slow': ['Requêtes lentes', 'Requêtes dont le traitement dépasse une seconde.', 'latency'],
  'threats-active': ['Menaces actives', 'Origines distinctes ayant présenté un comportement de scanner.', 'threats'],
  'threats-requests': ['Requêtes suspectes', 'Requêtes visant des chemins sensibles ou présentant une signature de scan.', 'threats'],
  'threats-risk': ['Risque élevé', 'Origines prioritaires dont le score de risque dépasse le seuil de surveillance.', 'threats'],
  'threats-paths': ['Chemins visés', 'Endpoints sensibles les plus explorés par les sources suspectes.', 'threats'],
  'automation-share': ['Part automatisée', 'Part cumulée des robots connus et clients techniques.', 'automation'],
  'automation-robots': ['Robots connus', 'Trafic attribué à des crawlers ou robots déclarés.', 'automation'],
  'automation-clients': ['Clients techniques', 'Requêtes provenant de curl, scripts, tâches ou bibliothèques HTTP.', 'automation'],
  'automation-agents': ['Signatures actives', 'User-Agents automatisés les plus présents dans la fenêtre.', 'automation'],
  'origins-active': ['Origines actives', 'Adresses IP distinctes observées dans la fenêtre.', 'origins'],
  'origins-new': ['Nouvelles origines', 'Adresses apparaissant pour la première fois dans l’historique disponible.', 'origins'],
  'origins-known': ['Origines déjà connues', 'Adresses déjà observées avant le début de cette fenêtre.', 'origins'],
  'origins-countries': ['Pays observés', 'Répartition géographique approximative des principales origines.', 'origins']
};

const topicSignals = {
  traffic: ['traffic-rate', 'traffic-peak', 'traffic-volume', 'traffic-paths'],
  errors: ['errors-rate', 'errors-origins', 'errors-paths', 'errors-success'],
  latency: ['latency-p50', 'latency-p95', 'latency-p99', 'latency-slow'],
  threats: ['threats-active', 'threats-requests', 'threats-risk', 'threats-paths'],
  automation: ['automation-share', 'automation-robots', 'automation-clients', 'automation-agents'],
  origins: ['origins-active', 'origins-new', 'origins-known', 'origins-countries']
};
const primaryTopicSignal = { traffic: 'traffic-peak', errors: 'errors-rate', latency: 'latency-p95', threats: 'threats-active', automation: 'automation-share', origins: 'origins-new' };

function legacySignalAckId(signal, item = 'all') { return `${liveRange}|${signal}|${item}`; }
function signalAckId(signal, item = 'all') {
  if (item === 'all') return legacySignalAckId(signal, item);
  const topic = signalDefinitions[signal]?.[2] || signal;
  return `${liveRange}|${topic}|${item}`;
}
function signalItemAcknowledged(signal, item) {
  return state.acknowledgedSignals.has(signalAckId(signal)) || state.acknowledgedSignals.has(signalAckId(signal, item)) || state.acknowledgedSignals.has(legacySignalAckId(signal, item));
}
function saveAcknowledgedSignals() {
  try { localStorage.setItem(signalAcknowledgementKey, JSON.stringify([...state.acknowledgedSignals])); } catch { /* La démo conserve l'acquittement en mémoire. */ }
}
function signalItem(id, title, detail, severity = 'good', value = '') { return { id: String(id), title, detail, severity, value }; }

function signalInvestigation(signal, data) {
  const [title, help, topic] = signalDefinitions[signal] || ['Indicateur', 'Détail de l’indicateur.', state.view];
  const s = data?.summary || {}, tones = rawMetricTones(data || { summary: {}, timeline: [] }), timeline = data?.timeline || [];
  const total = Math.max(1, Number(s.total || 0));
  let items = [], events = data?.recent || [], conclusion = 'Aucune anomalie prioritaire n’est détectée sur cet indicateur.';
  const add = (...args) => items.push(signalItem(...args));
  if (signal === 'traffic-rate') {
    const delta = Number(s.previous_total || 0) ? (Number(s.total || 0) - Number(s.previous_total)) / Number(s.previous_total) : 0;
    const deltaTone = Math.abs(delta) >= 1 ? 'critical' : Math.abs(delta) >= .4 ? 'warning' : 'good';
    add('comparison', 'Variation par rapport aux 5 minutes précédentes', evolutionLabel(delta), deltaTone, rateLabel(Number(s.total || 0) / 5));
    conclusion = 'La variation explique la couleur de la tuile. Vérifiez si elle correspond à une campagne, une panne ou un trafic automatisé.';
  } else if (signal === 'traffic-peak') {
    const values = timeline.map((row) => Number(row.total || 0)).sort((a, b) => a - b), median = values[Math.floor(values.length / 2)] || 1;
    for (const row of [...timeline].sort((a, b) => Number(b.total) - Number(a.total)).slice(0, 5)) {
      const ratio = Number(row.total || 0) / median;
      add(row.bucket, `Minute du ${fmtDate(row.bucket)}`, `${number.format(row.total)} requêtes, soit ${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(ratio)}× le niveau médian`, ratio >= 4 ? 'critical' : ratio >= 2 ? 'warning' : 'good', number.format(row.total));
    }
    conclusion = 'Les intervalles sont classés par volume. Les événements bruts récents permettent de remonter vers les requêtes concernées.';
  } else if (signal === 'traffic-volume') add('volume', 'Volume total servi', `${number.format(s.total || 0)} requêtes ont transféré ${fmtBytes(s.bytes)}.`, 'good', fmtBytes(s.bytes));
  else if (signal === 'traffic-paths') for (const row of (data.topPaths || []).slice(0, 8)) add(row.path, row.path, `${number.format(row.requests)} requêtes · ${number.format(row.failures)} réponses non réussies`, 'good', number.format(row.requests));
  else if (signal === 'errors-rate') { add('rate', 'Taux global de réponses 5xx', `${number.format(s.errors || 0)} erreurs sur ${number.format(s.total || 0)} requêtes`, tones.errors, percent(Number(s.errors || 0) / total)); events = data.recentErrors || []; }
  else if (signal === 'errors-origins') { add('origins', 'Visiteurs ou clients affectés', `${number.format(s.error_origins || 0)} origines distinctes ont reçu une réponse 5xx.`, tones.errors, number.format(s.error_origins || 0)); events = data.recentErrors || []; }
  else if (signal === 'errors-paths') { for (const row of [...(data.topPaths || [])].filter((row) => Number(row.server_errors) > 0).sort((a, b) => b.server_errors - a.server_errors).slice(0, 8)) add(row.path, row.path, `${number.format(row.server_errors)} erreurs serveur · moyenne ${number.format(row.avg_ms)} ms`, tones.errors, number.format(row.server_errors)); events = data.recentErrors || []; }
  else if (signal === 'errors-success') add('success', 'Taux de réussite', `${number.format(Number(s.total || 0) - Number(s.errors || 0))} requêtes sans erreur 5xx.`, tones.errors, percent(1 - Number(s.errors || 0) / total));
  else if (signal.startsWith('latency-')) {
    events = data.recentSlow || [];
    const latencyTone = (value, warning, critical) => Number(value || 0) >= critical ? 'critical' : Number(value || 0) >= warning ? 'warning' : 'good';
    if (signal === 'latency-p50') add('p50', 'Médiane des temps de réponse', 'Une requête sur deux se situe sous ce seuil.', latencyTone(s.p50_ms, 400, 900), `${number.format(s.p50_ms || 0)} ms`);
    if (signal === 'latency-p95') add('p95', '95e percentile', 'Une requête sur vingt dépasse encore cette durée.', latencyTone(s.p95_ms, 700, 1500), `${number.format(s.p95_ms || 0)} ms`);
    if (signal === 'latency-p99') add('p99', '99e percentile', 'Les 1 % de requêtes les plus lentes dépassent cette zone.', latencyTone(s.p99_ms, 700, 1500), `${number.format(s.p99_ms || 0)} ms`);
    if (signal === 'latency-slow') for (const row of [...(data.topPaths || [])].sort((a, b) => b.avg_ms - a.avg_ms).slice(0, 8)) add(row.path, row.path, `Moyenne ${number.format(row.avg_ms)} ms · pointe ${number.format(row.max_ms)} ms`, latencyTone(row.avg_ms, 700, 1500), `${number.format(row.avg_ms)} ms`);
    conclusion = 'Les percentiles et chemins lents permettent de distinguer une lenteur générale d’un endpoint isolé.';
  } else if (signal.startsWith('threats-')) {
    events = data.recentThreats || [];
    if (signal === 'threats-active' || signal === 'threats-risk') for (const row of (data.topIps || []).filter((row) => Number(row.scanners) > 0)) add(row.ip, row.label || row.ip, `${number.format(row.scanners)} requêtes suspectes · risque ${number.format(row.risk)}`, Number(row.risk) >= 70 ? 'critical' : 'warning', number.format(row.scanners));
    else for (const row of [...(data.topPaths || [])].filter((row) => Number(row.threats) > 0).sort((a, b) => b.threats - a.threats).slice(0, 8)) add(row.path, row.path, `${number.format(row.threats)} tentatives observées`, tones.threats, number.format(row.threats));
    conclusion = 'Une prise en compte signifie que le signal a été examiné ; elle ne bloque pas automatiquement la source.';
  } else if (signal.startsWith('automation-')) {
    events = data.recentAutomation || [];
    if (signal === 'automation-share') add('share', 'Part automatisée globale', `${number.format(Number(s.robots || 0) + Number(s.automations || 0))} requêtes automatisées.`, tones.automation, percent((Number(s.robots || 0) + Number(s.automations || 0)) / total));
    else {
      const agents = (data.topAgents || []).filter((row) => signal === 'automation-robots' ? row.classification === 'robot' : signal === 'automation-clients' ? row.classification === 'automation' : true);
      for (const row of agents.slice(0, 8)) add(row.agent, row.agent, `${number.format(row.requests)} requêtes depuis ${number.format(row.origins)} origine(s)`, signal === 'automation-clients' && tones.automation !== 'good' ? tones.automation : 'good', number.format(row.requests));
    }
  } else if (signal.startsWith('origins-')) {
    if (signal === 'origins-new') add('new', 'Origines jamais vues auparavant', `${number.format(s.new_origins || 0)} nouvelles adresses parmi ${number.format(s.unique_ips || 0)} actives.`, tones.origins, number.format(s.new_origins || 0));
    else if (signal === 'origins-countries') for (const row of (data.topCountries || []).slice(0, 8)) add(row.country, countryName(row.country), `${number.format(row.requests)} requêtes · ${number.format(row.origins)} origines`, 'good', number.format(row.requests));
    else for (const row of (data.topIps || []).slice(0, 8)) add(row.ip, row.label || row.ip, `${number.format(row.requests)} requêtes · ${locationName(row)}`, 'good', number.format(row.requests));
  }
  if (!items.length) add('empty', 'Aucun élément à signaler', 'La période ne contient aucun détail correspondant.', 'good', 'RAS');
  const alerts = items.filter((item) => item.severity !== 'good');
  if (alerts.length && conclusion === 'Aucune anomalie prioritaire n’est détectée sur cet indicateur.') conclusion = `${alerts.length} élément${alerts.length > 1 ? 's dépassent' : ' dépasse'} le seuil défini pour cet indicateur. Ouvrez une ligne pour voir les preuves et les recommandations.`;
  if (!alerts.length) conclusion = 'Aucun élément ne dépasse le seuil d’alerte défini pour cet indicateur sur la période observée.';
  return { signal, title, help, topic, conclusion, items, events };
}

function pendingSignalItems(signal, data) {
  if (state.acknowledgedSignals.has(signalAckId(signal))) return [];
  return signalInvestigation(signal, data).items.filter((item) => item.severity !== 'good' && !signalItemAcknowledged(signal, item.id));
}
function signalTone(signal, data) {
  const pending = pendingSignalItems(signal, data);
  return pending.some((item) => item.severity === 'critical') ? 'critical' : pending.length ? 'warning' : 'good';
}
function resolvedSignalTone(signal, baseTone, data) { return signal ? signalTone(signal, data) : baseTone; }
function actionableSignalDisplay(signal, observedValue, observedDetail, data) {
  const dossier = signalInvestigation(signal, data);
  const alertItems = dossier.items.filter((item) => item.severity !== 'good');
  if (!alertItems.length) return { value: observedValue, detail: observedDetail, tone: 'good', actionable: false };
  const pending = pendingSignalItems(signal, data);
  return {
    value: number.format(pending.length),
    detail: pending.length ? `${pending.length} non pris en compte · valeur observée : ${observedValue}` : `Tout pris en compte · valeur observée : ${observedValue}`,
    tone: signalTone(signal, data),
    actionable: true
  };
}
function metricTones(data) {
  return rawMetricTones(data);
}

function signalItemKind(item) {
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(item.id) || item.id.includes(':')) return 'ip';
  if (item.id.startsWith('/')) return 'path';
  if (/^\d{12,}$/.test(item.id)) return 'bucket';
  if (/^[A-Z]{2}$/.test(item.id)) return 'country';
  if (['comparison', 'rate', 'origins', 'success', 'p50', 'p95', 'p99', 'share', 'new', 'volume', 'empty'].includes(item.id)) return 'aggregate';
  return 'agent';
}

function signalRecommendations(topic) {
  const recommendations = {
    traffic: ['Vérifier si la hausse correspond à une campagne, un déploiement ou un robot attendu.', 'Comparer les chemins et origines dominants avant d’ajuster la capacité ou le rate limiting.', 'Conserver l’intervalle comme référence si le pic est légitime.'],
    errors: ['Corréler l’heure, le chemin et le code HTTP avec les journaux applicatifs.', 'Reproduire la requête sur un environnement de test avant toute correction.', 'Traiter d’abord le chemin qui concentre le plus d’utilisateurs touchés.'],
    latency: ['Comparer p50, p95 et p99 pour distinguer une lenteur générale d’une longue traîne.', 'Tracer le chemin lent jusqu’à la base de données ou au service amont concerné.', 'Définir un seuil d’alerte propre à chaque route critique après correction.'],
    threats: ['Contrôler les chemins demandés, la cadence et la récurrence de la source.', 'Vérifier qu’il ne s’agit pas d’un outil interne ou d’un contrôle autorisé.', 'N’appliquer blocage ou limitation qu’après validation ; le pays seul ne justifie jamais une action.'],
    automation: ['Identifier le propriétaire attendu du User-Agent ou de la tâche planifiée.', 'Vérifier le respect de robots.txt et la cadence des appels.', 'Limiter uniquement les clients non autorisés ou disproportionnés.'],
    origins: ['Comparer la source avec les zones et clients attendus.', 'Étiqueter les adresses connues pour accélérer les prochains diagnostics.', 'Ne pas conclure à une menace sur la seule base de la géolocalisation.']
  };
  return recommendations[topic] || ['Vérifier les événements associés avant toute action.', 'Documenter la décision de prise en compte.'];
}

function signalItemReason(dossier, item, events) {
  const kind = signalItemKind(item);
  const evidence = events.length ? `${number.format(events.length)} requête${events.length > 1 ? 's correspondantes sont' : ' correspondante est'} affichée${events.length > 1 ? 's' : ''} ci-dessous.` : 'Aucune requête brute n’est disponible dans la limite de détail, mais l’agrégat reste calculé sur toute la période.';
  const reasons = {
    threats: kind === 'ip' ? `Cette origine est signalée car elle a visé des chemins sensibles ou présenté une signature de scanner. ${item.detail}` : `Ce chemin concentre des tentatives considérées comme suspectes. ${item.detail}`,
    errors: `Les réponses associées se terminent par un code HTTP 5xx, ce qui indique une défaillance côté serveur. ${item.detail}`,
    latency: `La durée observée dépasse le seuil de confort ou d’alerte configuré pour WATCH. ${item.detail}`,
    traffic: `Le volume ou la variation s’écarte du niveau habituel de la période de comparaison. ${item.detail}`,
    automation: `La signature déclarative et la cadence correspondent à un robot ou à un client technique. ${item.detail}`,
    origins: `Cette origine est nouvelle ou mérite d’être contextualisée dans l’historique disponible. ${item.detail}`
  };
  return `${reasons[dossier.topic] || item.detail} ${evidence}`;
}

function filterSignalEvents(dossier, item, events) {
  const kind = signalItemKind(item), bucket = Number(item.id);
  if (kind === 'ip') return events.filter((event) => event.ip === item.id);
  if (kind === 'path') return events.filter((event) => event.path === item.id);
  if (kind === 'bucket') return events.filter((event) => Number(event.occurred_at) >= bucket && Number(event.occurred_at) < bucket + Number(state.liveDashboard?.bucketMs || 0));
  if (kind === 'country') return events.filter((event) => event.country === item.id);
  if (kind === 'agent') return events.filter((event) => event.bot_name === item.id || String(event.user_agent || '').includes(item.id));
  if (dossier.topic === 'latency') return events.filter((event) => Number(event.request_ms) >= 1000);
  return events;
}

function signalEventQuery(dossier, item) {
  const params = new URLSearchParams({ range: liveRange, limit: '200' });
  const kind = signalItemKind(item);
  if (kind === 'ip' || kind === 'path' || kind === 'agent') params.set('search', item.id);
  if (kind === 'country') params.set('country', item.id);
  if (kind === 'bucket') {
    params.set('from', item.id);
    params.set('to', String(Number(item.id) + Number(state.liveDashboard?.bucketMs || 0)));
  }
  if (dossier.topic === 'threats') params.append('classification', 'scanner');
  if (dossier.topic === 'errors') params.append('classification', 'error');
  if (dossier.topic === 'automation') { params.append('classification', 'robot'); params.append('classification', 'automation'); }
  if (dossier.topic === 'latency') { params.set('sort', 'request_ms'); params.set('order', 'desc'); }
  return params;
}

async function openSignalSource(itemId) {
  const dossier = signalInvestigation(state.activeSignal, state.liveDashboard);
  const item = dossier.items.find((candidate) => candidate.id === itemId);
  if (!item) return;
  state.activeSignalItem = itemId;
  state.signalSourceLoading = true;
  state.signalSourceEvents = [];
  renderSignalSourceDetail();
  try {
    const result = await api(`/api/events?${signalEventQuery(dossier, item)}`);
    if (state.activeSignalItem !== itemId) return;
    state.signalSourceEvents = filterSignalEvents(dossier, item, result.events || []);
  } catch (error) {
    state.signalSourceEvents = [];
  } finally {
    if (state.activeSignalItem === itemId) { state.signalSourceLoading = false; renderSignalSourceDetail(); }
  }
}

function renderSignalSourceDetail() {
  const dossier = signalInvestigation(state.activeSignal, state.liveDashboard);
  const item = dossier.items.find((candidate) => candidate.id === state.activeSignalItem);
  if (!item) { state.activeSignalItem = ''; renderSignalInvestigation(state.activeSignal); return; }
  const acknowledged = signalItemAcknowledged(state.activeSignal, item.id);
  const recommendations = signalRecommendations(dossier.topic).map((recommendation) => `<li>${esc(recommendation)}</li>`).join('');
  const journal = state.signalSourceLoading ? '<div class="loading compact">Recherche des requêtes correspondantes…</div>' : state.signalSourceEvents.length ? eventRows(state.signalSourceEvents, false, false) : '<div class="empty compact">Aucune requête brute correspondante dans la limite de 200 lignes. L’agrégat ci-dessus reste calculé sur toute la période.</div>';
  document.querySelector('#signal-dialog-title').textContent = item.title;
  document.querySelector('#signal-dialog-content').innerHTML = `<nav class="investigation-breadcrumb" aria-label="Niveau de navigation"><span>WATCH Center</span><i data-lucide="chevron-right"></i><span>${esc(titles[dossier.topic]?.[0] || dossier.topic)}</span><i data-lucide="chevron-right"></i><button type="button" data-signal-back>${esc(dossier.title)}</button><i data-lucide="chevron-right"></i><strong>Source du problème</strong></nav><button class="report-back" type="button" data-signal-back><i data-lucide="arrow-left"></i>Retour au diagnostic</button><section class="source-diagnosis tone-${item.severity}"><div class="source-diagnosis-head"><span class="investigation-status"><i data-lucide="${item.severity === 'critical' ? 'octagon-alert' : item.severity === 'warning' ? 'triangle-alert' : 'circle-check'}"></i></span><div><span>Pourquoi WATCH l’a signalé</span><h3>${esc(item.title)}</h3><p>${esc(signalItemReason(dossier, item, state.signalSourceEvents))}</p></div><b>${esc(item.value)}</b></div><div class="source-recommendations"><h4><i data-lucide="list-checks"></i>Recommandations</h4><ol>${recommendations}</ol></div></section><section class="source-journal"><header><div><span>Preuves techniques</span><h3>Journal des événements correspondants</h3><p>${state.signalSourceLoading ? 'Recherche en cours…' : `${number.format(state.signalSourceEvents.length)} ligne${state.signalSourceEvents.length > 1 ? 's' : ''} trouvée${state.signalSourceEvents.length > 1 ? 's' : ''} · limité à 200`}</p></div>${item.severity !== 'good' && !acknowledged ? `<button class="command-button primary" type="button" data-signal-ack-item="${esc(item.id)}"><i data-lucide="check"></i>Prendre en compte</button>` : `<span class="report-acknowledged"><i data-lucide="check-circle-2"></i>${acknowledged ? 'Pris en compte' : 'Indicateur normal'}</span>`}</header>${journal}</section>`;
  activateIcons();
}

function renderSignalInvestigation(signal) {
  const dossier = signalInvestigation(signal, state.liveDashboard);
  const pending = pendingSignalItems(signal, state.liveDashboard);
  const alertItems = dossier.items.filter((item) => item.severity !== 'good');
  const severity = pending.some((item) => item.severity === 'critical') ? 'critical' : pending.length ? 'warning' : 'good';
  const rows = dossier.items.map((item) => {
    const acknowledged = signalItemAcknowledged(signal, item.id);
    return `<article class="investigation-row investigation-row-link tone-${item.severity} ${acknowledged ? 'acknowledged' : ''}" role="button" tabindex="0" data-signal-item-open="${esc(item.id)}" aria-label="${esc(item.title)}, ouvrir les preuves et recommandations"><span class="investigation-status"><i data-lucide="${item.severity === 'critical' ? 'octagon-alert' : item.severity === 'warning' ? 'triangle-alert' : 'circle-check'}"></i></span><div><strong>${esc(item.title)}</strong><small>${esc(item.detail)}</small></div><b>${esc(item.value)}</b>${item.severity === 'good' || acknowledged ? `<span class="investigation-acknowledged"><i data-lucide="${acknowledged ? 'check' : 'search'}"></i>${acknowledged ? 'Pris en compte' : 'Voir les preuves'}</span>` : `<button class="command-button" type="button" data-signal-ack-item="${esc(item.id)}"><i data-lucide="check"></i>Prendre en compte</button>`}<i class="investigation-open" data-lucide="chevron-right"></i></article>`;
  }).join('');
  const summaryTitle = pending.length ? `${pending.length} élément${pending.length > 1 ? 's' : ''} à examiner` : alertItems.length ? 'Toutes les alertes sont prises en compte' : 'Aucun élément à examiner';
  const summaryText = pending.length ? dossier.conclusion : alertItems.length ? 'Les éléments détectés ont été examinés. La mesure observée reste disponible dans le dossier.' : dossier.conclusion;
  document.querySelector('#signal-dialog-title').textContent = dossier.title;
  document.querySelector('#signal-dialog-content').innerHTML = `<nav class="investigation-breadcrumb" aria-label="Niveau de navigation"><span>WATCH Center</span><i data-lucide="chevron-right"></i><span>${esc(titles[dossier.topic]?.[0] || dossier.topic)}</span><i data-lucide="chevron-right"></i><strong>${esc(dossier.title)}</strong></nav><section class="investigation-summary tone-${severity}"><i data-lucide="${severity === 'good' ? 'shield-check' : 'shield-alert'}"></i><div><strong>${esc(summaryTitle)}</strong><p>${esc(summaryText)}</p></div></section><p class="investigation-instruction"><i data-lucide="mouse-pointer-click"></i>Cliquez une ligne pour comprendre sa détection, consulter son journal et voir les recommandations.</p><div class="investigation-list">${rows}</div><footer class="investigation-actions"><span>Diagnostic live : 5 dernières minutes</span>${pending.length ? `<button class="command-button primary" type="button" data-signal-ack-all><i data-lucide="check-check"></i>Tout prendre en compte</button>` : '<span class="report-acknowledged"><i data-lucide="check-circle-2"></i>Aucune alerte en attente</span>'}</footer>`;
  activateIcons();
}

function refreshSignalSurfaces() {
  if (state.dashboard && ['traffic', 'errors', 'latency', 'threats', 'automation', 'origins'].includes(state.view)) view.innerHTML = renderSubjectView(state.view, state.dashboard, state.liveDashboard);
  if (state.activeSignal && document.querySelector('#signal-dialog')?.open) state.activeSignalItem ? renderSignalSourceDetail() : renderSignalInvestigation(state.activeSignal);
  activateIcons();
}

function rateLabel(value) {
  if (value >= 100) return `${number.format(Math.round(value))} req/min`;
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: value < 1 ? 2 : 1 }).format(value)} req/min`;
}

function evolutionLabel(delta) {
  if (delta === null) return 'Première période comparable';
  const direction = delta > 0 ? '+' : '';
  return `${direction}${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(delta * 100)} % vs période précédente`;
}

function homeMetricValues(data) {
  const s = data.summary, signals = dashboardSignals(data, liveRange);
  const observed = {
    traffic: [rateLabel(signals.requestRate), evolutionLabel(signals.trafficDelta)],
    errors: [percent(signals.errorRate), `${number.format(s.errors)} réponses HTTP 5xx`],
    latency: [`${number.format(s.p95_ms || 0)} ms`, `Moyenne ${number.format(s.avg_ms || 0)} ms`],
    threats: [number.format(s.threat_ips || 0), `${number.format(s.scanners)} requêtes liées`],
    automation: [percent(signals.automationRate), `${number.format(signals.automationTotal)} requêtes`],
    origins: [number.format(s.new_origins || 0), `${number.format(s.unique_ips)} actives au total`]
  };
  return observed;
}

function homeMetrics(data) {
  const values = homeMetricValues(data);
  state.metricTones = rawMetricTones(data);
  return `<section class="metrics metrics-compact home-metrics">
    ${metric('Trafic', ...values.traffic, icons.traffic, '', 'Débit HTTP moyen sur la période. La comparaison révèle immédiatement une hausse ou une chute inhabituelle.', 'traffic')}
    ${metric('Taux d’erreur', ...values.errors, icons.errors, '', 'Part des requêtes terminées par une erreur serveur. Un taux est plus parlant qu’un nombre brut lorsque le trafic varie.', 'errors')}
    ${metric('Latence p95', ...values.latency, icons.latency, '', '95 % des requêtes sont traitées en dessous de cette durée. Cet indicateur révèle les lenteurs que la moyenne peut masquer.', 'latency')}
    ${metric('Menaces actives', ...values.threats, icons.threats, '', 'Nombre d’origines distinctes ayant visé des chemins sensibles ou présenté un comportement de scanner.', 'threats')}
    ${metric('Trafic automatisé', ...values.automation, icons.automation, '', 'Part cumulée des robots connus et des clients techniques automatisés dans le trafic observé.', 'automation')}
    ${metric('Nouvelles origines', ...values.origins, icons.origins, '', 'Adresses IP observées pour la première fois dans l’historique actuellement disponible.', 'origins')}
  </section>`;
}

function overview(data, showMap = true, catalog = null) {
  const metrics = homeMetrics(data);
  if (showMap) return `${metrics}${mapPanel()}`;
  return trafficView(data);
}

function insightCard(icon, title, value, detail, tone = 'good', signal = '') {
  const definition = signalDefinitions[signal];
  const help = definition?.[1] || detail;
  const incident = signal ? signalIncidentStatus(signal) : { count: 0, tone: 'good' };
  const resolvedTone = tone;
  const navigation = signal ? `role="button" tabindex="0" data-signal-open="${esc(signal)}" aria-label="${esc(title)}, ouvrir le dossier détaillé"` : '';
  return `<article class="signal-card tone-${resolvedTone} ${signal ? 'signal-card-link' : ''}" ${signal ? `data-signal-card="${esc(signal)}"` : ''} ${navigation}><span class="signal-help" tabindex="0" data-tooltip="${esc(help)}" aria-label="${esc(help)}"><i data-lucide="${icon}"></i></span><div><span>${esc(title)} <em class="live-label">Live 5 min</em></span><strong data-live-value>${esc(value)}</strong><small data-live-detail>${esc(detail)}</small><div class="incident-strip tone-${incident.tone}" data-incident-count="${incident.count}"><span>Incidents ouverts</span><b>${number.format(incident.count)}</b></div></div>${signal ? '<i class="signal-arrow" data-lucide="chevron-right"></i>' : ''}</article>`;
}

function periodNavigator() {
  const presets = [['1h', '1 h'], ['6h', '6 h'], ['24h', '24 h'], ['7d', '7 j'], ['30d', '30 j']];
  return `<section class="subject-toolbar" aria-label="Période explorée"><div><span class="subject-live"><i data-lucide="history"></i>Archives</span><small>Graphiques et listes : ${esc(rangeLabel(state.range))}</small></div><div class="subject-ranges">${presets.map(([value, label]) => `<button type="button" data-subject-range="${value}" class="${state.range === value ? 'active' : ''}">${label}</button>`).join('')}<button type="button" data-subject-custom class="${presetRanges.has(state.range) ? '' : 'active'}"><i data-lucide="calendar-range"></i>Personnaliser</button></div></section>`;
}

function signalChart(rows, series, unit = '') {
  if (!rows?.length) return '<div class="empty">Aucune donnée sur cette période</div>';
  const width = 920, height = 270, left = 58, right = 18, top = 18, bottom = 42;
  const maximum = Math.max(1, ...rows.flatMap((row) => series.map((item) => Number(row[item.key] || 0))));
  const yMax = Math.ceil(maximum / Math.max(1, 10 ** Math.floor(Math.log10(maximum)))) * Math.max(1, 10 ** Math.floor(Math.log10(maximum)));
  const x = (index) => left + index * (width - left - right) / Math.max(1, rows.length - 1);
  const y = (value) => top + (yMax - Number(value || 0)) * (height - top - bottom) / yMax;
  const yTicks = Array.from({ length: 5 }, (_, index) => Math.round(yMax * index / 4));
  const xIndexes = [...new Set(Array.from({ length: Math.min(6, rows.length) }, (_, index) => Math.round(index * (rows.length - 1) / Math.max(1, Math.min(6, rows.length) - 1))))];
  const duration = rangeDurationMs(state.range);
  const xLabel = (value) => new Intl.DateTimeFormat('fr-FR', duration <= 21600e3 ? { hour: '2-digit', minute: '2-digit' } : duration <= 604800e3 ? { weekday: 'short', hour: '2-digit' } : { day: '2-digit', month: 'short' }).format(new Date(Number(value)));
  const grid = yTicks.map((value) => `<g><line class="chart-grid" x1="${left}" y1="${y(value)}" x2="${width - right}" y2="${y(value)}"/><text class="chart-axis-label" x="${left - 9}" y="${y(value) + 4}" text-anchor="end">${number.format(value)}</text></g>`).join('');
  const ticks = xIndexes.map((index) => `<g><line class="chart-tick" x1="${x(index)}" y1="${height - bottom}" x2="${x(index)}" y2="${height - bottom + 5}"/><text class="chart-axis-label" x="${x(index)}" y="${height - 16}" text-anchor="middle">${esc(xLabel(rows[index].bucket))}</text></g>`).join('');
  const paths = series.map((item) => `<polyline class="chart-series ${item.className}" points="${rows.map((row, index) => `${x(index)},${y(row[item.key])}`).join(' ')}"/>`).join('');
  const targets = series.flatMap((item) => rows.map((row, index) => `<circle class="chart-target" cx="${x(index)}" cy="${y(row[item.key])}" r="7" tabindex="0" data-series="${esc(item.label)}" data-value="${Number(row[item.key] || 0)}" data-unit="${esc(unit)}" data-time="${Number(row.bucket)}"><title>${esc(item.label)} : ${number.format(row[item.key] || 0)} ${esc(unit)}</title></circle>`)).join('');
  return `<div class="chart-shell"><svg class="chart" viewBox="0 0 ${width} ${height}" role="img"><title>Évolution de ${series.map((item) => item.label).join(' et ')}</title>${grid}${ticks}<line class="chart-axis" x1="${left}" y1="${top}" x2="${left}" y2="${height - bottom}"/><line class="chart-axis" x1="${left}" y1="${height - bottom}" x2="${width - right}" y2="${height - bottom}"/>${paths}${targets}<text class="chart-unit" x="${left}" y="11">${esc(unit)}</text></svg><div class="chart-tooltip" role="status" hidden></div></div><div class="chart-legend">${series.map((item) => `<span class="${item.className}">${esc(item.label)}</span>`).join('')}</div>`;
}

function compactBars(rows, label, value, className = '') {
  const max = Math.max(1, ...rows.map((row) => Number(value(row) || 0)));
  if (!rows.length) return '<div class="empty compact">Aucune donnée</div>';
  return `<div class="distribution subject-bars">${rows.map((row) => `<div class="bar-row"><span>${label(row)}</span><div class="track"><div class="fill ${className}" style="width:${Math.max(3, Number(value(row) || 0) / max * 100)}%"></div></div><strong>${number.format(value(row) || 0)}</strong></div>`).join('')}</div>`;
}

function detailEvents(title, subtitle, events) {
  return `<details class="panel subject-events"><summary><span><strong>${esc(title)}</strong><small>${esc(subtitle)}</small></span><span>Voir ${number.format(events.length)} lignes <i data-lucide="chevron-down"></i></span></summary>${events.length ? eventRows(events, false, true) : '<div class="empty compact">Aucun événement correspondant.</div>'}</details>`;
}

function trafficView(data, liveData = state.liveDashboard || data) {
  const s = liveData.summary, signals = dashboardSignals(liveData, liveRange), tones = metricTones(liveData);
  const peak = Math.max(0, ...(liveData.timeline || []).map((row) => Number(row.total || 0)));
  const summary = `<section class="detail-signals detail-focus-traffic">${insightCard('gauge', 'Débit moyen', rateLabel(signals.requestRate), evolutionLabel(signals.trafficDelta), tones.traffic, 'traffic-rate')}${insightCard('chart-no-axes-column-increasing', 'Maximum live', number.format(peak), `requêtes sur la minute la plus chargée des 5 dernières`, tones.traffic, 'traffic-peak')}${insightCard('database', 'Volume transféré', fmtBytes(s.bytes), `${number.format(s.total)} requêtes en 5 min`, 'good', 'traffic-volume')}${insightCard('route', 'Chemins actifs', number.format(liveData.topPaths.length), 'routes actives en 5 min', 'good', 'traffic-paths')}</section>`;
  const pathBars = compactBars(data.topPaths.slice(0, 8), (item) => `<code>${esc(item.path)}</code>`, (item) => item.requests);
  return `${periodNavigator()}${summary}<div class="subject-grid"><div class="subject-primary">${panel('Charge dans le temps', `Total des requêtes · granularité ${formatBucket(data.bucketMs)}`, signalChart(data.timeline, [{ key: 'total', label: 'Requêtes', className: 'human' }], 'requêtes / intervalle'))}</div><div class="subject-aside">${panel('Chemins les plus sollicités', 'Paramètres de requête exclus', pathBars)}${panel('Lecture rapide', 'Ce qui mérite un coup d’œil', `<div class="subject-facts"><div><span>Évolution</span><strong>${esc(evolutionLabel(signals.trafficDelta))}</strong></div><div><span>Réussite HTTP</span><strong>${percent(1 - signals.errorRate)}</strong></div><div><span>Latence p95</span><strong>${number.format(s.p95_ms || 0)} ms</strong></div></div>`)}</div></div>${detailEvents('Requêtes récentes', 'Drill-down technique, replié pour garder la page lisible', data.recent)}`;
}

function destroyMap() {
  if (!state.map) return;
  if (state.mapPulseFrame) cancelAnimationFrame(state.mapPulseFrame);
  state.map.remove();
  state.map = null;
  state.mapPulseFrame = null;
}

function worldGraticule() {
  const features = [];
  for (let longitude = -150; longitude <= 150; longitude += 30) features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[longitude, -60], [longitude, 82]] } });
  for (let latitude = -60; latitude <= 60; latitude += 30) features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[-180, latitude], [180, latitude]] } });
  return { type: 'FeatureCollection', features };
}

function animateMapPulses(map, features) {
  const source = map?.getSource('live-pulses');
  if (!source || !features.length) return;
  if (state.mapPulseFrame) cancelAnimationFrame(state.mapPulseFrame);
  source.setData({ type: 'FeatureCollection', features });
  const startedAt = performance.now(), duration = 1800;
  const frame = (now) => {
    if (state.map !== map || !map.getLayer('live-pulse-rings')) return;
    const progress = Math.min(1, (now - startedAt) / duration);
    map.setPaintProperty('live-pulse-rings', 'circle-radius', 5 + progress * 25);
    map.setPaintProperty('live-pulse-rings', 'circle-opacity', .7 * (1 - progress));
    map.setPaintProperty('live-pulse-rings', 'circle-stroke-opacity', .9 * (1 - progress));
    if (progress < 1) state.mapPulseFrame = requestAnimationFrame(frame);
    else {
      source.setData({ type: 'FeatureCollection', features: [] });
      state.mapPulseFrame = null;
    }
  };
  state.mapPulseFrame = requestAnimationFrame(frame);
}

function renderWorldMap(data) {
  const toolkit = globalThis.NeuribrainMap;
  const container = document.querySelector('#world-map');
  if (!container || !toolkit?.maplibregl || !toolkit?.countries) return;
  const { maplibregl, countries, borders } = toolkit;
  const widthFillZoom = Math.max(1.05, Math.log2(Math.max(640, container.clientWidth) / 512));
  const map = new maplibregl.Map({
    container, center: [5, 20], zoom: widthFillZoom, minZoom: widthFillZoom, maxZoom: 7,
    maxBounds: [[-179.8, -60], [179.8, 82]], attributionControl: false, renderWorldCopies: false,
    dragRotate: false, pitchWithRotate: false,
    style: { version: 8, sources: { countries: { type: 'geojson', data: countries }, borders: { type: 'geojson', data: borders }, graticule: { type: 'geojson', data: worldGraticule() } }, layers: [
      { id: 'ocean', type: 'background', paint: { 'background-color': '#d9eaf2' } },
      { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': '#9db6c3', 'line-width': 0.55, 'line-opacity': 0.3 } },
      { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': '#f8f8f3', 'fill-opacity': 1 } },
      { id: 'borders', type: 'line', source: 'borders', paint: { 'line-color': '#667985', 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.7, 5, 1.35], 'line-opacity': 0.76 } }
    ] }
  });
  state.map = map;
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Natural Earth · rendu local' }));
  const colors = { unknown: '#13875b', human: '#13875b', robot: '#6941c6', scanner: '#c23b3b', automation: '#a95d00', error: '#7a4242' };
  const points = Array.isArray(data?.points) ? data.points : [];
  state.mapPointRequests = new Map(points.map((point) => [point.ip, Number(point.requests)]));
  const geojson = { type: 'FeatureCollection', features: points.map((point) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [point.location.longitude, point.location.latitude] }, properties: {
    ip: point.ip, label: point.label || '', classification: point.classification, requests: Number(point.requests), risk: Number(point.risk),
    color: colors[point.classification] || '#2463eb', locationName: locationName(point), deviceName: deviceName(point.client)
  } })) };
  state.mapGeojson = geojson;
  map.on('load', () => {
    map.touchZoomRotate?.disableRotation();
    const demoMarkers = Boolean(state.session?.demo);
    const initialGeojson = { ...geojson, features: geojson.features.filter((feature) => state.classifications.includes(feature.properties.classification)) };
    map.addSource('traffic', { type: 'geojson', data: initialGeojson, cluster: !demoMarkers, clusterMaxZoom: 5, clusterRadius: 38, clusterProperties: {
      human_count: ['+', ['case', ['==', ['get', 'classification'], 'unknown'], 1, 0]],
      robot_count: ['+', ['case', ['==', ['get', 'classification'], 'robot'], 1, 0]],
      scanner_count: ['+', ['case', ['==', ['get', 'classification'], 'scanner'], 1, 0]],
      automation_count: ['+', ['case', ['==', ['get', 'classification'], 'automation'], 1, 0]],
      error_count: ['+', ['case', ['==', ['get', 'classification'], 'error'], 1, 0]]
    } });
    map.addSource('live-pulses', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const clusterColor = ['case',
      ['all', ['>=', ['get', 'human_count'], ['get', 'robot_count']], ['>=', ['get', 'human_count'], ['get', 'scanner_count']], ['>=', ['get', 'human_count'], ['get', 'automation_count']], ['>=', ['get', 'human_count'], ['get', 'error_count']]], colors.unknown,
      ['all', ['>=', ['get', 'robot_count'], ['get', 'scanner_count']], ['>=', ['get', 'robot_count'], ['get', 'automation_count']], ['>=', ['get', 'robot_count'], ['get', 'error_count']]], colors.robot,
      ['all', ['>=', ['get', 'scanner_count'], ['get', 'automation_count']], ['>=', ['get', 'scanner_count'], ['get', 'error_count']]], colors.scanner,
      ['>=', ['get', 'automation_count'], ['get', 'error_count']], colors.automation,
      colors.error];
    map.addLayer({ id: 'traffic-clusters', type: 'circle', source: 'traffic', filter: ['has', 'point_count'], paint: {
      'circle-color': clusterColor, 'circle-opacity': 0.9, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2,
      'circle-radius': ['step', ['get', 'point_count'], 15, 10, 19, 50, 24, 200, 30]
    } });
    map.addLayer({ id: 'traffic-points', type: 'circle', source: 'traffic', filter: ['!', ['has', 'point_count']], paint: {
      'circle-color': ['get', 'color'], 'circle-opacity': 0.9, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2,
      'circle-radius': demoMarkers
        ? ['interpolate', ['linear'], ['get', 'requests'], 1, 3, 50, 4.5, 250, 6.5, 1000, 9]
        : ['interpolate', ['linear'], ['get', 'requests'], 1, 6, 50, 10, 250, 15, 1000, 20]
    } });
    map.addLayer({ id: 'live-pulse-rings', type: 'circle', source: 'live-pulses', paint: {
      'circle-color': ['get', 'color'], 'circle-radius': 5, 'circle-opacity': .7,
      'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2, 'circle-stroke-opacity': .9
    } });
    map.on('click', 'traffic-clusters', async (event) => {
      const feature = map.queryRenderedFeatures(event.point, { layers: ['traffic-clusters'] })[0];
      const zoom = await map.getSource('traffic').getClusterExpansionZoom(feature.properties.cluster_id);
      map.easeTo({ center: feature.geometry.coordinates, zoom });
    });
    map.on('click', 'traffic-points', (event) => {
      const feature = event.features[0], point = feature.properties;
      const popup = `<div class="map-popup"><div>${status(point.classification)}<strong>${number.format(point.requests)} requete${Number(point.requests) > 1 ? 's' : ''}</strong></div>${point.label ? `<b>${esc(point.label)}</b>` : ''}<button class="ip-button" data-ip="${esc(point.ip)}">${esc(point.ip)}</button><span>${esc(point.locationName)}</span><small>${esc(point.deviceName)} · risque ${esc(point.risk)}</small></div>`;
      new maplibregl.Popup({ offset: 14, closeButton: true }).setLngLat(feature.geometry.coordinates).setHTML(popup).addTo(map);
    });
    for (const layer of ['traffic-clusters', 'traffic-points']) {
      map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
    }
  });
  const mapCount = document.querySelector('#map-count span');
  if (mapCount) mapCount.textContent = `${number.format(points.length)} origine${points.length > 1 ? 's' : ''}`;
  document.querySelector('#map-empty').hidden = points.length !== 0;
}

function eventsView(events, title = 'Journal des evenements') { return panel(title, `${events.length} lignes affichees · tri ${state.eventOrder === 'asc' ? 'croissant' : 'decroissant'}`, eventRows(events, false, true)); }
function ipView(data, liveData = state.liveDashboard || data) {
  const s = liveData.summary, highRisk = liveData.topIps.filter((item) => Number(item.risk) >= 70).length;
  const returning = Math.max(0, Number(s.unique_ips || 0) - Number(s.new_origins || 0));
  const intro = `<section class="detail-signals detail-focus-origins">${insightCard('network', 'Origines actives', number.format(s.unique_ips), 'adresses distinctes sur 5 min', 'good', 'origins-active')}${insightCard('user-round-plus', 'Nouvelles', number.format(s.new_origins || 0), `${percent(Number(s.new_origins || 0) / Math.max(1, Number(s.unique_ips || 0)))} des origines live`, metricTones(liveData).origins, 'origins-new')}${insightCard('repeat-2', 'Déjà connues', number.format(returning), 'déjà observées avant ces 5 min', 'good', 'origins-known')}${insightCard('globe-2', 'Pays observés', number.format(liveData.topCountries.length), 'zones actives sur 5 min', 'good', 'origins-countries')}</section>`;
  const countryBars = compactBars(data.topCountries.slice(0, 8), (item) => `<span class="country-mini">${esc(item.country)} · ${esc(countryName(item.country))}</span>`, (item) => item.requests);
  const desktop = `<div class="table-wrap ip-desktop"><table><thead><tr><th>Identité IP</th><th>Localisation approximative</th><th>Appareil</th><th class="num">Requetes</th><th class="num">Suspects</th><th class="num">Risque</th><th>Derniere activite</th></tr></thead><tbody>${data.topIps.map((item) => `<tr><td>${ipIdentity(item)}</td><td>${esc(locationName(item))}</td><td class="client-cell"><strong>${esc(deviceName(item.client))}</strong><small>${esc(deviceDetail(item.client))}</small></td><td class="num">${number.format(item.requests)}</td><td class="num">${number.format(item.scanners)}</td><td class="num">${risk(item.risk)}</td><td>${fmtDate(item.last_seen)}</td></tr>`).join('')}</tbody></table></div>`;
  const mobile = `<div class="mobile-ip-list">${data.topIps.map((item) => `<article class="mobile-ip-card"><header>${ipIdentity(item)}${risk(item.risk)}</header><strong>${esc(locationName(item))}</strong><span>${esc(deviceName(item.client))}${deviceDetail(item.client) ? ` · ${esc(deviceDetail(item.client))}` : ''}</span><footer><span>${number.format(item.requests)} requêtes</span><span>${number.format(item.scanners)} suspectes</span><time>${fmtDate(item.last_seen)}</time></footer></article>`).join('')}</div>`;
  return `${periodNavigator()}${intro}<div class="subject-grid"><div class="subject-primary">${panel('Origines actives dans le temps', `Adresses distinctes par intervalle ${formatBucket(data.bucketMs)}`, signalChart(data.timeline, [{ key: 'active_origins', label: 'Origines actives', className: 'blue' }], 'origines / intervalle'))}</div><div class="subject-aside">${panel('Pays les plus actifs', 'Volume de requêtes et non population', countryBars)}${panel('À surveiller', 'Risque élevé parmi les premières origines', `<div class="subject-facts"><div><span>Origines à risque</span><strong>${number.format(highRisk)}</strong></div><div><span>Nouvelles</span><strong>${number.format(s.new_origins || 0)}</strong></div><div><span>Récurrentes</span><strong>${number.format(returning)}</strong></div></div>`)}</div></div><details class="panel subject-events"><summary><span><strong>Origines les plus actives</strong><small>Cliquez une IP pour ouvrir sa fiche complète</small></span><span>Voir ${number.format(data.topIps.length)} origines <i data-lucide="chevron-down"></i></span></summary>${desktop}${mobile}</details>`;
}

function automationView(data, events, liveData = state.liveDashboard || data) {
  const s = liveData.summary, signals = dashboardSignals(liveData, liveRange), tones = metricTones(liveData);
  const robotShare = Number(s.robots || 0) / Math.max(1, Number(s.total || 0));
  const technicalShare = Number(s.automations || 0) / Math.max(1, Number(s.total || 0));
  const intro = `<section class="detail-signals detail-focus-automation">${insightCard('bot', 'Part automatisée', percent(signals.automationRate), `${number.format(signals.automationTotal)} requêtes en 5 min`, tones.automation, 'automation-share')}${insightCard('badge-check', 'Robots connus', percent(robotShare), `${number.format(s.robots || 0)} requêtes en 5 min`, 'good', 'automation-robots')}${insightCard('terminal', 'Clients techniques', percent(technicalShare), `${number.format(s.automations || 0)} requêtes en 5 min`, technicalShare >= .35 ? 'warning' : 'good', 'automation-clients')}${insightCard('fingerprint', 'Signatures actives', number.format(liveData.topAgents.length), 'User-Agents actifs en 5 min', 'good', 'automation-agents')}</section>`;
  const agentBars = compactBars(data.topAgents.slice(0, 8), (item) => `<span title="${esc(item.agent)}">${esc(String(item.agent).slice(0, 34))}</span>`, (item) => item.requests, 'robot');
  const pathBars = compactBars([...data.topPaths].sort((a, b) => Number(b.automated) - Number(a.automated)).slice(0, 7), (item) => `<code>${esc(item.path)}</code>`, (item) => item.automated, 'robot');
  return `${periodNavigator()}${intro}<div class="subject-grid"><div class="subject-primary">${panel('Cadence automatisée', `Robots et clients techniques · granularité ${formatBucket(data.bucketMs)}`, signalChart(data.timeline, [{ key: 'automated', label: 'Trafic automatisé', className: 'robot' }], 'requêtes / intervalle'))}</div><div class="subject-aside">${panel('Agents les plus actifs', 'Signature déclarative, donc usurpable', agentBars)}${panel('Chemins parcourus', 'Cibles favorites des clients automatisés', pathBars)}</div></div>${detailEvents('Activité automatisée récente', 'Robots connus et clients techniques', events)}`;
}

function threatsView(data, events, liveData = state.liveDashboard || data) {
  const s = liveData.summary, signals = dashboardSignals(liveData, liveRange), tones = metricTones(liveData);
  const highRisk = liveData.topIps.filter((item) => Number(item.risk) >= 70).length;
  const intro = `<section class="detail-signals detail-focus-threats">${insightCard('shield-alert', 'Menaces actives', number.format(s.threat_ips || 0), 'origines distinctes sur 5 min', tones.threats, 'threats-active')}${insightCard('crosshair', 'Requêtes suspectes', number.format(s.scanners || 0), percent(signals.threatRate) + ' du trafic live', tones.threats, 'threats-requests')}${insightCard('siren', 'Risque élevé', number.format(highRisk), 'origines live prioritaires', highRisk ? 'warning' : 'good', 'threats-risk')}${insightCard('route', 'Chemins visés', number.format(liveData.topPaths.filter((item) => Number(item.threats) > 0).length), 'chemins sensibles sur 5 min', Number(s.scanners || 0) ? tones.threats : 'good', 'threats-paths')}</section>`;
  const paths = [...data.topPaths].filter((item) => Number(item.threats) > 0).sort((a, b) => Number(b.threats) - Number(a.threats)).slice(0, 8);
  const sources = data.topIps.filter((item) => Number(item.scanners) > 0).slice(0, 8);
  return `${periodNavigator()}${intro}<div class="subject-grid"><div class="subject-primary">${panel('Pression hostile dans le temps', `Signaux de scan · granularité ${formatBucket(data.bucketMs)}`, signalChart(data.timeline, [{ key: 'scanners', label: 'Requêtes suspectes', className: 'scanner' }], 'signaux / intervalle'))}</div><div class="subject-aside">${panel('Chemins ciblés', 'Endpoints sensibles ou explorés', compactBars(paths, (item) => `<code>${esc(item.path)}</code>`, (item) => item.threats, 'scanner'))}${panel('Sources prioritaires', 'Classées par risque et volume suspect', compactBars(sources, (item) => ipIdentity(item, true), (item) => item.scanners, 'scanner'))}</div></div>${detailEvents('Événements de menace récents', 'Détail technique à ouvrir seulement si nécessaire', events)}`;
}

function errorsView(data, liveData = state.liveDashboard || data) {
  const s = liveData.summary, signals = dashboardSignals(liveData, liveRange), tones = metricTones(liveData);
  const liveFailingPaths = [...liveData.topPaths].filter((item) => Number(item.server_errors) > 0).sort((a, b) => Number(b.server_errors) - Number(a.server_errors));
  const failingPaths = [...data.topPaths].filter((item) => Number(item.server_errors) > 0).sort((a, b) => Number(b.server_errors) - Number(a.server_errors));
  const intro = `<section class="detail-signals detail-focus-errors">${insightCard('triangle-alert', 'Taux 5xx', percent(signals.errorRate), `${number.format(s.errors || 0)} réponses serveur en 5 min`, tones.errors, 'errors-rate')}${insightCard('users-round', 'Origines touchées', number.format(s.error_origins || 0), 'adresses touchées en 5 min', tones.errors, 'errors-origins')}${insightCard('route-off', 'Chemins défaillants', number.format(liveFailingPaths.length), 'routes en erreur sur 5 min', tones.errors, 'errors-paths')}${insightCard('circle-check', 'Réussite HTTP', percent(1 - signals.errorRate), 'requêtes live hors erreurs 5xx', tones.errors, 'errors-success')}</section>`;
  const codes = data.statusCodes.filter((item) => Number(item.status) >= 500);
  return `${periodNavigator()}${intro}<div class="subject-grid"><div class="subject-primary">${panel('Erreurs serveur dans le temps', `Réponses HTTP 5xx · granularité ${formatBucket(data.bucketMs)}`, signalChart(data.timeline, [{ key: 'server_errors', label: 'Erreurs 5xx', className: 'error' }], 'erreurs / intervalle'))}</div><div class="subject-aside">${panel('Codes retournés', 'Répartition des réponses 5xx', compactBars(codes, (item) => `<span>HTTP ${esc(item.status)}</span>`, (item) => item.count, 'error'))}${panel('Chemins les plus touchés', 'Priorisés par nombre d’erreurs', compactBars(failingPaths.slice(0, 8), (item) => `<code>${esc(item.path)}</code>`, (item) => item.server_errors, 'error'))}</div></div>${detailEvents('Dernières erreurs serveur', 'Requêtes ayant reçu une réponse HTTP 5xx', data.recentErrors)}`;
}

function latencyView(data, liveData = state.liveDashboard || data) {
  const s = liveData.summary, tones = metricTones(liveData);
  const slowPaths = [...data.topPaths].sort((a, b) => Number(b.avg_ms) - Number(a.avg_ms)).slice(0, 8);
  const p50Tone = Number(s.p50_ms || 0) >= 900 ? 'critical' : Number(s.p50_ms || 0) >= 400 ? 'warning' : 'good';
  const p99Tone = Number(s.p99_ms || 0) >= 1500 ? 'critical' : Number(s.p99_ms || 0) >= 700 ? 'warning' : 'good';
  const slowTone = Number(s.slow_requests || 0) / Math.max(1, Number(s.total || 0)) >= .05 ? 'critical' : Number(s.slow_requests || 0) ? 'warning' : 'good';
  const intro = `<section class="detail-signals detail-focus-latency">${insightCard('timer', 'Médiane p50', `${number.format(s.p50_ms || 0)} ms`, 'une requête sur deux est plus rapide', p50Tone, 'latency-p50')}${insightCard('gauge', 'Latence p95', `${number.format(s.p95_ms || 0)} ms`, 'seuil de confort utilisateur', tones.latency, 'latency-p95')}${insightCard('alarm-clock', 'Latence p99', `${number.format(s.p99_ms || 0)} ms`, 'cas les plus lents', p99Tone, 'latency-p99')}${insightCard('snail', 'Requêtes lentes', number.format(s.slow_requests || 0), 'temps de réponse supérieur à 1 s', slowTone, 'latency-slow')}</section>`;
  return `${periodNavigator()}${intro}<div class="subject-grid"><div class="subject-primary">${panel('Temps de réponse dans le temps', `Moyenne et pointe par intervalle ${formatBucket(data.bucketMs)}`, signalChart(data.timeline, [{ key: 'avg_ms', label: 'Moyenne', className: 'automation' }, { key: 'max_ms', label: 'Pointe', className: 'error' }], 'millisecondes'))}</div><div class="subject-aside">${panel('Distribution des réponses', 'Du plus rapide au plus lent', compactBars(data.latencyBuckets, (item) => `<span>${esc(item.bucket)}</span>`, (item) => item.count, 'automation'))}${panel('Chemins les plus lents', 'Temps moyen observé', compactBars(slowPaths, (item) => `<code>${esc(item.path)}</code>`, (item) => item.avg_ms, 'automation'))}</div></div>${detailEvents('Dernières requêtes lentes', 'Temps de réponse supérieur ou égal à une seconde', data.recentSlow)}`;
}

function renderSubjectView(name, data, liveData = state.liveDashboard || data) {
  if (name === 'traffic') return trafficView(data, liveData);
  if (name === 'errors') return errorsView(data, liveData);
  if (name === 'latency') return latencyView(data, liveData);
  if (name === 'threats') return threatsView(data, data.recentThreats, liveData);
  if (name === 'automation') return automationView(data, data.recentAutomation, liveData);
  if (name === 'origins') return ipView(data, liveData);
  return '';
}

async function systemView() {
  const data = await api('/api/system');
  const availableMemory = data.memory.available ?? data.memory.free;
  const usedMemory = data.memory.total - availableMemory;
  const usedDisk = data.disk ? data.disk.total - data.disk.free : 0;
  return `<section class="metrics">${metric('Disponibilite', `${Math.floor(data.uptime / 86400)} j`, 'Depuis le dernier demarrage', 'clock-3')}${metric('Charge', Number(data.load[0]).toFixed(2), 'Moyenne sur 1 minute', 'cpu')}${metric('Memoire', `${Math.round(usedMemory / data.memory.total * 100)} %`, `${fmtBytes(usedMemory)} utilises, ${fmtBytes(availableMemory)} disponibles`, 'memory-stick')}${metric('Disque', data.disk ? `${Math.round(usedDisk / data.disk.total * 100)} %` : '--', data.disk ? `${fmtBytes(data.disk.free)} libres` : 'Indisponible', 'hard-drive')}</section>${panel('Services', 'Etat systemd au dernier controle', `<div class="service-grid">${data.services.map((service) => `<div class="service ${service.status === 'active' ? '' : 'off'}"><span class="service-dot"></span><span><strong>${esc(service.name)}</strong><small>${esc(service.status)}</small></span></div>`).join('')}</div>`)}`;
}

async function load() {
  destroyMap();
  const filterBar = document.querySelector('#dashboard-filters');
  const filterHome = document.querySelector('#filters-home');
  if (filterBar && filterBar.parentElement !== filterHome) filterHome.append(filterBar);
  filterHome.hidden = true;
  view.innerHTML = '<div class="loading">Chargement des donnees...</div>';
  try {
    if (!state.session) state.session = await api('/api/session');
    hideAuthGate();
    document.querySelector('#identity-name').textContent = state.session.identity.name || 'Pat';
    document.querySelector('#identity-mode').textContent = state.session.demo ? 'Demo publique' : 'Acces prive';
    updateSync(state.session.collector, state.session.demo);
    if (state.view === 'system') view.innerHTML = await systemView();
    else {
      const requests = [
        api(`/api/dashboard?${query()}`),
        state.liveDashboard || api(`/api/dashboard?${query({ range: liveRange, classifications: allClassifications })}`),
        state.view === 'overview' ? api(`/api/map?${query({ classifications: allClassifications })}`) : Promise.resolve(null),
        state.session.demo ? api('/api/demo/scenarios') : Promise.resolve(null)
      ];
      const [dashboard, liveDashboard, mapData, scenarios] = await Promise.all(requests);
      state.dashboard = dashboard;
      state.liveDashboard = liveDashboard;
      if (scenarios) {
        state.scenarios = scenarios;
        document.querySelector('#history-content').innerHTML = scenarioHistory(scenarios);
      } else if (!state.session.demo) {
        document.querySelector('#history-content').innerHTML = '<div class="empty"><strong>Aucun rapport automatique enregistré</strong><span>Les analyses à la demande restent disponibles depuis les fiches IP. La planification GPT sera activée dans une prochaine étape.</span></div>';
        const reportStatus = document.querySelector('#report-dialog .report-status');
        if (reportStatus) {
          reportStatus.className = 'report-status tone-good';
          reportStatus.querySelector('strong').textContent = 'Planification disponible prochainement';
          reportStatus.querySelector('span').textContent = 'Aucune tâche automatique ni donnée simulée n’est active sur cette instance privée.';
          reportStatus.querySelector('small').textContent = 'Inactive';
        }
      }
      updateAiWatch();
      if (state.view === 'overview') {
        view.innerHTML = overview(state.liveDashboard, true, state.scenarios);
        updateCountryRanking(mapData);
        renderWorldMap(mapData);
      }
      else view.innerHTML = renderSubjectView(state.view, state.dashboard, state.liveDashboard);
    }
    activateIcons();
    if (state.focus) {
      const target = document.querySelector(`.detail-focus-${CSS.escape(state.focus)}`);
      target?.classList.add('detail-focus-active');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      state.focus = '';
    }
  } catch (error) {
    console.error('view-load-failed', error);
    if (error.status === 401) { await showAuthGate(); return; }
    view.innerHTML = `<div class="empty">${esc(error.message)}</div>`;
  }
}

function updateSync(collector, demo = false) {
  const banner = document.querySelector('#sync-banner');
  const healthChip = document.querySelector('#server-health-chip');
  banner.hidden = true;
  if (demo) {
    if (healthChip) healthChip.hidden = true;
    document.querySelector('#demo-chip').hidden = false;
    document.querySelector('#side-status').textContent = 'Mode démonstration';
    document.querySelector('#side-updated').textContent = 'Scénario synthétique';
    return;
  }
  if (healthChip) healthChip.hidden = false;
  document.querySelector('#demo-chip').hidden = true;
  const healthy = collector.status === 'synced';
  const delayed = collector.lastCollectedAt && Date.now() - Number(collector.lastCollectedAt) > 30_000;
  const operational = healthy && !delayed;
  document.querySelector('#side-status').textContent = healthy ? 'Collecte active' : 'Collecte a verifier';
  document.querySelector('#side-updated').textContent = collector.lastCollectedAt ? `Mis a jour ${fmtDate(collector.lastCollectedAt, { short: true, hour: '2-digit', minute: '2-digit' })}` : 'En attente';
  if (healthChip) {
    healthChip.classList.toggle('off', !operational);
    healthChip.querySelector('strong').textContent = operational ? 'Serveur & collecte actifs' : 'Collecte à vérifier';
    healthChip.title = operational
      ? `WATCH fonctionne. Dernière collecte : ${fmtDate(collector.lastCollectedAt, { short: true, hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
      : `Le serveur répond, mais la collecte n'est pas synchronisée (${collector.status || 'inconnue'}).`;
  }
}

async function openIp(ip) {
  state.analysisTarget = null;
  const dialog = document.querySelector('#ip-dialog');
  document.querySelector('#dialog-title').textContent = ip;
  const content = document.querySelector('#dialog-content'); content.innerHTML = '<div class="loading">Chargement...</div>'; dialog.showModal();
  try {
    const data = await api(`/api/ip/${encodeURIComponent(ip)}?range=${state.range}`), s = data.summary;
    document.querySelector('#dialog-title').textContent = data.tag?.label || ip;
    const primaryClient = data.agents[0]?.client;
    const location = data.location;
    const coordinates = Number.isFinite(location?.latitude) && Number.isFinite(location?.longitude) ? `${Number(location.latitude).toFixed(2)}, ${Number(location.longitude).toFixed(2)}` : 'Non disponibles';
    const paths = data.paths.length ? `<div class="distribution">${data.paths.map((item) => `<div class="bar-row"><code>${esc(item.path)}</code><div class="track"><div class="fill" style="width:${Math.max(4, item.requests / data.paths[0].requests * 100)}%"></div></div><strong>${number.format(item.requests)}</strong></div>`).join('')}</div>` : '<div class="empty compact">Aucun chemin</div>';
    const agents = data.agents.map((agent) => `<div class="agent-row"><div><strong>${esc(deviceName(agent.client))}</strong><small>${esc(deviceDetail(agent.client))}</small><code>${esc(agent.user_agent || 'vide')}</code></div><strong>${number.format(agent.requests)}</strong></div>`).join('');
    const tagEditor = state.session?.demo ? '<div class="sync-banner demo-readonly"><div><strong>Démonstration publique</strong><span>Les données sont synthétiques et cette fiche est en lecture seule.</span></div></div>' : `<form class="tag-editor" id="ip-tag-form"><label><span>Nom de cette IP</span><input id="ip-tag-input" type="text" maxlength="80" autocomplete="off" placeholder="Ex. Pat, téléphone de Pat" value="${esc(data.tag?.label || '')}"></label><div class="tag-actions"><button class="command-button primary" type="submit"><i data-lucide="save"></i>Enregistrer</button>${data.tag ? '<button class="command-button" id="ip-tag-delete" type="button"><i data-lucide="trash-2"></i>Retirer</button>' : ''}</div><p id="ip-tag-feedback">Le nom sera affiché sur tout l’historique associé à cette adresse exacte.</p></form>`;
    const analystReady = state.session?.analyst?.configured;
    const ipAnalysisLabel = data.ipAnalysis ? (data.ipAnalysis.stale ? 'Actualiser l’IP' : 'Voir l’analyse IP') : 'Analyser l’IP';
    const ipAnalysisButton = `<button class="command-button primary ip-analysis-command ${data.ipAnalysis ? 'cached' : ''}" type="button" data-analysis-ip="${esc(ip)}" data-analysis-range="${esc(state.range)}" ${analystReady && (!state.session?.demo || data.ipAnalysis) ? '' : 'disabled'}><i data-lucide="scan-search"></i><span>${ipAnalysisLabel}</span></button>`;
    const analystPanel = `<section class="panel analyst-panel" id="analyst-panel"><header class="panel-header"><div><h2>Analyse Bernard</h2><p>${analystReady ? 'Diagnostic global de l’IP et zoom par requête' : 'Clé API OpenAI à configurer'}</p></div>${ipAnalysisButton}</header><div class="panel-body" id="analysis-body">${analystReady ? '<div class="analysis-empty"><strong>Analyse toute l’IP</strong><span>Toutes les requêtes de la période contribuent au diagnostic. Tu peux aussi examiner une ligne précise avec les boutons Voir ou Analyser.</span></div>' : '<div class="analysis-error"><strong>Bernard n’est pas encore connecté</strong><span>La fonction sera disponible après la configuration sécurisée de la clé API.</span></div>'}</div><p class="analysis-disclosure">L’analyse IP utilise les agrégats complets de la période et un détail récent borné. Une analyse peut transmettre à OpenAI l’adresse, les User-Agents et les chemins expurgés. Aucun secret, cookie, corps ou paramètre d’URL n’est envoyé.</p></section>`;
    const dangerZone = state.session?.demo ? '' : `<section class="danger-zone"><div><strong>Supprimer cette IP</strong><p>Efface ses ${number.format(s.requests)} événements et son éventuel nom. Les nouvelles requêtes de cette adresse pourront réapparaître.</p></div><button class="command-button danger" id="ip-delete-start" type="button"><i data-lucide="trash-2"></i>Supprimer</button><div class="delete-confirmation" id="ip-delete-confirmation" hidden><strong>Supprimer définitivement cette IP de la base Watch ?</strong><span><button class="command-button" id="ip-delete-cancel" type="button">Annuler</button><button class="command-button danger" id="ip-delete-confirm" type="button"><i data-lucide="trash-2"></i>Confirmer la suppression</button></span><small id="ip-delete-feedback"></small></div></section>`;
    content.innerHTML = `${tagEditor}<section class="metrics ip-metrics">${metric('Requetes', number.format(s.requests), 'Sur la période', 'activity')}${metric('Appareil', deviceName(primaryClient), deviceDetail(primaryClient) || 'Non identifié', 'monitor-smartphone')}${metric('Localisation', locationName({ location, country: s.country }), `Coordonnées approx. ${coordinates}`, 'map-pin')}${metric('Risque', s.risk, `${number.format(s.scanners)} requetes suspectes`, 'gauge')}</section><div class="ip-detail-grid">${panel('Chemins principaux', 'Regroupés sur la période', paths)}${panel('Clients observés', 'User-Agent déclaratif et donc usurpable', agents || '<div class="empty compact">Aucun client</div>')}</div><div class="section-gap">${panel('Chronologie de cette IP', `${data.activity.length} dernières requêtes sur la période sélectionnée`, eventRows(data.activity, true))}</div><div class="section-gap">${analystPanel}</div><p class="geo-note">La ville et les coordonnées désignent une zone IP approximative, jamais une adresse physique. <a href="https://db-ip.com" target="_blank" rel="noreferrer">Données DB-IP Lite</a>.</p>${dangerZone}`;
    const analystSection = content.querySelector('#analyst-panel')?.parentElement;
    const metricSection = content.querySelector('.ip-metrics');
    if (analystSection && metricSection) metricSection.after(analystSection);
    const timelineBody = [...content.querySelectorAll('.section-gap .panel')]
      .find((candidate) => candidate.querySelector('table'));
    if (timelineBody) {
      [...timelineBody.children].filter((child) => !child.classList.contains('panel-header')).forEach((child) => child.remove());
      timelineBody.insertAdjacentHTML('beforeend', `<div class="ip-event-tools"><label><span>Filtrer les evenements</span><input id="ip-event-search" type="search" placeholder="Chemin, domaine, nature ou code"></label><label><span>Trier par</span><select id="ip-event-sort"><option value="occurred_at:desc">Date - plus recent</option><option value="occurred_at:asc">Date - plus ancien</option><option value="risk_score:desc">Risque - decroissant</option><option value="classification:asc">Nature - A-Z</option><option value="path:asc">Requete - A-Z</option><option value="status:asc">Code HTTP - croissant</option></select></label></div><div id="ip-event-results"></div>`);
      const renderIpEvents = () => {
        const needle = content.querySelector('#ip-event-search')?.value.trim().toLowerCase() || '';
        const [key, order] = (content.querySelector('#ip-event-sort')?.value || 'occurred_at:desc').split(':');
        const filtered = data.activity.filter((item) => !needle || [item.host, item.path, item.method, item.status, labels[item.classification], item.user_agent].some((value) => String(value || '').toLowerCase().includes(needle)));
        filtered.sort((left, right) => {
          const a = left[key] ?? '', b = right[key] ?? '';
          const result = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'fr', { numeric: true });
          return order === 'asc' ? result : -result;
        });
        content.querySelector('#ip-event-results').innerHTML = filtered.length ? `<p class="ip-event-count">${number.format(filtered.length)} evenement${filtered.length > 1 ? 's' : ''}</p>${eventRows(filtered, true)}` : '<div class="empty compact">Aucun evenement ne correspond au filtre.</div>';
        activateIcons();
      };
      content.querySelector('#ip-event-search').addEventListener('input', renderIpEvents);
      content.querySelector('#ip-event-sort').addEventListener('change', renderIpEvents);
      renderIpEvents();
    }
    activateIcons();
    const cachedEvent = analystReady ? data.activity.find((event) => event.analysis_cached) : null;
    if (analystReady) analyzeIp(ip, state.range, false, false).then((loaded) => {
      if (!loaded && cachedEvent) loadCachedAnalysis(cachedEvent.id);
    });
    document.querySelector('#ip-tag-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const label = document.querySelector('#ip-tag-input').value.trim();
      const feedback = document.querySelector('#ip-tag-feedback');
      if (!label) { feedback.textContent = 'Entre un nom avant d’enregistrer.'; return; }
      try {
        feedback.textContent = 'Enregistrement...';
        await api(`/api/ip/${encodeURIComponent(ip)}/tag`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label }) });
        dialog.close(); await load(); openIp(ip);
      } catch (error) { feedback.textContent = error.message; }
    });
    document.querySelector('#ip-tag-delete')?.addEventListener('click', async () => {
      const feedback = document.querySelector('#ip-tag-feedback');
      try {
        feedback.textContent = 'Suppression...';
        await api(`/api/ip/${encodeURIComponent(ip)}/tag`, { method: 'DELETE' });
        dialog.close(); await load(); openIp(ip);
      } catch (error) { feedback.textContent = error.message; }
    });
    const deleteStart = document.querySelector('#ip-delete-start');
    const deleteConfirmation = document.querySelector('#ip-delete-confirmation');
    deleteStart?.addEventListener('click', () => {
      deleteStart.hidden = true;
      deleteConfirmation.hidden = false;
      deleteConfirmation.scrollIntoView({ block: 'nearest' });
    });
    document.querySelector('#ip-delete-cancel')?.addEventListener('click', () => {
      deleteConfirmation.hidden = true;
      deleteStart.hidden = false;
    });
    document.querySelector('#ip-delete-confirm')?.addEventListener('click', async (event) => {
      const feedback = document.querySelector('#ip-delete-feedback');
      event.currentTarget.disabled = true;
      feedback.textContent = 'Suppression en cours...';
      try {
        await api(`/api/ip/${encodeURIComponent(ip)}`, { method: 'DELETE' });
        dialog.close();
        await load();
      } catch (error) {
        event.currentTarget.disabled = false;
        feedback.textContent = error.message;
      }
    });
  } catch (error) { content.innerHTML = `<div class="empty">${esc(error.message)}</div>`; }
}

let liveRefreshBusy = false;
async function refreshLiveData() {
  const subjectView = subjectViews.includes(state.view);
  if (liveRefreshBusy || !state.session || (!subjectView && state.view !== 'overview') || document.hidden) return;
  liveRefreshBusy = true;
  try {
    const requests = [api('/api/session'), api(`/api/dashboard?${query({ range: liveRange, classifications: allClassifications })}`)];
    if (state.view === 'overview') requests.push(api(`/api/map?${query({ classifications: allClassifications })}`));
    const [session, liveDashboard, mapData] = await Promise.all(requests);
    state.session = session;
    state.liveDashboard = liveDashboard;
    updateSync(session.collector, session.demo);
    updateAiWatch();
    if (subjectView) {
      const holder = document.createElement('div');
      holder.innerHTML = renderSubjectView(state.view, state.dashboard, liveDashboard);
      const nextSignals = holder.querySelector('.detail-signals');
      const currentSignals = view.querySelector('.detail-signals');
      if (nextSignals && currentSignals) currentSignals.replaceWith(nextSignals);
      activateIcons();
      if (state.activeSignal && document.querySelector('#signal-dialog')?.open) state.activeSignalItem ? renderSignalSourceDetail() : renderSignalInvestigation(state.activeSignal);
      document.querySelector('#side-updated').textContent = `Flux live ${new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date())}`;
      return;
    }
    const tones = metricTones(liveDashboard);
    const values = homeMetricValues(liveDashboard);
    for (const [key, [value, detail]] of Object.entries(values)) {
      const card = document.querySelector(`[data-metric="${key}"]`);
      if (!card) continue;
      const changed = card.querySelector('[data-live-value]')?.textContent !== value;
      card.querySelector('[data-live-value]').textContent = value;
      card.querySelector('[data-live-detail]').textContent = detail;
      card.classList.remove('tone-good', 'tone-warning', 'tone-critical');
      card.classList.add(`tone-${tones[key]}`);
      if (changed) {
        card.classList.remove('metric-updated');
        requestAnimationFrame(() => card.classList.add('metric-updated'));
        setTimeout(() => card.classList.remove('metric-updated'), 900);
      }
    }
    if (state.view === 'overview' && mapData) {
      const colors = { unknown: '#13875b', human: '#13875b', robot: '#6941c6', scanner: '#c23b3b', automation: '#a95d00', error: '#7a4242' };
      const geojson = { type: 'FeatureCollection', features: mapData.points.map((point) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [point.location.longitude, point.location.latitude] }, properties: {
        ip: point.ip, label: point.label || '', classification: point.classification, requests: Number(point.requests), risk: Number(point.risk), color: colors[point.classification] || '#2463eb', locationName: locationName(point), deviceName: deviceName(point.client)
      } })) };
      state.mapGeojson = geojson;
      const pulseFeatures = geojson.features.filter((feature) => state.classifications.includes(feature.properties.classification) && Number(feature.properties.requests) > Number(state.mapPointRequests?.get(feature.properties.ip) || 0));
      applyMapClassificationFilter(true);
      state.mapPointRequests = new Map(mapData.points.map((point) => [point.ip, Number(point.requests)]));
      animateMapPulses(state.map, pulseFeatures);
      updateCountryRanking(mapData);
    }
    document.querySelector('#side-updated').textContent = `Flux live ${new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date())}`;
  } catch (error) {
    console.warn('live-refresh-failed', error?.message || 'unknown');
  } finally {
    liveRefreshBusy = false;
  }
}

function setView(name) {
  state.view = titles[name] ? name : 'overview'; location.hash = state.view;
  if (state.view === 'overview') { state.host = ''; state.search = ''; }
  else state.classifications = [...allClassifications];
  document.body.classList.toggle('overview-view', state.view === 'overview');
  document.body.classList.toggle('subject-view', subjectViews.includes(state.view));
  document.querySelectorAll('.nav a').forEach((link) => link.classList.toggle('active', link.dataset.view === state.view));
  document.querySelector('#view-title').textContent = titles[state.view][0]; document.querySelector('#view-eyebrow').textContent = titles[state.view][1];
  syncClassificationControls();
  load();
}

function syncClassificationControls() {
  const robotOnly = state.view === 'automation';
  document.querySelectorAll('input[name="classification"]').forEach((input) => {
    input.checked = robotOnly ? ['robot', 'automation'].includes(input.value) : state.classifications.includes(input.value);
    input.disabled = robotOnly;
  });
  document.querySelector('#classification-all').disabled = robotOnly;
}

function refreshPeriodEditor() {
  const input = document.querySelector('#period-value');
  const limits = { h: 8760, d: 365, mo: 12 };
  input.max = String(limits[customPeriodUnit]);
  const amount = Math.min(limits[customPeriodUnit], Math.max(1, Number(input.value) || 1));
  document.querySelectorAll('[data-period-unit]').forEach((button) => button.classList.toggle('active', button.dataset.periodUnit === customPeriodUnit));
  document.querySelector('#period-preview').textContent = `Fenêtre observée : ${rangeLabel(`${amount}${customPeriodUnit}`)}, jusqu'à maintenant`;
}

function openCustomPeriodDialog() {
  const parts = rangeParts(state.range);
  customPeriodUnit = parts.unit;
  document.querySelector('#period-value').value = String(parts.amount);
  refreshPeriodEditor();
  document.querySelector('#period-dialog').showModal();
  activateIcons();
}

async function exploreScenario(id) {
  const scenario = state.scenarios?.scenarios?.find((item) => item.id === id);
  if (!scenario) return;
  state.range = scenario.range;
  state.host = scenario.host || '';
  state.classifications = Array.isArray(scenario.classifications) && scenario.classifications.length ? scenario.classifications : [...allClassifications];
  syncRangeControl();
  document.querySelector('#host').value = state.host;
  state.view = 'traffic';
  document.body.classList.remove('overview-view');
  document.body.classList.add('subject-view');
  history.replaceState(null, '', '#traffic');
  document.querySelectorAll('.nav a').forEach((link) => link.classList.toggle('active', link.dataset.view === state.view));
  document.querySelector('#view-title').textContent = titles[state.view][0];
  document.querySelector('#view-eyebrow').textContent = scenario.question || titles[state.view][1];
  syncClassificationControls();
  document.querySelector('#history-dialog').close();
  await load();
  await openIp(scenario.leadIp);
}

document.querySelectorAll('.nav a').forEach((link) => link.addEventListener('click', (event) => { event.preventDefault(); setView(link.dataset.view); }));
document.querySelector('#range').addEventListener('change', (event) => { if (!event.target.value) return; state.range = event.target.value; syncRangeControl(); load(); });
document.querySelector('#host').addEventListener('change', (event) => { state.host = event.target.value; load(); });
document.querySelectorAll('input[name="classification"]').forEach((input) => input.addEventListener('change', () => {
  const selected = [...document.querySelectorAll('input[name="classification"]:checked')].map((item) => item.value);
  state.classifications = selected.length ? selected : [...allClassifications];
  syncClassificationControls();
  load();
}));
document.querySelector('#classification-all').addEventListener('click', () => {
  state.classifications = [...allClassifications];
  syncClassificationControls();
  load();
});
let searchTimer; document.querySelector('#search').addEventListener('input', (event) => { state.search = event.target.value; clearTimeout(searchTimer); searchTimer = setTimeout(() => { if (state.view !== 'events') setView('events'); else load(); }, 350); });
document.querySelector('#dialog-close').addEventListener('click', () => document.querySelector('#ip-dialog').close());
document.querySelector('#ai-history').addEventListener('click', async () => {
  if (!state.scenarios && state.session?.demo) {
    state.scenarios = await api('/api/demo/scenarios');
  }
  refreshReportViews();
  document.querySelector('#history-dialog').showModal();
});
document.querySelector('#history-close').addEventListener('click', () => document.querySelector('#history-dialog').close());
document.querySelector('#ai-reports').addEventListener('click', async () => {
  if (!state.scenarios && state.session?.demo) state.scenarios = await api('/api/demo/scenarios');
  refreshReportViews();
  document.querySelector('#report-dialog').showModal();
});
document.querySelector('#report-close').addEventListener('click', () => document.querySelector('#report-dialog').close());
document.querySelector('#country-close').addEventListener('click', () => document.querySelector('#country-dialog').close());
document.querySelector('#signal-dialog-close').addEventListener('click', () => { document.querySelector('#signal-dialog').close(); state.activeSignalItem = ''; });
document.querySelector('#action-dialog-close').addEventListener('click', () => document.querySelector('#action-dialog').close());
document.querySelector('#analysis-consent-close').addEventListener('click', closeAnalysisConsent);
document.querySelector('#analysis-consent-cancel').addEventListener('click', closeAnalysisConsent);
document.querySelector('#analysis-consent-confirm').addEventListener('click', confirmAnalysisConsent);
document.querySelector('#period-close').addEventListener('click', () => document.querySelector('#period-dialog').close());
document.querySelector('#period-cancel').addEventListener('click', () => document.querySelector('#period-dialog').close());
document.querySelector('#period-value').addEventListener('input', refreshPeriodEditor);
document.querySelectorAll('[data-period-unit]').forEach((button) => button.addEventListener('click', () => {
  customPeriodUnit = button.dataset.periodUnit;
  refreshPeriodEditor();
}));
document.querySelector('#period-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const limits = { h: 8760, d: 365, mo: 12 };
  const input = document.querySelector('#period-value');
  const amount = Math.min(limits[customPeriodUnit], Math.max(1, Math.round(Number(input.value) || 1)));
  state.range = `${amount}${customPeriodUnit}`;
  syncRangeControl();
  document.querySelector('#period-dialog').close();
  load();
});
document.addEventListener('click', (event) => {
  const actionPlan = event.target.closest('[data-action-plan]');
  if (actionPlan) {
    const scenario = reportCatalog().find((item) => item.id === actionPlan.dataset.actionPlan);
    if (scenario) openActionPlan(scenario.analysis?.verdict || scenario.title, scenario.analysis?.recommendation);
    return;
  }
  const actionText = event.target.closest('[data-action-text]');
  if (actionText) { openActionPlan(actionText.dataset.actionTitle, actionText.dataset.actionText); return; }
  if (event.target.closest('[data-action-cancel]')) { document.querySelector('#action-dialog').close(); return; }
  const actionSimulation = event.target.closest('[data-action-simulate]');
  if (actionSimulation) { simulateActionPlan(actionSimulation); return; }
  if (event.target.closest('[data-report-dashboard]')) { document.querySelector('#history-dialog').close(); setView('overview'); return; }
  const signalOpen = event.target.closest('[data-signal-open]');
  if (signalOpen && !event.target.closest('.signal-help')) {
    state.activeSignal = signalOpen.dataset.signalOpen;
    state.activeSignalItem = '';
    state.signalSourceEvents = [];
    renderSignalInvestigation(state.activeSignal);
    const dialog = document.querySelector('#signal-dialog');
    if (!dialog.open) dialog.showModal();
    return;
  }
  const signalAckItem = event.target.closest('[data-signal-ack-item]');
  if (signalAckItem && state.activeSignal) {
    state.acknowledgedSignals.add(signalAckId(state.activeSignal, signalAckItem.dataset.signalAckItem));
    saveAcknowledgedSignals();
    refreshSignalSurfaces();
    return;
  }
  if (event.target.closest('[data-signal-ack-all]') && state.activeSignal) {
    for (const item of pendingSignalItems(state.activeSignal, state.dashboard)) state.acknowledgedSignals.add(signalAckId(state.activeSignal, item.id));
    state.acknowledgedSignals.add(signalAckId(state.activeSignal));
    saveAcknowledgedSignals();
    refreshSignalSurfaces();
    return;
  }
  const signalItemOpen = event.target.closest('[data-signal-item-open]');
  if (signalItemOpen && !event.target.closest('[data-signal-ack-item]')) {
    openSignalSource(signalItemOpen.dataset.signalItemOpen);
    return;
  }
  if (event.target.closest('[data-signal-back]')) {
    state.activeSignalItem = '';
    state.signalSourceEvents = [];
    renderSignalInvestigation(state.activeSignal);
    return;
  }
  if (event.target.closest('#map-count')) {
    document.querySelector('#country-dialog').showModal();
    return;
  }
  const mapRange = event.target.closest('[data-map-range]');
  if (mapRange) {
    state.range = mapRange.dataset.mapRange;
    syncRangeControl();
    load();
    return;
  }
  if (event.target.closest('[data-map-custom-range]')) {
    openCustomPeriodDialog();
    return;
  }
  const subjectRange = event.target.closest('[data-subject-range]');
  if (subjectRange) {
    state.range = subjectRange.dataset.subjectRange;
    syncRangeControl();
    load();
    return;
  }
  if (event.target.closest('[data-subject-custom]')) {
    openCustomPeriodDialog();
    return;
  }
  const mapClassification = event.target.closest('[data-map-classification]');
  if (mapClassification) {
    const value = mapClassification.dataset.mapClassification;
    const selected = new Set(state.classifications);
    if (selected.has(value) && selected.size > 1) selected.delete(value); else selected.add(value);
    state.classifications = [...selected];
    syncClassificationControls();
    applyMapClassificationFilter();
    return;
  }
  if (event.target.closest('[data-map-classification-all]')) {
    state.classifications = [...allClassifications];
    syncClassificationControls();
    applyMapClassificationFilter();
    return;
  }
  const reportOpen = event.target.closest('[data-report-open]');
  if (reportOpen) {
    const scenario = reportCatalog().find((item) => item.id === reportOpen.dataset.reportOpen);
    if (!scenario) return;
    const reportDialog = document.querySelector('#report-dialog');
    if (reportDialog?.open) reportDialog.close();
    document.querySelector('#history-content').innerHTML = reportDetail(scenario);
    const historyDialog = document.querySelector('#history-dialog');
    if (!historyDialog.open) historyDialog.showModal();
    activateIcons();
    return;
  }
  if (event.target.closest('[data-report-back]')) {
    refreshReportViews();
    return;
  }
  const reportAck = event.target.closest('[data-report-ack]');
  if (reportAck) {
    state.acknowledgedReports.add(reportAck.dataset.reportAck);
    saveAcknowledgedReports();
    const scenario = reportCatalog().find((item) => item.id === reportAck.dataset.reportAck);
    document.querySelector('#history-content').innerHTML = reportDetail(scenario);
    updateAiWatch();
    activateIcons();
    return;
  }
  const metricLink = event.target.closest('[data-metric-view]');
  if (metricLink && !event.target.closest('.metric-help')) {
    const classification = metricLink.dataset.metricClassification;
    if (classification) state.classifications = [classification];
    state.focus = metricLink.dataset.metricFocus || '';
    setView(metricLink.dataset.metricView);
    return;
  }
  const scenarioButton = event.target.closest('[data-demo-scenario]');
  if (scenarioButton) { exploreScenario(scenarioButton.dataset.demoScenario); return; }
  const sortButton = event.target.closest('[data-event-sort]');
  if (sortButton) {
    const key = sortButton.dataset.eventSort;
    if (state.eventSort === key) state.eventOrder = state.eventOrder === 'asc' ? 'desc' : 'asc';
    else { state.eventSort = key; state.eventOrder = key === 'occurred_at' ? 'desc' : 'asc'; }
    load();
    return;
  }
  const analysisButton = event.target.closest('[data-analysis-event]');
  if (analysisButton) {
    const refresh = analysisButton.dataset.analysisRefresh === 'true';
    if (analysisButton.classList.contains('cached') && !refresh) loadCachedAnalysis(analysisButton.dataset.analysisEvent);
    else requestAnalysisConsent({ kind: 'event', id: analysisButton.dataset.analysisEvent, refresh });
    return;
  }
  const ipAnalysisButton = event.target.closest('[data-analysis-ip]');
  if (ipAnalysisButton) {
    const refresh = ipAnalysisButton.dataset.analysisRefresh === 'true';
    const target = { kind: 'ip', ip: ipAnalysisButton.dataset.analysisIp, range: ipAnalysisButton.dataset.analysisRange || state.range, refresh };
    if (ipAnalysisButton.classList.contains('cached') && !refresh) analyzeIp(target.ip, target.range, false, false);
    else requestAnalysisConsent(target);
    return;
  }
  const ipButton = event.target.closest('[data-ip]');
  if (ipButton) openIp(ipButton.dataset.ip);
});
document.addEventListener('keydown', (event) => {
  const signalLink = event.target.matches?.('[data-signal-open]') ? event.target : null;
  if (signalLink && ['Enter', ' '].includes(event.key)) {
    event.preventDefault();
    state.activeSignal = signalLink.dataset.signalOpen;
    state.activeSignalItem = '';
    renderSignalInvestigation(state.activeSignal);
    const dialog = document.querySelector('#signal-dialog');
    if (!dialog.open) dialog.showModal();
    return;
  }
  const signalItem = event.target.matches?.('[data-signal-item-open]') ? event.target : null;
  if (signalItem && ['Enter', ' '].includes(event.key)) {
    event.preventDefault();
    openSignalSource(signalItem.dataset.signalItemOpen);
    return;
  }
  const metricLink = event.target.matches?.('[data-metric-view]') ? event.target : null;
  if (!metricLink || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  const classification = metricLink.dataset.metricClassification;
  if (classification) state.classifications = [classification];
  state.focus = metricLink.dataset.metricFocus || '';
  setView(metricLink.dataset.metricView);
});
function showChartTooltip(target) {
  const shell = target.closest('.chart-shell'), tooltip = shell?.querySelector('.chart-tooltip');
  if (!shell || !tooltip) return;
  const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(Number(target.dataset.time)));
  tooltip.innerHTML = `<strong>${esc(target.dataset.series)}</strong><span>${number.format(target.dataset.value)} ${esc(target.dataset.unit || '')}</span><small>${esc(date)}</small>`;
  tooltip.hidden = false;
  const point = target.getBoundingClientRect(), box = shell.getBoundingClientRect();
  tooltip.style.left = `${Math.min(box.width - 130, Math.max(6, point.left - box.left - 55))}px`;
  tooltip.style.top = `${Math.max(6, point.top - box.top - 72)}px`;
}
document.addEventListener('pointerover', (event) => { const target = event.target.closest?.('.chart-target'); if (target) showChartTooltip(target); });
document.addEventListener('pointerout', (event) => { const shell = event.target.closest?.('.chart-shell'); const tooltip = shell?.querySelector('.chart-tooltip'); if (tooltip) tooltip.hidden = true; });
document.addEventListener('focusin', (event) => { if (event.target.matches?.('.chart-target')) showChartTooltip(event.target); });
document.addEventListener('focusout', (event) => { const tooltip = event.target.closest?.('.chart-shell')?.querySelector('.chart-tooltip'); if (tooltip) tooltip.hidden = true; });
window.addEventListener('hashchange', () => { const next = location.hash.slice(1); if (next && next !== state.view) setView(next); });
document.querySelector('#auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type="submit"]');
  const feedback = document.querySelector('#auth-feedback');
  const code = document.querySelector('#auth-code').value.trim();
  button.disabled = true;
  feedback.textContent = 'V\u00e9rification du code\u2026';
  try {
    const response = await fetch(`${appBase}/api/auth/pair`, {
      method: 'POST', cache: 'no-store', credentials: 'same-origin',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ code, remember_device: document.querySelector('#auth-remember').checked })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'Appairage refus\u00e9.');
    feedback.textContent = 'Appareil connect\u00e9. Ouverture de WATCH\u2026';
    state.session = null;
    hideAuthGate();
    await load();
  } catch (error) {
    await showAuthGate();
    feedback.textContent = error.message;
    document.querySelector('#auth-code').select();
  } finally { button.disabled = false; }
});
const liveRefreshTimer = setInterval(refreshLiveData, 4000);
activateIcons(); setView(state.view);
