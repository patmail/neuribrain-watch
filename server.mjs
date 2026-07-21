import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { config, assertProductionConfig } from './src/config.mjs';
import { openDatabase, queryDashboard, queryEventInvestigation, queryEvents, queryIp,
  normalizeRange, queryIpInvestigation, queryIpSnapshot, queryMapPoints } from './src/database.mjs';
import { createCollector } from './src/collector.mjs';
import { createAuthenticator } from './src/auth.mjs';
import { getSystemStatus } from './src/system.mjs';
import { parseClient } from './src/client.mjs';
import { createGeoLocator } from './src/geo.mjs';
import { createAnalyst } from './src/analyst.mjs';
import { createAnalysisJobs } from './src/analysis-jobs.mjs';
import { clearSessionCookie, createLocalAuth } from './src/local-auth.mjs';

assertProductionConfig();
const database = openDatabase(config.databasePath);
const localAuth = config.authMode === 'local' ? createLocalAuth(database, { secureCookie: config.sessionCookieSecure }) : null;
const geoLocator = await createGeoLocator(config.geoDatabasePath);
const locateIp = (ip) => database.getIpLocation(ip) || geoLocator.lookup(ip);
const collector = createCollector({
  database,
  logPath: config.logPath,
  intervalMs: config.collectorIntervalMs,
  ignoredHosts: ['watch.neuribrain.com'],
  ignoredIps: ['192.0.2.55', '127.0.0.1', '::1'],
  ignoredUserAgents: ['Neuribrain-Infra-Audit/1.0']
});
const authenticate = createAuthenticator(config, localAuth);
const analyst = createAnalyst({ apiKey: config.openAiApiKey, model: config.openAiModel });
const csrfToken = crypto.randomBytes(32).toString('base64url');
const analysisJobs = createAnalysisJobs({
  analyst,
  load: (target) => {
    if (target.kind === 'event') return database.getEventAnalysis(target.id);
    const row = database.getIpAnalysis(target.ip, target.range);
    if (!row) return null;
    const snapshot = queryIpSnapshot(database.raw, target.ip, target.range);
    return { row, stale: !snapshot || Number(row.event_count) !== snapshot.event_count ||
      Number(row.last_event_at) !== snapshot.last_event_at };
  },
  save: (target, model, analysis, usage, investigation) => target.kind === 'event'
    ? database.setEventAnalysis(target.id, model, analysis, usage)
    : database.setIpAnalysis(target.ip, target.range, investigation.snapshot, model, analysis, usage),
  investigate: (target) => target.kind === 'event'
    ? queryEventInvestigation(database.raw, target.id)
    : queryIpInvestigation(database.raw, target.ip, target.range),
  locate: locateIp,
  keyOf: (target) => target.kind === 'event' ? `event:${target.id}` : `ip:${target.ip}:${target.range}`,
  onError: (error) => console.error('analysis-failed', error?.message || 'unknown')
});
if (!config.demoMode) collector.start();

const contentTypes = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
const securityHeaders = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'permissions-policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY'
};

function json(response, status, body, headers = {}) {
  response.writeHead(status, { ...securityHeaders, 'content-type': 'application/json; charset=utf-8', ...headers });
  response.end(JSON.stringify(body, (_, value) => typeof value === 'bigint' ? Number(value) : value));
}

