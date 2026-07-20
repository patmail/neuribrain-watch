import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase, queryDashboard } from '../src/database.mjs';
import { annualTrafficProfile, seedDemoData } from '../scripts/seed-demo-lib.mjs';

test('le profil annuel comporte des vagues et des incidents historiques distincts', () => {
  const quiet = annualTrafficProfile(181);
  const humanWave = annualTrafficProfile(42);
  const outage = annualTrafficProfile(142);
  const automation = annualTrafficProfile(214);
  const robot = annualTrafficProfile(278);
  const scanner = annualTrafficProfile(330);

  assert.ok(humanWave.weight > quiet.weight * 2);
  assert.ok(outage.errorRate > 0.25);
  assert.ok(automation.automationRate > 0.4);
  assert.ok(robot.robotRate > 0.55);
  assert.ok(scanner.scannerRate > 0.3);
  assert.ok(outage.latencyFactor > quiet.latencyFactor * 2);
  assert.ok(scanner.latencyFactor > quiet.latencyFactor * 1.5);
});

test('le jeu de demonstration contient six scénarios et leurs analyses IA', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-demo-'));
  const database = openDatabase(path.join(directory, 'demo.sqlite'));
  try {
    const now = Date.now();
    const total = seedDemoData(database, 500, now, { scenarioScale: 0.002 });
    const scenarios = JSON.parse(database.getMeta('demo_scenarios'));
    assert.equal(scenarios.length, 6);
    assert.equal(Number(database.getMeta('demo_event_count')), total);
    assert.equal(scenarios.every((scenario) => scenario.analysisAvailable && scenario.eventCount > 0), true);
    for (const scenario of scenarios) {
      const cached = database.getIpAnalysis(scenario.leadIp, scenario.range);
      assert.ok(cached, `analyse manquante pour ${scenario.id}`);
      assert.equal(typeof cached.analysis.summary, 'string');
    }
    const dashboard = queryDashboard(database.raw, { range: '24h', host: '', classifications: [] });
    assert.ok(Number(dashboard.summary.total) > 0);
    const archive = queryDashboard(database.raw, { range: '30d', host: '', classifications: [] });
    for (const key of ['errors', 'scanners', 'automations']) {
      const active = archive.timeline.map((row) => Number(row[key] || 0)).filter(Boolean);
      assert.ok(active.length >= 4, `${key} doit comporter plusieurs épisodes sur 30 jours`);
      assert.ok(new Set(active).size >= 3, `${key} doit varier sur 30 jours`);
    }
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
