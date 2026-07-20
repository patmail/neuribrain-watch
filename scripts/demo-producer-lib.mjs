import { normalizeEvent } from '../src/classify.mjs';
import { demoLocation } from './demo-locations.mjs';

const profiles = [
  { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126 Safari/537.36', path: '/', status: 200 },
  { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Mobile Safari/604.1', path: '/watch/', status: 200 },
  { userAgent: 'Googlebot/2.1 (+http://www.google.com/bot.html)', path: '/sitemap.xml', status: 200 },
  { userAgent: 'GPTBot/1.2', path: '/blog/observabilite', status: 200 },
  { userAgent: 'curl/8.7.1', path: '/api/health', status: 200 },
  { userAgent: 'masscan/1.3', path: '/.env', status: 404 },
  { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/127', path: '/produits', status: 503 }
];

export function createDemoLiveEvent(sequence = 0, now = Date.now()) {
  const profile = profiles[Math.abs(sequence) % profiles.length];
  const ranges = ['192.0.2', '198.51.100', '203.0.113'];
  const ip = `${ranges[sequence % ranges.length]}.${(sequence * 17 % 238) + 10}`;
  const location = demoLocation(ip);
  return normalizeEvent({
    occurredAt: now,
    host: sequence % 4 === 0 ? 'truemoment.fr' : 'neuribrain.com',
    ip,
    country: location.countryCode,
    method: profile.path.startsWith('/api/') && sequence % 3 === 0 ? 'POST' : 'GET',
    path: profile.path,
    status: profile.status,
    bytes: 2_400 + (sequence * 977 % 48_000),
    requestMs: profile.status >= 500 ? 920 : 18 + (sequence * 23 % 210),
    userAgent: profile.userAgent,
    cfRay: `demo-live-${now}-${sequence}`
  });
}

export function pruneDemoLive(database, now = Date.now(), retentionMs = 6 * 3600e3) {
  return database.raw.prepare("DELETE FROM events WHERE cf_ray LIKE 'demo-live-%' AND occurred_at < ?")
    .run(now - retentionMs).changes;
}

export function startDemoLive(database, { intervalMs = 1300, retentionMs = 6 * 3600e3 } = {}) {
  let sequence = 0;
  const emit = () => {
    const event = createDemoLiveEvent(sequence++, Date.now());
    database.setIpLocation(event.ip, demoLocation(event.ip), 'synthetic-producer');
    database.insertEvent(event);
  };
  emit();
  const eventTimer = setInterval(emit, intervalMs);
  const pruneTimer = setInterval(() => pruneDemoLive(database, Date.now(), retentionMs), 15 * 60e3);
  eventTimer.unref();
  pruneTimer.unref();
  return { stop() { clearInterval(eventTimer); clearInterval(pruneTimer); } };
}