function filters(url) {
  const range = normalizeRange(url.searchParams.get('range')) || '24h';
  const allowed = new Set(['human', 'unknown', 'robot', 'scanner', 'automation', 'error']);
  const classifications = [...new Set(url.searchParams.getAll('classification')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter((value) => allowed.has(value)))];
  const eventSorts = new Set(['occurred_at', 'host', 'classification', 'ip', 'user_agent', 'path', 'status', 'request_ms', 'risk_score']);
  const requestedSort = url.searchParams.get('sort') || '';
  const requestedOrder = url.searchParams.get('order') || '';
  const numericTime = (name) => {
    const value = Number(url.searchParams.get(name));
    return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  };
  return {
    range,
    classifications,
    classification: classifications[0] || '',
    host: (url.searchParams.get('host') || '').slice(0, 160),
    search: (url.searchParams.get('search') || '').slice(0, 100),
    country: /^[A-Z]{2}$/.test(url.searchParams.get('country') || '') ? url.searchParams.get('country') : '',
    from: numericTime('from'),
    to: numericTime('to'),
    sort: eventSorts.has(requestedSort) ? requestedSort : 'occurred_at',
    order: requestedOrder === 'asc' ? 'asc' : 'desc',
    limit: url.searchParams.get('limit')
  };
}

