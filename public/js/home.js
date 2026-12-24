import { $, api, field, formatTime, h, loadSite, rm, submit, whatsappLink } from './dom.js';
import { BODY_NAMES, TRANSMISSION_NAMES, carDrawing } from './cars.js';
import { duration, parseLocal, quote, toLocal } from './quote.js';
import { tripSign } from './trip.js';

const form = $('#booking');
const lot = $('#lot');
const DAY = 24 * 60 * 60 * 1000;
let site;
let cars = [];

// ---- Tarikh ----
for (const name of ['pickup', 'return']) {
  for (let hour = 8; hour <= 22; hour++) {
    const value = `${String(hour).padStart(2, '0')}:00`;
    form[`${name}_time`].append(h('option', { value, selected: hour === 10 }, formatTime(value)));
  }
}
const today = toLocal(Date.now()).slice(0, 10);
const plusDays = (date, n) => toLocal(parseLocal(`${date}T00:00`) + n * DAY).slice(0, 10);
form.pickup_date.min = form.return_date.min = today;
form.pickup_date.value = plusDays(today, 1);
form.return_date.value = plusDays(today, 2);

const join = (date, time) => (date ? `${date}T${time}` : '');
const period = () => ({
  pickup_at: join(form.pickup_date.value, form.pickup_time.value),
  return_at: join(form.return_date.value, form.return_time.value),
});

// ---- Kereta ----
let request = 0;
async function loadCars() {
  const mine = ++request;
  try {
    const data = await api(`/cars?${new URLSearchParams(period())}`);
    if (mine !== request) return; // tarikh sudah ditukar lagi
    cars = data.cars;
    showDateErrors(data.fields);
    drawLot();
  } catch (err) {
    if (mine !== request) return;
    cars = [];
    lot.replaceChildren(h('p', { class: 'lot-message' }, err.message));
  }
  drawSummary();
}

function showDateErrors(fields) {
  const message = fields.pickup_at || fields.return_at || '';
  $('#dates-note').textContent = message;
  form.pickup_date.toggleAttribute('aria-invalid', Boolean(fields.pickup_at));
  form.return_date.toggleAttribute('aria-invalid', Boolean(fields.return_at));
}

const REASON = { service: 'Dalam servis', booked: 'Sudah ditempah pada tarikh ini' };

function drawLot() {
  const chosen = form.elements.car_id?.value;
  if (!cars.length) {
    lot.replaceChildren(h('p', { class: 'lot-message' }, 'Belum ada kereta untuk disewa. Sila semak semula nanti.'));
    return;
  }
  lot.replaceChildren(...cars.map((car) => h('label', { class: 'bay' },
    h('input', {
      type: 'radio', name: 'car_id', value: String(car.id), id: `car-${car.id}`,
      disabled: Boolean(car.unavailable), checked: !car.unavailable && String(car.id) === chosen,
    }),
    carDrawing(car),
    h('span', { class: 'bay-text' },
      h('span', { class: 'plate' }, car.plate),
      h('strong', {}, car.name),
      h('span', {}, `${BODY_NAMES[car.body]} ${TRANSMISSION_NAMES[car.transmission].toLowerCase()}, ${car.seats} tempat duduk`),
      car.unavailable
        ? h('span', { class: 'bay-off' }, REASON[car.unavailable])
        : h('span', { class: 'bay-price' }, `${rm(car.price_per_day)} sehari`))))
  );
}

// ---- Papan tanda ringkasan ----
function drawSummary() {
  const times = period();
  const days = duration(times.pickup_at, times.return_at)?.days;
  const car = cars.find((c) => String(c.id) === form.elements.car_id?.value);
  const price = car && days ? quote({
    pricePerDay: car.price_per_day, deposit: car.deposit, days,
    weeklyDiscountPercent: site?.weekly_discount_percent,
  }) : {};
  $('#summary').replaceChildren(...tripSign({
    ...times, ...price, days,
    destination: form.destination.value.trim(),
    pickup_location: form.pickup_location.value,
    dropoff_location: form.dropoff_location.value,
    car: car && days ? car.name : null, plate: car?.plate,
  }));
  $('#days-line').textContent = days ? `Tempoh sewaan ${days} hari.` : '';
}

