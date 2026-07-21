import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(databasePath) {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true, mode: 0o750 });
  const db = new DatabaseSync(databasePath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      occurred_at INTEGER NOT NULL,
      host TEXT NOT NULL,
      ip TEXT NOT NULL,
      country TEXT NOT NULL,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      status INTEGER NOT NULL,
      bytes INTEGER NOT NULL,
      request_ms INTEGER NOT NULL,
      user_agent TEXT NOT NULL,
      cf_ray TEXT NOT NULL,
      classification TEXT NOT NULL,
      bot_name TEXT NOT NULL,
      bot_category TEXT NOT NULL,
      risk_score INTEGER NOT NULL,
      signals TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS events_time_idx ON events(occurred_at DESC);
    CREATE INDEX IF NOT EXISTS events_ip_time_idx ON events(ip, occurred_at DESC);
    CREATE INDEX IF NOT EXISTS events_class_time_idx ON events(classification, occurred_at DESC);
    CREATE INDEX IF NOT EXISTS events_host_time_idx ON events(host, occurred_at DESC);
    CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS ip_tags (
      ip TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ip_locations (
      ip TEXT PRIMARY KEY,
      city TEXT NOT NULL,
      region TEXT NOT NULL,
      country_name TEXT NOT NULL,
      country_code TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      source TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS event_analyses (
      event_id INTEGER PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
      model TEXT NOT NULL,
      analysis_json TEXT NOT NULL,
      input_tokens INTEGER NOT NULL,
      output_tokens INTEGER NOT NULL,
      total_tokens INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ip_analyses (
      ip TEXT NOT NULL,
      range_name TEXT NOT NULL,
      event_count INTEGER NOT NULL,
      last_event_at INTEGER NOT NULL,
      model TEXT NOT NULL,
      analysis_json TEXT NOT NULL,
      input_tokens INTEGER NOT NULL,
      output_tokens INTEGER NOT NULL,
      total_tokens INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (ip, range_name)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS local_pairing_codes (
      id TEXT PRIMARY KEY,
      salt TEXT NOT NULL,
      secret_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      failed_attempts INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE INDEX IF NOT EXISTS local_pairing_expiry_idx ON local_pairing_codes(expires_at DESC);
    CREATE TABLE IF NOT EXISTS local_sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      csrf_token TEXT NOT NULL,
      user_agent TEXT NOT NULL,
      remembered INTEGER NOT NULL CHECK (remembered IN (0, 1)),
      created_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked_at INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS local_session_token_idx ON local_sessions(token_hash);
    CREATE INDEX IF NOT EXISTS local_session_expiry_idx ON local_sessions(expires_at DESC);
  `);

  const insert = db.prepare(`INSERT INTO events (
    occurred_at, host, ip, country, method, path, status, bytes, request_ms, user_agent,
    cf_ray, classification, bot_name, bot_category, risk_score, signals
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const getIpTag = db.prepare('SELECT label, created_by, created_at, updated_at FROM ip_tags WHERE ip = ?');
  const setIpTag = db.prepare(`INSERT INTO ip_tags(ip, label, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(ip) DO UPDATE SET
    label = excluded.label, created_by = excluded.created_by, updated_at = excluded.updated_at`);
  const deleteIpTag = db.prepare('DELETE FROM ip_tags WHERE ip = ?');
  const deleteIpEvents = db.prepare('DELETE FROM events WHERE ip = ?');
  const deleteIpAnalyses = db.prepare('DELETE FROM ip_analyses WHERE ip = ?');
  const getIpLocation = db.prepare(`SELECT city, region, country_name countryName,
    country_code countryCode, latitude, longitude, source, updated_at updatedAt
    FROM ip_locations WHERE ip = ?`);
  const setIpLocation = db.prepare(`INSERT INTO ip_locations(
    ip, city, region, country_name, country_code, latitude, longitude, source, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(ip) DO UPDATE SET
    city = excluded.city, region = excluded.region, country_name = excluded.country_name,
    country_code = excluded.country_code, latitude = excluded.latitude,
    longitude = excluded.longitude, source = excluded.source, updated_at = excluded.updated_at`);
  const getEventAnalysis = db.prepare(`SELECT model, analysis_json, input_tokens, output_tokens,
    total_tokens, created_at FROM event_analyses WHERE event_id = ?`);
  const setEventAnalysis = db.prepare(`INSERT INTO event_analyses(
    event_id, model, analysis_json, input_tokens, output_tokens, total_tokens, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(event_id) DO UPDATE SET
    model = excluded.model, analysis_json = excluded.analysis_json,
    input_tokens = excluded.input_tokens, output_tokens = excluded.output_tokens,
    total_tokens = excluded.total_tokens, created_at = excluded.created_at`);
  const getIpAnalysis = db.prepare(`SELECT event_count, last_event_at, model, analysis_json,
    input_tokens, output_tokens, total_tokens, created_at FROM ip_analyses WHERE ip = ? AND range_name = ?`);
  const setIpAnalysis = db.prepare(`INSERT INTO ip_analyses(
    ip, range_name, event_count, last_event_at, model, analysis_json,
    input_tokens, output_tokens, total_tokens, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(ip, range_name) DO UPDATE SET event_count = excluded.event_count,
    last_event_at = excluded.last_event_at, model = excluded.model,
    analysis_json = excluded.analysis_json, input_tokens = excluded.input_tokens,
    output_tokens = excluded.output_tokens, total_tokens = excluded.total_tokens,
    created_at = excluded.created_at`);

  return {
    raw: db,
    insertEvent(event) {
      return insert.run(event.occurredAt, event.host, event.ip, event.country, event.method, event.path,
        event.status, event.bytes, event.requestMs, event.userAgent, event.cfRay, event.classification,
        event.botName, event.botCategory, event.riskScore, event.signals);
    },
    insertMany(events) {
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const event of events) this.insertEvent(event);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    getMeta(key) {
      return db.prepare('SELECT value FROM metadata WHERE key = ?').get(key)?.value ?? null;
    },
    setMeta(key, value) {
      db.prepare('INSERT INTO metadata(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
    },
    getIpLocation(ip) { return getIpLocation.get(ip) || null; },
    setIpLocation(ip, location, source = 'collector') {
      const latitude = Number(location?.latitude), longitude = Number(location?.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error('Coordonnees invalides');
      setIpLocation.run(ip, String(location.city || ''), String(location.region || ''),
        String(location.countryName || ''), String(location.countryCode || '').toUpperCase(),
        latitude, longitude, String(source || 'collector'), Date.now());
      return getIpLocation.get(ip);
    },
    getIpTag(ip) { return getIpTag.get(ip) || null; },
    setIpTag(ip, label, createdBy) {
      const now = Date.now();
      setIpTag.run(ip, label, createdBy, now, now);
      return getIpTag.get(ip);
    },
    deleteIpTag(ip) { return deleteIpTag.run(ip).changes > 0; },
    deleteIp(ip) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const events = deleteIpEvents.run(ip).changes;
        const tag = deleteIpTag.run(ip).changes;
        const analyses = deleteIpAnalyses.run(ip).changes;
        db.exec('COMMIT');
        return { events, tag, analyses };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    hasIp(ip) { return Boolean(db.prepare('SELECT 1 found FROM events WHERE ip = ? LIMIT 1').get(ip)); },
    getEventAnalysis(eventId) {
      const row = getEventAnalysis.get(eventId);
      if (!row) return null;
      try { return { ...row, analysis: JSON.parse(row.analysis_json) }; }
      catch { return null; }
    },
    setEventAnalysis(eventId, model, analysis, usage = {}) {
      const createdAt = Date.now();
      setEventAnalysis.run(eventId, model, JSON.stringify(analysis), Number(usage.input_tokens) || 0,
        Number(usage.output_tokens) || 0, Number(usage.total_tokens) || 0, createdAt);
      return this.getEventAnalysis(eventId);
    },
    getIpAnalysis(ip, range) {
      const row = getIpAnalysis.get(ip, range);
      if (!row) return null;
      try { return { ...row, analysis: JSON.parse(row.analysis_json) }; }
      catch { return null; }
    },
    setIpAnalysis(ip, range, snapshot, model, analysis, usage = {}) {
      const createdAt = Date.now();
      setIpAnalysis.run(ip, range, Number(snapshot.event_count), Number(snapshot.last_event_at), model,
        JSON.stringify(analysis), Number(usage.input_tokens) || 0, Number(usage.output_tokens) || 0,
        Number(usage.total_tokens) || 0, createdAt);
      return this.getIpAnalysis(ip, range);
    },
    prune(beforeMs) {
      return db.prepare('DELETE FROM events WHERE occurred_at < ?').run(beforeMs).changes;
    },
    close() { db.close(); }
  };
}

export function normalizeRange(range) {
  const value = String(range || '').trim().toLowerCase();
  const fixed = new Set(['1h', '6h', '24h', '7d', '30d', '90d', '365d']);
  if (fixed.has(value)) return value;
  const match = value.match(/^([1-9]\d{0,3})(m|h|d|mo)$/);
  if (!match) return null;
  const amount = Number(match[1]);
  const duration = amount * ({ m: 60e3, h: 3600e3, d: 86400e3, mo: 2592000e3 }[match[2]]);
  return duration >= 300e3 && duration <= 31536000000 ? `${amount}${match[2]}` : null;
}

export function rangeDuration(range) {
  const value = normalizeRange(range) || '24h';
  const match = value.match(/^(\d+)(m|h|d|mo)$/);
  return Number(match[1]) * ({ m: 60e3, h: 3600e3, d: 86400e3, mo: 2592000e3 }[match[2]]);
}

export function rangeStart(range, now = Date.now()) {
  return now - rangeDuration(range);
}

function timelineBucket(range) {
  const duration = rangeDuration(range);
  if (duration <= 3600e3) return 60_000;
  if (duration <= 21600e3) return 300_000;
  if (duration <= 86400e3) return 900_000;
  if (duration <= 604800e3) return 3_600_000;
  if (duration <= 7776000e3) return 86_400_000;
  return 604_800_000;
}

function addClassificationFilter(filters, where, params) {
  const supplied = Array.isArray(filters.classifications)
    ? filters.classifications
    : (filters.classification ? [filters.classification] : []);
  const values = [...new Set(supplied.map(String).filter(Boolean))].slice(0, 6);
  if (!values.length) return;
  where.push(`classification IN (${values.map(() => '?').join(', ')})`);
  params.push(...values);
}

export function queryDashboard(db, filters) {
  const duration = rangeDuration(filters.range);
  const now = Date.now();
  const start = now - duration;
  const previousStart = start - duration;
  const bucketMs = timelineBucket(filters.range);
  const where = ['occurred_at >= ?'];
  const params = [start];
  if (filters.host) { where.push('host = ?'); params.push(filters.host); }
  addClassificationFilter(filters, where, params);
  const clause = where.join(' AND ');
  const summary = db.prepare(`SELECT COUNT(*) total, COUNT(DISTINCT ip) unique_ips,
    SUM(classification = 'robot') robots, SUM(classification = 'scanner') scanners,
    COUNT(DISTINCT CASE WHEN classification = 'scanner' THEN ip END) threat_ips,
    SUM(classification = 'automation') automations,
    SUM(status >= 500) errors, COUNT(DISTINCT CASE WHEN status >= 500 THEN ip END) error_origins,
    SUM(request_ms >= 1000) slow_requests, ROUND(AVG(request_ms)) avg_ms,
    COALESCE(SUM(bytes), 0) bytes FROM events WHERE ${clause}`).get(...params);
  const percentile = (ratio) => {
    const index = Math.max(0, Math.ceil(Number(summary.total || 0) * ratio) - 1);
    return Number(summary.total || 0)
      ? Number(db.prepare(`SELECT request_ms FROM events WHERE ${clause} ORDER BY request_ms LIMIT 1 OFFSET ?`).get(...params, index)?.request_ms || 0)
      : 0;
  };
  summary.p50_ms = percentile(.5);
  summary.p95_ms = percentile(.95);
  summary.p99_ms = percentile(.99);
  const previousWhere = ['occurred_at >= ?', 'occurred_at < ?'];
  const previousParams = [previousStart, start];
  if (filters.host) { previousWhere.push('host = ?'); previousParams.push(filters.host); }
  addClassificationFilter(filters, previousWhere, previousParams);
  summary.previous_total = Number(db.prepare(`SELECT COUNT(*) total FROM events WHERE ${previousWhere.join(' AND ')}`).get(...previousParams)?.total || 0);
  summary.new_origins = Number(db.prepare(`WITH current_ips AS (
      SELECT DISTINCT ip FROM events WHERE ${clause}
    ), first_seen AS (
      SELECT events.ip, MIN(events.occurred_at) first_seen FROM events
      INNER JOIN current_ips ON current_ips.ip = events.ip GROUP BY events.ip
    ) SELECT COUNT(*) count FROM first_seen WHERE first_seen >= ?`).get(...params, start)?.count || 0);
  const timeline = db.prepare(`SELECT CAST(occurred_at / ? AS INTEGER) * ? bucket, COUNT(*) total,
    SUM(classification = 'unknown') humans, SUM(classification = 'robot') robots,
    SUM(classification = 'scanner') scanners, SUM(classification = 'automation') automations,
    SUM(classification = 'error') errors, SUM(status >= 500) server_errors,
    SUM(request_ms >= 1000) slow_requests, ROUND(AVG(request_ms)) avg_ms,
    MAX(request_ms) max_ms, SUM(classification IN ('robot', 'automation')) automated,
    COUNT(DISTINCT ip) active_origins
    FROM events WHERE ${clause} GROUP BY bucket ORDER BY bucket`)
    .all(bucketMs, bucketMs, ...params);
  const topIps = db.prepare(`WITH ranked AS (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY ip ORDER BY occurred_at DESC, id DESC) position
    FROM events WHERE ${clause}
  ) SELECT ip, (SELECT label FROM ip_tags WHERE ip_tags.ip = ranked.ip) label,
    MAX(CASE WHEN position = 1 THEN country END) country,
    MAX(CASE WHEN position = 1 THEN user_agent END) user_agent,
    COUNT(*) requests, MAX(risk_score) risk, SUM(classification = 'scanner') scanners,
    MAX(occurred_at) last_seen FROM ranked GROUP BY ip
    ORDER BY risk DESC, requests DESC LIMIT 10`).all(...params);
  const topPaths = db.prepare(`SELECT path, COUNT(*) requests, SUM(status >= 400) failures,
    SUM(status >= 500) server_errors, SUM(classification = 'scanner') threats,
    SUM(classification IN ('robot', 'automation')) automated,
    ROUND(AVG(request_ms)) avg_ms, MAX(request_ms) max_ms,
    MAX(risk_score) risk FROM events WHERE ${clause} GROUP BY path ORDER BY requests DESC LIMIT 12`).all(...params);
  const classifications = db.prepare(`SELECT classification name, COUNT(*) count FROM events WHERE ${clause} GROUP BY classification ORDER BY count DESC`).all(...params);
  const statusCodes = db.prepare(`SELECT status, COUNT(*) count FROM events WHERE ${clause} GROUP BY status ORDER BY count DESC LIMIT 12`).all(...params);
  const topAgents = db.prepare(`SELECT COALESCE(NULLIF(bot_name, ''), NULLIF(user_agent, ''), 'Client non identifie') agent,
    classification, COUNT(*) requests, COUNT(DISTINCT ip) origins, MAX(occurred_at) last_seen
    FROM events WHERE ${clause} AND classification IN ('robot', 'automation')
    GROUP BY agent, classification ORDER BY requests DESC LIMIT 12`).all(...params);
  const topCountries = db.prepare(`SELECT COALESCE(NULLIF(country, ''), 'ZZ') country, COUNT(*) requests,
    COUNT(DISTINCT ip) origins FROM events WHERE ${clause} GROUP BY country ORDER BY requests DESC LIMIT 12`).all(...params);
  const latencyBuckets = db.prepare(`SELECT CASE
      WHEN request_ms < 100 THEN '< 100 ms' WHEN request_ms < 250 THEN '100-249 ms'
      WHEN request_ms < 500 THEN '250-499 ms' WHEN request_ms < 1000 THEN '500-999 ms'
      WHEN request_ms < 3000 THEN '1-3 s' ELSE '> 3 s' END bucket, COUNT(*) count
    FROM events WHERE ${clause} GROUP BY bucket ORDER BY MIN(request_ms)`).all(...params);
  const recent = db.prepare(`SELECT id, occurred_at, host, ip,
    (SELECT label FROM ip_tags WHERE ip_tags.ip = events.ip) label,
    country, method, path, status, request_ms, user_agent, classification, bot_name, risk_score
    FROM events WHERE ${clause} ORDER BY occurred_at DESC LIMIT 30`).all(...params);
  const recentBy = (condition) => db.prepare(`SELECT id, occurred_at, host, ip,
    (SELECT label FROM ip_tags WHERE ip_tags.ip = events.ip) label,
    country, method, path, status, request_ms, user_agent, classification, bot_name, risk_score
    FROM events WHERE ${clause} AND ${condition} ORDER BY occurred_at DESC LIMIT 30`).all(...params);
  return { start, bucketMs, summary, timeline, topIps, topPaths, classifications, statusCodes,
    topAgents, topCountries, latencyBuckets, recent,
    recentErrors: recentBy('status >= 500'), recentSlow: recentBy('request_ms >= 1000'),
    recentThreats: recentBy("classification = 'scanner'"),
    recentAutomation: recentBy("classification IN ('robot', 'automation')") };
}

export function queryMapPoints(db, filters) {
  const start = rangeStart(filters.range);
  const where = ['occurred_at >= ?'];
  const params = [start];
  if (filters.host) { where.push('host = ?'); params.push(filters.host); }
  addClassificationFilter(filters, where, params);
  const clause = where.join(' AND ');
  return db.prepare(`WITH ranked AS (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY ip ORDER BY occurred_at DESC, id DESC) position
    FROM events WHERE ${clause}
  ) SELECT ip, (SELECT label FROM ip_tags WHERE ip_tags.ip = ranked.ip) label,
    MAX(CASE WHEN position = 1 THEN country END) country,
    MAX(CASE WHEN position = 1 THEN user_agent END) user_agent,
    MAX(CASE WHEN position = 1 THEN classification END) classification,
    COUNT(*) requests, MAX(risk_score) risk, MAX(occurred_at) last_seen
    FROM ranked GROUP BY ip ORDER BY requests DESC LIMIT 2000`).all(...params);
}

export function queryEvents(db, filters) {
  const where = ['occurred_at >= ?'];
  const params = [rangeStart(filters.range)];
  addClassificationFilter(filters, where, params);
  if (filters.host) { where.push('host = ?'); params.push(filters.host); }
  if (filters.country) { where.push('country = ?'); params.push(filters.country); }
  if (filters.from) { where.push('occurred_at >= ?'); params.push(filters.from); }
  if (filters.to) { where.push('occurred_at < ?'); params.push(filters.to); }
  if (filters.search) {
    where.push(`(ip LIKE ? OR path LIKE ? OR user_agent LIKE ? OR bot_name LIKE ? OR
      COALESCE((SELECT label FROM ip_tags WHERE ip_tags.ip = events.ip), '') LIKE ?)`);
    const term = `%${filters.search.slice(0, 100)}%`;
    params.push(term, term, term, term, term);
  }
  const limit = Math.min(200, Math.max(10, Number(filters.limit) || 100));
  const sortColumns = {
    occurred_at: 'occurred_at', host: 'host', classification: 'classification', ip: 'ip',
    user_agent: 'user_agent', path: 'path', status: 'status', request_ms: 'request_ms', risk_score: 'risk_score'
  };
  const sort = sortColumns[filters.sort] || sortColumns.occurred_at;
  const order = filters.order === 'asc' ? 'ASC' : 'DESC';
  return db.prepare(`SELECT id, occurred_at, host, ip,
    (SELECT label FROM ip_tags WHERE ip_tags.ip = events.ip) label,
    country, method, path, status, bytes,
    request_ms, user_agent, classification, bot_name, bot_category, risk_score, signals
    FROM events WHERE ${where.join(' AND ')} ORDER BY ${sort} ${order}, occurred_at DESC, id DESC LIMIT ?`).all(...params, limit);
}

export function queryIp(db, ip, range = '7d') {
  const start = rangeStart(range);
  const summary = db.prepare(`SELECT ip, MAX(country) country, COUNT(*) requests, MIN(occurred_at) first_seen,
    MAX(occurred_at) last_seen, MAX(risk_score) risk, SUM(classification = 'scanner') scanners,
    SUM(status >= 500) errors FROM events WHERE ip = ? AND occurred_at >= ?`).get(ip, start);
  if (!summary?.ip) return null;
  const paths = db.prepare('SELECT path, COUNT(*) requests, MAX(status) max_status FROM events WHERE ip = ? AND occurred_at >= ? GROUP BY path ORDER BY requests DESC LIMIT 20').all(ip, start);
  const agents = db.prepare('SELECT user_agent, COUNT(*) requests FROM events WHERE ip = ? AND occurred_at >= ? GROUP BY user_agent ORDER BY requests DESC LIMIT 10').all(ip, start);
  const activity = db.prepare(`SELECT id, occurred_at, host, ip, country, method, path, status, bytes,
    request_ms, classification, bot_name, bot_category, risk_score, signals, user_agent,
    EXISTS(SELECT 1 FROM event_analyses WHERE event_analyses.event_id = events.id) analysis_cached
    FROM events WHERE ip = ? AND occurred_at >= ?
    ORDER BY occurred_at DESC LIMIT 100`).all(ip, start);
  const tag = db.prepare('SELECT label, created_at, updated_at FROM ip_tags WHERE ip = ?').get(ip) || null;
  const cached = db.prepare(`SELECT event_count, last_event_at, created_at FROM ip_analyses
    WHERE ip = ? AND range_name = ?`).get(ip, range) || null;
  const ipAnalysis = cached ? { ...cached, stale: Number(cached.event_count) !== Number(summary.requests) ||
    Number(cached.last_event_at) !== Number(summary.last_seen) } : null;
  return { summary, tag, paths, agents, activity, ipAnalysis };
}

export function queryIpSnapshot(db, ip, range, now = Date.now()) {
  const row = db.prepare(`SELECT COUNT(*) event_count, MAX(occurred_at) last_event_at
    FROM events WHERE ip = ? AND occurred_at >= ?`).get(ip, rangeStart(range, now));
  return Number(row?.event_count) > 0
    ? { event_count: Number(row.event_count), last_event_at: Number(row.last_event_at) }
    : null;
}

export function queryIpInvestigation(db, ip, range, now = Date.now()) {
  const start = rangeStart(range, now);
  const snapshot = queryIpSnapshot(db, ip, range, now);
  if (!snapshot) return null;
  const args = [ip, start];
  const summary = db.prepare(`SELECT MIN(occurred_at) first_seen, MAX(occurred_at) last_seen,
    COUNT(*) requests, COUNT(DISTINCT path) distinct_paths, COUNT(DISTINCT host) distinct_hosts,
    COUNT(DISTINCT user_agent) distinct_user_agents, SUM(status >= 400) http_errors,
    SUM(status >= 500) server_errors, SUM(classification = 'scanner') suspicious,
    MAX(risk_score) maximum_risk, ROUND(AVG(request_ms)) average_request_ms,
    COALESCE(SUM(bytes), 0) response_bytes FROM events WHERE ip = ? AND occurred_at >= ?`).get(...args);
  const grouped = (column, limit) => db.prepare(`SELECT ${column} name, COUNT(*) requests,
    SUM(status >= 400) http_errors, MAX(risk_score) maximum_risk,
    MIN(occurred_at) first_seen, MAX(occurred_at) last_seen
    FROM events WHERE ip = ? AND occurred_at >= ? GROUP BY ${column}
    ORDER BY requests DESC LIMIT ?`).all(...args, limit);
  const bucketMs = rangeDuration(range) >= 2592000e3 ? 86_400_000 : 3_600_000;
  const timeline = db.prepare(`SELECT CAST(occurred_at / ? AS INTEGER) * ? bucket, COUNT(*) requests,
    SUM(classification = 'scanner') suspicious, SUM(status >= 400) http_errors
    FROM events WHERE ip = ? AND occurred_at >= ? GROUP BY bucket ORDER BY bucket`)
    .all(bucketMs, bucketMs, ...args);
  const recent = db.prepare(`SELECT occurred_at, host, method, path, status, request_ms,
    classification, risk_score, user_agent FROM events WHERE ip = ? AND occurred_at >= ?
    ORDER BY occurred_at DESC LIMIT 100`).all(...args);
  const times = db.prepare(`SELECT occurred_at FROM events WHERE ip = ? AND occurred_at >= ?
    ORDER BY occurred_at ASC LIMIT 2000`).all(...args).map((row) => Number(row.occurred_at));
  const tag = db.prepare('SELECT label FROM ip_tags WHERE ip = ?').get(ip)?.label || '';
  return {
    kind: 'ip_period', purpose: 'Analyser le comportement global de cette adresse IP sur toute la periode selectionnee.',
    ip, label: tag, range, generated_at: now, period_start: start, period_end: now,
    snapshot, summary,
    distributions: {
      classifications: grouped('classification', 10), methods: grouped('method', 10),
      statuses: grouped('status', 20), hosts: grouped('host', 20), paths: grouped('path', 50),
      user_agents: grouped('user_agent', 20), signals: grouped('signals', 20)
    },
    timeline, overall_cadence_sample: cadence(times), recent_activity: recent,
    coverage: { all_events_contribute_to_aggregates: true, recent_activity_limit: 100, cadence_sample_limit: 2000 }
  };
}

function cadence(timestamps) {
  if (timestamps.length < 2) return { samples: 0, median_seconds: null, average_seconds: null, minimum_seconds: null, maximum_seconds: null, regularity: 'insufficient' };
  const intervals = [];
  for (let index = 1; index < timestamps.length; index += 1) intervals.push((timestamps[index] - timestamps[index - 1]) / 1000);
  const sorted = [...intervals].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  const average = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
  const variance = intervals.reduce((sum, value) => sum + (value - average) ** 2, 0) / intervals.length;
  const variation = average > 0 ? Math.sqrt(variance) / average : 0;
  const regularity = intervals.length < 3 ? 'insufficient' : variation <= 0.15 ? 'high' : variation <= 0.35 ? 'medium' : 'low';
  return {
    samples: intervals.length,
    median_seconds: Math.round(median),
    average_seconds: Math.round(average),
    minimum_seconds: Math.round(sorted[0]),
    maximum_seconds: Math.round(sorted.at(-1)),
    regularity
  };
}

export function queryEventInvestigation(db, eventId, now = Date.now()) {
  if (!Number.isSafeInteger(eventId) || eventId <= 0) return null;
  const event = db.prepare(`SELECT id, occurred_at, host, ip, country, method, path, status, bytes,
    request_ms, user_agent, classification, bot_name, bot_category, risk_score, signals
    FROM events WHERE id = ?`).get(eventId);
  if (!event) return null;

  const durations = { '1h': 3600e3, '24h': 86400e3, '7d': 604800e3, '30d': 2592000e3, '90d': 7776000e3 };
  const statement = db.prepare(`SELECT COUNT(*) requests,
    SUM(path = ?) same_path, COUNT(DISTINCT path) distinct_paths, COUNT(DISTINCT host) distinct_hosts,
    SUM(status >= 400) http_errors, SUM(classification = 'scanner') suspicious,
    SUM(classification = 'automation') automations, SUM(classification = 'robot') robots,
    MIN(occurred_at) first_seen, MAX(occurred_at) last_seen
    FROM events WHERE ip = ? AND occurred_at >= ?`);
  const windows = Object.fromEntries(Object.entries(durations).map(([name, duration]) => [
    name, statement.get(event.path, event.ip, now - duration)
  ]));

  const samePathTimes = db.prepare(`SELECT occurred_at FROM events
    WHERE ip = ? AND host = ? AND path = ? AND occurred_at >= ?
    ORDER BY occurred_at ASC LIMIT 2000`).all(event.ip, event.host, event.path, now - durations['90d'])
    .map((row) => Number(row.occurred_at));
  const recent = db.prepare(`SELECT occurred_at, host, method, path, status, classification, risk_score,
    user_agent FROM events WHERE ip = ? AND occurred_at >= ? ORDER BY occurred_at DESC LIMIT 30`)
    .all(event.ip, now - durations['90d']);
  const baseline = db.prepare(`SELECT COUNT(*) requests, COUNT(DISTINCT ip) distinct_ips,
    SUM(status >= 400) http_errors FROM events
    WHERE host = ? AND path = ? AND occurred_at >= ?`).get(event.host, event.path, now - durations['30d']);
  const tag = db.prepare('SELECT label FROM ip_tags WHERE ip = ?').get(event.ip)?.label || '';

  return {
    generated_at: now,
    retention_days: 90,
    event: { ...event, label: tag },
    recurrence: { windows, same_host_path_cadence: cadence(samePathTimes) },
    baseline_30d: baseline,
    recent_activity: recent
  };
}
