import test from 'node:test';
import assert from 'node:assert/strict';
import { parseClient } from '../src/client.mjs';

test('distingue mobile, ordinateur et client technique', () => {
  assert.equal(parseClient('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Safari/604.1').type, 'mobile');
  assert.equal(parseClient('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36').type, 'desktop');
  assert.equal(parseClient('curl/8.19.0').type, 'technical');
  assert.equal(parseClient('Mozilla/5.0 WindowsPowerShell/5.1').type, 'technical');
});
