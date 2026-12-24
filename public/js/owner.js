import { STATUS, api, field, formatDate, formatDateTime, h, rm, submit, whatsappLink } from './dom.js';
import { BODY_NAMES, TRANSMISSION_NAMES, carDrawing } from './cars.js';
import { toLocal } from './quote.js';
import { passwordForm, refresh, run, startPanel, toast } from './panel.js';

const LICENCE = { D: 'Penuh, kelas D', DA: 'Penuh, kelas DA (auto)', 'P-D': 'P, kelas D', 'P-DA': 'P, kelas DA (auto)', IDP: 'Antarabangsa (IDP)' };

// ---- Tempahan ----
const FILTERS = [
  ['pending', 'Menunggu'], ['confirmed', 'Disahkan'], ['active', 'Sedang disewa'], ['completed', 'Selesai'], ['closed', 'Ditolak atau batal'],
];
const inFilter = (b, f) => (f === 'closed' ? ['rejected', 'cancelled'].includes(b.status) : b.status === f);
let filter = 'pending';

async function bookingsView() {
  const { bookings, income } = await api('/owner/bookings');
  const shown = bookings.filter((b) => inFilter(b, filter));
  // Yang perlu tindakan paling awal di atas; sejarah terkini di atas.
  if (['pending', 'confirmed'].includes(filter)) shown.sort((a, b) => a.pickup_at.localeCompare(b.pickup_at));
  if (filter === 'active') shown.sort((a, b) => a.return_at.localeCompare(b.return_at));
  return [
    h('div', { class: 'view-head' },
      h('h1', {}, 'Tempahan'),
      h('p', {}, 'Sewa dibayar bulan ini, tanpa deposit: ', h('strong', {}, rm(income)))),
    h('div', { class: 'filters', role: 'group', 'aria-label': 'Tapis tempahan' }, FILTERS.map(([key, label]) =>
      h('button', { type: 'button', 'aria-pressed': String(key === filter), onclick: () => { filter = key; refresh(); } },
        label, h('span', {}, String(bookings.filter((b) => inFilter(b, key)).length))))),
    shown.length
      ? h('div', { class: 'bookings' }, shown.map(bookingItem))
      : h('p', { class: 'empty' }, filter === 'pending' ? 'Tiada tempahan yang menunggu. Tempahan baharu akan muncul di sini.' : 'Tiada tempahan dalam senarai ini.'),
  ];
}

function bookingItem(b) {
  const change = (body, message) => run(() => api(`/owner/bookings/${b.id}`, { method: 'PATCH', body }), message).then(refresh);
  const go = (status, label, message, { quiet, ask } = {}) =>
    h('button', {
      type: 'button', class: quiet ? 'button quiet' : 'button',
      onclick: () => { if (!ask || confirm(ask)) change({ status }, message); },
    }, label);
  const tick = (key, label) => h('label', { class: 'tick' },
    h('input', { type: 'checkbox', checked: Boolean(b[key]), onchange: (e) => change({ [key]: e.target.checked }, 'Disimpan') }), label);
  const row = (label, ...value) => h('div', {}, h('dt', {}, label), h('dd', {}, ...value));

  const late = b.status === 'active' && b.return_at < toLocal(Date.now());
  const open = ['confirmed', 'active'].includes(b.status);
  const actions = {
    pending: [
      go('confirmed', 'Sahkan tempahan', `Tempahan ${b.ref} disahkan`),
      go('rejected', 'Tolak', `Tempahan ${b.ref} ditolak`, { quiet: true, ask: `Tolak tempahan ${b.ref} oleh ${b.name}? Ini tidak boleh dibatalkan.` }),
    ],
    confirmed: [
      go('active', 'Kereta sudah diambil', `${b.plate} sedang disewa`),
      go('cancelled', 'Batalkan', `Tempahan ${b.ref} dibatalkan`, { quiet: true, ask: `Batalkan tempahan ${b.ref} oleh ${b.name}? Ini tidak boleh dibatalkan.` }),
    ],
    active: [go('completed', 'Kereta sudah dipulangkan', `${b.plate} sudah dipulangkan`)],
  }[b.status] || [];

  return h('article', { class: 'booking' },
    h('header', {},
      h('div', {}, h('h2', {}, b.name), h('p', {}, `${b.ref}, ${STATUS[b.status].toLowerCase()}`)),
      h('p', { class: 'booking-car' }, h('span', {}, b.car), h('span', { class: 'plate' }, b.plate))),
    late && h('p', { class: 'late' }, 'Lewat dipulangkan'),
    h('dl', { class: 'facts' },
      row('Telefon', h('a', { href: whatsappLink(b.phone), target: '_blank', rel: 'noopener' }, b.phone)),
      row('Ambil', formatDateTime(b.pickup_at), h('br'), b.pickup_location),
      row('Pulang', formatDateTime(b.return_at), h('br'), b.dropoff_location),
      row('Tempoh', `${b.days} hari`),
      row('Destinasi', b.destination),
      row('Lesen', b.licence_no, h('br'), LICENCE[b.licence_class], h('br'), `Tamat ${formatDate(b.licence_expiry)}`),
      row('Jumlah', h('strong', {}, rm(b.total)), h('br'),
        `Sewa ${rm(b.total - b.deposit)}, deposit ${rm(b.deposit)}`),
      b.extra.map((x) => row(x.label, x.value))),
    h('footer', {},
      (open || b.status === 'completed') && h('div', { class: 'ticks' },
        open && tick('licence_checked', 'Lesen disemak'),
        tick('paid', 'Sudah bayar'),
        b.status === 'completed' && tick('deposit_returned', 'Deposit dipulangkan')),
      actions.length > 0 && h('div', { class: 'actions' }, actions)));
}