form.addEventListener('input', drawSummary);
for (const name of ['pickup_date', 'pickup_time', 'return_date', 'return_time']) {
  form[name].addEventListener('change', () => {
    if (name === 'pickup_date' && form.pickup_date.value) {
      form.return_date.min = form.pickup_date.value;
      if (form.return_date.value <= form.pickup_date.value) form.return_date.value = plusDays(form.pickup_date.value, 1);
    }
    loadCars();
  });
}

// Lokasi pulang ikut lokasi ambil sehingga penyewa memilih sendiri.
let dropoffTouched = false;
form.dropoff_location.addEventListener('change', () => { dropoffTouched = true; });
form.pickup_location.addEventListener('change', () => {
  if (!dropoffTouched) {
    form.dropoff_location.value = form.pickup_location.value;
    form.dropoff_location.dispatchEvent(new Event('input', { bubbles: true }));
  }
  drawSummary();
});

// ---- Hantar ----
form.addEventListener('submit', (event) => {
  event.preventDefault();
  submit(form, async () => {
    const body = { ...Object.fromEntries(new FormData(form)), ...period(), consent: form.consent.checked };
    try {
      showDone(await api('/bookings', { method: 'POST', body }));
    } catch (err) {
      showDateErrors(err.fields);
      // Tarikh dihantar sebagai pickup_at/return_at; fokus pada medan tarikhnya.
      err.fields.pickup_date = err.fields.pickup_at;
      err.fields.return_date = err.fields.return_at;
      $('#car-note').textContent = err.fields.car_id || '';
      if (err.status === 409) loadCars();
      throw err;
    }
  });
});
form.addEventListener('change', (event) => {
  if (event.target.name === 'car_id') $('#car-note').textContent = '';
});

function showDone(booking) {
  const message = `Hai, saya ${booking.name}. Saya telah menempah ${booking.car} dengan rujukan ${booking.ref}.`;
  const sign = h('div', { class: 'sign trip' }, ...tripSign(booking));
  $('main').replaceChildren(h('section', { class: 'done wrap' },
    h('div', {},
      h('h1', { tabIndex: -1 }, 'Tempahan dihantar'),
      h('p', {}, 'Nombor rujukan anda'),
      h('p', { class: 'plate big' }, booking.ref),
      h('p', {}, site.status_check
        ? 'Simpan nombor ini. Anda perlukannya bersama nombor telefon untuk semak status tempahan.'
        : 'Simpan nombor ini untuk urusan dengan owner.'),
      h('h2', {}, 'Selepas ini'),
      h('ol', {},
        h('li', {}, 'Owner semak dan sahkan tempahan anda.'),
        h('li', {}, site.payment_info
          ? h('span', { class: 'pre' }, `Bayar ${rm(booking.total)}. ${site.payment_info}`)
          : `Owner hubungi anda tentang cara membayar ${rm(booking.total)}.`),
        h('li', {}, 'Bawa lesen memandu asal semasa mengambil kereta.')),
      h('div', { class: 'actions' },
        site.whatsapp && h('a', { class: 'button', href: whatsappLink(site.whatsapp, message), target: '_blank', rel: 'noopener' }, 'WhatsApp owner'),
        site.status_check && h('a', { class: 'button quiet', href: '/semak' }, 'Semak tempahan'))),
    sign));
  scrollTo(0, 0);
  $('.done h1').focus();
}

// ---- Mula ----
function fillSite() {
  for (const select of [form.pickup_location, form.dropoff_location]) {
    select.append(...site.locations.map((place) => h('option', {}, place)));
  }
  if (site.weekly_discount_percent) {
    $('#discount-line').textContent = `Sewa 7 hari atau lebih, dapat diskaun ${site.weekly_discount_percent}%.`;
  }
  const extra = $('#extra-fields');
  extra.append(...site.fields.map((f) => field(
    f.required ? f.label : `${f.label} (tidak wajib)`,
    f.type === 'select'
      ? h('select', { name: `field_${f.id}` }, h('option', { value: '' }, 'Pilih'), f.options.map((o) => h('option', {}, o)))
      : h('input', { name: `field_${f.id}`, maxlength: '200' }),
  )));
  $('#extra').hidden = !site.fields.length;
}

try {
  site = await loadSite();
  fillSite();
  await loadCars();
} catch (err) {
  lot.replaceChildren(h('p', { class: 'lot-message' }, err.message));
}
