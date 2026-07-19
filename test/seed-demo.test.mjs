import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase, queryDashboard } from '../src/database.mjs';
import { seedDemoData } from '../scripts/seed-demo-lib.mjs';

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
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
