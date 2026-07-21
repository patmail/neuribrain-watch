import crypto from 'node:crypto';

export const SESSION_COOKIE = '__Host-watch_session';
const DEVELOPMENT_SESSION_COOKIE = 'watch_session_dev';
const MAX_PAIRING_FAILURES = 5;
const DEFAULT_PAIRING_MINUTES = 15;
const SHORT_SESSION_MS = 12 * 60 * 60 * 1000;
const REMEMBERED_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function nowMs(now) { return typeof now === 'function' ? Number(now()) : Date.now(); }
function hashToken(value) { return crypto.createHash('sha256').update(String(value)).digest('hex'); }
function normalizeCode(value) { return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function sanitizeUserAgent(value) {
  return String(value || '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '?').slice(0, 300);
}
function hashPairingCode(value, salt) {
  return crypto.scryptSync(normalizeCode(value), Buffer.from(salt, 'base64url'), 32, { N: 16384, r: 8, p: 1 }).toString('base64url');
}
function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function randomCode() {
  const bytes = crypto.randomBytes(8);
  let raw = '';
  for (let index = 0; index < 8; index += 1) raw += CODE_ALPHABET[bytes[index] % CODE_ALPHABET.length];
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}
function parseCookies(header) {
  if (typeof header !== 'string' || header.length > 4096) return {};
  return Object.fromEntries(header.split(';').map((part) => {
    const index = part.indexOf('=');
    if (index < 1) return null;
    return [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }).filter(Boolean));
}
function sessionCookieName(secure) { return secure ? SESSION_COOKIE : DEVELOPMENT_SESSION_COOKIE; }
function cookie(token, maxAgeSeconds, secure = true) {
  return `${sessionCookieName(secure)}=${token}; Path=/; Max-Age=${maxAgeSeconds};${secure ? ' Secure;' : ''} HttpOnly; SameSite=Strict`;
}
export function clearSessionCookie(secure = true) {
  return `${sessionCookieName(secure)}=; Path=/; Max-Age=0;${secure ? ' Secure;' : ''} HttpOnly; SameSite=Strict`;
}

export function createLocalAuth(database, options = {}) {
  const db = database.raw || database;
  const now = options.now;
  const secureCookie = options.secureCookie !== false;
  const statements = {
    activePairing: db.prepare(`SELECT * FROM local_pairing_codes
      WHERE used_at IS NULL AND expires_at > ? AND failed_attempts < ? ORDER BY created_at DESC LIMIT 1`),
    pairingById: db.prepare('SELECT * FROM local_pairing_codes WHERE id = ?'),
    invalidatePairings: db.prepare('UPDATE local_pairing_codes SET used_at = ? WHERE used_at IS NULL'),
    insertPairing: db.prepare(`INSERT INTO local_pairing_codes
      (id, salt, secret_hash, created_at, expires_at, used_at, failed_attempts) VALUES (?, ?, ?, ?, ?, NULL, 0)`),
    failPairing: db.prepare('UPDATE local_pairing_codes SET failed_attempts = failed_attempts + 1 WHERE id = ?'),
    usePairing: db.prepare('UPDATE local_pairing_codes SET used_at = ? WHERE id = ? AND used_at IS NULL'),
    insertSession: db.prepare(`INSERT INTO local_sessions
      (id, token_hash, csrf_token, user_agent, remembered, created_at, last_seen_at, expires_at, revoked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`),
    sessionByToken: db.prepare(`SELECT * FROM local_sessions
      WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ? LIMIT 1`),
    touchSession: db.prepare('UPDATE local_sessions SET last_seen_at = ? WHERE id = ?'),
    revokeSession: db.prepare('UPDATE local_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL'),
    revokeAll: db.prepare('UPDATE local_sessions SET revoked_at = ? WHERE revoked_at IS NULL'),
    sessions: db.prepare(`SELECT id, user_agent, remembered, created_at, last_seen_at, expires_at, revoked_at
      FROM local_sessions ORDER BY created_at DESC LIMIT 100`)
  };

  function issuePairingCode(minutes = DEFAULT_PAIRING_MINUTES) {
    const duration = Math.min(60, Math.max(5, Number.parseInt(minutes, 10) || DEFAULT_PAIRING_MINUTES));
    const createdAt = nowMs(now), code = randomCode(), salt = crypto.randomBytes(16).toString('base64url');
    statements.invalidatePairings.run(createdAt);
    const id = crypto.randomUUID();
    statements.insertPairing.run(id, salt, hashPairingCode(code, salt), createdAt, createdAt + duration * 60_000);
    return { id, code, createdAt, expiresAt: createdAt + duration * 60_000 };
  }

  function pairingStatus() {
    const row = statements.activePairing.get(nowMs(now), MAX_PAIRING_FAILURES);
    return row ? { available: true, expiresAt: Number(row.expires_at), attemptsRemaining: MAX_PAIRING_FAILURES - Number(row.failed_attempts) }
      : { available: false, expiresAt: null, attemptsRemaining: 0 };
  }

  function authenticate(request) {
    const token = parseCookies(request.headers?.cookie || '')[sessionCookieName(secureCookie)];
    if (!token || token.length > 256) throw Object.assign(new Error('missing-session'), { code: 'AUTH_REQUIRED' });
    const row = statements.sessionByToken.get(hashToken(token), nowMs(now));
    if (!row) throw Object.assign(new Error('invalid-session'), { code: 'AUTH_REQUIRED' });
    const current = nowMs(now);
    if (current - Number(row.last_seen_at) > 5 * 60_000) statements.touchSession.run(current, row.id);
    return { email: 'admin@watch.local', name: 'Administrateur', mode: 'local', sessionId: row.id, csrfToken: row.csrf_token };
  }

  function pair(code, rememberDevice, userAgent = '') {
    const current = nowMs(now);
    const row = statements.activePairing.get(current, MAX_PAIRING_FAILURES);
    if (!row) throw Object.assign(new Error('pairing-unavailable'), { code: 'PAIRING_UNAVAILABLE' });
    const supplied = hashPairingCode(code, row.salt);
    if (!safeEqual(supplied, row.secret_hash)) {
      statements.failPairing.run(row.id);
      throw Object.assign(new Error('pairing-refused'), { code: 'PAIRING_REFUSED' });
    }
    const token = crypto.randomBytes(32).toString('base64url');
    const csrfToken = crypto.randomBytes(32).toString('base64url');
    const sessionId = crypto.randomUUID();
    const lifetime = rememberDevice ? REMEMBERED_SESSION_MS : SHORT_SESSION_MS;
    db.exec('BEGIN IMMEDIATE');
    try {
      const used = statements.usePairing.run(current, row.id);
      if (used.changes !== 1) throw Object.assign(new Error('pairing-used'), { code: 'PAIRING_UNAVAILABLE' });
      statements.insertSession.run(sessionId, hashToken(token), csrfToken, sanitizeUserAgent(userAgent),
        rememberDevice ? 1 : 0, current, current, current + lifetime);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return { sessionId, expiresAt: current + lifetime, setCookie: cookie(token, Math.floor(lifetime / 1000), secureCookie) };
  }

  function revokeRequestSession(request) {
    const identity = authenticate(request);
    statements.revokeSession.run(nowMs(now), identity.sessionId);
    return true;
  }

  function listSessions() { return statements.sessions.all().map((row) => ({ ...row, remembered: Boolean(row.remembered) })); }
  function revokeAll() { return Number(statements.revokeAll.run(nowMs(now)).changes); }
  function revokeById(id) {
    const value = String(id || '');
    const candidates = listSessions().filter((row) => row.id === value || row.id.startsWith(value));
    if (candidates.length !== 1) return 0;
    return Number(statements.revokeSession.run(nowMs(now), candidates[0].id).changes);
  }
  function purge() {
    const current = nowMs(now);
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM local_sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)').run(current, current - 7 * 86400_000);
      db.prepare('DELETE FROM local_pairing_codes WHERE expires_at < ? OR used_at IS NOT NULL').run(current - 86400_000);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  return { authenticate, pair, pairingStatus, issuePairingCode, listSessions, revokeAll, revokeById, revokeRequestSession, purge };
}
