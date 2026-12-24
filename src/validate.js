import { MAX_DAYS, duration, parseLocal, toLocal } from '../public/js/quote.js';

/** Ralat yang boleh ditunjukkan kepada pengguna. `fields` = mesej bagi setiap medan. */
export class UserError extends Error {
  constructor(message, { status = 400, fields = {} } = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export const LICENCE_CLASSES = ['D', 'DA', 'P-D', 'P-DA', 'IDP'];
const AUTO_ONLY = ['DA', 'P-DA'];

export const text = (value, max = 120) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

export const multiline = (value, max = 500) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/** "+60 12-345 6789" -> "0123456789"; null jika bukan nombor mudah alih Malaysia. */
export function phone(value) {
  const digits = String(value ?? '').replace(/[\s()-]/g, '').replace(/^\+?60/, '0');
  return /^01\d{8,9}$/.test(digits) ? digits : null;
}

export function checkPeriod(pickupAt, returnAt) {
  const fields = {};
  const start = parseLocal(pickupAt);
  if (Number.isNaN(start)) fields.pickup_at = 'Pilih tarikh dan masa ambil.';
  else if (start < Date.now()) fields.pickup_at = 'Masa ambil sudah berlalu. Pilih masa akan datang.';
  if (Number.isNaN(parseLocal(returnAt))) fields.return_at = 'Pilih tarikh dan masa pulang.';

  const period = duration(pickupAt, returnAt);
  if (!fields.pickup_at && !fields.return_at) {
    if (!period) fields.return_at = 'Masa pulang mesti selepas masa ambil.';
    else if (period.days > MAX_DAYS) fields.return_at = `Sewaan paling lama ialah ${MAX_DAYS} hari.`;
  }
  return { period, fields };
}

export function checkBooking(body, { car, locations, customFields }) {
  const { period, fields } = checkPeriod(body.pickup_at, body.return_at);
  const need = (key, message, min = 1) => {
    const value = text(body[key]);
    if (value.length < min) fields[key] = message;
    return value;
  };

  const booking = {
    pickup_at: body.pickup_at,
    return_at: body.return_at,
    days: period?.days,
    name: need('name', 'Isi nama penuh seperti dalam lesen.', 3),
    phone: phone(body.phone),
    destination: need('destination', 'Isi destinasi anda.', 2),
    licence_no: need('licence_no', 'Isi nombor lesen memandu.', 5).toUpperCase(),
    licence_class: body.licence_class,
    licence_expiry: body.licence_expiry,
    pickup_location: body.pickup_location,
    dropoff_location: body.dropoff_location,
  };

  if (!booking.phone) fields.phone = 'Isi nombor telefon bimbit, contohnya 012-345 6789.';
  if (!car) fields.car_id = 'Kereta belum dipilih.';

  if (!LICENCE_CLASSES.includes(booking.licence_class)) {
    fields.licence_class = 'Pilih jenis lesen.';
  } else if (car?.transmission === 'manual' && AUTO_ONLY.includes(booking.licence_class)) {
    fields.licence_class = 'Lesen kelas DA hanya untuk kereta auto. Pilih kereta auto.';
  }
  if (Number.isNaN(parseLocal(`${booking.licence_expiry}T00:00`))) {
    fields.licence_expiry = 'Isi tarikh tamat lesen.';
  } else {
    const lastDay = period ? body.return_at.slice(0, 10) : toLocal(Date.now()).slice(0, 10);
    if (booking.licence_expiry < lastDay) {
      fields.licence_expiry = 'Lesen mesti sah sehingga hari kereta dipulangkan.';
    }
  }
  for (const key of ['pickup_location', 'dropoff_location']) {
    if (!locations.includes(booking[key])) fields[key] = 'Pilih lokasi.';
  }
  if (body.consent !== true) fields.consent = 'Tandakan persetujuan untuk meneruskan.';

  booking.extra = [];
  for (const field of customFields) {
    const key = `field_${field.id}`;
    const value = text(body[key], 200);
    if (!value) {
      if (field.required) fields[key] = 'Medan ini perlu diisi.';
    } else if (field.type === 'select' && !field.options.includes(value)) {
      fields[key] = 'Pilih satu daripada senarai.';
    } else {
      booking.extra.push({ label: field.label, value });
    }
  }

  if (Object.keys(fields).length) {
    throw new UserError('Ada maklumat yang perlu dibetulkan.', { fields });
  }
  return booking;
}

export function checkCar(body) {
  const fields = {};
  const car = {
    name: text(body.name, 60),
    plate: text(body.plate, 12).toUpperCase(),
    body: body.body,
    color: body.color,
    transmission: body.transmission,
    seats: Number(body.seats),
    price_per_day: Number(body.price_per_day),
    deposit: Number(body.deposit),
    status: body.status,
  };
  if (!car.name) fields.name = 'Isi model kereta.';
  if (!car.plate) fields.plate = 'Isi nombor plat.';
  if (!['hatchback', 'sedan', 'mpv'].includes(car.body)) fields.body = 'Pilih jenis badan.';
  if (!/^#[0-9a-f]{6}$/i.test(car.color)) fields.color = 'Pilih warna.';
  if (!['auto', 'manual'].includes(car.transmission)) fields.transmission = 'Pilih transmisi.';
  if (!Number.isInteger(car.seats) || car.seats < 2 || car.seats > 15) fields.seats = 'Isi antara 2 hingga 15.';
  if (!(car.price_per_day > 0 && car.price_per_day <= 10000)) fields.price_per_day = 'Isi harga lebih daripada RM0.';
  if (!(car.deposit >= 0 && car.deposit <= 10000) || body.deposit === '') fields.deposit = 'Isi deposit, atau 0 jika tiada.';
  if (!['available', 'service', 'hidden'].includes(car.status)) fields.status = 'Pilih status.';
  if (Object.keys(fields).length) throw new UserError('Ada maklumat yang perlu dibetulkan.', { fields });
  return car;
}

/** Buang baris kosong dan pendua. */
export function list(value, max = 30) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => text(item, 80)).filter(Boolean))].slice(0, max);
}
