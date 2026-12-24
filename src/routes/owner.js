import { Router } from 'express';
import { getSettings, logActivity, saveSettings } from '../db.js';
import { toLocal } from '../../public/js/quote.js';
import { UserError, checkCar, list, multiline, phone } from '../validate.js';

// Status seterusnya yang dibenarkan bagi setiap tempahan.
const NEXT_STATUS = {
  pending: ['confirmed', 'rejected'],
  confirmed: ['active', 'cancelled'],
  active: ['completed'],
  completed: [],
  rejected: [],
  cancelled: [],
};
const STATUS_LOG = {
  confirmed: 'disahkan', rejected: 'ditolak', cancelled: 'dibatalkan', active: 'kereta diambil', completed: 'kereta dipulangkan',
};
const CHECKBOXES = { licence_checked: 'lesen disemak', paid: 'sudah bayar', deposit_returned: 'deposit dipulangkan' };

export function ownerRoutes(db) {
  const router = Router();

  router.get('/bookings', (req, res) => {
    const rows = db.prepare(
      `SELECT b.*, c.name AS car, c.plate FROM bookings b JOIN cars c ON c.id = b.car_id ORDER BY b.pickup_at DESC`,
    ).all();
    const month = toLocal(Date.now()).slice(0, 7);
    const income = db.prepare(
      `SELECT COALESCE(SUM(total - deposit), 0) AS n FROM bookings
       WHERE paid = 1 AND status IN ('confirmed', 'active', 'completed') AND pickup_at LIKE ?`,
    ).get(`${month}%`).n;
    res.json({ income, bookings: rows.map((b) => ({ ...b, extra: JSON.parse(b.extra) })) });
  });

  router.patch('/bookings/:id', (req, res) => {
    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(req.params.id) || 0);
    if (!booking) throw new UserError('Tempahan tidak dijumpai.', { status: 404 });

    // Semak semuanya dahulu, kemudian baru simpan.
    const changes = {};
    for (const key of Object.keys(CHECKBOXES)) {
      if (typeof req.body[key] === 'boolean') changes[key] = Number(req.body[key]);
    }
    const { status } = req.body;
    if (status !== undefined) {
      if (!NEXT_STATUS[booking.status].includes(status)) {
        throw new UserError('Status tempahan sudah berubah. Muat semula halaman.', { status: 409 });
      }
      if (status === 'active' && !(changes.licence_checked ?? booking.licence_checked)) {
        throw new UserError('Semak lesen asal penyewa dan tandakan "Lesen disemak" sebelum menyerahkan kereta.');
      }
      changes.status = status;
    }

    for (const [key, value] of Object.entries(changes)) {
      db.prepare(`UPDATE bookings SET ${key} = ? WHERE id = ?`).run(value, booking.id);
      logActivity(db, req.role, key === 'status'
        ? `${booking.ref}: ${STATUS_LOG[value]}`
        : `${booking.ref}: ${CHECKBOXES[key]}, ${value ? 'ya' : 'tidak'}`);
    }
    res.json({ ok: true });
  });

  router.get('/cars', (req, res) => {
    res.json(db.prepare('SELECT * FROM cars ORDER BY name, plate').all());
  });

  const saveCar = (id, body) => {
    const car = checkCar(body);
    const same = db.prepare('SELECT id FROM cars WHERE plate = ?').get(car.plate);
    if (same && same.id !== id) {
      throw new UserError('Ada maklumat yang perlu dibetulkan.', { fields: { plate: 'Nombor plat ini sudah didaftarkan.' } });
    }
    const keys = Object.keys(car);
    if (id) {
      const done = db.prepare(`UPDATE cars SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
        .run(...Object.values(car), id);
      if (!done.changes) throw new UserError('Kereta tidak dijumpai.', { status: 404 });
    } else {
      db.prepare(`INSERT INTO cars (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`)
        .run(...Object.values(car));
    }
    return car;
  };

  router.post('/cars', (req, res) => {
    const car = saveCar(null, req.body);
    logActivity(db, req.role, `Kereta ditambah: ${car.name} ${car.plate}`);
    res.status(201).json({ ok: true });
  });

  router.put('/cars/:id', (req, res) => {
    const car = saveCar(Number(req.params.id) || -1, req.body);
    logActivity(db, req.role, `Kereta dikemas kini: ${car.name} ${car.plate}`);
    res.json({ ok: true });
  });

  router.get('/settings', (req, res) => {
    const { contact_phone, payment_info, locations, weekly_discount_percent } = getSettings(db);
    res.json({ contact_phone, payment_info, locations, weekly_discount_percent });
  });

  router.put('/settings', (req, res) => {
    const fields = {};
    const settings = {
      contact_phone: req.body.contact_phone ? phone(req.body.contact_phone) : '',
      payment_info: multiline(req.body.payment_info),
      locations: list(req.body.locations),
      weekly_discount_percent: Number(req.body.weekly_discount_percent),
    };
    if (settings.contact_phone === null) fields.contact_phone = 'Isi nombor telefon bimbit, contohnya 012-345 6789.';
    if (!settings.locations.length) fields.locations = 'Isi sekurang-kurangnya satu lokasi.';
    if (!(settings.weekly_discount_percent >= 0 && settings.weekly_discount_percent <= 90)) {
      fields.weekly_discount_percent = 'Isi antara 0 hingga 90.';
    }
    if (Object.keys(fields).length) throw new UserError('Ada maklumat yang perlu dibetulkan.', { fields });
    saveSettings(db, settings);
    logActivity(db, req.role, 'Tetapan sewaan dikemas kini');
    res.json({ ok: true });
  });

  return router;
}
