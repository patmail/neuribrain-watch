import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { openDatabase } from '../src/database.mjs';
import { createLocalAuth } from '../src/local-auth.mjs';

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test('le serveur local refuse les donnees avant appairage et accepte ensuite la session', { timeout: 20_000 }, async (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-server-auth-'));
  const databasePath = path.join(directory, 'watch.sqlite');
  const logPath = path.join(directory, 'access.json.log');
  fs.writeFileSync(logPath, '');
  const database = openDatabase(databasePath);
  const pairing = createLocalAuth(database).issuePairingCode(15);
  database.close();
  const port = await freePort();
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, NODE_ENV: 'production', OBSERVATORY_AUTH_MODE: 'local', OBSERVATORY_HOST: '127.0.0.1',
      OBSERVATORY_PORT: String(port), OBSERVATORY_DB_PATH: databasePath, OBSERVATORY_LOG_PATH: logPath,
      OBSERVATORY_DEMO_MODE: 'false', OBSERVATORY_WEB_SERVER: 'none' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  context.after(async () => {
    child.kill('SIGTERM');
    await new Promise((resolve) => child.once('exit', resolve));
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try { if ((await fetch(`${base}/health`)).ok) { ready = true; break; } } catch { /* DÃ©marrage en cours. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(ready, true, stderr);
  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/api/session`)).status, 401);
  const status = await (await fetch(`${base}/api/auth/status`)).json();
  assert.equal(status.pairing.available, true);

  const paired = await fetch(`${base}/api/auth/pair`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'user-agent': 'Integration test' },
    body: JSON.stringify({ code: pairing.code, remember_device: true })
  });
  assert.equal(paired.status, 201);
  const cookie = paired.headers.get('set-cookie').split(';')[0];
  const sessionResponse = await fetch(`${base}/api/session`, { headers: { cookie } });
  assert.equal(sessionResponse.status, 200);
  const session = await sessionResponse.json();
  assert.equal(session.identity.mode, 'local');
  assert.equal(typeof session.csrfToken, 'string');

  const reused = await fetch(`${base}/api/auth/pair`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ code: pairing.code, remember_device: false })
  });
  assert.equal(reused.status, 410);

  const logout = await fetch(`${base}/api/auth/logout`, {
    method: 'POST', headers: { cookie, 'x-csrf-token': session.csrfToken, 'sec-fetch-site': 'same-origin' }
  });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await fetch(`${base}/api/session`, { headers: { cookie } })).status, 401);
});
