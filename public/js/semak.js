import { $, STATUS, api, h, loadSite, rm, submit, whatsappLink } from './dom.js';
import { tripSign } from './trip.js';

const form = $('#check');
let site;
const ready = loadSite().then((s) => { site = s; });

const NEXT = {
  pending: () => 'Owner belum menyemak tempahan ini. Kereta disimpan untuk anda sementara menunggu.',
  confirmed: (b) => (b.paid ? 'Bayaran sudah diterima. Bawa lesen memandu asal semasa mengambil kereta.' : `Sila bayar ${rm(b.total)} sebelum mengambil kereta.`),
  active: () => 'Kereta sedang bersama anda. Pulangkan pada masa dan lokasi yang dipersetujui.',
  completed: (b) => (b.deposit_returned ? 'Kereta dan deposit sudah dipulangkan. Terima kasih.' : 'Kereta sudah dipulangkan. Owner akan memulangkan deposit anda.'),
  rejected: () => 'Owner tidak dapat menerima tempahan ini. Cuba kereta atau tarikh lain.',
  cancelled: () => 'Tempahan ini telah dibatalkan.',
};

form.addEventListener('submit', (event) => {
  event.preventDefault();
  submit(form, async () => {
    $('#result').replaceChildren();
    await ready;
    const b = await api('/bookings/check', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
    $('#result').replaceChildren(
      h('div', { class: 'status-block' },
        h('h2', { tabIndex: -1 }, STATUS[b.status]),
        h('p', {}, NEXT[b.status](b)),
        b.status === 'confirmed' && !b.paid && site.payment_info && h('p', { class: 'pre' }, site.payment_info),
        site.whatsapp && h('a', { class: 'button quiet', href: whatsappLink(site.whatsapp, `Hai, saya ingin bertanya tentang tempahan ${b.ref}.`), target: '_blank', rel: 'noopener' }, 'WhatsApp owner')),
      h('div', { class: 'sign trip' }, ...tripSign(b)));
    $('#result h2').focus();
  });
});
