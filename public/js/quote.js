// Pengiraan tempoh dan harga sewaan.
// Fail ini digunakan oleh browser DAN server, supaya jumlah yang dilihat
// penyewa sentiasa sama dengan jumlah yang disimpan.

export const MAX_DAYS = 30;
export const WEEKLY_MIN_DAYS = 7;
const HOUR = 60 * 60 * 1000;

/** "2026-01-31T10:00" (waktu Malaysia) -> milisaat, atau NaN jika tidak sah. */
export function parseLocal(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return NaN;
  const ms = Date.parse(`${value}:00+08:00`);
  // Tolak tarikh yang tidak wujud seperti 31 Februari.
  return Number.isNaN(ms) || toLocal(ms) !== value ? NaN : ms;
}

/** milisaat -> "2026-01-31T10:00" dalam waktu Malaysia. */
export function toLocal(ms) {
  return new Date(ms + 8 * HOUR).toISOString().slice(0, 16);
}

/** Setiap 24 jam dikira satu hari; baki jam dikira sebagai satu hari penuh. */
export function duration(pickupAt, returnAt) {
  const hours = (parseLocal(returnAt) - parseLocal(pickupAt)) / HOUR;
  if (!(hours > 0)) return null;
  return { hours, days: Math.ceil(hours / 24) };
}

export function quote({ pricePerDay, deposit, days, weeklyDiscountPercent = 0 }) {
  const rental = pricePerDay * days;
  const discount =
    days >= WEEKLY_MIN_DAYS ? Math.round(rental * weeklyDiscountPercent) / 100 : 0;
  return { rental, discount, deposit, total: rental - discount + deposit };
}
