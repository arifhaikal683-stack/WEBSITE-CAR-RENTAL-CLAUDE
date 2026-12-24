import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  MIN_PASSWORD, endSession, loadSession, rateLimit, requireRole, setPassword, startSession, verifyPassword,
} from './auth.js';
import { getSettings, logActivity } from './db.js';
import { developerRoutes } from './routes/developer.js';
import { ownerRoutes } from './routes/owner.js';
import { publicRoutes } from './routes/public.js';
import { UserError } from './validate.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

export function createApp(db, { dataDir, trustProxy = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    });
    next();
  });
  app.use(loadSession(db));

  // ---- API ----
  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Borang dari laman lain tidak boleh menghantar JSON, jadi ini menghalang CSRF.
    if (!['GET', 'HEAD'].includes(req.method) && !req.is('application/json')) {
      throw new UserError('Permintaan mesti dalam format JSON.', { status: 415 });
    }
    next();
  });
  api.use(express.json({ limit: '50kb' }));
  api.use((req, res, next) => { req.body ??= {}; next(); });

  api.get('/me', (req, res) => res.json({ role: req.role }));

  api.post('/login', rateLimit({ max: 10, minutes: 15 }), (req, res) => {
    const { role, password } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE role = ?').get(String(role));
    if (!user || !verifyPassword(String(password ?? ''), user.password_hash)) {
      throw new UserError('Kata laluan salah.', { status: 401 });
    }
    startSession(db, req, res, role);
    logActivity(db, role, 'Log masuk');
    res.json({ role });
  });

  api.post('/logout', (req, res) => {
    endSession(db, req, res);
    res.json({ ok: true });
  });

  api.post('/password', requireRole('owner', 'developer'), rateLimit({ max: 10, minutes: 15 }), (req, res) => {
    const { current, password } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE role = ?').get(req.role);
    const fields = {};
    if (!verifyPassword(String(current ?? ''), user.password_hash)) fields.current = 'Kata laluan semasa salah.';
    if (String(password ?? '').length < MIN_PASSWORD) fields.password = `Guna sekurang-kurangnya ${MIN_PASSWORD} aksara.`;
    if (Object.keys(fields).length) throw new UserError('Ada maklumat yang perlu dibetulkan.', { fields });
    setPassword(db, req.role, password);
    startSession(db, req, res, req.role);
    logActivity(db, req.role, 'Kata laluan ditukar');
    res.json({ ok: true });
  });

  api.use('/owner', requireRole('owner', 'developer'), ownerRoutes(db));
  api.use('/developer', requireRole('developer'), developerRoutes(db, dataDir));
  api.use(publicRoutes(db));
  api.use((req, res) => res.status(404).json({ error: 'Tidak dijumpai.' }));
  app.use('/api', api);

  // ---- Halaman ----
  const page = (file, status = 200) => (req, res) =>
    res.status(status).set('Cache-Control', 'no-cache').sendFile(path.join(PUBLIC_DIR, file));

  // Owner dan developer yang sudah log masuk masih boleh melihat laman semasa penyelenggaraan.
  const publicPage = (file) => (req, res) =>
    getSettings(db).maintenance_on && !req.role
      ? page('maintenance.html', 503)(req, res)
      : page(file)(req, res);

  app.get('/', publicPage('index.html'));
  app.get('/semak', publicPage('semak.html'));
  app.get('/owner', page('owner.html'));
  app.get('/developer', page('developer.html'));
  app.use(express.static(PUBLIC_DIR, { index: false }));
  app.use(page('404.html', 404));

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof UserError) {
      return res.status(err.status).json({ error: err.message, fields: err.fields });
    }
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Ralat server. Cuba lagi sebentar lagi.' : 'Permintaan tidak sah.' });
  });

  return app;
}
