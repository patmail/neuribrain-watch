import { createRemoteJWKSet, jwtVerify } from 'jose';

export function createAuthenticator(config, localAuth = null) {
  if (config.authMode === 'demo') {
    return async () => ({ email: 'demo@neuribrain.invalid', name: 'Visiteur', mode: 'demo' });
  }
  if (config.authMode === 'disabled') {
    return async () => ({ email: 'local@neuribrain', name: 'Pat', mode: 'local' });
  }
  if (config.authMode === 'local') {
    if (!localAuth) throw new Error('Authentification locale non initialisee');
    return async (request) => localAuth.authenticate(request);
  }
  const issuer = config.accessTeamDomain.replace(/\/$/, '');
  const jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
  return async (request) => {
    const token = request.headers['cf-access-jwt-assertion'];
    if (typeof token !== 'string' || token.length > 10000) throw new Error('missing-token');
    const { payload } = await jwtVerify(token, jwks, { issuer, audience: config.accessAudience });
    const email = String(payload.email || '').toLowerCase();
    if (!config.allowedEmails.includes(email)) throw new Error('forbidden-identity');
    return { email, name: String(payload.name || email.split('@')[0]), mode: 'access' };
  };
}
