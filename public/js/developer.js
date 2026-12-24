import { api, field, formatDate, formatTime, h, submit } from './dom.js';
import { toLocal } from './quote.js';
import { passwordForm, refresh, run, startPanel, toast } from './panel.js';

const overview = () => api('/developer/overview');
const save = (body, message) => run(() => api('/developer/settings', { method: 'PATCH', body }), message).then(refresh);

/** Suis hidup/tutup yang disimpan serta-merta. */
const toggle = (label, note, on, onchange) => h('label', { class: 'switch' },
  h('span', {}, h('strong', {}, label), h('span', {}, note)),
  h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: (e) => onchange(e.target.checked) }));

function settingsForm(title, controls, button, collect, message, path = '/developer/settings', method = 'PATCH') {
  const form = h('form', { class: 'box', novalidate: true },
    h('h2', {}, title), h('div', { class: 'fields' }, controls),
    h('button', { type: 'submit', class: 'button' }, button),
    h('p', { class: 'form-message', role: 'alert' }));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit(form, async () => {
      await api(path, { method, body: collect(form) });
      toast(message);
      refresh();
    });
  });
  return form;
}
const values = (form) => Object.fromEntries(new FormData(form));

// ---- Kawalan ----
async function controlView() {
  const { settings: s } = await overview();
  return [
    h('h1', {}, 'Kawalan laman'),
    h('section', { class: s.maintenance_on ? 'box alert' : 'box' },
      toggle('Mod penyelenggaraan',
        s.maintenance_on ? 'Laman ditutup kepada pelawat. Anda dan owner masih boleh melihatnya.' : 'Laman dibuka. Hidupkan semasa anda membaiki atau mengemas kini laman.',
        s.maintenance_on, (on) => save({ maintenance_on: on }, on ? 'Laman ditutup untuk penyelenggaraan' : 'Laman dibuka semula'))),
    settingsForm('Nama dan mesej', [
      field('Nama laman', h('input', { name: 'site_name', maxlength: '40', value: s.site_name })),
      field('Pengumuman', h('input', { name: 'announcement', maxlength: '200', value: s.announcement }), { hint: 'Jalur kuning di atas laman. Kosongkan untuk buang.' }),
      field('Mesej penyelenggaraan', h('textarea', { name: 'maintenance_message', maxlength: '300' }, s.maintenance_message), { wide: true }),
    ], 'Simpan perubahan', values, 'Perubahan disimpan'),
  ];
}

// ---- Feature ----
async function featureView() {
  const o = await overview();
  const s = o.settings;
  const set = (key) => (on) => save({ [key]: on }, on ? 'Feature dihidupkan' : 'Feature ditutup');

  const type = h('select', { name: 'type' }, h('option', { value: 'text' }, 'Teks'), h('option', { value: 'select' }, 'Pilih daripada senarai'));
  const options = field('Pilihan', h('textarea', { name: 'options' }), { hint: 'Satu pilihan setiap baris.', wide: true });
  options.hidden = true;
  type.addEventListener('change', () => { options.hidden = type.value !== 'select'; });

  return [
    h('h1', {}, 'Feature'),
    h('section', { class: 'box' },
      h('h2', {}, 'Hidupkan atau tutup'),
      toggle('Semakan tempahan', 'Penyewa semak status dengan nombor rujukan dan telefon.', s.feature_status_check, set('feature_status_check')),
      toggle('Butang WhatsApp', o.has_contact_phone ? 'Penyewa boleh terus menghubungi owner.' : 'Owner belum mengisi nombor WhatsApp, jadi butang belum dipapar.', s.feature_whatsapp, set('feature_whatsapp')),
      toggle('Diskaun mingguan', `Diskaun ${o.weekly_discount_percent}% untuk sewaan 7 hari ke atas. Owner menetapkan peratusnya.`, s.feature_weekly_discount, set('feature_weekly_discount'))),
    h('section', { class: 'box' },
      h('h2', {}, 'Soalan tambahan dalam borang tempahan'),
      o.fields.length ? o.fields.map((f) => h('div', { class: 'question' },
        toggle(f.label, `${f.type === 'select' ? `Pilihan: ${f.options.join(', ')}` : 'Teks'}. ${f.required ? 'Wajib' : 'Tidak wajib'}.`, f.active,
          (on) => run(() => api(`/developer/fields/${f.id}`, { method: 'PATCH', body: { active: on } }), on ? 'Soalan dihidupkan' : 'Soalan ditutup').then(refresh)),
        h('button', {
          type: 'button', class: 'link', 'aria-label': `Padam ${f.label}`,
          onclick: () => {
            if (confirm(`Padam soalan "${f.label}"? Jawapan dalam tempahan lama masih disimpan.`)) {
              run(() => api(`/developer/fields/${f.id}`, { method: 'DELETE' }), 'Soalan dipadam').then(refresh);
            }
          },
        }, 'Padam')))
        : h('p', {}, 'Belum ada. Contohnya nombor matrik, universiti atau bilangan penumpang.')),
    settingsForm('Tambah soalan', [
      field('Soalan', h('input', { name: 'label', maxlength: '80' })),
      field('Jenis jawapan', type),
      options,
      h('label', { class: 'tick wide' }, h('input', { type: 'checkbox', name: 'required' }), 'Wajib diisi'),
    ], 'Tambah soalan', (form) => ({
      label: form.label.value, type: form.type.value, required: form.required.checked, options: form.options.value.split('\n'),
    }), 'Soalan ditambah', '/developer/fields', 'POST'),
  ];
}

