<p align="center"><img src="src/app/icon.svg" alt="Logo Pustaka: gunungan di atas buku terbuka" width="120"></p>

<h1 align="center">Pustaka</h1>

<p align="center">Satu tempat untuk melihat apa yang terjadi setelah tombol ditekan, dan apa yang kena kalau sesuatu diubah.</p>

*Pustaka* berarti kitab atau buku dalam bahasa Jawa. Aplikasi ini membantu tim mendokumentasikan halaman, flow, API, aturan, tabel, dan event, dengan screenshot sebagai pintu masuknya. Data pada seed dan panduan adalah contoh fiktif.

## Daftar isi

- [Fitur](#fitur)
- [Istilah](#istilah)
- [Hak akses](#hak-akses)
- [Teknologi](#teknologi)
- [Jalan di laptop](#jalan-di-laptop)
- [Konfigurasi](#konfigurasi)
- [Perintah](#perintah)
- [Struktur folder](#struktur-folder)
- [Tes](#tes)
- [Ambil screenshot](#ambil-screenshot)
- [Import pustaka.json](#import-pustakajson)
- [Deploy](#deploy)
- [Kalau bermasalah](#kalau-bermasalah)

## Fitur

Tampilan aplikasi berbahasa Inggris; nama menu di bawah ditulis seperti di layar.

| Menu | Isinya |
| --- | --- |
| **Flows** | Langkah-langkah user menyelesaikan satu pekerjaan, lengkap dengan cabangnya |
| **Pages** | Screenshot halaman dengan tanda bernomor pada tombol dan field |
| **APIs** | Endpoint, contoh request/response, error, dan jejak proses di belakangnya. Bisa import OpenAPI |
| **Impact check** | Memperkirakan yang kena kalau sebuah API, tabel, atau event diubah |
| **Rules** | Kumpulan aturan bisnis dari jejak proses |
| **System map** | Peta hubungan antar service |
| **Services & data** | Service, tabel, kolom, dan event |
| **Apps** | Daftar aplikasi dan role-nya |
| **Users & archive** | Khusus admin: user, editor aplikasi, dan data yang diarsipkan |
| **Add page** | Panduan bertahap: screenshot, tandai tombol, hubungkan API, masukkan ke flow |

Ada juga pencarian di bagian atas, serta ekspor ke CSV atau Markdown.

## Istilah

| Istilah | Arti |
| --- | --- |
| App | Produk yang dipakai orang, misalnya back office atau aplikasi mobile |
| Page | Satu halaman di sebuah app, beserta screenshot-nya |
| Marker | Kotak bernomor di screenshot yang menjelaskan satu tombol atau field |
| Flow | Halaman yang dilewati user untuk menyelesaikan satu tugas |
| API | Yang dipanggil halaman untuk mengambil atau menyimpan data |
| Service | Program backend pemilik API dan tabel |
| Role | Jenis user di satu app (opsional) |

## Hak akses

| Peran | Boleh |
| --- | --- |
| Viewer | Membaca semuanya |
| Editor | Mengubah app yang ditugaskan kepadanya. Service, API, tabel, dan event dipakai bersama, jadi editor app mana pun boleh mengubahnya |
| Admin | Semua hal, termasuk mengelola app, user, dan arsip |

Pemeriksaan flow dipisah per sisi: editor tim frontend memeriksa sisi FE, editor tim backend memeriksa sisi BE. Sesi login berlaku paling lama 8 jam.

## Teknologi

Next.js 16 (App Router) dan React 19, TypeScript, Prisma 6 dengan MySQL 8, Auth.js dengan Microsoft Entra ID, Azure Blob Storage untuk screenshot, Playwright untuk memotret halaman, Vitest dan Playwright untuk tes.

## Jalan di laptop

Butuh Node 22+, pnpm, dan Docker (atau MySQL 8 sendiri).

```sh
pnpm install
cp .env.example .env        # isi kredensial lokal dan AUTH_SECRET
docker compose up -d --wait
pnpm db:migrate
pnpm db:seed                # data contoh. MENGHAPUS isi database dulu; menolak host selain localhost
pnpm dev                    # http://localhost:3000, masuk lewat "Local sign-in"
```

Tanpa `AZURE_STORAGE_ACCOUNT`, screenshot disimpan di `.data/`. Login lokal hanya ada di `pnpm dev`.


## Konfigurasi

Semua lewat environment variable. Contohnya ada di `.env.example`.

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | ya | Koneksi MySQL |
| `AUTH_SECRET` | ya | Kunci sesi Auth.js, harus sama di semua pod |
| `AUTH_URL` | ya | Alamat aplikasi |
| `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET` | opsional | Login Microsoft Entra untuk tenant yang dikonfigurasi |
| `ADMIN_OIDS` | di server | Object ID admin pertama, pisahkan dengan koma |
| `ACCESS_CONTACT` | tidak | Kontak yang tampil saat akses ditolak |
| `AZURE_STORAGE_ACCOUNT`, `AZURE_STORAGE_CONTAINER` | di server | Penyimpanan screenshot lewat Workload Identity |
| `CHROME_PATH` | tidak | Lokasi Chromium di server, untuk menyalakan ambil screenshot dari web |
| `DEV_LOGIN` | tidak | `1` menyalakan login tanpa Microsoft. Diabaikan di production |

## Perintah

| Perintah | Fungsi |
| --- | --- |
| `pnpm dev` | Server pengembangan |
| `pnpm build`, `pnpm start` | Build dan jalankan production |
| `pnpm typecheck` | Periksa tipe |
| `pnpm db:migrate` | Jalankan migrasi database |
| `pnpm db:seed` | Isi data contoh (menghapus data lama) |
| `pnpm test`, `test:unit`, `test:integration` | Vitest |
| `pnpm e2e` | Playwright |
| `pnpm capture` | Ambil screenshot dari terminal |

## Struktur folder

```
src/app/          halaman dan route API
src/components/   komponen React
src/modules/      logika domain (flow, impact, import, screenshot, pencarian)
src/lib/          akses, database, sesi, error
prisma/           schema, migrasi, seed
scripts/          capture.ts
tests/            unit, integration, e2e
```

Route `/api/[kind]` menangani CRUD untuk semua jenis data; daftarnya ada di `src/modules/kinds.ts`. Data tidak dihapus permanen lewat aplikasi, melainkan diarsipkan dan bisa dipulihkan. Perubahan dicatat di tabel `audit_logs`.

## Tes

Tes integrasi dan e2e memakai database terpisah `pustaka_test`, yang isinya dihapus setiap kali tes jalan. Isi `TEST_DATABASE_URL` di `.env` dengan URL database lokal Anda. Buat database dan beri akses user database lewat prompt MySQL:

```sh
docker compose exec db mysql -uroot -p
```

Di prompt MySQL, jalankan `CREATE DATABASE pustaka_test CHARACTER SET utf8mb4;` dan `GRANT ALL ON pustaka_test.* TO 'pustaka'@'%';`. Untuk migrasi database tes:

```sh
set -a
. ./.env
set +a
DATABASE_URL="$TEST_DATABASE_URL" pnpm db:migrate
```

```sh
pnpm typecheck
pnpm test        # unit + integrasi
pnpm e2e         # skenario UAT, memakai Chrome yang terpasang
```

Jangan jalankan `pnpm test` dan `pnpm e2e` bersamaan: databasenya sama.

## Ambil screenshot

Dari web: tombol **Add page**, langkah Screenshot. Pustaka membuka alamatnya dengan Chrome dan memotret seluruh halaman, termasuk isi yang digulung di dalam kotak. Hanya alamat staging yang didaftarkan admin yang bisa dibuka.

- `pnpm dev` memakai Chrome yang terpasang. Halaman yang perlu login dipotret lewat jendela Chrome yang dibuka dari situ; sesinya hilang begitu jendela ditutup.
- Di server fitur ini mati sampai `CHROME_PATH` diisi dan Chromium dipasang di image. Jendela login tidak tersedia di server.

Dari terminal, untuk banyak layar sekaligus atau untuk Pustaka di server. Token dibuat di langkah Screenshot, pilihan "Command line", berlaku 30 hari. Tanda dicocokkan lewat `data-testid`, lalu atribut `name`, lalu tulisan yang tampil. Yang tidak ketemu atau meragukan masuk daftar tanda yang belum ditempatkan.

```sh
pnpm capture --staging https://staging.example.test --login --channel chrome   # sekali, sesi disimpan lokal
PUSTAKA_TOKEN=... pnpm capture --pustaka https://pustaka.example.test --staging https://staging.example.test --screens 12:/items/new --channel chrome
```

Pakai data uji di staging. Jangan ada data pelanggan, token, atau password di screenshot maupun contoh request/response.

## Import pustaka.json

Hasil AI yang membaca kode repo aplikasi. Bentuk berkasnya ada di `src/modules/pustaka-file.ts`. Tombolnya di **Add page** setelah memilih aplikasi (layar, flow, role), atau di menu **Import** di halaman **APIs** untuk berkas dari repo backend.

- Boleh beberapa berkas sekaligus, dan urutannya bebas. API yang disebut tetapi belum terdaftar dibuatkan dulu, lalu dilengkapi oleh berkas dari repo pemiliknya.
- Yang sudah ada tidak pernah ditimpa, hanya bagian kosongnya yang dilengkapi. Mengimport berkas yang sama dua kali tidak mengubah apa pun.
- Nama service diambil dari bagian pertama path bila tidak ditulis: `/catalog/...` dan `/catalog-preview/...` adalah service `catalog`. `/api/auth/...` (NextAuth) masuk ke service frontend aplikasinya. Sisanya masuk "service belum dipastikan" sampai berkas backend-nya diimport.
- Flow masuk sebagai Draft.
- Promptnya ada di dialog import. Tinjau dan bersihkan berkas hasil ekspor dari aplikasi Anda sebelum dibagikan.

## Deploy

Bangun image dengan `docker build -t pustaka:TAG .`, lalu jalankan di platform container pilihan Anda. Sediakan database MySQL, `DATABASE_URL`, `AUTH_SECRET`, dan `AUTH_URL` melalui konfigurasi deployment. Login Microsoft Entra dan penyimpanan Azure Blob dapat diaktifkan dengan variabel pada tabel konfigurasi; gunakan nilai milik lingkungan Anda sendiri dan simpan rahasia di secret manager platform.

Jalankan `pnpm db:migrate` sebagai langkah deployment sebelum mengalihkan traffic ke versi baru. Admin pertama diambil dari `ADMIN_OIDS`. Endpoint pemeriksaan: `/healthz` (proses hidup) dan `/readyz` (database terjangkau).

## Kalau bermasalah

| Gejala | Penyebab dan solusi |
| --- | --- |
| "Sign-in is not set up yet" | Variabel `ENTRA_*` atau `AUTH_SECRET` belum diisi |
| Daftar user lokal kosong | Jalankan `pnpm db:seed` |
| "Chrome was not found" | Pasang Chrome di komputer yang menjalankan Pustaka, atau unggah gambarnya |
| Tes integrasi gagal terhubung | Jalankan `docker compose up -d --wait` dan buat database `pustaka_test` |

## Record a flow (tanpa AI)

Mulai dari **Record a flow** di menu Pustaka. Recorder mendukung Chrome/Chromium desktop; extension belum didistribusikan di Chrome Web Store.

1. Admin mendaftarkan app dan alamat staging; pastikan user punya hak editor.
2. Clone repository Pustaka, buka `chrome://extensions`, nyalakan Developer mode, pilih **Load unpacked**, lalu pilih folder `recorder-extension/`.
3. Buka aplikasi staging dalam satu tab, klik ikon extension, isi nama flow, konfirmasi bahwa data yang dipakai adalah data dummy, lalu **Start recording**. Chrome menampilkan pemberitahuan debugging; izin `debugger` hanya dipakai untuk network metadata dan screenshot pada tab yang dipilih. Opsi screenshot bisa dinyalakan jika halaman hanya memuat data uji.
4. Lakukan pekerjaan seperti biasa. Popup bisa dibuka lagi untuk Pause, Resume, Stop, dan Discard. Recorder berhenti bila meninggalkan origin staging, debugger terputus, atau batas aktivitas tercapai. Setelah Stop, pilih **Export recording**.
5. Di Pustaka, pilih app dengan origin yang sama dan impor `pustaka-recording.json`. Koreksi nama flow dan timeline, pilih endpoint yang akan dicatat, konfirmasi hubungan API dengan aksi, dan pilih screenshot yang aman. Preview lalu **Publish draft**.

Pustaka menyimpan ulang satu marker untuk elemen yang berulang, tetapi menjaga urutan langkah terpilih, bahkan jika beberapa langkah berada di halaman yang sama. Klik berulang sangat cepat tanpa request teramati diusulkan sebagai duplikat (bisa dipulihkan). Field, navigasi, dan aktivitas dengan request tidak dihapus otomatis. Detour dan retry harus diputuskan editor; kedekatan waktu tidak membuktikan hubungan sebab-akibat. Backend rules, tabel, role, dan event belum dapat disimpulkan dari recorder; gunakan import OpenAPI, dokumentasi backend atau editor yang sudah ada.

Ekspor lokal tidak menyimpan isi field, request/response body, header, cookie, atau query string. Label elemen, URL path, dan screenshot tetap bisa memuat data sensitif: gunakan staging dengan data dummy, periksa file sebelum upload, dan hapus file lokal ketika selesai. Sesi extension disimpan di `chrome.storage.session` (hilang saat browser ditutup/extension dimuat ulang); tidak ada pengiriman otomatis ke Pustaka. Hanya screenshot yang dipilih dan dokumen yang dikonfirmasi dikirim. Screenshot pertama per halaman memakai pencocokan elemen yang sudah ada; screenshot lama tidak ditimpa. Flow hasil impor berstatus Draft. Nama flow yang sudah ada tidak menimpa langkah lama.

Batas per sesi: 350 aktivitas, 700 request fetch/XHR, delapan screenshot viewport opsional. Saat ini satu flow Pustaka maksimal 100 langkah terpilih; bagi rekaman panjang menjadi beberapa flow atau buang aktivitas yang tidak relevan. Tab lain, iframe, WebSocket, dan request sebelum recording dimulai tidak menjadi bagian dari rekaman. Recorder adalah observasi, bukan inventaris lengkap semua dependensi aplikasi.

### Reading documentation

The Flows catalog supports searching by flow, goal, application or module. The walkthrough shows ordered steps, screenshots, placed and unplaced markers, and marker details. Use **Previous / Next step** or the steps list to navigate; role filters and shared step/marker/node links still work. **Behind the scenes** defaults to a readable hierarchy of the documented API trace (not a timing log), with **Diagram** available for visual relationships. Use **All APIs in step** to inspect the entire step instead of the selected marker. Page and API catalogs have their own search, and API pages link directly to process, usage, contract and cURL sections.
