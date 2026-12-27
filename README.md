<p align="center"><img src="src/app/icon.svg" alt="Logo Pustaka: gunungan di atas buku terbuka" width="120"></p>

<h1 align="center">Pustaka</h1>

<p align="center">Satu tempat untuk melihat apa yang terjadi setelah tombol ditekan, dan apa yang kena kalau sesuatu diubah.</p>

*Pustaka* berarti kitab atau buku dalam bahasa Jawa. Aplikasi ini mendokumentasikan halaman, flow, API, aturan, tabel, dan event dari aplikasi-aplikasi internal, dengan screenshot sebagai pintu masuknya.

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
- [Deploy ke AKS](#deploy-ke-aks)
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
cp .env.example .env        # isi AUTH_SECRET: openssl rand -base64 32
docker compose up -d --wait
pnpm db:migrate
pnpm db:seed                # data contoh. MENGHAPUS isi database dulu; menolak host selain localhost
pnpm dev                    # http://localhost:3000, masuk lewat "Local sign-in"
```

Tanpa `AZURE_STORAGE_ACCOUNT`, screenshot disimpan di `.data/`. Login lokal hanya ada di `pnpm dev`.

Database lokal masih bernama `kamus` (nama lama aplikasi) supaya volume Docker yang sudah ada tetap terpakai.

## Konfigurasi

Semua lewat environment variable. Contohnya ada di `.env.example`.

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | ya | Koneksi MySQL |
| `AUTH_SECRET` | ya | Kunci sesi Auth.js, harus sama di semua pod |
| `AUTH_URL` | ya | Alamat aplikasi |
| `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET` | di server | Login Microsoft (single tenant) |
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
k8s/              manifest deploy
contoh/           contoh berkas pustaka.json
```

Route `/api/[kind]` menangani CRUD untuk semua jenis data; daftarnya ada di `src/modules/kinds.ts`. Data tidak dihapus permanen lewat aplikasi, melainkan diarsipkan dan bisa dipulihkan. Perubahan dicatat di tabel `audit_logs`.

## Tes

Tes integrasi dan e2e memakai database terpisah `kamus_test`, yang isinya dihapus setiap kali tes jalan. Buat sekali:

```sh
docker compose exec db mysql -uroot -proot -e "CREATE DATABASE kamus_test CHARACTER SET utf8mb4; GRANT ALL ON kamus_test.* TO 'kamus'@'%'"
DATABASE_URL=mysql://kamus:kamus@127.0.0.1:3317/kamus_test pnpm db:migrate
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
pnpm capture --staging https://staging.contoh --login --channel chrome   # sekali, sesi disimpan lokal
PUSTAKA_TOKEN=... pnpm capture --pustaka https://pustaka.contoh --staging https://staging.contoh --screens 12:/orders/new --channel chrome
```

Pakai data uji di staging. Jangan ada data pelanggan, token, atau password di screenshot maupun contoh request/response.

## Import pustaka.json

Hasil AI yang membaca kode repo aplikasi. Bentuk berkasnya ada di `src/modules/pustaka-file.ts`. Tombolnya di **Add page** setelah memilih aplikasi (layar, flow, role), atau di menu **Import** di halaman **APIs** untuk berkas dari repo backend.

- Boleh beberapa berkas sekaligus, dan urutannya bebas. API yang disebut tetapi belum terdaftar dibuatkan dulu, lalu dilengkapi oleh berkas dari repo pemiliknya.
- Yang sudah ada tidak pernah ditimpa, hanya bagian kosongnya yang dilengkapi. Mengimport berkas yang sama dua kali tidak mengubah apa pun.
- Nama service diambil dari bagian pertama path bila tidak ditulis: `/order/...` dan `/order-staging/...` adalah service `order`. `/api/auth/...` (NextAuth) masuk ke service frontend aplikasinya. Sisanya masuk "service belum dipastikan" sampai berkas backend-nya diimport.
- Flow masuk sebagai Draft.
- Promptnya ada di dialog import. Contoh berkas: `contoh/tractogo.pustaka.json`.

## Deploy ke AKS

1. App registration Entra (single tenant), callback `https://HOST/api/auth/callback/microsoft-entra-id`.
2. Container Blob privat, dan managed identity dengan role Storage Blob Data Contributor yang dihubungkan ke service account `pustaka`.
3. Secret Kubernetes `pustaka`: `DATABASE_URL`, `AUTH_SECRET`, `ENTRA_CLIENT_SECRET`.
4. Build dua image:
   ```sh
   docker build -t REGISTRY/pustaka:TAG .
   docker build --target migrate -t REGISTRY/pustaka-migrate:TAG .
   ```
5. Ganti nilai `GANTI_*` di `k8s/`, lalu arahkan Argo CD ke folder itu. Migrasi jalan sebelum versi baru naik.

Admin pertama diambil dari `ADMIN_OIDS`. Pemeriksaan pod: `/healthz` (proses hidup) dan `/readyz` (database terjangkau).

## Kalau bermasalah

| Gejala | Penyebab dan solusi |
| --- | --- |
| "Sign-in is not set up yet" | Variabel `ENTRA_*` atau `AUTH_SECRET` belum diisi |
| Daftar user lokal kosong | Jalankan `pnpm db:seed` |
| "Chrome was not found" | Pasang Chrome di komputer yang menjalankan Pustaka, atau unggah gambarnya |
| Tes integrasi gagal terhubung | Jalankan `docker compose up -d --wait` dan buat database `kamus_test` |
