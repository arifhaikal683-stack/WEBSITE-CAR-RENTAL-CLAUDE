// Papan tanda perjalanan: digunakan semasa menempah, selepas menempah, dan ketika semakan.
import { formatDateTime, h, rm } from './dom.js';

const arrow = () => {
  const el = h('span', { class: 'sign-arrow', 'aria-hidden': 'true' });
  return el;
};

export function tripSign({ destination, days, car, plate, pickup_at, return_at, pickup_location, dropoff_location, rental, discount, deposit, total }) {
  const stop = (label, at, place) => h('div', { class: 'stop' },
    h('dt', {}, label), h('dd', {}, at ? formatDateTime(at) : 'Pilih tarikh', h('span', {}, place || 'Pilih lokasi')));
  const line = (label, value, cls) => h('div', { class: cls }, h('dt', {}, label), h('dd', {}, value));

  return [
    h('div', { class: 'sign-top' },
      arrow(),
      h('p', { class: destination ? 'sign-place' : 'sign-place empty' }, destination || 'Destinasi anda'),
      days ? h('p', { class: 'shield' }, h('strong', {}, String(days)), h('span', {}, 'hari')) : null),
    h('dl', { class: 'stops' },
      stop('Ambil', pickup_at, pickup_location),
      stop('Pulang', return_at, dropoff_location)),
    car
      ? h('dl', { class: 'price' },
        line(`${car} (${plate})`, days ? `${rm(rental / days)} sehari` : ''),
        line(`Sewa ${days} hari`, rm(rental)),
        discount ? line('Diskaun mingguan', `−${rm(discount)}`) : null,
        line('Deposit, dipulangkan', rm(deposit)),
        line('Jumlah bayaran', rm(total), 'total'))
      : h('p', { class: 'price-empty' }, 'Pilih kereta untuk lihat jumlah bayaran.'),
  ];
}
