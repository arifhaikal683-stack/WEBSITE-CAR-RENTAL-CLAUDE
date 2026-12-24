import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { MIN_PASSWORD, setPassword } from '../auth.js';
import { getSettings, logActivity, saveSettings } from '../db.js';
import { toLocal } from '../../public/js/quote.js';
import { UserError, list, multiline, text } from '../validate.js';

export function developerRoutes(db, dataDir) {
  const router = Router();

  router.get('/overview', (req, res) => {
    const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
    const s = getSettings(db);
    res.json({
      settings: {
        site_name: s.site_name,
        announcement: s.announcement,
        maintenance_on: s.maintenance_on,
        maintenance_message: s.maintenance_message,
        feature_status_check: s.feature_status_check,
        feature_whatsapp: s.feature_whatsapp,
        feature_weekly_discount: s.feature_weekly_discount,
      },
      weekly_discount_percent: s.weekly_discount_percent,
      has_contact_phone: Boolean(s.contact_phone),
      fields: db.prepare('SELECT * FROM fields ORDER BY id').all().map((f) => ({
        ...f, required: Boolean(f.required), active: Boolean(f.active), options: JSON.parse(f.options),
      })),
      activity: db.prepare('SELECT at, actor, action FROM activity ORDER BY id DESC LIMIT 100').all(),
      system: {
        database: db.prepare('PRAGMA quick_check').get().quick_check === 'ok',
        database_kb: Math.ceil((db.prepare('PRAGMA page_count').get().page_count * db.prepare('PRAGMA page_size').get().page_size) / 1024),
        uptime_minutes: Math.floor(process.uptime() / 60),
        memory_mb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        node: process.version,
        cars: count('cars'),
        bookings: count('bookings'),
      },
    });
  });

  // Hantar hanya tetapan yang berubah.
  router.patch('/settings', (req, res) => {
    const changes = {};
    for (const key of ['maintenance_on', 'feature_status_check', 'feature_whatsapp', 'feature_weekly_discount']) {
      if (typeof req.body[key] === 'boolean') changes[key] = req.body[key];
    }
    if ('announcement' in req.body) changes.announcement = text(req.body.announcement, 200);
    for (const [key, clean, message] of [
      ['site_name', (v) => text(v, 40), 'Isi nama laman.'],
      ['maintenance_message', (v) => multiline(v, 300), 'Isi mesej untuk pelawat.'],
    ]) {
      if (!(key in req.body)) continue;
      changes[key] = clean(req.body[key]);
      if (!changes[key]) throw new UserError('Ada maklumat yang perlu dibetulkan.', { fields: { [key]: message } });
    }
    saveSettings(db, changes);
    for (const [key, value] of Object.entries(changes)) {
      logActivity(db, req.role, `Tetapan ${key}: ${typeof value === 'boolean' ? (value ? 'hidup' : 'tutup') : 'dikemas kini'}`);
    }
    res.json({ ok: true });
  });

  router.post('/fields', (req, res) => {
    const fields = {};
    const label = text(req.body.label, 80);
    const { type } = req.body;
    const options = type === 'select' ? list(req.body.options) : [];
    if (!label) fields.label = 'Isi soalan.';
    if (!['text', 'select'].includes(type)) fields.type = 'Pilih jenis jawapan.';
    if (type === 'select' && options.length < 2) fields.options = 'Isi sekurang-kurangnya dua pilihan, satu setiap baris.';
    if (Object.keys(fields).length) throw new UserError('Ada maklumat yang perlu dibetulkan.', { fields });
    db.prepare('INSERT INTO fields (label, type, options, required) VALUES (?, ?, ?, ?)')
      .run(label, type, JSON.stringify(options), Number(req.body.required === true));
    logActivity(db, req.role, `Soalan ditambah: ${label}`);
    res.status(201).json({ ok: true });
  });

  router.patch('/fields/:id', (req, res) => {
    const done = db.prepare('UPDATE fields SET active = ? WHERE id = ?')
      .run(Number(req.body.active === true), Number(req.params.id) || 0);
    if (!done.changes) throw new UserError('Soalan tidak dijumpai.', { status: 404 });
    logActivity(db, req.role, `Soalan #${req.params.id}: ${req.body.active ? 'hidup' : 'tutup'}`);
    res.json({ ok: true });
  });

  // Jawapan lama kekal kerana ia disimpan bersama tempahan.
  router.delete('/fields/:id', (req, res) => {
    db.prepare('DELETE FROM fields WHERE id = ?').run(Number(req.params.id) || 0);
    logActivity(db, req.role, `Soalan #${req.params.id} dipadam`);
    res.json({ ok: true });
  });

  router.post('/owner-password', (req, res) => {
    const password = String(req.body.password ?? '');
    if (password.length < MIN_PASSWORD) {
      throw new UserError('Ada maklumat yang perlu dibetulkan.', {
        fields: { password: `Guna sekurang-kurangnya ${MIN_PASSWORD} aksara.` },
      });
    }
    setPassword(db, 'owner', password);
    logActivity(db, req.role, 'Kata laluan owner ditetapkan semula');
    res.json({ ok: true });
  });

  router.get('/backup', (req, res, next) => {
    const file = path.resolve(dataDir, `backup-${randomBytes(6).toString('hex')}.db`);
    db.prepare('VACUUM INTO ?').run(file);
    logActivity(db, req.role, 'Salinan data dimuat turun');
    res.download(file, `backup-${toLocal(Date.now()).slice(0, 10)}.db`, (err) => {
      rmSync(file, { force: true });
      if (err && !res.headersSent) next(err);
    });
  });

  return router;
}
