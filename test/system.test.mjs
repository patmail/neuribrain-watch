import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLinuxMemInfo } from '../src/system.mjs';

test('utilise MemAvailable et ne compte pas le cache Linux comme memoire occupee', () => {
  const memory = parseLinuxMemInfo(`MemTotal:        8000000 kB
MemFree:          150000 kB
MemAvailable:    7000000 kB
Cached:          6500000 kB
SReclaimable:     300000 kB
Shmem:              5000 kB
`);

  assert.equal(memory.total, 8000000 * 1024);
  assert.equal(memory.free, 150000 * 1024);
  assert.equal(memory.available, 7000000 * 1024);
  assert.equal(memory.cache, 6795000 * 1024);
  assert.equal(Math.round((memory.total - memory.available) / memory.total * 100), 13);
});

test('se replie sur MemFree si MemAvailable est absent', () => {
  const memory = parseLinuxMemInfo('MemTotal: 1000 kB\nMemFree: 250 kB\n');
  assert.equal(memory.available, 250 * 1024);
});
