import path from 'node:path';

function positiveInteger(name, fallback, min = 1, max = Number.MAX_SAFE_INTEGER) {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function csv(name) {
  return (process.env[name] ?? '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
}

function modelName(name, fallback) {
  const value = String(process.env[name] || '').trim();
  return /^[a-zA-Z0-9._-]{1,80}$/.test(value) ? value : fallback;
}

function webServerName(value) {
  return ['nginx', 'apache', 'none'].includes(value) ? value : 'none';
}

const root = path.resolve(import.meta.dirname, '..');
const databasePath = path.resolve(process.env.OBSERVATORY_DB_PATH || path.join(root, '.data', 'observatory.sqlite'));

export const config = Object.freeze({
  host: process.env.OBSERVATORY_HOST || '127.0.0.1',
  port: positiveInteger('OBSERVATORY_PORT', 3205, 1, 65535),
  databasePath,
  geoDatabasePath: path.resolve(process.env.OBSERVATORY_GEO_DB_PATH || path.join(path.dirname(databasePath), 'dbip-city-lite.mmdb')),
  logPath: path.resolve(process.env.OBSERVATORY_LOG_PATH || path.join(root, '.data', 'access.json.log')),
  authMode: process.env.OBSERVATORY_AUTH_MODE || 'access',
  demoMode: process.env.OBSERVATORY_DEMO_MODE === 'true',
  accessTeamDomain: (process.env.OBSERVATORY_ACCESS_TEAM_DOMAIN || '').replace(/\/$/, ''),
  accessAudience: process.env.OBSERVATORY_ACCESS_AUD || '',
  allowedEmails: csv('OBSERVATORY_ALLOWED_EMAILS'),
  rawRetentionDays: positiveInteger('OBSERVATORY_RAW_RETENTION_DAYS', 90, 7, 365),
  collectorIntervalMs: positiveInteger('OBSERVATORY_COLLECTOR_INTERVAL_MS', 1500, 250, 60000),
  openAiApiKey: process.env.OPENAI_API_KEY || '',
  openAiModel: modelName('OBSERVATORY_OPENAI_MODEL', 'gpt-5.6-sol'),
  webServer: webServerName(process.env.OBSERVATORY_WEB_SERVER || 'none'),
  sessionCookieSecure: process.env.OBSERVATORY_SESSION_COOKIE_SECURE !== 'false',
  publicDir: path.join(root, 'public')
});

export function assertProductionConfig(value = config) {
  if (value.authMode === 'disabled' && process.env.NODE_ENV === 'production') {
    throw new Error('OBSERVATORY_AUTH_MODE=disabled est interdit en production');
  }
  if (value.authMode === 'local' && !['127.0.0.1', '::1', 'localhost'].includes(value.host)) {
    throw new Error('OBSERVATORY_AUTH_MODE=local exige une ecoute loopback');
  }
  if (process.env.NODE_ENV === 'production' && value.authMode === 'local' && !value.sessionCookieSecure) {
    throw new Error('Le cookie de session local doit etre Secure en production');
  }
  if (value.authMode === 'access' && (!value.accessTeamDomain || !value.accessAudience || value.allowedEmails.length === 0)) {
    throw new Error('Configuration Cloudflare Access incomplete');
  }
  if (value.demoMode && value.authMode !== 'demo') throw new Error('Le mode demo exige OBSERVATORY_AUTH_MODE=demo');
  if (value.authMode === 'demo' && !value.demoMode) throw new Error('Authentification demo hors mode demo');
}
