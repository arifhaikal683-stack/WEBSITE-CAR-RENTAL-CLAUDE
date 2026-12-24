import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { duration, parseLocal, quote, toLocal } from '../public/js/quote.js';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';

const DAY = 24 * 60 * 60 * 1000;
const inDays = (n, time = '10:00') => `${toLocal(Date.now() + n * DAY).slice(0, 10)}T${time}`;

let base, server, db, dataDir;
before(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'sewa-'));
  db = openDb(dataDir, { ownerPassword: 'owner-rahsia', developerPassword: 'dev-rahsia-1' });
  await new Promise((resolve) => { server = createApp(db, { dataDir }).listen(0, resolve); });
  base = `http://localhost:${server.address().port}`;
});
after(() => { server.close(); db.close(); rmSync(dataDir, { recursive: true }); });

async function call(method, url, body, cookie) {
  const res = await fetch(base + url, {
    method,
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const login = async (role, password) => (await call('POST', '/api/login', { role, password })).cookie;

const booking = (over = {}) => ({
  car_id: '1', name: 'Aina Contoh', phone: '+60 12-345 6789', destination: 'Cameron Highlands',
  licence_no: 'ab12345', licence_class: 'D', licence_expiry: inDays(400).slice(0, 10),
  pickup_at: inDays(3), return_at: inDays(5), pickup_location: 'Stesen bas', dropoff_location: 'Kolej kediaman',
  consent: true, ...over,
});

test('tempoh: setiap 24 jam satu hari, baki dibundarkan ke atas', () => {
  assert.equal(duration('2026-01-01T10:00', '2026-01-02T10:00').days, 1);
  assert.equal(duration('2026-01-01T10:00', '2026-01-02T11:00').days, 2);
  assert.equal(duration('2026-01-01T10:00', '2026-01-01T10:00'), null);
  assert.ok(Number.isNaN(parseLocal('2026-02-31T10:00')));
});

test('harga: deposit ditambah, diskaun hanya dari 7 hari dan bukan pada deposit', () => {
  assert.deepEqual(quote({ pricePerDay: 80, deposit: 100, days: 3, weeklyDiscountPercent: 10 }), { rental: 240, discount: 0, deposit: 100, total: 340 });
  assert.deepEqual(quote({ pricePerDay: 80, deposit: 100, days: 7, weeklyDiscountPercent: 10 }), { rental: 560, discount: 56, deposit: 100, total: 604 });
});

test('aliran penuh: tempah, semak, sahkan, ambil, pulang', async () => {
  const made = await call('POST', '/api/bookings', booking({ total: 1 }));
  assert.equal(made.status, 201);
  assert.equal(made.data.days, 2);
  assert.equal(made.data.total, 80 * 2 + 100, 'jumlah dikira oleh server, bukan browser');
  assert.ok(!JSON.stringify(made.data).includes('AB12345'), 'nombor lesen tidak dihantar semula');

  // Kereta sama pada tarikh bertindih ditolak; bersambung tepat dibenarkan.
  assert.equal((await call('POST', '/api/bookings', booking({ pickup_at: inDays(4), return_at: inDays(6) }))).status, 409);
  assert.equal((await call('POST', '/api/bookings', booking({ pickup_at: inDays(5), return_at: inDays(6) }))).status, 201);
  const { data } = await call('GET', `/api/cars?pickup_at=${inDays(3)}&return_at=${inDays(4)}`);
  assert.equal(data.cars.find((c) => c.id === 1).unavailable, 'booked');

  const { ref } = made.data;
  assert.equal((await call('POST', '/api/bookings/check', { ref, phone: '0123456789' })).data.status, 'pending');
  assert.equal((await call('POST', '/api/bookings/check', { ref, phone: '0199999999' })).status, 404);

  const owner = await login('owner', 'owner-rahsia');
  const row = (await call('GET', '/api/owner/bookings', null, owner)).data.bookings.find((b) => b.ref === ref);
  const patch = (body) => call('PATCH', `/api/owner/bookings/${row.id}`, body, owner);
  assert.equal((await patch({ status: 'completed' })).status, 409, 'status tidak boleh dilangkau');
  assert.equal((await patch({ status: 'confirmed' })).status, 200);
  assert.equal((await patch({ status: 'active' })).status, 400, 'lesen mesti disemak dahulu');
  assert.equal((await patch({ licence_checked: true, status: 'active' })).status, 200);
  assert.equal((await patch({ status: 'completed' })).status, 200);
});

test('maklumat tidak sah ditolak pada medan yang betul', async () => {
  const cases = [
    [{ name: '' }, 'name'], [{ phone: '03-1234' }, 'phone'], [{ destination: '' }, 'destination'],
    [{ licence_no: '' }, 'licence_no'], [{ licence_expiry: inDays(11).slice(0, 10) }, 'licence_expiry'],
    [{ car_id: '3', licence_class: 'DA' }, 'licence_class'], [{ pickup_location: 'Bulan' }, 'pickup_location'],
    [{ pickup_at: inDays(-1) }, 'pickup_at'], [{ return_at: inDays(9) }, 'return_at'],
    [{ return_at: inDays(90) }, 'return_at'], [{ consent: false }, 'consent'], [{ car_id: '99' }, 'car_id'],
  ];
  for (const [over, key] of cases) {
    // Kes lesen tamat: sewaan 10-12 hari dari sekarang, lesen tamat hari ke-11.
    const { status, data } = await call('POST', '/api/bookings', booking({ car_id: '2', pickup_at: inDays(10), return_at: inDays(12), ...over }));
    assert.equal(status, 400, key);
    assert.deepEqual(Object.keys(data.fields), [key]);
  }
});

test('kawalan akses', async () => {
  assert.equal((await call('GET', '/api/owner/bookings')).status, 401);
  assert.equal((await call('POST', '/api/login', { role: 'owner', password: 'salah' })).status, 401);
  const owner = await login('owner', 'owner-rahsia');
  assert.equal((await call('GET', '/api/developer/overview', null, owner)).status, 401);
  assert.equal((await call('GET', '/api/developer/backup', null, owner)).status, 401);
  const dev = await login('developer', 'dev-rahsia-1');
  assert.equal((await call('GET', '/api/owner/bookings', null, dev)).status, 200);

  const form = await fetch(`${base}/api/owner/cars`, { method: 'POST', headers: { cookie: owner }, body: new URLSearchParams({ name: 'x' }) });
  assert.equal(form.status, 415, 'borang dari laman lain ditolak');
});

test('developer: penyelenggaraan, soalan tambahan, salinan data', async () => {
  const dev = await login('developer', 'dev-rahsia-1');
  const set = (body) => call('PATCH', '/api/developer/settings', body, dev);

  await set({ maintenance_on: true });
  assert.equal((await fetch(base)).status, 503);
  assert.equal((await call('POST', '/api/bookings', booking())).status, 503);
  assert.equal((await fetch(base, { headers: { cookie: dev } })).status, 200, 'developer masih nampak laman');
  assert.equal((await fetch(`${base}/developer`)).status, 200);
  await set({ maintenance_on: false });
  assert.equal((await fetch(base)).status, 200);

  await call('POST', '/api/developer/fields', { label: 'Nombor matrik', type: 'text', required: true }, dev);
  const [field] = (await call('GET', '/api/site')).data.fields;
  const dates = { car_id: '4', pickup_at: inDays(20), return_at: inDays(21) };
  assert.deepEqual(Object.keys((await call('POST', '/api/bookings', booking(dates))).data.fields), [`field_${field.id}`]);
  assert.equal((await call('POST', '/api/bookings', booking({ ...dates, [`field_${field.id}`]: 'A123' }))).status, 201);
  const { bookings } = (await call('GET', '/api/owner/bookings', null, dev)).data;
  assert.deepEqual(bookings.find((b) => b.extra.length).extra, [{ label: 'Nombor matrik', value: 'A123' }]);

  const backup = await fetch(`${base}/api/developer/backup`, { headers: { cookie: dev } });
  assert.equal(Buffer.from(await backup.arrayBuffer()).subarray(0, 15).toString(), 'SQLite format 3');
});

test('owner: kereta', async () => {
  const owner = await login('owner', 'owner-rahsia');
  const car = { name: 'Perodua Bezza', plate: 'swa 505', body: 'sedan', color: '#112233', transmission: 'auto', seats: '5', price_per_day: '90', deposit: '100', status: 'service' };
  assert.equal((await call('POST', '/api/owner/cars', car, owner)).status, 201);
  assert.ok((await call('POST', '/api/owner/cars', car, owner)).data.fields.plate, 'plat pendua ditolak');
  const { cars } = (await call('GET', '/api/cars')).data;
  const { id, unavailable } = cars.find((c) => c.plate === 'SWA 505');
  assert.equal(unavailable, 'service');
  assert.ok((await call('POST', '/api/bookings', booking({ car_id: id }))).data.fields.car_id);
});
