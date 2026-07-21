const BOT_DEFINITIONS = [
  ['Googlebot', 'search', /googlebot|google-inspectiontool|googleother/i],
  ['Bingbot', 'search', /bingbot|msnbot/i],
  ['DuckDuckBot', 'search', /duckduckbot/i],
  ['Applebot', 'search', /applebot/i],
  ['YandexBot', 'search', /yandex(bot|images|mobilebot)/i],
  ['Baiduspider', 'search', /baiduspider/i],
  ['Facebook', 'social', /facebookexternalhit|facebot/i],
  ['LinkedIn', 'social', /linkedinbot/i],
  ['Slackbot', 'social', /slackbot/i],
  ['Discordbot', 'social', /discordbot/i],
  ['AhrefsBot', 'seo', /ahrefsbot/i],
  ['SemrushBot', 'seo', /semrushbot/i],
  ['MJ12bot', 'seo', /mj12bot/i],
  ['DotBot', 'seo', /dotbot/i],
  ['GPTBot', 'ai', /gptbot|chatgpt-user/i],
  ['ClaudeBot', 'ai', /claudebot|anthropic-ai/i],
  ['PerplexityBot', 'ai', /perplexitybot/i],
  ['Bytespider', 'ai', /bytespider/i]
];

const GENERIC_BOT = /bot|crawler|spider|crawling|preview|fetcher|indexer|scraper|headless/i;
const AUTOMATION_AGENT = /curl|wget|postman|okhttp|dart|python|java|go-http-client|libwww|axios|node-fetch|powershell/i;
const BROWSER_AGENT = /mozilla\//i;
const SCANNER_PATH = /(?:^|\/)(?:\.env|\.git|wp-admin|wp-login|phpmyadmin|vendor\/phpunit|actuator|server-status|config|backup|dump|database|db|secrets?|credentials?)(?:[./]|$)|\.(?:sql|bak|old|swp|key)(?:$|\/)/i;
const EXPLOIT_PATH = /\.\.|%2e|%00|jndi:|cgi-bin|shell|cmd\.php|eval-stdin|boaform|HNAP1/i;

export function cleanPath(value) {
  if (typeof value !== 'string') return '/';
  const pathOnly = value.split(/[?#]/, 1)[0] || '/';
  return pathOnly.startsWith('/') ? pathOnly.slice(0, 1024) : `/${pathOnly.slice(0, 1023)}`;
}

export function classifyEvent(input) {
  const path = cleanPath(input.path);
  const userAgent = String(input.userAgent || '').slice(0, 500);
  const status = Number(input.status) || 0;
  const knownBot = BOT_DEFINITIONS.find(([, , pattern]) => pattern.test(userAgent));
  const scanner = SCANNER_PATH.test(path) || EXPLOIT_PATH.test(path);

  if (scanner) {
    return { classification: 'scanner', botName: knownBot?.[0] || '', botCategory: knownBot?.[1] || '', riskScore: 85, signals: ['sensitive-path'] };
  }
  if (knownBot) {
    return { classification: 'robot', botName: knownBot[0], botCategory: knownBot[1], riskScore: status >= 500 ? 35 : 10, signals: ['known-user-agent'] };
  }
  if (GENERIC_BOT.test(userAgent)) {
    return { classification: 'robot', botName: 'Robot generique', botCategory: 'other', riskScore: 25, signals: ['generic-user-agent'] };
  }
  if (AUTOMATION_AGENT.test(userAgent)) {
    return { classification: 'automation', botName: '', botCategory: '', riskScore: status >= 400 ? 45 : 10, signals: ['automation-user-agent'] };
  }
  if (status >= 500) return { classification: 'error', botName: '', botCategory: '', riskScore: 45, signals: ['server-error'] };
  if (BROWSER_AGENT.test(userAgent)) {
    return { classification: 'unknown', botName: '', botCategory: '', riskScore: status >= 400 ? 15 : 0, signals: ['browser-like-user-agent'] };
  }
  return { classification: 'automation', botName: '', botCategory: '', riskScore: status >= 400 ? 45 : 20, signals: ['missing-or-unusual-user-agent'] };
}

export function normalizeEvent(input) {
  const classified = classifyEvent(input);
  const numericOccurredAt = Number(input.occurredAt);
  const occurred = Number.isFinite(numericOccurredAt) && numericOccurredAt > 0
    ? numericOccurredAt
    : (Date.parse(input.time || '') || Date.now());
  return {
    occurredAt: occurred,
    host: String(input.host || 'unknown').toLowerCase().slice(0, 160),
    ip: String(input.ip || '').slice(0, 64),
    country: String(input.country || 'XX').toUpperCase().slice(0, 2),
    method: String(input.method || 'UNKNOWN').toUpperCase().slice(0, 16),
    path: cleanPath(input.path || input.uri),
    status: Math.max(0, Math.min(999, Number(input.status) || 0)),
    bytes: Math.max(0, Number(input.bytes) || 0),
    requestMs: Math.max(0, Math.round(
      Number(input.requestTime) * 1000 || Number(input.requestUs) / 1000 || Number(input.requestMs) || 0
    )),
    userAgent: String(input.userAgent || '').slice(0, 500),
    cfRay: String(input.cfRay || '').slice(0, 80),
    ...classified,
    signals: JSON.stringify(classified.signals)
  };
}
