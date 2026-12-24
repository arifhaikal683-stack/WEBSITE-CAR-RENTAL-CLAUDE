// Log masuk, tab dan mesej yang dikongsi oleh halaman owner dan developer.
import { $, api, field, h, submit } from './dom.js';

let toastTimer;
export function toast(message, isError = false) {
  const el = $('#toast');
  el.textContent = message;
  el.className = isError ? 'toast show error' : 'toast show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 5000);
}

/** Jalankan tindakan butang dan papar kejayaan atau ralat. */
export async function run(task, success) {
  try {
    await task();
    if (success) toast(success);
    return true;
  } catch (err) {
    if (err.status === 401) location.reload();
    toast(err.message, true);
    return false;
  }
}

/** `tabs` = { hash: fungsi yang memulangkan elemen untuk dipapar } */
export async function startPanel({ role, allowed, tabs }) {
  const login = $('#login');
  const view = $('#view');

  let latest = 0;
  const show = async () => {
    const names = Object.keys(tabs);
    const name = names.includes(location.hash.slice(1)) ? location.hash.slice(1) : names[0];
    for (const a of document.querySelectorAll('#tabs a')) {
      if (a.hash === `#${name}`) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    const mine = ++latest;
    try {
      const content = await tabs[name]();
      if (mine === latest) view.replaceChildren(...[content].flat());
    } catch (err) {
      if (err.status === 401) return location.reload();
      if (mine === latest) view.replaceChildren(h('p', { class: 'empty' }, err.message || 'Ralat. Muat semula halaman.'));
      if (!err.fields) throw err;
    }
  };
  refresh = show;

  const open = () => {
    login.hidden = true;
    for (const id of ['#view', '#tabs', '#logout']) $(id).hidden = false;
    addEventListener('hashchange', () => { $('#toast').className = 'toast'; show(); scrollTo(0, 0); });
    return show();
  };

  $('#logout').addEventListener('click', () => run(async () => {
    await api('/logout', { method: 'POST' });
    location.reload();
  }));
  login.addEventListener('submit', (event) => {
    event.preventDefault();
    submit(login, async () => {
      await api('/login', { method: 'POST', body: { role, password: login.password.value } });
      login.reset();
      await open();
    });
  });

  const me = await api('/me');
  if (allowed.includes(me.role)) return open();
  login.hidden = false;
  login.password.focus();
}

/** Lukis semula tab semasa dengan data terkini. */
export let refresh = () => {};

export const passwordForm = () => {
  const form = h('form', { class: 'box', novalidate: true, id: 'password-form' },
    h('h2', {}, 'Tukar kata laluan'),
    h('div', { class: 'fields' },
      field('Kata laluan semasa', h('input', { type: 'password', name: 'current', autocomplete: 'current-password' })),
      field('Kata laluan baharu', h('input', { type: 'password', name: 'password', id: 'new-password', autocomplete: 'new-password' }), { hint: 'Sekurang-kurangnya 10 aksara.' })),
    h('button', { type: 'submit', class: 'button' }, 'Tukar kata laluan'),
    h('p', { class: 'form-message', role: 'alert' }));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit(form, async () => {
      await api('/password', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
      form.reset();
      return 'Kata laluan ditukar. Peranti lain telah dilog keluar.';
    });
  });
  return form;
};
