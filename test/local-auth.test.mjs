import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../src/database.mjs';
import { createLocalAuth, SESSION_COOKIE } from '../src/local-auth.mjs';

function fixture(context, start = 1_750_000_000_000) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-auth-test-'));
  const database = openDatabase(path.join(directory, 'watch.sqlite'));
  let current = start;
  const auth = createLocalAuth(database, { now: () => current });
  context.after(() => { database.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  return { database, auth, advance: (milliseconds) => { current += milliseconds; } };
}

function requestFromCookie(setCookie) {
  return { headers: { cookie: setCookie.split(';')[0] } };
}

test('un code temporaire cree une session puis devient inutilisable', (context) => {
  const { auth } = fixture(context);
  const pairing = auth.issuePairingCode(15);
  assert.match(pairing.code, /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  assert.equal(auth.pairingStatus().available, true);

  const session = auth.pair(pairing.code.toLowerCase(), true, 'Navigateur test');
  assert.match(session.setCookie, new RegExp(`^${SESSION_COOKIE}=`));
  assert.match(session.setCookie, /Secure; HttpOnly; SameSite=Strict/);
  assert.equal(auth.authenticate(requestFromCookie(session.setCookie)).name, 'Administrateur');
  assert.equal(auth.pairingStatus().available, false);
  assert.throws(() => auth.pair(pairing.code, false), { code: 'PAIRING_UNAVAILABLE' });
});

test('cinq erreurs invalident le code et les comparaisons ne debloquent aucune session', (context) => {
  const { auth } = fixture(context);
  const pairing = auth.issuePairingCode(15);
  for (let index = 0; index < 5; index += 1) assert.throws(() => auth.pair('AAAA-AAAA', false), { code: 'PAIRING_REFUSED' });
  assert.equal(auth.pairingStatus().available, false);
  assert.throws(() => auth.pair(pairing.code, false), { code: 'PAIRING_UNAVAILABLE' });
  assert.equal(auth.listSessions().length, 0);
});

test('les sessions expirent et restent revocables depuis la console', (context) => {
  const { auth, advance } = fixture(context);
  const first = auth.issuePairingCode(15);
  const shortSession = auth.pair(first.code, false, 'Session courte');
  const shortRequest = requestFromCookie(shortSession.setCookie);
  assert.equal(auth.authenticate(shortRequest).mode, 'local');
  advance(12 * 60 * 60 * 1000 + 1);
  assert.throws(() => auth.authenticate(shortRequest), { code: 'AUTH_REQUIRED' });

  const second = auth.issuePairingCode(15);
  const remembered = auth.pair(second.code, true, 'Appareil memorise');
  const rememberedRequest = requestFromCookie(remembered.setCookie);
  advance(20 * 24 * 60 * 60 * 1000);
  assert.equal(auth.authenticate(rememberedRequest).mode, 'local');
  const active = auth.listSessions().find((item) => !item.revoked_at && item.expires_at > 1_750_000_000_000);
  assert.equal(auth.revokeById(active.id.slice(0, 8)), 1);
  assert.throws(() => auth.authenticate(rememberedRequest), { code: 'AUTH_REQUIRED' });
});

test('generer un nouveau code invalide le precedent', (context) => {
  const { auth } = fixture(context);
  const oldCode = auth.issuePairingCode(15).code;
  const newCode = auth.issuePairingCode(15).code;
  assert.throws(() => auth.pair(oldCode, false), { code: 'PAIRING_REFUSED' });
  const session = auth.pair(newCode, false);
  assert.equal(auth.authenticate(requestFromCookie(session.setCookie)).mode, 'local');
});

test('les caracteres de controle du navigateur sont neutralises avant affichage console', (context) => {
  const { auth } = fixture(context);
  const pairing = auth.issuePairingCode(15);
  auth.pair(pairing.code, false, 'Navigateur\u001b[31m hostile\r\nligne');
  const [session] = auth.listSessions();
  assert.equal(session.user_agent, 'Navigateur?[31m hostile??ligne');
  assert.doesNotMatch(session.user_agent, /[\u0000-\u001f\u007f-\u009f]/);
});

test('un nouvel appairage conserve les appareils deja connectes', (context) => {
  const { auth } = fixture(context);
  const firstCode = auth.issuePairingCode(15);
  const firstSession = auth.pair(firstCode.code, true, 'Premier poste');
  const secondCode = auth.issuePairingCode(15);
  const secondSession = auth.pair(secondCode.code, false, 'Second poste');

  assert.equal(auth.authenticate(requestFromCookie(firstSession.setCookie)).mode, 'local');
  assert.equal(auth.authenticate(requestFromCookie(secondSession.setCookie)).mode, 'local');
  assert.equal(auth.listSessions().filter((item) => !item.revoked_at).length, 2);
});
