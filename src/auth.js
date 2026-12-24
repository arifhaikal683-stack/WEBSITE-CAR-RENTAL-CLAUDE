import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SESSION_DAYS = 7;
const COOKIE = 'sesi';
export const MIN_PASSWORD = 10;

export function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(
    scryptSync(password, Buffer.from(salt, 'hex'), 64),
    Buffer.from(hash, 'hex'),
  );
}

export function setPassword(db, role, password) {
  db.prepare('UPDATE users SET password_hash = ? WHERE role = ?').run(hashPassword(password), role);
  db.prepare('DELETE FROM sessions WHERE role = ?').run(role); // log keluar semua peranti
}

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

export function startSession(db, req, res, role) {
  const token = randomBytes(32).toString('base64url');
  const maxAge = SESSION_DAYS * 24 * 60 * 60 * 1000;
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions (token_hash, role, expires_at) VALUES (?, ?, ?)').run(
    sha256(token), role, Date.now() + maxAge,
  );
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge });
}

function readToken(req) {
  const match = (req.headers.cookie || '').match(new RegExp(`(?:^|; )${COOKIE}=([\\w-]+)`));
  return match ? match[1] : null;
}

export function endSession(db, req, res) {
  const token = readToken(req);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  res.clearCookie(COOKIE);
}

/** Letak req.role = 'owner' | 'developer' | null pada setiap permintaan. */
export function loadSession(db) {
  const find = db.prepare('SELECT role FROM sessions WHERE token_hash = ? AND expires_at > ?');
  return (req, res, next) => {
    const token = readToken(req);
    req.role = (token && find.get(sha256(token), Date.now())?.role) || null;
    next();
  };
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (roles.includes(req.role)) return next();
    res.status(401).json({ error: 'Sila log masuk dahulu.' });
  };
}

/** Hadkan bilangan percubaan bagi setiap alamat IP. */
export function rateLimit({ max, minutes }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 5000) for (const [ip, h] of hits) if (h.until < now) hits.delete(ip);
    let hit = hits.get(req.ip);
    if (!hit || hit.until < now) hits.set(req.ip, (hit = { count: 0, until: now + minutes * 60000 }));
    if (++hit.count > max) {
      return res.status(429).json({ error: `Terlalu banyak percubaan. Cuba lagi dalam ${minutes} minit.` });
    }
    next();
  };
}
