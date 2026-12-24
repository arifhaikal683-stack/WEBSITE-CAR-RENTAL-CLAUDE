import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { quote } from '../../public/js/quote.js';
import { rateLimit } from '../auth.js';
import { getSettings, logActivity } from '../db.js';
import { UserError, checkBooking, checkPeriod, phone, text } from '../validate.js';

const REF_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // tanpa I, L, O, 0, 1
const newRef = () =>
  `SW-${Array.from({ length: 6 }, () => REF_LETTERS[randomInt(REF_LETTERS.length)]).join('')}`;

export function activeFields(db) {
  return db.prepare('SELECT * FROM fields WHERE active = 1 ORDER BY id').all()
    .map((f) => ({ ...f, required: Boolean(f.required), options: JSON.parse(f.options) }));
}

export function publicRoutes(db) {
  const router = Router();

  // Dua sewaan bertindih jika satu bermula sebelum yang lain tamat.
  const clash = db.prepare(
    `SELECT 1 FROM bookings
     WHERE car_id = ? AND status IN ('pending', 'confirmed', 'active')
       AND pickup_at < ? AND return_at > ? LIMIT 1`,
  );
  const isBooked = (carId, pickupAt, returnAt) => Boolean(clash.get(carId, returnAt, pickupAt));

  router.get('/site', (req, res) => {
    const s = getSettings(db);
    res.json({
      name: s.site_name,
      announcement: s.announcement,
      maintenance: s.maintenance_on,
      maintenance_message: s.maintenance_on ? s.maintenance_message : '',
      locations: s.locations,
      payment_info: s.payment_info,
      whatsapp: s.feature_whatsapp ? s.contact_phone : '',
      status_check: s.feature_status_check,
      weekly_discount_percent: s.feature_weekly_discount ? s.weekly_discount_percent : 0,
      fields: activeFields(db).map(({ id, label, type, options, required }) => ({ id, label, type, options, required })),
    });
  });

  // Selain /site, API awam ditutup semasa penyelenggaraan (kecuali untuk owner/developer).
  router.use((req, res, next) => {
    const s = getSettings(db);
    if (s.maintenance_on && !req.role) throw new UserError(s.maintenance_message, { status: 503 });
    next();
  });

  router.get('/cars', (req, res) => {
    const { pickup_at, return_at } = req.query;
    const { fields } = checkPeriod(pickup_at, return_at);
    const datesOk = Object.keys(fields).length === 0;
    const cars = db.prepare("SELECT * FROM cars WHERE status != 'hidden' ORDER BY price_per_day, name").all();
    res.json({
      fields,
      cars: cars.map(({ status, ...car }) => ({
        ...car,
        unavailable:
          status === 'service' ? 'service'
            : datesOk && isBooked(car.id, pickup_at, return_at) ? 'booked'
              : null,
      })),
    });
  });

  router.post('/bookings', rateLimit({ max: 20, minutes: 15 }), (req, res) => {
    const s = getSettings(db);
    const car = db.prepare("SELECT * FROM cars WHERE id = ? AND status = 'available'").get(Number(req.body.car_id) || 0);
    const booking = checkBooking(req.body, { car, locations: s.locations, customFields: activeFields(db) });
    if (isBooked(car.id, booking.pickup_at, booking.return_at)) {
      throw new UserError('Kereta ini baru sahaja ditempah pada tarikh tersebut. Pilih kereta atau tarikh lain.', {
        status: 409, fields: { car_id: 'Tidak tersedia pada tarikh ini.' },
      });
    }

    const price = quote({
      pricePerDay: car.price_per_day,
      deposit: car.deposit,
      days: booking.days,
      weeklyDiscountPercent: s.feature_weekly_discount ? s.weekly_discount_percent : 0,
    });
    const row = {
      ...booking,
      ref: newRef(),
      car_id: car.id,
      extra: JSON.stringify(booking.extra),
      price_per_day: car.price_per_day,
      discount: price.discount,
      deposit: price.deposit,
      total: price.total,
      created_at: new Date().toISOString(),
    };
    const columns = Object.keys(row);
    db.prepare(
      `INSERT INTO bookings (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    ).run(...Object.values(row));
    logActivity(db, 'penyewa', `Tempahan baharu ${row.ref}`);
    res.status(201).json(summary(row, car));
  });

  router.post('/bookings/check', rateLimit({ max: 15, minutes: 15 }), (req, res) => {
    if (!getSettings(db).feature_status_check) throw new UserError('Semakan tempahan ditutup buat masa ini.', { status: 404 });
    const ref = text(req.body.ref, 20).toUpperCase();
    const row = db.prepare('SELECT * FROM bookings WHERE ref = ? AND phone = ?').get(ref, phone(req.body.phone) || '');
    if (!row) {
      throw new UserError('Tiada tempahan dengan nombor rujukan dan telefon ini. Semak semula kedua-duanya.', { status: 404 });
    }
    res.json(summary(row, db.prepare('SELECT * FROM cars WHERE id = ?').get(row.car_id)));
  });

  return router;
}

/** Hanya maklumat yang perlu dilihat oleh penyewa; nombor lesen tidak dihantar semula. */
function summary(b, car) {
  return {
    ref: b.ref, status: b.status || 'pending', paid: Boolean(b.paid), deposit_returned: Boolean(b.deposit_returned),
    name: b.name, car: car.name, plate: car.plate,
    pickup_at: b.pickup_at, return_at: b.return_at, days: b.days,
    destination: b.destination, pickup_location: b.pickup_location, dropoff_location: b.dropoff_location,
    rental: b.price_per_day * b.days, discount: b.discount, deposit: b.deposit, total: b.total,
  };
}