// ---- Sistem ----
async function systemView() {
  const { system: s } = await overview();
  const row = (label, value) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
  const uptime = s.uptime_minutes < 60 ? `${s.uptime_minutes} minit`
    : s.uptime_minutes < 1440 ? `${Math.floor(s.uptime_minutes / 60)} jam` : `${Math.floor(s.uptime_minutes / 1440)} hari`;
  return [
    h('h1', {}, 'Sistem'),
    h('section', { class: s.database ? 'box' : 'box alert' },
      h('h2', {}, s.database ? 'Pangkalan data sihat' : 'Pangkalan data rosak. Pulihkan daripada salinan terakhir.'),
      h('dl', { class: 'facts' },
        row('Tempahan', String(s.bookings)), row('Kereta', String(s.cars)),
        row('Saiz data', `${s.database_kb} KB`), row('Memori server', `${s.memory_mb} MB`),
        row('Server hidup selama', uptime), row('Versi Node', s.node))),
    h('section', { class: 'box' },
      h('h2', {}, 'Salinan data'),
      h('p', {}, 'Muat turun sebelum setiap kemas kini. Fail ini mengandungi maklumat peribadi penyewa, jadi simpan di tempat selamat.'),
      h('div', { class: 'actions' }, h('a', { class: 'button', href: '/api/developer/backup' }, 'Muat turun salinan'))),
    settingsForm('Tetapkan semula kata laluan owner', [
      field('Kata laluan baharu owner', h('input', { type: 'password', name: 'password', id: 'owner-password', autocomplete: 'new-password' }), { hint: 'Sekurang-kurangnya 10 aksara. Owner akan dilog keluar.' }),
    ], 'Tetapkan kata laluan', values, 'Kata laluan owner ditetapkan', '/developer/owner-password', 'POST'),
    passwordForm(),
  ];
}

// ---- Log ----
async function logView() {
  const { activity } = await overview();
  return [
    h('h1', {}, 'Log aktiviti'),
    h('p', { class: 'intro' }, '100 aktiviti terakhir.'),
    activity.length ? h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Masa'), h('th', {}, 'Oleh'), h('th', {}, 'Aktiviti'))),
      h('tbody', {}, activity.map((a) => {
        const at = toLocal(Date.parse(a.at));
        return h('tr', {}, h('td', {}, `${formatDate(at)}, ${formatTime(at.slice(11))}`), h('td', {}, a.actor), h('td', {}, a.action));
      })))) : h('p', { class: 'empty' }, 'Belum ada aktiviti.'),
  ];
}

startPanel({
  role: 'developer',
  allowed: ['developer'],
  tabs: { kawalan: controlView, feature: featureView, sistem: systemView, log: logView },
});
