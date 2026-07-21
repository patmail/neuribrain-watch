import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const cli = path.resolve(import.meta.dirname, '../scripts/watch-access.mjs');

function execute(databasePath, command) {
  return spawnSync(process.execPath, [cli, command, '--json', '--db', databasePath], {
    encoding: 'utf8',
    env: {
      ...process.env,
      WATCH_SERVICE_STATE: 'active',
      WATCH_COLLECTOR_STATE: 'synced',
      WATCH_WEB_SERVER: 'nginx',
      WATCH_WEB_SERVER_STATE: 'active',
      WATCH_DASHBOARD_URL: 'https://192.0.2.10:8443/watch/'
    }
  });
}

test('la commande connect fournit statut, URL et code utilisable par le client', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-access-cli-'));
  const databasePath = path.join(directory, 'watch.sqlite');
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));

  const connected = execute(databasePath, 'connect');
  assert.equal(connected.status, 0, connected.stderr);
  const result = JSON.parse(connected.stdout);
  assert.equal(result.service, 'active');
  assert.equal(result.collector, 'synced');
  assert.equal(result.dashboardUrl, 'https://192.0.2.10:8443/watch/');
  assert.match(result.pairingCode.code, /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);

  const status = execute(databasePath, 'status');
  assert.equal(status.status, 0, status.stderr);
  const statusResult = JSON.parse(status.stdout);
  assert.equal(statusResult.pairing.available, true);
  assert.equal(statusResult.activeSessions, 0);
});
