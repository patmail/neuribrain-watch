import { normalizeEvent } from '../src/classify.mjs';

const ips = ['198.51.100.24', '203.0.113.87', '192.0.2.41', '2001:db8::18', '203.0.113.146'];
const paths = ['/', '/loto/', '/api/duplicate/version', '/api/duplicate/games/demo', '/robots.txt', '/.env', '/wp-admin/install.php', '/database.sql', '/sitemap.xml'];
const agents = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
  'Googlebot/2.1 (+http://www.google.com/bot.html)', 'GPTBot/1.2', 'masscan/1.3', 'curl/8.5.0'
];

export function seedDemoData(database, count = 680) {
  const events = [];
  for (let index = 0; index < count; index += 1) {
    const path = paths[index % paths.length];
    const isScanner = /\.env|wp-admin|sql/.test(path);
    events.push(normalizeEvent({
      time: new Date(Date.now() - (count - index) * 126000).toISOString(),
      host: index % 5 === 0 ? 'truemoment.fr' : 'neuribrain.com',
      ip: ips[index % ips.length], country: ['FR', 'US', 'DE', 'NL', 'SG'][index % 5],
      method: index % 17 === 0 ? 'POST' : 'GET', path,
      status: isScanner ? 503 : (index % 23 === 0 ? 404 : 200),
      bytes: 420 + (index % 7000), requestTime: 0.008 + (index % 40) / 1000,
      userAgent: agents[index % agents.length], cfRay: `demo-${index}`
    }));
  }
  database.insertMany(events);
  return events.length;
}
