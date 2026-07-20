import { normalizeEvent } from '../src/classify.mjs';
import { queryIpSnapshot } from '../src/database.mjs';
import { demoLocation } from './demo-locations.mjs';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const browserAgents = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
  'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 Chrome/140 Safari/537.36'
];
const botAgents = ['Googlebot/2.1 (+http://www.google.com/bot.html)', 'Bingbot/2.0', 'GPTBot/1.2', 'AhrefsBot/7.0'];
const countries = ['FR', 'US', 'DE', 'NL', 'SG', 'JP', 'AU', 'CA', 'BR', 'PL'];
const normalPaths = ['/', '/loto/', '/contact', '/actualites', '/tarifs', '/robots.txt', '/sitemap.xml', '/assets/app.js', '/assets/app.css', '/api/duplicate/version', '/api/duplicate/games/demo'];
const scannerPaths = ['/.env', '/wp-admin/install.php', '/database.sql', '/.git/config', '/backup.zip', '/phpmyadmin/', '/vendor/phpunit/eval-stdin.php', '/config/secrets.yml'];
const model = 'gpt-5.6-sol-demo';

function randomFactory(seed = 0x5eed1234) {
  let value = seed >>> 0;
  return () => ((value = (value * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function gaussian(value, center, width) {
  return Math.exp(-0.5 * ((value - center) / width) ** 2);
}

// L'année de démonstration doit raconter une histoire, pas produire un fond statistique plat.
// Les vagues restent déterministes afin que captures, tests et analyses soient reproductibles.
export function annualTrafficProfile(ageDays) {
  const recency = 0.72 + 0.75 * (1 - ageDays / 365);
  const seasonality = 1 + 0.18 * Math.sin((ageDays / 365) * Math.PI * 4 + 0.6)
    + 0.09 * Math.sin(ageDays * Math.PI / 3.5 + 0.4);
  const weight = Math.max(0.22,
    recency * seasonality
    + 1.15 * gaussian(ageDays, 42, 4)
    + 0.72 * gaussian(ageDays, 84, 7)
    + 1.35 * gaussian(ageDays, 142, 4)
    + 0.86 * gaussian(ageDays, 214, 8)
    + 1.25 * gaussian(ageDays, 278, 5)
    + 0.72 * gaussian(ageDays, 330, 4)
    - 0.52 * gaussian(ageDays, 181, 11));

  return {
    weight,
    latencyFactor: 1
      + 0.38 * gaussian(ageDays, 6, 1.4)
      + 0.72 * gaussian(ageDays, 17, 1.8)
      + 0.46 * gaussian(ageDays, 26, 1.3)
      + 0.34 * gaussian(ageDays, 42, 7)
      + 1.65 * gaussian(ageDays, 142, 6)
      + 0.48 * gaussian(ageDays, 214, 10)
      + 0.72 * gaussian(ageDays, 278, 8)
      + 1.08 * gaussian(ageDays, 330, 6)
      + 0.12 * Math.sin((ageDays / 365) * Math.PI * 8 + 1.1),
    scannerRate: 0.006 + 0.045 * gaussian(ageDays, 5, 1.2) + 0.028 * gaussian(ageDays, 15, 1.6) + 0.052 * gaussian(ageDays, 25, 1.1) + 0.34 * gaussian(ageDays, 330, 4),
    robotRate: 0.13 + 0.10 * gaussian(ageDays, 8, 2.2) + 0.16 * gaussian(ageDays, 22, 1.8) + 0.48 * gaussian(ageDays, 278, 6),
    automationRate: 0.055 + 0.12 * gaussian(ageDays, 4, 1.4) + 0.19 * gaussian(ageDays, 13, 1.7) + 0.14 * gaussian(ageDays, 27, 1.3) + 0.38 * gaussian(ageDays, 214, 9),
    errorRate: 0.007 + 0.055 * gaussian(ageDays, 7, 1.2) + 0.035 * gaussian(ageDays, 16, 1.5) + 0.072 * gaussian(ageDays, 24, 1.1) + 0.29 * gaussian(ageDays, 142, 5)
  };
}

function annualAgeSampler(random) {
  const weights = Array.from({ length: 365 }, (_, ageDays) => annualTrafficProfile(ageDays + 0.5).weight);
  const cumulative = [];
  let total = 0;
  for (const weight of weights) cumulative.push(total += weight);
  return () => {
    const target = random() * total;
    let low = 0;
    let high = cumulative.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (target < cumulative[middle]) high = middle;
      else low = middle + 1;
    }
    return low + random();
  };
}

function documentationIp(pool, index) {
  const octet = 1 + (index % 250);
  return pool === 0 ? `192.0.2.${octet}` : pool === 1 ? `198.51.100.${octet}` : `203.0.113.${octet}`;
}

function makeEvent({ occurredAt, host = 'neuribrain.com', ip, country = 'FR', method = 'GET', path = '/', status = 200, bytes = 2400, requestMs = 24, userAgent = browserAgents[0], cfRay }) {
  return normalizeEvent({ occurredAt: Math.round(occurredAt), host, ip, country, method, path, status, bytes, requestMs, userAgent, cfRay });
}

function report({ verdict, confidence = 'élevée', severity, summary, facts, contradictions = [], hypotheses = [], impact, recommendation, limitations = [] }) {
  return {
    verdict, confidence, severity, summary, facts, contradictions, hypotheses,
    network_context: 'Toutes les adresses de cette démonstration appartiennent aux plages IP réservées à la documentation. Les localisations et les événements sont synthétiques.',
    impact, recommendation,
    limitations: ['Analyse préchargée d’un scénario synthétique.', 'Une adresse IP ou un User-Agent ne permet jamais d’identifier une personne.', ...limitations],
    sources: []
  };
}

function scenarioDefinitions(now) {
  return [
    {
      id: 'launch-campaign', title: 'Campagne très suivie', badge: 'Trafic légitime', icon: 'trending-up', topics: ['traffic'],
      summary: 'Un lancement provoque un pic massif de visiteurs, sans signal hostile.', question: 'Pourquoi ce pic est-il considéré comme légitime ?',
      range: '24h', host: 'neuribrain.com', classifications: ['unknown'], leadIp: '192.0.2.240', count: 24_000,
      start: now - 5.5 * HOUR, duration: 2 * HOUR,
      analysis: report({
        verdict: 'Pic humain cohérent avec une campagne', severity: 'information',
        summary: 'La hausse est distribuée entre de nombreux navigateurs, concentrée sur les pages publiques de la campagne et ne présente ni exploration de chemins sensibles ni cadence mécanique dominante.',
        facts: ['24 000 requêtes réparties sur environ deux heures.', 'La majorité des réponses sont HTTP 200 et les chemins demandés sont publics.', 'Le trafic provient de nombreuses IP fictives et de plusieurs profils de navigateurs.'],
        contradictions: ['Le volume est inhabituel par rapport au fond annuel, mais le volume seul ne constitue pas un signal d’attaque.'],
        hypotheses: ['Campagne marketing, newsletter ou publication largement relayée.'],
        impact: 'Charge accrue mais latence et taux d’erreur contenus.',
        recommendation: 'Corréler avec le calendrier éditorial et surveiller la capacité, sans bloquer les visiteurs.'
      })
    },
    {
      id: 'night-scanner', title: 'Scan nocturne brutal', badge: 'Sécurité', icon: 'shield-alert', topics: ['threats'], primarySignal: 'threats-active',
      summary: 'Une seule IP teste des milliers de chemins sensibles en moins d’une heure.', question: 'Explique-moi ce pic de requêtes suspectes.',
      range: '24h', host: '', classifications: ['scanner'], leadIp: '203.0.113.251', count: 7_200,
      start: now - 9 * HOUR, duration: 52 * 60_000,
      analysis: report({
        verdict: 'Scan automatisé opportuniste', severity: 'élevée',
        summary: 'Le pic nocturne provient d’une seule adresse fictive qui énumère rapidement des fichiers de configuration, sauvegardes et interfaces d’administration sur les deux domaines.',
        facts: ['7 200 requêtes concentrées sur 52 minutes.', 'Cadence régulière et User-Agent masscan.', 'Les réponses sont presque toutes 404 ou 429.'],
        contradictions: ['Aucune réponse 2xx sur un chemin sensible n’est observée.'],
        hypotheses: ['Scanner Internet non ciblé recherchant des erreurs de configuration courantes.'],
        impact: 'Aucune fuite visible, mais bruit important et consommation inutile de ressources.',
        recommendation: 'Limiter le débit de cette source et alerter si un chemin sensible répond autrement que 403 ou 404.'
      })
    },
    {
      id: 'backend-outage', title: 'Incident applicatif', badge: 'Disponibilité', icon: 'triangle-alert', topics: ['errors', 'latency'], primarySignal: 'errors-rate',
      summary: 'Une panne backend crée une vague de 502/503 et une forte latence.', question: 'Est-ce une attaque ou un problème applicatif ?',
      range: '24h', host: 'truemoment.fr', classifications: ['error'], leadIp: '192.0.2.241', count: 9_000,
      start: now - 19 * HOUR, duration: 44 * 60_000,
      analysis: report({
        verdict: 'Panne applicative, pas attaque', severity: 'critique',
        summary: 'Les erreurs 502 et 503 touchent simultanément de nombreux visiteurs sur des routes ordinaires de TrueMoment. La latence monte avant l’échec, ce qui correspond davantage à un backend saturé ou indisponible.',
        facts: ['9 000 réponses serveur en erreur sur 44 minutes.', 'Plusieurs IP et navigateurs sont affectés en même temps.', 'Aucun ciblage de chemin sensible n’accompagne le pic.'],
        contradictions: ['Une hausse de trafic précède l’incident, mais elle est distribuée et principalement humaine.'],
        hypotheses: ['Pool applicatif saturé.', 'Dépendance ou base de données temporairement indisponible.'],
        impact: 'Interruption visible pour les utilisateurs et temps de réponse fortement dégradé.',
        recommendation: 'Examiner les métriques du backend sur cette fenêtre, corréler les journaux 502/503 et vérifier les seuils de capacité.'
      })
    },
    {
      id: 'distributed-scraping', title: 'Scraping distribué', badge: 'Automatisation', icon: 'network', topics: ['automation'], primarySignal: 'automation-share',
      summary: 'Quarante IP aspirent le catalogue avec une cadence coordonnée.', question: 'Comment vois-tu que ce scraping est coordonné ?',
      range: '7d', host: 'neuribrain.com', classifications: ['automation'], leadIp: '198.51.100.241', count: 16_000,
      start: now - 3.4 * DAY, duration: 3.5 * HOUR,
      analysis: report({
        verdict: 'Collecte automatisée distribuée', severity: 'modérée',
        summary: 'Le trafic est réparti sur quarante IP fictives mais conserve les mêmes User-Agents techniques, la même séquence de chemins et des intervalles très proches.',
        facts: ['16 000 requêtes sur trois heures et demie.', 'Même parcours de catalogue répété depuis plusieurs IP.', 'User-Agents Python et curl, sans comportement de navigateur.'],
        contradictions: ['Les routes sont publiques et les réponses sont majoritairement 200.'],
        hypotheses: ['Scraper réparti pour contourner une limite par adresse.'],
        impact: 'Consommation de bande passante et extraction accélérée du contenu public.',
        recommendation: 'Appliquer une limite combinant IP, empreinte client et cadence, puis observer avant tout blocage durable.'
      })
    },
    {
      id: 'search-crawl', title: 'Crawl des moteurs', badge: 'Robot connu', icon: 'bot', topics: ['automation'],
      summary: 'Des robots identifiés parcourent régulièrement sitemap et contenus.', question: 'Ce robot représente-t-il un risque ?',
      range: '30d', host: '', classifications: ['robot'], leadIp: '198.51.100.242', count: 12_000,
      start: now - 15 * DAY, duration: 10 * HOUR,
      analysis: report({
        verdict: 'Indexation vraisemblablement normale', severity: 'faible',
        summary: 'Le parcours suit le sitemap et les pages publiques, avec un User-Agent de moteur connu et une cadence compatible avec un crawl.',
        facts: ['12 000 requêtes réparties sur dix heures.', 'robots.txt et sitemap.xml sont consultés avant les contenus.', 'Très peu d’erreurs et aucun chemin sensible.'],
        contradictions: ['Le User-Agent est déclaratif et pourrait être usurpé sans validation réseau complémentaire.'],
        hypotheses: ['Indexation légitime par plusieurs moteurs de recherche et services IA.'],
        impact: 'Charge limitée et bénéfice potentiel pour la découvrabilité.',
        recommendation: 'Autoriser sous limite raisonnable et vérifier le reverse DNS si une décision d’accès doit être prise.'
      })
    },
    {
      id: 'scheduled-automation', title: 'Tâche programmée', badge: 'Comportement stable', icon: 'clock-3', topics: ['automation'],
      summary: 'Un client technique appelle une API exactement toutes les quinze minutes.', question: 'Cette régularité doit-elle m’inquiéter ?',
      range: '90d', host: 'truemoment.fr', classifications: ['automation'], leadIp: '203.0.113.242', count: 8_544,
      start: now - 89 * DAY, duration: 88.5 * DAY,
      analysis: report({
        verdict: 'Automatisation régulière attendue', severity: 'information',
        summary: 'La cadence quasi parfaite, le chemin unique et les réponses 200 correspondent à une tâche planifiée ou un contrôle de santé, pas à une exploration.',
        facts: ['Un appel toutes les quinze minutes pendant près de trois mois.', 'Chemin et méthode constants.', 'Réponses 200, faible latence et aucun chemin sensible.'],
        contradictions: ['L’absence de registre interne empêche de confirmer le propriétaire fonctionnel de la tâche.'],
        hypotheses: ['Synchronisation métier ou supervision planifiée.'],
        impact: 'Charge faible et prévisible.',
        recommendation: 'Identifier cette tâche dans l’inventaire interne puis conserver une alerte uniquement sur rupture de cadence ou hausse des erreurs.'
      })
    }
  ];
}

function addScenarioEvents(events, scenario, random, scale) {
  const count = Math.max(1, Math.round(scenario.count * scale));
  const distributed = scenario.id === 'launch-campaign' ? 80 : scenario.id === 'backend-outage' ? 24 : scenario.id === 'distributed-scraping' ? 40 : scenario.id === 'search-crawl' ? 8 : 1;
  for (let index = 0; index < count; index += 1) {
    const position = count === 1 ? 0 : index / (count - 1);
    let ip = scenario.leadIp;
    let userAgent = browserAgents[index % browserAgents.length];
    let path = normalPaths[index % normalPaths.length];
    let status = 200;
    let requestMs = 12 + Math.floor(random() * 90);
    let host = scenario.host || (index % 4 ? 'neuribrain.com' : 'truemoment.fr');
    let method = 'GET';
    if (distributed > 1 && index % distributed !== 0) ip = documentationIp((index % 3), 110 + (index % distributed));

    if (scenario.id === 'night-scanner') {
      userAgent = 'masscan/1.3'; path = scannerPaths[index % scannerPaths.length]; status = index % 13 === 0 ? 429 : 404; requestMs = 7 + index % 31;
    } else if (scenario.id === 'launch-campaign') {
      path = ['/loto/', '/actualites/lancement', '/', '/assets/app.js'][index % 4]; status = index % 211 === 0 ? 404 : 200;
    } else if (scenario.id === 'backend-outage') {
      path = ['/api/duplicate/games/demo', '/loto/', '/api/duplicate/version'][index % 3]; status = index % 3 === 0 ? 502 : 503; requestMs = 1600 + Math.floor(random() * 6400);
    } else if (scenario.id === 'distributed-scraping') {
      userAgent = index % 2 ? 'python-requests/2.32' : 'curl/8.7.1'; path = `/api/catalogue/item-${index % 640}`; status = index % 97 === 0 ? 429 : 200; requestMs = 18 + index % 80;
    } else if (scenario.id === 'search-crawl') {
      userAgent = botAgents[index % botAgents.length]; path = index < distributed ? '/robots.txt' : index < distributed * 2 ? '/sitemap.xml' : `/actualites/article-${index % 420}`; status = index % 401 === 0 ? 404 : 200;
    } else if (scenario.id === 'scheduled-automation') {
      userAgent = 'Neuribrain-Scheduler/2.4'; path = '/api/duplicate/version'; requestMs = 8 + index % 12;
    }
    events.push(makeEvent({ occurredAt: scenario.start + position * scenario.duration + Math.floor(random() * 800), host, ip, country: countries[index % countries.length], method, path, status, bytes: 320 + Math.floor(random() * 18_000), requestMs, userAgent, cfRay: `demo-${scenario.id}-${index}` }));
  }
  return count;
}

function addArchivePulseEvents(events, now, random, scale = 1) {
  const pulses = [
    ['error', 5, 900], ['error', 12, 1_350], ['error', 20, 720], ['error', 27, 1_650],
    ['scanner', 4, 780], ['scanner', 10, 1_180], ['scanner', 18, 640], ['scanner', 25, 1_420],
    ['automation', 3, 1_100], ['automation', 9, 1_850], ['automation', 16, 1_250], ['automation', 24, 2_300],
    ['latency', 6, 520], ['latency', 14, 860], ['latency', 22, 690], ['latency', 28, 1_050]
  ];
  let sequence = 0;
  for (const [kind, ageDays, sourceCount] of pulses) {
    const count = Math.max(1, Math.round(sourceCount * scale));
    const duration = kind === 'automation' ? 5 * HOUR : kind === 'latency' ? 3 * HOUR : 2 * HOUR;
    const startedAt = now - ageDays * DAY - duration / 2;
    for (let index = 0; index < count; index += 1) {
      const position = count === 1 ? 0 : index / (count - 1);
      const ip = documentationIp((index + sequence) % 3, 20 + ((index + sequence) % 180));
      let userAgent = browserAgents[index % browserAgents.length];
      let path = normalPaths[index % normalPaths.length];
      let status = 200;
      let requestMs = 20 + Math.floor(random() * 110);
      if (kind === 'error') { status = index % 3 ? 503 : 502; requestMs = 900 + Math.floor(random() * 2_800); }
      if (kind === 'scanner') { userAgent = 'masscan/1.3'; path = scannerPaths[index % scannerPaths.length]; status = index % 11 ? 404 : 429; }
      if (kind === 'automation') { userAgent = index % 2 ? 'curl/8.7.1' : 'python-requests/2.32'; path = `/api/catalogue/archive-${index % 180}`; }
      if (kind === 'latency') requestMs = 1_100 + Math.floor(random() * 4_800);
      events.push(makeEvent({ occurredAt: startedAt + position * duration + Math.floor(random() * 1200), host: index % 3 ? 'neuribrain.com' : 'truemoment.fr', ip, country: countries[(index + sequence) % countries.length], path, status, bytes: 500 + Math.floor(random() * 22_000), requestMs, userAgent, cfRay: `demo-archive-${kind}-${sequence++}` }));
    }
  }
}

export function ensureDemoCatalog(database, now = Date.now()) {
  const scenarios = scenarioDefinitions(now);
  for (const scenario of scenarios) {
    const count = Number(database.raw.prepare('SELECT COUNT(*) count FROM events WHERE cf_ray LIKE ?').get(`demo-${scenario.id}-%`).count);
    scenario.actualCount = count || scenario.count;
    if (!database.getIpAnalysis(scenario.leadIp, scenario.range)) {
      const snapshot = queryIpSnapshot(database.raw, scenario.leadIp, scenario.range, now);
      if (snapshot) database.setIpAnalysis(scenario.leadIp, scenario.range, snapshot, model, scenario.analysis, { input_tokens: 2100, output_tokens: 610, total_tokens: 2710 });
    }
  }
  const catalog = scenarios.map(({ analysis, count, actualCount, ...scenario }) => ({ ...scenario, eventCount: actualCount, analysisAvailable: true }));
  const stats = database.raw.prepare('SELECT COUNT(*) count, MAX(occurred_at) latest FROM events').get();
  database.setMeta('demo_dataset_version', '5');
  database.setMeta('demo_generated_at', Number(stats.latest) || now);
  database.setMeta('demo_event_count', Number(stats.count) || 0);
  database.setMeta('demo_scenarios', JSON.stringify(catalog));
  return catalog;
}

export function ensureDemoLocations(database) {
  const ips = database.raw.prepare('SELECT DISTINCT ip FROM events').all();
  for (const { ip } of ips) database.setIpLocation(ip, demoLocation(ip), 'synthetic-seed');
  return ips.length;
}

export function seedDemoData(database, baselineCount = 260_000, now = Date.now(), options = {}) {
  const random = randomFactory();
  const sampleAgeDays = annualAgeSampler(random);
  const scenarioScale = Number.isFinite(options.scenarioScale) ? Math.max(0.001, options.scenarioScale) : 1;
  const events = [];
  for (let index = 0; index < baselineCount; index += 1) {
    const pool = index % 3;
    const ip = documentationIp(pool, index % 108);
    const ageDays = sampleAgeDays();
    const profile = annualTrafficProfile(ageDays);
    const natureRoll = random();
    const scanner = natureRoll < profile.scannerRate;
    const robot = !scanner && natureRoll < profile.scannerRate + profile.robotRate;
    const automation = !scanner && !robot && natureRoll < profile.scannerRate + profile.robotRate + profile.automationRate;
    const error = !scanner && !robot && !automation && natureRoll < profile.scannerRate + profile.robotRate + profile.automationRate + profile.errorRate;
    const userAgent = scanner ? 'masscan/1.3' : robot ? botAgents[index % botAgents.length] : automation ? (index % 2 ? 'curl/8.7.1' : 'python-requests/2.32') : browserAgents[index % browserAgents.length];
    const occurredAt = now - Math.floor(ageDays * DAY);
    const path = scanner ? scannerPaths[index % scannerPaths.length] : normalPaths[Math.floor(random() * normalPaths.length)];
    const statusRoll = random();
    const status = scanner ? (index % 17 === 0 ? 429 : 404) : error ? (index % 2 ? 502 : 503) : statusRoll < 0.028 ? 404 : 200;
    const normalLatency = 8 + Math.floor(random() * 125 * profile.latencyFactor);
    const slowTail = random() < 0.004 * profile.latencyFactor ? 850 + Math.floor(random() * 2600 * profile.latencyFactor) : 0;
    const requestMs = error ? 650 + Math.floor(random() * 2100 * profile.latencyFactor) : normalLatency + slowTail;
    events.push(makeEvent({ occurredAt, host: random() < 0.7 ? 'neuribrain.com' : 'truemoment.fr', ip, country: countries[index % countries.length], method: random() < 0.035 ? 'POST' : 'GET', path, status, bytes: 420 + Math.floor(random() * 38_000), requestMs, userAgent, cfRay: `demo-baseline-${index}` }));
  }

  const scenarios = scenarioDefinitions(now);
  for (const scenario of scenarios) scenario.actualCount = addScenarioEvents(events, scenario, random, scenarioScale);
  addArchivePulseEvents(events, now, random, scenarioScale);
  events.sort((left, right) => left.occurredAt - right.occurredAt);
  database.insertMany(events);
  ensureDemoLocations(database);

  for (const scenario of scenarios) {
    database.setIpTag(scenario.leadIp, `Démo · ${scenario.title}`, 'demo@neuribrain.invalid');
    const snapshot = queryIpSnapshot(database.raw, scenario.leadIp, scenario.range, now);
    if (snapshot) database.setIpAnalysis(scenario.leadIp, scenario.range, snapshot, model, scenario.analysis, { input_tokens: 2100, output_tokens: 610, total_tokens: 2710 });
    const recent = database.raw.prepare('SELECT id FROM events WHERE ip = ? ORDER BY occurred_at DESC LIMIT 3').all(scenario.leadIp);
    for (const row of recent) database.setEventAnalysis(row.id, model, scenario.analysis, { input_tokens: 820, output_tokens: 390, total_tokens: 1210 });
  }

  ensureDemoCatalog(database, now);
  return events.length;
}
