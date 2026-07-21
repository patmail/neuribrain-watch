import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPath, classifyEvent, normalizeEvent } from '../src/classify.mjs';

test('cleanPath retire query string et fragment', () => {
  assert.equal(cleanPath('/login?token=secret#part'), '/login');
  assert.equal(cleanPath('api/health?full=1'), '/api/health');
});

test('les chemins de secrets sont classes scanner', () => {
  const result = classifyEvent({ path: '/project/.env', userAgent: 'Mozilla/5.0', status: 503 });
  assert.equal(result.classification, 'scanner');
  assert.equal(result.riskScore, 85);
});

test('un robot connu est identifie', () => {
  const result = classifyEvent({ path: '/', userAgent: 'Googlebot/2.1', status: 200 });
  assert.equal(result.classification, 'robot');
  assert.equal(result.botName, 'Googlebot');
});

test('un navigateur reste indetermine car son user-agent peut etre usurpe', () => {
  const result = classifyEvent({ path: '/', userAgent: 'Mozilla/5.0 Chrome/150.0.0.0', status: 200 });
  assert.equal(result.classification, 'unknown');
  assert.deepEqual(result.signals, ['browser-like-user-agent']);
});

test('curl et PowerShell sont classes comme automatisation', () => {
  assert.equal(classifyEvent({ path: '/', userAgent: 'curl/8.19.0', status: 200 }).classification, 'automation');
  assert.equal(classifyEvent({ path: '/', userAgent: 'Mozilla/5.0 WindowsPowerShell/5.1', status: 200 }).classification, 'automation');
});

test('normalizeEvent borne les champs et ne conserve pas la query string', () => {
  const result = normalizeEvent({ path: '/loto/?session=abc', method: 'get', country: 'fr', status: 200, requestTime: 0.125 });
  assert.equal(result.path, '/loto/');
  assert.equal(result.method, 'GET');
  assert.equal(result.country, 'FR');
  assert.equal(result.requestMs, 125);
});

test('normalizeEvent accepte les durees Apache en microsecondes', () => {
  const result = normalizeEvent({ path: '/', status: 200, requestUs: 125000 });
  assert.equal(result.requestMs, 125);
});