// ---- Kereta ----
const CAR_STATUS = { available: 'Boleh disewa', service: 'Dalam servis', hidden: 'Disembunyikan' };

async function carsView() {
  const cars = await api('/owner/cars');
  return [
    h('div', { class: 'view-head' },
      h('h1', {}, 'Kereta'),
      h('button', { type: 'button', class: 'button', onclick: () => editCar() }, 'Tambah kereta')),
    h('div', { class: 'garage' }, cars.map((car) => h('article', { class: car.status === 'available' ? '' : 'off' },
      carDrawing(car),
      h('div', {},
        h('h2', {}, car.name),
        h('p', {}, h('span', { class: 'plate' }, car.plate)),
        h('p', {}, `${BODY_NAMES[car.body]} ${TRANSMISSION_NAMES[car.transmission].toLowerCase()}, ${car.seats} tempat duduk`)),
      h('div', {}, h('p', {}, h('strong', {}, `${rm(car.price_per_day)} sehari`)), h('p', {}, `Deposit ${rm(car.deposit)}`), h('p', {}, CAR_STATUS[car.status])),
      h('button', { type: 'button', class: 'button quiet', 'aria-label': `Ubah ${car.name} ${car.plate}`, onclick: () => editCar(car) }, 'Ubah')))),
    cars.length ? null : h('p', { class: 'empty' }, 'Belum ada kereta. Tambah kereta pertama untuk mula menerima tempahan.'),
  ].filter(Boolean);
}

function editCar(car) {
  const v = car || { name: '', plate: '', body: 'hatchback', color: '#3E7CB8', transmission: 'auto', seats: 5, price_per_day: '', deposit: '', status: 'available' };
  const input = (name, attrs) => h('input', { name, value: String(v[name]), ...attrs });
  const select = (name, options) => h('select', { name }, Object.entries(options).map(([value, label]) => h('option', { value, selected: v[name] === value }, label)));
  const preview = h('div', { class: 'preview' }, carDrawing(v));

  const form = h('form', { novalidate: true },
    h('h2', {}, car ? `Ubah ${car.name}` : 'Tambah kereta'),
    preview,
    h('div', { class: 'fields' },
      field('Model', input('name', { maxlength: '60' })),
      field('Nombor plat', input('plate', { maxlength: '12', autocomplete: 'off' })),
      field('Jenis badan', select('body', BODY_NAMES)),
      field('Warna', input('color', { type: 'color' })),
      field('Transmisi', select('transmission', TRANSMISSION_NAMES)),
      field('Tempat duduk', input('seats', { type: 'number', min: '2', max: '15' })),
      field('Harga sehari (RM)', input('price_per_day', { type: 'number', min: '1', step: '0.01' })),
      field('Deposit (RM)', input('deposit', { type: 'number', min: '0', step: '0.01' })),
      field('Status', select('status', CAR_STATUS), { hint: 'Kereta dalam servis dipapar tetapi tidak boleh ditempah.', wide: true })),
    h('div', { class: 'actions' },
      h('button', { type: 'submit', class: 'button' }, 'Simpan kereta'),
      h('button', { type: 'button', class: 'button quiet', onclick: () => dialog.close() }, 'Batal')),
    h('p', { class: 'form-message', role: 'alert' }));
  const dialog = h('dialog', { 'aria-label': car ? 'Ubah kereta' : 'Tambah kereta', onclose: () => dialog.remove() }, form);

  form.addEventListener('input', () => preview.replaceChildren(carDrawing({ body: form.elements.body.value, color: form.elements.color.value })));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit(form, async () => {
      const body = Object.fromEntries(new FormData(form));
      await api(car ? `/owner/cars/${car.id}` : '/owner/cars', { method: car ? 'PUT' : 'POST', body });
      dialog.close();
      toast('Kereta disimpan');
      refresh();
    });
  });
  document.body.append(dialog);
  dialog.showModal();
}

// ---- Tetapan ----
async function settingsView() {
  const s = await api('/owner/settings');
  const form = h('form', { class: 'box', novalidate: true },
    h('h2', {}, 'Sewaan'),
    h('div', { class: 'fields' },
      field('Nombor WhatsApp owner', h('input', { type: 'tel', name: 'contact_phone', value: s.contact_phone }), { hint: 'Dipapar kepada penyewa. Kosongkan jika tidak mahu.' }),
      field('Diskaun mingguan (%)', h('input', { type: 'number', name: 'weekly_discount_percent', min: '0', max: '90', value: String(s.weekly_discount_percent) }), { hint: 'Untuk sewaan 7 hari ke atas. Developer yang menghidupkan feature ini.' }),
      field('Cara bayaran', h('textarea', { name: 'payment_info', maxlength: '500' }, s.payment_info), { hint: 'Contohnya nama bank, nombor akaun dan nama pemegang akaun. Dipapar selepas penyewa menempah.', wide: true }),
      field('Lokasi ambil dan pulang', h('textarea', { name: 'locations', rows: '6' }, s.locations.join('\n')), { hint: 'Satu lokasi setiap baris.', wide: true })),
    h('button', { type: 'submit', class: 'button' }, 'Simpan tetapan'),
    h('p', { class: 'form-message', role: 'alert' }));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit(form, async () => {
      const body = Object.fromEntries(new FormData(form));
      body.locations = body.locations.split('\n');
      await api('/owner/settings', { method: 'PUT', body });
      return 'Tetapan disimpan.';
    });
  });
  return [h('h1', {}, 'Tetapan'), form, passwordForm()];
}

startPanel({
  role: 'owner',
  allowed: ['owner', 'developer'],
  tabs: { tempahan: bookingsView, kereta: carsView, tetapan: settingsView },
});
