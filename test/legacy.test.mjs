import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCombinedLine } from '../scripts/import-legacy.mjs';

test('import legacy nettoie les query strings', () => {
  const line = '192.0.2.1 - - [15/Jul/2026:01:15:42 +0200] "GET /login?token=secret HTTP/1.1" 404 123 "-" "curl/8.0"';
  const event = parseCombinedLine(line);
  assert.equal(event.path, '/login');
  assert.equal(event.status, 404);
  assert.equal(event.host, 'legacy');
  assert.equal(event.occurredAt, Date.UTC(2026, 6, 14, 23, 15, 42));
});

test('import legacy ignore les protocoles malformes', () => {
  assert.equal(parseCombinedLine('binary scanner payload'), null);
});
