import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createAuthenticator } from '../src/auth.mjs';

test('le mode local delegue la preuve de session au gestionnaire local', async () => {
  const authenticate = createAuthenticator({ authMode: 'local' }, {
    authenticate: () => ({ email: 'admin@watch.local', name: 'Administrateur', mode: 'local' })
  });
  const identity = await authenticate({ headers: { cookie: 'session=test' } });
  assert.equal(identity.mode, 'local');
  assert.equal(identity.email, 'admin@watch.local');
});

async function accessFixture(context) {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const publicJwk = await exportJWK(publicKey);
  Object.assign(publicJwk, { alg: 'RS256', kid: 'test-key', use: 'sig' });

  const server = http.createServer((request, response) => {
    if (request.url !== '/cdn-cgi/access/certs') {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ keys: [publicJwk] }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const teamDomain = `http://127.0.0.1:${server.address().port}`;
  const token = (issuer = teamDomain) => new SignJWT({ email: 'pat@example.test', name: 'Pat' })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setIssuer(issuer)
    .setAudience('watch-audience')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey);

  return { teamDomain, token };
}

test('accepte un JWT Access dont issuer est le domaine equipe sans slash final', async (context) => {
  const fixture = await accessFixture(context);
  const authenticate = createAuthenticator({
    authMode: 'access',
    accessTeamDomain: fixture.teamDomain,
    accessAudience: 'watch-audience',
    allowedEmails: ['pat@example.test']
  });

  const identity = await authenticate({
    headers: { 'cf-access-jwt-assertion': await fixture.token() }
  });
  assert.deepEqual(identity, { email: 'pat@example.test', name: 'Pat', mode: 'access' });
});

test('refuse un JWT Access avec un issuer different', async (context) => {
  const fixture = await accessFixture(context);
  const authenticate = createAuthenticator({
    authMode: 'access',
    accessTeamDomain: fixture.teamDomain,
    accessAudience: 'watch-audience',
    allowedEmails: ['pat@example.test']
  });

  const token = await fixture.token(`${fixture.teamDomain}/`);
  await assert.rejects(() => authenticate({
    headers: { 'cf-access-jwt-assertion': token }
  }), { code: 'ERR_JWT_CLAIM_VALIDATION_FAILED' });
});
