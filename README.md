# Kamus Engineer

Kamus flow, screen, API, tabel, dan event: satu tempat untuk melihat apa yang terjadi setelah tombol ditekan, dan apa yang kena kalau sesuatu diubah.

## Jalan di laptop

Butuh Node 22+, pnpm, dan Docker (atau MySQL 8 sendiri).

```sh
pnpm install
cp .env.example .env        # isi AUTH_SECRET: openssl rand -base64 32
docker compose up -d --wait
pnpm db:migrate
pnpm db:seed                # data contoh. MENGHAPUS isi database dulu; menolak host selain localhost
pnpm dev                    # http://localhost:3000, masuk lewat "Masuk sebagai"
```

Tanpa `AZURE_STORAGE_ACCOUNT`, screenshot disimpan di `.data/`. Login "Masuk sebagai" hanya ada di `pnpm dev`.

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

Dari web: tombol **Add page**, langkah Screenshot. Kamus membuka alamatnya dengan Chrome dan memotret seluruh halaman, termasuk isi yang digulung di dalam kotak. Hanya alamat staging yang didaftarkan admin yang bisa dibuka.

- `pnpm dev` memakai Chrome yang terpasang. Halaman yang perlu login dipotret lewat jendela Chrome yang dibuka dari situ; sesinya hilang begitu jendela ditutup.
- Di server fitur ini mati sampai `CHROME_PATH` diisi dan Chromium dipasang di image. Jendela login tidak tersedia di server.

Dari terminal, untuk banyak layar sekaligus atau untuk Kamus di server. Token dibuat di langkah Screenshot, pilihan "Perintah di laptop". Tanda dicocokkan lewat `data-testid`, lalu atribut `name`, lalu tulisan yang tampil. Yang tidak ketemu atau meragukan masuk daftar "Belum ditempatkan".

```sh
pnpm capture --staging https://staging.contoh --login --channel chrome   # sekali, sesi disimpan lokal
KAMUS_TOKEN=... pnpm capture --kamus https://kamus.contoh --staging https://staging.contoh --screens 12:/orders/new --channel chrome
```

Pakai data uji di staging. Jangan ada data pelanggan, token, atau password di screenshot maupun contoh request/response.

## Import kamus.json

Hasil AI yang membaca kode repo aplikasi. Bentuk berkasnya ada di `src/modules/kamus-file.ts`. Tombolnya di **Add page** setelah memilih aplikasi (layar, flow, role), atau di menu **Import** di halaman **APIs** untuk berkas dari repo backend.

- Boleh beberapa berkas sekaligus, dan urutannya bebas. API yang disebut tetapi belum terdaftar dibuatkan dulu, lalu dilengkapi oleh berkas dari repo pemiliknya.
- Yang sudah ada tidak pernah ditimpa, hanya bagian kosongnya yang dilengkapi. Mengimport berkas yang sama dua kali tidak mengubah apa pun.
- Nama service diambil dari bagian pertama path bila tidak ditulis: `/order/...` dan `/order-staging/...` adalah service `order`. `/api/auth/...` (NextAuth) masuk ke service frontend aplikasinya. Sisanya masuk "service belum dipastikan" sampai berkas backend-nya diimport.
- Flow masuk sebagai Draft.
- Promptnya ada di dialog import. Contoh berkas: `contoh/tractogo.kamus.json`.

## Deploy ke AKS

1. App registration Entra (single tenant), callback `https://HOST/api/auth/callback/microsoft-entra-id`.
2. Container Blob privat, dan managed identity dengan role Storage Blob Data Contributor yang dihubungkan ke service account `kamus-engineer`.
3. Secret Kubernetes `kamus-engineer`: `DATABASE_URL`, `AUTH_SECRET`, `ENTRA_CLIENT_SECRET`.
4. Build dua image:
   ```sh
   docker build -t REGISTRY/kamus-engineer:TAG .
   docker build --target migrate -t REGISTRY/kamus-engineer-migrate:TAG .
   ```
5. Ganti nilai `GANTI_*` di `k8s/`, lalu arahkan Argo CD ke folder itu. Migrasi jalan sebelum versi baru naik.

Admin pertama diambil dari `ADMIN_OIDS`. Pemeriksaan pod: `/healthz` (proses hidup) dan `/readyz` (database terjangkau).