function csrfValid(request, identity) {
  const supplied = request.headers['x-csrf-token'];
  if (typeof supplied !== 'string') return false;
  const expected = Buffer.from(identity?.csrfToken || csrfToken);
  const actual = Buffer.from(supplied);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function mutationOriginValid(request) {
  const fetchSite = String(request.headers['sec-fetch-site'] || '').toLowerCase();
  return !fetchSite || ['same-origin', 'same-site', 'none'].includes(fetchSite);
}

async function readJson(request, maxBytes = 2048) {
  if (!String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw Object.assign(new Error('content-type'), { status: 415 });
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error('body-too-large'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('invalid-json'), { status: 400 }); }
}

function tagRoute(pathname) {
  const match = pathname.match(/^\/api\/ip\/([^/]+)\/tag$/);
  if (!match) return null;
  try {
    const ip = decodeURIComponent(match[1]);
    return net.isIP(ip) ? ip : null;
  } catch { return null; }
}

function ipRoute(pathname) {
  const match = pathname.match(/^\/api\/ip\/([^/]+)$/);
  if (!match) return null;
  try {
    const ip = decodeURIComponent(match[1]);
    return net.isIP(ip) ? ip : null;
  } catch { return null; }
}

function analysisRoute(pathname) {
  const match = pathname.match(/^\/api\/events\/(\d+)\/analysis$/);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function ipAnalysisRoute(pathname) {
  const match = pathname.match(/^\/api\/ip\/([^/]+)\/analysis$/);
  if (!match) return null;
  try {
    const ip = decodeURIComponent(match[1]);
    return net.isIP(ip) ? ip : null;
  } catch { return null; }
}

function analysisPayload(row, cached, stale = false) {
  return {
    state: 'complete',
    cached,
    stale,
    model: row.model,
    analysis: row.analysis,
    usage: { input_tokens: row.input_tokens, output_tokens: row.output_tokens, total_tokens: row.total_tokens },
    created_at: row.created_at
  };
}

async function serveStatic(response, pathname) {
  const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
  const filePath = path.resolve(config.publicDir, relative);
  if (!filePath.startsWith(`${path.resolve(config.publicDir)}${path.sep}`)) return json(response, 404, { error: 'Introuvable' });
  try {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) throw Object.assign(new Error(), { code: 'ENOENT' });
    response.writeHead(200, { ...securityHeaders, 'content-type': contentTypes[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(response);
  } catch { json(response, 404, { error: 'Introuvable' }); }
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (!['GET', 'HEAD', 'POST', 'PUT', 'DELETE'].includes(request.method)) return json(response, 405, { error: 'Methode refusee' });
    if (url.pathname === '/health') return request.method === 'GET' || request.method === 'HEAD'
      ? json(response, 200, { status: 'ok', collector: collector.state.status })
      : json(response, 405, { error: 'Methode refusee' });

    if (url.pathname === '/api/auth/status') {
      if (request.method !== 'GET' && request.method !== 'HEAD') return json(response, 405, { error: 'Methode refusee' });
      if (!localAuth) return json(response, 200, { mode: config.authMode, authenticated: false, pairing: null });
      let authenticated = false;
      try { localAuth.authenticate(request); authenticated = true; } catch { /* Etat public minimal. */ }
      return json(response, 200, { mode: 'local', authenticated, pairing: localAuth.pairingStatus() });
    }
    if (url.pathname === '/api/auth/pair') {
      if (!localAuth) return json(response, 404, { error: 'Introuvable' });
      if (request.method !== 'POST') return json(response, 405, { error: 'Methode refusee' });
      if (!mutationOriginValid(request)) return json(response, 403, { error: 'Origine refusee' });
      const body = await readJson(request, 256);
      if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some((key) => !['code', 'remember_device'].includes(key)) ||
        typeof body.code !== 'string' || body.code.length < 8 || body.code.length > 20 ||
        (body.remember_device !== undefined && typeof body.remember_device !== 'boolean')) {
        return json(response, 400, { error: 'Donnees invalides' });
      }
      try {
        const session = localAuth.pair(body.code, body.remember_device === true, request.headers['user-agent']);
        return json(response, 201, { authenticated: true, expiresAt: session.expiresAt }, { 'set-cookie': session.setCookie });
      } catch (error) {
        const unavailable = error?.code === 'PAIRING_UNAVAILABLE';
        return json(response, unavailable ? 410 : 401, {
          error: unavailable ? 'Code expire ou deja utilise. Generez-en un nouveau depuis la console du VPS.' : 'Code refuse.'
        });
      }
    }

    if (!url.pathname.startsWith('/api/')) return serveStatic(response, url.pathname);

    let identity;
    try { identity = await authenticate(request); }
    catch { return json(response, 401, { error: 'Acces refuse' }); }

    if (config.demoMode && !['GET', 'HEAD'].includes(request.method)) {
      return json(response, 405, { error: 'La demonstration publique est en lecture seule' });
    }
    if (!['GET', 'HEAD'].includes(request.method) && !mutationOriginValid(request)) {
      return json(response, 403, { error: 'Origine refusee' });
    }

    if (url.pathname === '/api/auth/logout') {
      if (request.method !== 'POST') return json(response, 405, { error: 'Methode refusee' });
      if (!localAuth || !csrfValid(request, identity)) return json(response, 403, { error: 'Requete refusee' });
      localAuth.revokeRequestSession(request);
      return json(response, 200, { authenticated: false }, { 'set-cookie': clearSessionCookie(config.sessionCookieSecure) });
    }

    const analyzedIp = ipAnalysisRoute(url.pathname);
    if (analyzedIp && (request.method === 'GET' || request.method === 'POST')) {
      const range = filters(url).range;
      const target = { kind: 'ip', ip: analyzedIp, range };
      if (request.method === 'GET') {
        const current = analysisJobs.status(target);
        if (current.state === 'complete') return json(response, 200, analysisPayload(current.row, true, current.stale));
        if (current.state === 'pending') return json(response, 202, current);
        if (current.state === 'failed') return json(response, 200, current);
        return queryIpSnapshot(database.raw, analyzedIp, range)
          ? json(response, 200, current)
          : json(response, 404, { error: 'IP introuvable sur cette periode' });
      }
      if (!csrfValid(request, identity)) return json(response, 403, { error: 'Requete refusee' });
      const body = await readJson(request, 256);
      if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some((key) => !['refresh', 'cost_confirmation'].includes(key)) ||
        (body.refresh !== undefined && typeof body.refresh !== 'boolean') ||
        (body.cost_confirmation !== undefined && typeof body.cost_confirmation !== 'boolean')) {
        return json(response, 400, { error: 'Donnees invalides' });
      }
      if (body.cost_confirmation !== true) return json(response, 428, { error: 'Confirmation des frais API requise' });
      try {
        const current = analysisJobs.start(target, { refresh: body.refresh });
        return current.state === 'complete'
          ? json(response, 200, analysisPayload(current.row, true, current.stale))
          : json(response, 202, current);
      } catch (error) {
        const status = [404, 429, 503].includes(error?.status) ? error.status : 502;
        const message = status === 404 ? 'IP introuvable sur cette periode' : status === 429
          ? 'Une analyse est deja en cours ou vient de terminer' : 'Analyse IA non configuree';
        return json(response, status, { error: message });
      }
    }

    const analysisId = analysisRoute(url.pathname);
    if (analysisId && request.method === 'GET') {
      const target = { kind: 'event', id: analysisId };
      const current = analysisJobs.status(target);
      if (current.state === 'complete') return json(response, 200, analysisPayload(current.row, true));
      if (current.state === 'pending') return json(response, 202, current);
      if (current.state === 'failed') return json(response, 200, current);
      return queryEventInvestigation(database.raw, analysisId)
        ? json(response, 200, current)
        : json(response, 404, { error: 'Evenement introuvable' });
    }
    if (analysisId && request.method === 'POST') {
      if (!csrfValid(request, identity)) return json(response, 403, { error: 'Requete refusee' });
      const body = await readJson(request, 256);
      if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some((key) => !['refresh', 'cost_confirmation'].includes(key)) ||
        (body.refresh !== undefined && typeof body.refresh !== 'boolean') ||
        (body.cost_confirmation !== undefined && typeof body.cost_confirmation !== 'boolean')) {
        return json(response, 400, { error: 'Donnees invalides' });
      }
      if (body.cost_confirmation !== true) return json(response, 428, { error: 'Confirmation des frais API requise' });
      try {
        const current = analysisJobs.start({ kind: 'event', id: analysisId }, { refresh: body.refresh });
        return current.state === 'complete'
          ? json(response, 200, analysisPayload(current.row, true))
          : json(response, 202, current);
      } catch (error) {
        const status = [404, 429, 503].includes(error?.status) ? error.status : 502;
        const message = status === 404 ? 'Evenement introuvable' : status === 429
          ? 'Une analyse est deja en cours ou vient de terminer' : 'Analyse IA non configuree';
        return json(response, status, { error: message });
      }
    }

    const taggedIp = tagRoute(url.pathname);
    if (taggedIp && (request.method === 'PUT' || request.method === 'DELETE')) {
      if (!csrfValid(request, identity)) return json(response, 403, { error: 'Requete refusee' });
      if (!database.hasIp(taggedIp)) return json(response, 404, { error: 'IP introuvable' });
      if (request.method === 'DELETE') {
        database.deleteIpTag(taggedIp);
        return json(response, 200, { ip: taggedIp, tag: null });
      }
      const body = await readJson(request);
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => key !== 'label')) {
        return json(response, 400, { error: 'Donnees invalides' });
      }
      const label = typeof body.label === 'string' ? body.label.trim() : '';
      if (!label || label.length > 80 || /[\u0000-\u001f\u007f]/.test(label)) return json(response, 400, { error: 'Nom invalide' });
      const tag = database.setIpTag(taggedIp, label, identity.email.slice(0, 320));
      return json(response, 200, { ip: taggedIp, tag: { label: tag.label, created_at: tag.created_at, updated_at: tag.updated_at } });
    }
    const routedIp = ipRoute(url.pathname);
    if (routedIp && request.method === 'DELETE') {
      if (!csrfValid(request, identity)) return json(response, 403, { error: 'Requete refusee' });
      if (!database.hasIp(routedIp)) return json(response, 404, { error: 'IP introuvable' });
      const deleted = database.deleteIp(routedIp);
      return json(response, 200, { ip: routedIp, deleted });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return json(response, 405, { error: 'Methode refusee' });

    if (url.pathname === '/api/session') return json(response, 200, {
      identity: { email: identity.email, name: identity.name, mode: identity.mode },
      csrfToken: identity.csrfToken || csrfToken, collector: collector.state, retentionDays: config.rawRetentionDays,
      geolocation: Boolean(database.raw.prepare('SELECT 1 found FROM ip_locations LIMIT 1').get()) || geoLocator.available,
      demo: config.demoMode,
      analyst: { configured: analyst.configured, model: analyst.model }
    });
    if (url.pathname === '/api/demo/scenarios') {
      if (!config.demoMode) return json(response, 404, { error: 'Introuvable' });
      let scenarios = [];
      try { scenarios = JSON.parse(database.getMeta('demo_scenarios') || '[]'); } catch { /* Metadata is optional. */ }
      const reports = Array.isArray(scenarios) ? scenarios.map((scenario) => {
        const cached = database.getIpAnalysis(scenario.leadIp, scenario.range);
        return { ...scenario, analysis: cached?.analysis || null, analyzedAt: Number(cached?.created_at) || Number(scenario.start) || null };
      }) : [];
      return json(response, 200, {
        datasetVersion: database.getMeta('demo_dataset_version'),
        generatedAt: Number(database.getMeta('demo_generated_at')) || null,
        eventCount: Number(database.getMeta('demo_event_count')) || 0,
        scenarios: reports
      });
    }
    if (url.pathname === '/api/dashboard') {
      const dashboardFilters = filters(url);
      const dashboard = queryDashboard(database.raw, dashboardFilters);
      dashboard.topIps = dashboard.topIps.map((item) => ({ ...item, client: parseClient(item.user_agent), location: locateIp(item.ip) }));
      for (const key of ['recent', 'recentErrors', 'recentSlow', 'recentThreats', 'recentAutomation']) {
        dashboard[key] = dashboard[key].map((event) => ({ ...event, client: parseClient(event.user_agent) }));
      }
      return json(response, 200, dashboard);
    }
    if (url.pathname === '/api/map') {
      const points = queryMapPoints(database.raw, filters(url)).flatMap((item) => {
        const location = locateIp(item.ip);
        if (!Number.isFinite(location?.latitude) || !Number.isFinite(location?.longitude)) return [];
        return [{ ...item, location, client: parseClient(item.user_agent) }];
      });
      return json(response, 200, { points, generatedAt: Date.now() });
    }
    if (url.pathname === '/api/events') {
      const events = queryEvents(database.raw, filters(url)).map((event) => ({ ...event, client: parseClient(event.user_agent) }));
      return json(response, 200, { events });
    }
    if (routedIp) {
      const ip = routedIp;
      const result = queryIp(database.raw, ip, filters(url).range);
      if (result) {
        result.location = locateIp(ip);
        result.agents = result.agents.map((agent) => ({ ...agent, client: parseClient(agent.user_agent) }));
        result.activity = result.activity.map((event) => ({ ...event, label: result.tag?.label || '', client: parseClient(event.user_agent) }));
      }
      return result ? json(response, 200, result) : json(response, 404, { error: 'IP introuvable' });
    }
    if (url.pathname === '/api/system') return config.demoMode
      ? json(response, 404, { error: 'Metriques systeme indisponibles dans la demonstration' })
      : json(response, 200, await getSystemStatus(config.databasePath, config.webServer));
    if (url.pathname.startsWith('/api/')) return json(response, 404, { error: 'Introuvable' });
    return serveStatic(response, url.pathname);
  } catch (error) {
    if ([400, 413, 415].includes(error?.status)) return json(response, error.status, { error: 'Donnees invalides' });
    console.error('request-failed', error?.message || 'unknown');
    return json(response, 500, { error: 'Erreur interne' });
  }
});

server.headersTimeout = 10_000;
server.requestTimeout = 15_000;
server.keepAliveTimeout = 5_000;
server.maxRequestsPerSocket = 1_000;

const pruneTimer = setInterval(() => {
  if (config.demoMode) return;
  database.prune(Date.now() - config.rawRetentionDays * 86400e3);
  database.raw.exec('PRAGMA optimize');
}, 86400e3);
pruneTimer.unref();

server.listen(config.port, config.host, () => console.log(`Neuribrain Observatory sur http://${config.host}:${config.port}`));

function shutdown() {
  collector.stop();
  clearInterval(pruneTimer);
  server.close(() => { database.close(); process.exit(0); });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
