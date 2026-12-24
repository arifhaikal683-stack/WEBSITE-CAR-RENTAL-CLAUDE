// Fungsi kecil yang dikongsi oleh semua halaman.

/** Bina elemen HTML. Teks sentiasa dimasukkan sebagai teks, bukan HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const $ = (selector, root = document) => root.querySelector(selector);

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    throw Object.assign(new Error('Tiada sambungan ke server. Semak internet dan cuba lagi.'), { fields: {} });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data.error || 'Ralat server. Cuba lagi sebentar lagi.'), {
      status: res.status, fields: data.fields || {},
    });
  }
  return data;
}

// ---- Format ----
const DAYS = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
const MONTHS = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogos', 'Sep', 'Okt', 'Nov', 'Dis'];

export const rm = (n) => `RM${n.toLocaleString('en-MY', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function formatTime(hhmm) {
  const [hour, minute] = hhmm.split(':').map(Number);
  const part = hour < 12 ? 'pagi' : hour < 14 ? 'tengah hari' : hour < 19 ? 'petang' : 'malam';
  return `${hour % 12 || 12}${minute ? `.${String(minute).padStart(2, '0')}` : ''} ${part}`;
}

export function formatDate(value) {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} ${MONTHS[m - 1]} ${y}`;
}

export const formatDateTime = (value) => `${formatDate(value)}, ${formatTime(value.slice(11, 16))}`;

export const whatsappLink = (phone, message) =>
  `https://wa.me/6${phone}${message ? `?text=${encodeURIComponent(message)}` : ''}`;

export const STATUS = {
  pending: 'Menunggu pengesahan',
  confirmed: 'Disahkan',
  active: 'Sedang disewa',
  completed: 'Selesai',
  rejected: 'Ditolak',
  cancelled: 'Dibatalkan',
};

// ---- Borang ----

/** Medan dengan label, petunjuk dan ruang ralat. */
export function field(label, control, { hint, wide } = {}) {
  const id = control.id || `f-${control.name}`;
  control.id = id;
  control.setAttribute('aria-describedby', `${id}-note`);
  return h('div', { class: wide ? 'field wide' : 'field' },
    h('label', { for: id }, label),
    control,
    h('p', { class: 'note', id: `${id}-note`, 'data-hint': hint || '' }, hint || ''));
}

/** Papar ralat di sebelah medan yang berkenaan dan fokus pada yang pertama. */
export function showErrors(form, fields) {
  clearErrors(form);
  let first = null;
  for (const el of form.querySelectorAll('[name]')) {
    const message = fields[el.name];
    if (!message || (el.type === 'radio' && first?.name === el.name)) continue;
    el.setAttribute('aria-invalid', 'true');
    const note = document.getElementById(`${el.id}-note`);
    if (note) { note.textContent = message; note.classList.add('error'); }
    first ??= el;
  }
  first?.focus();
  return Boolean(first);
}

function clearNote(note) {
  if (!note?.classList.contains('error')) return;
  note.classList.remove('error');
  note.textContent = note.dataset.hint || '';
}

export function clearErrors(form) {
  for (const el of form.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
  for (const note of form.querySelectorAll('.note.error')) clearNote(note);
}

// Buang ralat sebaik sahaja medan itu dibetulkan.
document.addEventListener('input', ({ target }) => {
  if (!target.hasAttribute('aria-invalid')) return;
  target.removeAttribute('aria-invalid');
  clearNote(document.getElementById(`${target.id}-note`));
});

/** Jalankan tugas borang: kunci butang, papar ralat, dan mesej umum di `.form-message`. */
export async function submit(form, task) {
  const button = form.querySelector('[type=submit]');
  const message = form.querySelector('.form-message');
  if (button.disabled) return;
  button.disabled = true;
  clearErrors(form);
  if (message) { message.textContent = ''; message.className = 'form-message'; }
  try {
    const done = await task();
    if (message && typeof done === 'string') { message.textContent = done; message.classList.add('ok'); }
  } catch (err) {
    showErrors(form, err.fields || {});
    if (message) { message.textContent = err.message; message.classList.add('error'); }
    if (!err.fields) throw err;
  } finally {
    button.disabled = false;
  }
}

/** Nama laman dan pengumuman, sama di setiap halaman awam. */
export async function loadSite() {
  const site = await api('/site');
  for (const el of document.querySelectorAll('[data-site-name]')) el.textContent = site.name;
  document.title = document.title.replace('Kereta Siswa', site.name);
  for (const el of document.querySelectorAll('[data-needs=status_check]')) el.hidden = !site.status_check;
  const bar = $('#announcement');
  if (bar) {
    const notes = [site.maintenance && 'Mod penyelenggaraan sedang hidup. Hanya owner dan developer nampak laman ini.', site.announcement].filter(Boolean);
    bar.textContent = notes.join(' ');
    bar.hidden = !notes.length;
  }
  return site;
}
