import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase, queryDashboard, queryEventInvestigation, queryEvents, queryIp,
  normalizeRange, queryIpInvestigation, queryIpSnapshot, queryMapPoints, rangeDuration } from '../src/database.mjs';
import { normalizeEvent } from '../src/classify.mjs';

test('stockage et requetes du dashboard', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-test-'));
  const database = openDatabase(path.join(directory, 'test.sqlite'));
  context.after(() => { database.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  database.insertMany([
    normalizeEvent({ time: new Date().toISOString(), host: 'neuribrain.com', ip: '192.0.2.1', country: 'FR', path: '/', status: 200, userAgent: 'Mozilla/5.0' }),
    normalizeEvent({ time: new Date().toISOString(), host: 'neuribrain.com', ip: '198.51.100.2', country: 'US', path: '/.env?x=secret', status: 503, userAgent: 'curl/8' })
  ]);
  const dashboard = queryDashboard(database.raw, { range: '24h', host: '', classification: '' });
  assert.equal(Number(dashboard.summary.total), 2);
  assert.equal(Number(dashboard.summary.scanners), 1);
  assert.equal(Number(dashboard.summary.threat_ips), 1);
  assert.equal(Number(dashboard.summary.new_origins), 2);
  assert.equal(Number(dashboard.summary.p95_ms) >= Number(dashboard.summary.avg_ms), true);
  assert.equal(Number(dashboard.summary.previous_total), 0);
  assert.equal(dashboard.bucketMs, 900_000);
  assert.equal(dashboard.timeline.reduce((sum, row) => sum + Number(row.humans), 0), 1);
  assert.equal(dashboard.timeline.reduce((sum, row) => sum + Number(row.scanners), 0), 1);
  assert.equal(queryEvents(database.raw, { range: '24h', host: '', classification: 'scanner' }).length, 1);
  assert.equal(queryEvents(database.raw, { range: '24h', host: '', classifications: ['unknown', 'scanner'] }).length, 2);
  assert.equal(Number(queryDashboard(database.raw, { range: '24h', host: '', classifications: ['unknown', 'scanner'] }).summary.total), 2);
  const ip = queryIp(database.raw, '198.51.100.2');
  assert.equal(ip.paths[0].path, '/.env');
  assert.equal(ip.activity[0].path, '/.env');
  assert.equal(dashboard.topIps[0].user_agent, 'curl/8');
  assert.equal(queryMapPoints(database.raw, { range: '24h', host: '', classification: '' }).length, 2);
  assert.equal(queryMapPoints(database.raw, { range: '24h', host: '', classification: 'scanner' })[0].ip, '198.51.100.2');
});

test('les localisations enrichies sont des donnees stockees et non inventees par le serveur', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-location-test-'));
  const database = openDatabase(path.join(directory, 'test.sqlite'));
  context.after(() => { database.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  database.setIpLocation('192.0.2.42', {
    city: 'Zurich', region: 'Zurich', countryName: 'Suisse', countryCode: 'CH',
    latitude: 47.3769, longitude: 8.5417
  }, 'test-fixture');
  const stored = { ...database.getIpLocation('192.0.2.42') };
  assert.deepEqual(stored, {
    city: 'Zurich', region: 'Zurich', countryName: 'Suisse', countryCode: 'CH',
    latitude: 47.3769, longitude: 8.5417, source: 'test-fixture',
    updatedAt: stored.updatedAt
  });
});

test('la granularite des graphiques reste bornee selon la periode', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-timeline-test-'));
  const database = openDatabase(path.join(directory, 'test.sqlite'));
  context.after(() => { database.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  database.insertEvent(normalizeEvent({ time: new Date().toISOString(), host: 'neuribrain.com', ip: '192.0.2.9', path: '/', status: 200, userAgent: 'Mozilla/5.0' }));
  const base = { host: '', classifications: [] };
  assert.equal(queryDashboard(database.raw, { ...base, range: '1h' }).bucketMs, 60_000);
  assert.equal(queryDashboard(database.raw, { ...base, range: '12h' }).bucketMs, 900_000);
  assert.equal(queryDashboard(database.raw, { ...base, range: '7d' }).bucketMs, 3_600_000);
  assert.equal(queryDashboard(database.raw, { ...base, range: '14d' }).bucketMs, 86_400_000);
  assert.equal(queryDashboard(database.raw, { ...base, range: '365d' }).bucketMs, 604_800_000);
});

test('les periodes personnalisees sont normalisees et bornees', () => {
  assert.equal(normalizeRange('5m'), '5m');
  assert.equal(rangeDuration('5m'), 300_000);
  assert.equal(normalizeRange('18h'), '18h');
  assert.equal(normalizeRange('45d'), '45d');
  assert.equal(normalizeRange('6mo'), '6mo');
  assert.equal(rangeDuration('3mo'), 7_776_000_000);
  assert.equal(normalizeRange('0d'), null);
  assert.equal(normalizeRange('366d'), null);
  assert.equal(normalizeRange('13mo'), null);
  assert.equal(normalizeRange('8761h'), null);
  assert.equal(normalizeRange('4m'), null);
});

test('les entrees externes restent des donnees et ne deviennent jamais du SQL', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-injection-test-'));
  const database = openDatabase(path.join(directory, 'test.sqlite'));
  context.after(() => { database.close(); fs.rmSync(directory, { recursive: true, force: true }); });

  const payload = "' OR 1=1; DROP TABLE events; --";
  database.insertEvent(normalizeEvent({
    time: new Date().toISOString(),
    host: 'neuribrain.com',
    ip: '192.0.2.10',
    country: 'FR',
    path: `/probe/${payload}`,
    status: 404,
    userAgent: payload
  }));

  assert.equal(Number(queryDashboard(database.raw, {
    range: '24h', host: payload, classification: ''
  }).summary.total), 0);
  assert.equal(queryEvents(database.raw, {
    range: '24h', host: '', classification: '', search: payload, limit: '200'
  }).length, 1);
  assert.equal(queryIp(database.raw, payload), null);

  database.setMeta(payload, payload);
  assert.equal(database.getMeta(payload), payload);
  assert.equal(Number(database.raw.prepare('SELECT COUNT(*) count FROM events').get().count), 1);
  assert.equal(database.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get('events').name, 'events');
});

test('les evenements utilisent un tri borne et une date decroissante par defaut', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-sort-test-'));
  const database = openDatabase(path.join(directory, 'test.sqlite'));
  context.after(() => { database.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  const now = Date.now();
  database.insertMany([
    normalizeEvent({ time: new Date(now - 3000).toISOString(), host: 'truemoment.fr', ip: '192.0.2.3', country: 'CH', path: '/z', status: 503, requestTime: 0.9 }),
    normalizeEvent({ time: new Date(now - 2000).toISOString(), host: 'neuribrain.com', ip: '192.0.2.2', country: 'FR', path: '/a', status: 200, requestTime: 0.1 }),
    normalizeEvent({ time: new Date(now - 1000).toISOString(), host: 'neuribrain.com', ip: '192.0.2.1', country: 'FR', path: '/m', status: 404, requestTime: 0.3 })
  ]);
  const base = { range: '24h', host: '', classifications: [] };
  assert.equal(queryEvents(database.raw, base)[0].ip, '192.0.2.1');
  assert.deepEqual(queryEvents(database.raw, { ...base, sort: 'path', order: 'asc' }).map((row) => row.path), ['/a', '/m', '/z']);
  assert.deepEqual(queryEvents(database.raw, { ...base, sort: 'status', order: 'desc' }).map((row) => row.status), [503, 404, 200]);
  assert.deepEqual(queryEvents(database.raw, { ...base, from: now - 2500, to: now - 500 }).map((row) => row.ip), ['192.0.2.1', '192.0.2.2']);
  assert.deepEqual(queryEvents(database.raw, { ...base, country: 'FR' }).map((row) => row.ip), ['192.0.2.1', '192.0.2.2']);
  assert.equal(queryEvents(database.raw, { ...base, sort: 'DROP TABLE events', order: 'asc' })[0].ip, '192.0.2.3');
  assert.equal(Number(database.raw.prepare('SELECT COUNT(*) count FROM events').get().count), 3);
});

test('un nom IP se propage aux evenements historiques et reste recherchable', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-tags-test-'));
  const database = openDatabase(path.join(directory, 'test.sqlite'));
  context.after(() => { database.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  const ip = '192.0.2.77';
  database.insertEvent(normalizeEvent({ time: new Date().toISOString(), host: 'neuribrain.com', ip, country: 'FR', path: '/loto/', status: 200, userAgent: 'Mozilla/5.0' }));

  assert.equal(database.hasIp(ip), true);
  assert.equal(database.setIpTag(ip, 'Pat telephone', 'pat@example.test').label, 'Pat telephone');
  assert.equal(queryEvents(database.raw, { range: '24h', host: '', classification: '', search: 'telephone', limit: '20' })[0].label, 'Pat telephone');
  assert.equal(queryDashboard(database.raw, { range: '24h', host: '', classification: '' }).topIps[0].label, 'Pat telephone');
  assert.equal(queryIp(database.raw, ip).tag.label, 'Pat telephone');
  assert.equal(database.deleteIpTag(ip), true);
  assert.equal(queryIp(database.raw, ip).tag, null);
});

test('la suppression d une IP efface ses evenements et son tag uniquement', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-delete-ip-test-'));
  const database = openDatabase(path.join(directory, 'test.sqlite'));
  context.after(() => { database.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  const target = '192.0.2.77';
  database.insertMany([
    normalizeEvent({ time: new Date().toISOString(), host: 'neuribrain.com', ip: target, path: '/', status: 200 }),
    normalizeEvent({ time: new Date().toISOString(), host: 'neuribrain.com', ip: target, path: '/loto/', status: 200 }),
    normalizeEvent({ time: new Date().toISOString(), host: 'neuribrain.com', ip: '192.0.2.78', path: '/', status: 200 })
  ]);
  database.setIpTag(target, 'A supprimer', 'pat@example.test');
  const snapshot = queryIpSnapshot(database.raw, target, '24h');
  database.setIpAnalysis(target, '24h', snapshot, 'test-model', { verdict: 'test' });

  assert.deepEqual(database.deleteIp(target), { events: 2, tag: 1, analyses: 1 });
  assert.equal(database.hasIp(target), false);
  assert.equal(database.getIpTag(target), null);
  assert.equal(database.getIpAnalysis(target, '24h'), null);
  assert.equal(Number(database.raw.prepare('SELECT COUNT(*) count FROM events').get().count), 1);
});

test('le dossier d enquete mesure recurrence et cadence sans exposer toute la base', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-investigation-test-'));
  const database = openDatabase(path.join(directory, 'test.sqlite'));
  context.after(() => { database.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  const now = Date.now();
  const target = '2001:db8::77';
  database.insertMany([0, 5, 10, 15].map((minutes) => normalizeEvent({
    time: new Date(now - minutes * 60_000).toISOString(), host: 'truemoment.fr', ip: target,
    path: '/service informatique.html', status: 404, userAgent: 'Mozilla/5.0'
  })));
  database.insertEvent(normalizeEvent({
    time: new Date(now - 2 * 60_000).toISOString(), host: 'truemoment.fr', ip: '2001:db8::78',
    path: '/service informatique.html', status: 404, userAgent: 'curl/8'
  }));

  const eventId = Number(database.raw.prepare('SELECT id FROM events WHERE ip = ? ORDER BY occurred_at DESC LIMIT 1').get(target).id);
  const investigation = queryEventInvestigation(database.raw, eventId, now);
  assert.equal(Number(investigation.recurrence.windows['24h'].requests), 4);
  assert.equal(Number(investigation.recurrence.windows['24h'].same_path), 4);
  assert.equal(investigation.recurrence.same_host_path_cadence.median_seconds, 300);
  assert.equal(investigation.recurrence.same_host_path_cadence.regularity, 'high');
  assert.equal(Number(investigation.baseline_30d.distinct_ips), 2);
  assert.equal(investigation.recent_activity.length, 4);

  database.setEventAnalysis(eventId, 'test-model', { verdict: 'Automatise probable' }, {
    input_tokens: 100, output_tokens: 20, total_tokens: 120
  });
  assert.equal(database.getEventAnalysis(eventId).analysis.verdict, 'Automatise probable');
  assert.equal(database.getEventAnalysis(eventId).total_tokens, 120);
  assert.equal(Number(queryIp(database.raw, target, '24h').activity.find((event) => event.id === eventId).analysis_cached), 1);
});

test('le dossier IP agrege toute la periode et borne seulement les details', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-ip-analysis-test-'));
  const database = openDatabase(path.join(directory, 'test.sqlite'));
  context.after(() => { database.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  const now = Date.now();
  const ip = '2001:db8::91';
  database.insertMany(Array.from({ length: 135 }, (_, index) => normalizeEvent({
    time: new Date(now - index * 10_000).toISOString(), host: index % 2 ? 'neuribrain.com' : 'truemoment.fr',
    ip, path: `/probe/${index % 7}`, status: index % 3 ? 404 : 200,
    userAgent: index % 2 ? 'Mozilla/5.0' : 'curl/8'
  })));
  const investigation = queryIpInvestigation(database.raw, ip, '24h', now);
  assert.equal(Number(investigation.summary.requests), 135);
  assert.equal(investigation.recent_activity.length, 100);
  assert.equal(investigation.coverage.all_events_contribute_to_aggregates, true);
  assert.equal(investigation.distributions.paths.length, 7);
  assert.equal(queryIpSnapshot(database.raw, ip, '24h', now).event_count, 135);

  database.setIpAnalysis(ip, '24h', investigation.snapshot, 'test-model', { verdict: 'Activite repetee' }, {
    input_tokens: 200, output_tokens: 30, total_tokens: 230
  });
  assert.equal(database.getIpAnalysis(ip, '24h').analysis.verdict, 'Activite repetee');
  assert.equal(queryIp(database.raw, ip, '24h').ipAnalysis.stale, false);
  database.insertEvent(normalizeEvent({
    time: new Date(now + 1000).toISOString(), host: 'neuribrain.com', ip,
    path: '/nouveau', status: 404, userAgent: 'curl/8'
  }));
  assert.equal(queryIp(database.raw, ip, '24h').ipAnalysis.stale, true);
});
