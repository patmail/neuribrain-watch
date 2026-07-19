import { normalizeEvent } from '../src/classify.mjs';
import { queryIpSnapshot } from '../src/database.mjs';

const profiles = [
  ['192.0.2.21', 'FR', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36'],
  ['192.0.2.48', 'FR', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'],
  ['198.51.100.17', 'US', 'Googlebot/2.1 (+http://www.google.com/bot.html)'],
  ['198.51.100.39', 'DE', 'GPTBot/1.2'],
  ['198.51.100.72', 'NL', 'Bingbot/2.0'],
  ['203.0.113.31', 'SG', 'curl/8.5.0'],
  ['203.0.113.64', 'JP', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 Chrome/140 Safari/537.36'],
  ['203.0.113.95', 'AU', 'AhrefsBot/7.0'],
  ['2001:db8::18', 'CA', 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'],
  ['203.0.113.201', 'PL', 'masscan/1.3']
];
const normalPaths = ['/', '/loto/', '/api/duplicate/version', '/api/duplicate/games/demo', '/robots.txt', '/sitemap.xml', '/contact', '/assets/app.js'];
const scannerPaths = ['/.env', '/wp-admin/install.php', '/database.sql', '/.git/config', '/backup.zip', '/phpmyadmin/'];

function randomFactory(seed = 0x5eed1234) {
  let value = seed >>> 0;
  return () => ((value = (value * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function report({ verdict, severity, summary, facts, recommendation }) {
  return {
    verdict, confidence: 0.94, severity, summary, facts,
    contradictions: ['La géolocalisation IP reste approximative et le User-Agent peut être usurpé.'],
    hypotheses: ['Scanner automatisé cherchant des fichiers de configuration exposés.', 'Campagne opportuniste non ciblée.'],
    network_context: 'L’adresse et les localisations de cette démonstration sont entièrement fictives et utilisent les plages réservées à la documentation.',
    impact: 'Les réponses observées n’indiquent aucune fuite de données. Le volume dégrade toutefois la lisibilité du trafic humain.',
    recommendation,
    limitations: ['Analyse construite sur un scénario synthétique.', 'Aucune attribution d’identité n’est possible à partir d’une IP seule.'],
    sources: []
  };
}

export function seedDemoData(database, count = 14_400, now = Date.now()) {
  const random = randomFactory();
  const events = [];
  for (let index = 0; index < count; index += 1) {
    const profile = profiles[Math.floor(random() * (profiles.length - 1))];
    const occurredAt = now - Math.floor(random() * 365 * 86400e3);
    const path = normalPaths[Math.floor(random() * normalPaths.length)];
    events.push(normalizeEvent({
      occurredAt, host: random() < 0.72 ? 'neuribrain.com' : 'truemoment.fr', ip: profile[0], country: profile[1],
      method: random() < 0.035 ? 'POST' : 'GET', path, status: random() < 0.025 ? 404 : (random() < 0.006 ? 503 : 200),
      bytes: 420 + Math.floor(random() * 38_000), requestMs: 4 + Math.floor(random() * 145), userAgent: profile[2], cfRay: `demo-${index}`
    }));
  }

  // Pic volontaire la nuit dernière : idéal pour la question « explique-moi ce pic ».
  const peakIp = '203.0.113.201';
  const peakStart = now - 9 * 3600e3;
  for (let index = 0; index < 420; index += 1) {
    events.push(normalizeEvent({
      occurredAt: peakStart + index * 18_000 + Math.floor(random() * 8_000), host: index % 4 ? 'neuribrain.com' : 'truemoment.fr',
      ip: peakIp, country: 'PL', method: 'GET', path: scannerPaths[index % scannerPaths.length], status: index % 11 === 0 ? 429 : 404,
      bytes: 330 + index % 900, requestMs: 8 + index % 34, userAgent: 'masscan/1.3', cfRay: `demo-peak-${index}`
    }));
  }
  events.sort((left, right) => left.occurredAt - right.occurredAt);
  database.insertMany(events);

  const model = 'gpt-5.6-sol-demo';
  const analysis = report({
    verdict: 'Pic de scan automatisé opportuniste', severity: 'high',
    summary: 'Le pic nocturne provient presque entièrement d’une seule adresse fictive qui teste rapidement des chemins sensibles sur les deux domaines.',
    facts: ['420 requêtes concentrées sur environ deux heures.', 'Chemins ciblés : .env, .git, sauvegardes et interfaces d’administration.', 'User-Agent technique masscan et réponses majoritairement 404.'],
    recommendation: 'Conserver la surveillance, appliquer une limitation de débit et alerter uniquement si une ressource sensible répond autrement que 404 ou 403.'
  });
  for (const range of ['24h', '365d']) {
    const snapshot = queryIpSnapshot(database.raw, peakIp, range, now);
    if (snapshot) database.setIpAnalysis(peakIp, range, snapshot, model, analysis, { input_tokens: 1840, output_tokens: 520, total_tokens: 2360 });
  }
  const recentScanner = database.raw.prepare("SELECT id FROM events WHERE ip = ? ORDER BY occurred_at DESC LIMIT 3").all(peakIp);
  for (const row of recentScanner) database.setEventAnalysis(row.id, model, analysis, { input_tokens: 720, output_tokens: 340, total_tokens: 1060 });
  return events.length;
}
