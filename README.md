# Kereta Siswa

Laman tempahan kereta sewa untuk pelajar.

| Halaman | Untuk | Kegunaan |
| --- | --- | --- |
| `/` | Penyewa | Pilih tarikh dan kereta, isi maklumat dan lesen, lihat jumlah termasuk deposit, hantar tempahan |
| `/semak` | Penyewa | Semak status dengan nombor rujukan dan telefon |
| `/owner` | Owner | Sahkan atau tolak tempahan, urus kereta dan harga, lokasi, cara bayaran, WhatsApp |
| `/developer` | Developer | Mod penyelenggaraan, pengumuman, hidupkan feature, tambah soalan borang, salinan data, log |

Developer juga boleh membuka `/owner`. Owner tidak boleh membuka `/developer`.

## Jalankan di komputer

Perlu [Node.js](https://nodejs.org) 22.13 atau lebih baharu.

```bash
npm install
```

```bash
npm start
```

Buka http://localhost:3000. Kali pertama dijalankan, kata laluan owner dan developer
**dipapar sekali sahaja** di terminal. Tukar kata laluan itu selepas log masuk.
Jika hilang, hentikan server dan jalankan:

```bash
npm run reset-password -- developer
```

Empat kereta contoh dicipta secara automatik. Ubah atau sembunyikan di `/owner`.

## Tetapan server

| Pemboleh ubah | Lalai | Kegunaan |
| --- | --- | --- |
| `PORT` | `3000` | Port server |
| `DATA_DIR` | `data` | Folder pangkalan data |
| `OWNER_PASSWORD`, `DEVELOPER_PASSWORD` | rawak | Kata laluan awal; hanya digunakan pada kali pertama |
| `TRUST_PROXY` | tiada | Tetapkan `1` jika server berada di belakang proxy hosting (biasanya ya) |

## Letak di internet

Laman ini perlukan server Node.js yang sentiasa hidup dan **storan kekal** untuk `DATA_DIR`.
GitHub Pages tidak boleh digunakan. Tanpa storan kekal, semua tempahan hilang setiap kali
server dimulakan semula. Gunakan HTTPS, kerana laman ini menyimpan nombor telefon dan lesen.

## Peraturan sewaan

- Setiap 24 jam dikira satu hari. Baki jam dikira satu hari penuh (25 jam = 2 hari).
- Jumlah = harga sehari × hari − diskaun + deposit. Server mengira jumlah sebenar.
- Sewaan paling lama 30 hari, dan masa ambil dan pulang antara 8 pagi hingga 10 malam.
- Lesen mesti sah sehingga hari pulang. Lesen kelas DA tidak boleh menyewa kereta manual.
- Kereta tidak boleh ditempah dua kali pada tempoh yang bertindih. Tempahan yang masih
  menunggu juga menyimpan kereta itu.
- Owner mesti menandakan "Lesen disemak" sebelum kereta diserahkan.

## Menambah feature

Tanpa kod: di `/developer` > Feature, tambah soalan baharu pada borang tempahan
(contohnya nombor matrik).

Dengan kod:

```
server.js              Mula di sini
src/db.js              Jadual pangkalan data dan tetapan lalai
src/validate.js        Semakan maklumat yang dihantar
src/routes/            API: public.js, owner.js, developer.js
public/                Halaman HTML, CSS dan JavaScript
public/js/quote.js     Kiraan hari dan harga (dikongsi browser dan server)
test/app.test.js       Ujian automatik
```

Untuk feature yang boleh dihidupkan atau ditutup, contohnya `feature_kupon`:

1. Tambah `feature_kupon: false` dalam `DEFAULT_SETTINGS` di `src/db.js`.
2. Tambah nama itu dalam senarai `PATCH /settings` dan `/overview` di `src/routes/developer.js`.
3. Tambah satu `toggle(...)` dalam `featureView` di `public/js/developer.js`.
4. Semak `getSettings(db).feature_kupon` di tempat feature itu digunakan.

Jalankan ujian sebelum memuat naik perubahan:

```bash
npm test
```

## Sebelum setiap kemas kini

1. Hidupkan mod penyelenggaraan di `/developer`.
2. Muat turun salinan data di tab Sistem.
3. Kemas kini kod dan mulakan semula server.
4. Semak laman (anda masih boleh melihatnya), kemudian tutup mod penyelenggaraan.

Untuk memulihkan salinan: hentikan server, padam `app.db-wal` dan `app.db-shm` dalam `DATA_DIR`,
gantikan `app.db` dengan fail salinan, dan mulakan semula.
