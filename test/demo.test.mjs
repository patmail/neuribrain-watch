import test from 'node:test';
import assert from 'node:assert/strict';
import { demoLocation } from '../scripts/demo-locations.mjs';

test('la carte de demonstration disperse les IP sur de nombreuses localisations', () => {
  const locations = [];
  for (const prefix of ['192.0.2', '198.51.100', '203.0.113']) {
    for (let octet = 1; octet <= 117; octet += 1) locations.push(demoLocation(`${prefix}.${octet}`));
  }
  assert.ok(new Set(locations.map((location) => location.city)).size >= 40);
  assert.ok(new Set(locations.map((location) => `${location.latitude},${location.longitude}`)).size >= 300);
  assert.equal(locations.every((location) => Math.abs(location.latitude) <= 90 && Math.abs(location.longitude) <= 180), true);
});

test('le scenario suspect principal est localise a Zurich', () => {
  const location = demoLocation('203.0.113.251');
  assert.equal(location.city, 'Zurich');
  assert.equal(location.countryCode, 'CH');
});
