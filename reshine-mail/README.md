# Reshine Mail

**Instalasi otomatis:** lihat [README-AUTO.md](README-AUTO.md), lalu jalankan `npm ci` dan `npm run setup`. Panduan di bawah untuk instalasi manual.

Web inbox pribadi di Cloudflare Workers + D1 + Email Routing + Access. Tidak perlu VPS atau mesin yang terus menyala setelah deploy.

## Cara kerja

- **Dua mode akses.** `PUBLIC_ENABLED=false` (default): login via Cloudflare Access, hanya email dalam Allow policy yang boleh masuk, dan alamat terikat pada identitas login. `PUBLIC_ENABLED=true`: tanpa login; siapa pun yang tahu nama alamat bisa membukanya — token di browser adalah satu-satunya bukti kepemilikan.
- Buat alamat acak atau username kustom, misalnya `test@example.com`.
- **Buka ulang kapan saja tanpa masa tunggu.** Ketik nama yang sama → inbox kebuka lagi. Frontend menyimpan riwayat token per browser (localStorage), jadi buka ulang bekerja bahkan setelah tab ditutup atau device sama dibuka besoknya. Inbox public yang expired boleh diklaim ulang siapa saja.
- **Email yang datang sebelum inbox dibuat tetap diterima (auto-buffer).** Worker menampungnya maksimal 24 jam pada alamat penerima persis (lowercase) dan pesan langsung muncul begitu inbox dengan alamat itu dibuat. Tidak pernah berpindah ke alamat lain.
- **Retensi 30 hari.** Inbox aktif 30 hari (`INBOX_TTL_SECONDS`), pesan tersimpan & terbaca 30 hari, maksimal 50 pesan per inbox. Cron menghapus data kedaluwarsa setiap lima menit.
- **Deteksi OTP & magic link.** Badge `OTP <kode>` tampil langsung di daftar pesan — klik untuk menyalin tanpa membuka email. Di preview tersedia tombol "Salin kode" dan "Buka Magic Link".
- **Multi-domain.** Satu worker melayani semua domain di `MAIL_DOMAINS`; suffix mengikuti hostname yang dibuka, tiap domain = inbox independen.
- Tombol Hapus pesan mengosongkan inbox tanpa menghapus alamat.
- Hanya menerima email: belum mendukung kirim, balas, atau penyimpanan lampiran. HTML ditampilkan sebagai teks.

Batas implementasi: 1 MiB/email, 50 pesan per inbox, dan rate limit `INBOX_PER_HOUR` inbox per IP per jam (0 = tanpa batas). Penerimaan OTP bergantung pada kebijakan situs pengirim; tidak semua situs menerima domain temporary email.

## Persiapan

1. Install Git dan Node.js 22 atau lebih baru yang didukung Wrangler. Pastikan `node --version` dan `npm --version` berjalan.
2. Siapkan akun Cloudflare, domain yang nameserver-nya sudah aktif di akun tersebut, dan akses Cloudflare One / Zero Trust.
3. Gunakan domain yang belum dipakai layanan email lain. Mengganti MX domain yang sudah digunakan akan mengubah jalur email masuknya.
4. Clone repository, lalu masuk ke folder yang berisi `package.json`:

```sh
git clone https://github.com/clifthanger/TempMail.git
cd TempMail/reshine-mail
npm ci
```

Jika project disimpan sebagai subfolder repository, masuk ke `reshine-mail` terlebih dahulu. Di PowerShell, gunakan `npm.cmd` / `npx.cmd` jika execution policy menolak `npm.ps1`.

## Konfigurasi untuk akun Cloudflare baru

File `wrangler.example.jsonc` adalah template publik. Salin menjadi `wrangler.jsonc`:

```powershell
# Windows PowerShell
Copy-Item wrangler.example.jsonc wrangler.jsonc
```

```sh
# macOS / Linux
cp wrangler.example.jsonc wrangler.jsonc
```

Login dan lihat Account ID:

```sh
npx wrangler login
npx wrangler whoami
```

Isi konfigurasi berikut di `wrangler.jsonc`:

| Bagian | Nilai milik akun baru |
| --- | --- |
| `name` | Nama Worker, misalnya `reshine-mail` |
| `account_id` | Account ID dari `wrangler whoami` atau dashboard |
| `routes[0].pattern` | Hostname web, misalnya `mail.example.com` |
| `vars.MAIL_DOMAIN` | Domain alamat email, misalnya `example.com` |
| `d1_databases[0].database_name` | Nama database yang akan dibuat |
| `d1_databases[0].database_id` | ID hasil pembuatan database pada langkah berikutnya |
| `vars.ACCESS_TEAM_DOMAIN` | Domain tim Access, tanpa `https://` |
| `vars.ACCESS_AUD` | Application Audience (AUD) aplikasi Access |

Hostname web dan domain email berbeda fungsi: `mail.example.com` untuk membuka web, `test@example.com` untuk menerima email. Pertahankan binding `DB` dan `ASSETS`, `PUBLIC_ENABLED: "false"`, serta pengaturan assets, cron, dan migrations pada template.

Buat database di akun baru setelah mengisi `account_id`:

```sh
npx wrangler d1 create reshine-mail
```

Salin ID database hasil perintah tersebut ke `database_id`. Jika memilih nama database lain, sesuaikan perintah dan `database_name`.

## Menjalankan lokal

Salin `.dev.vars.example` menjadi `.dev.vars` (gunakan `Copy-Item` di Windows atau `cp` di macOS/Linux). File ini berisi:

```dotenv
DEV_LOCAL=true
```

Ini memakai identitas pengujian `local@example.test` dan melewati login Access hanya untuk pengembangan. **Jangan menambahkan DEV_LOCAL ke vars, secrets, atau environment Worker produksi.**

```sh
npm run db:local
npm run dev
```

Buka `http://127.0.0.1:8787`. D1 lokal terpisah dari D1 produksi. Preview ini untuk UI/API; menjalankan server lokal tidak dengan sendirinya menerima email dari Internet.

Pemeriksaan opsional:

```sh
node test/policy.test.js
node test/email.test.js
# Jalankan saat server lokal sudah hidup:
node test/api-smoke.mjs
```

## Menyiapkan login Cloudflare Access

Sebelum membuka layanan produksi, buat aplikasi Access untuk seluruh hostname web:

1. Buka Cloudflare One / Zero Trust dan buat tim bila belum ada. Catat team domain, misalnya `nama-tim.cloudflareaccess.com`.
2. Pada Access controls → Applications, tambah aplikasi **Self-hosted** untuk `mail.example.com`. Lindungi semua path, bukan hanya `/api`.
3. Tambah policy **Allow**, selector **Emails**, lalu isi email yang boleh masuk. Hindari policy Bypass atau Allow Everyone untuk layanan pribadi ini.
4. Pilih metode login. Untuk model login seperti instalasi awal project ini, gunakan **Cloudflare**. Pengguna harus punya akun Cloudflare dengan email yang diizinkan policy.
5. Jika orang yang diizinkan bukan anggota akun Cloudflare pemilik domain, nonaktifkan **Restrict to account members** pada provider Cloudflare. Mereka tetap harus lolos Allow policy; pengaturan ini tidak memberi akses dashboard akun pemilik.
6. Alternatif: gunakan One-time PIN atau identity provider lain yang menghasilkan klaim email. PIN dikirim ke email login yang diizinkan, bukan ke inbox temporary yang belum dapat diakses.
7. Pilih durasi sesi, misalnya 24 jam. Salin **Application Audience (AUD)** dari detail aplikasi.
8. Isi `ACCESS_TEAM_DOMAIN` dan `ACCESS_AUD` di `wrangler.jsonc` dengan nilai aplikasi baru.

Worker memverifikasi tanda tangan JWT, issuer, audience, dan email dari Access. Salah AUD/team domain atau sesi tidak valid akan menghasilkan 403. Workers.dev dan preview URL dinonaktifkan pada template.

Panduan resmi: [Access applications](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/) dan [membuat aplikasi Access](https://developers.cloudflare.com/learning-paths/clientless-access/access-application/create-access-app/). Nama menu dashboard dapat berubah.

## Deploy ke Cloudflare

Pastikan konfigurasi database dan Access sudah diisi, lalu:

```sh
npm run db:remote
npm run deploy
```

Wrangler mengunggah Worker beserta folder `public`, memasang custom domain, dan cron. Tunggu DNS/sertifikat hostname aktif. Cloudflare mungkin meminta persetujuan perubahan DNS ketika memasang custom domain.

Jangan aktifkan `PUBLIC_ENABLED` untuk mengatasi kesalahan login. Perbaiki konfigurasi Access. File `.dev.vars` tidak perlu diunggah atau disalin sebagai variabel produksi.

## Menghubungkan email masuk

1. Di dashboard domain Cloudflare, cari **Email Routing** / **Email Service → Email Routing**.
2. Aktifkan Email Routing dan pasang record MX/TXT yang diminta dashboard. Ikuti nilai yang ditampilkan untuk domain tersebut; jangan menyalin MX dari akun lain. Jika wizard meminta verifikasi destination address, selesaikan langkah itu.
3. Buat atau edit aturan **Catch-all** domain: action **Send to a Worker**, pilih Worker yang baru dideploy (`reshine-mail` atau nama yang dipilih).
4. Pastikan catch-all aktif. Periksa apakah ada aturan alamat spesifik yang mengalihkan alamat uji ke tujuan lain.
5. Web di `mail.example.com` menerima login HTTP, sedangkan catch-all pada domain `example.com` mengirim email ke handler `email()` Worker. Keduanya perlu dikonfigurasi.

Panduan resmi: [route emails](https://developers.cloudflare.com/email-service/get-started/route-emails/) dan [routing rules / catch-all](https://developers.cloudflare.com/email-service/configuration/email-routing-addresses/).

## Uji instalasi baru

1. Buka hostname web dalam mode incognito: harus diarahkan ke login Access.
2. Login dengan email yang diizinkan; buat username kustom, misalnya `tespertama`.
3. Kirim email dari layanan email lain ke `tespertama@example.com`. Periksa apakah pesan tampil dan bisa dibaca.
4. Tutup dan buka web lagi, atau buka username itu di browser lain dengan identitas login yang sama. Alamat harus dapat dipakai kembali.
5. Setelah 30 hari, pesan lama tidak ditampilkan. Penghapusan fisik mengikuti cron lima menit.
6. Bila menguji dengan akun whitelist kedua, pastikan akun tersebut tidak dapat membuka username milik akun pertama.

## Mesin baru, akun Cloudflare yang sama

Clone repo, `npm ci`, lalu pulihkan `wrangler.jsonc` dari salinan privat atau isi ulang template memakai Account ID, D1 ID, domain, dan AUD yang sudah ada. Jalankan `npx wrangler login` dengan akun yang benar. Jangan membuat database baru jika ingin tetap memakai inbox produksi lama.

Untuk pengembangan lokal buat `.dev.vars`, jalankan `npm run db:local` dan `npm run dev`. Data produksi tetap berada di Cloudflare, bukan di laptop lama. Deploy hanya saat perubahan sudah siap.

Akun Cloudflare baru berarti instalasi baru dengan database dan Access baru. Panduan ini tidak memindahkan inbox/data lama antar akun. Identitas kepemilikan inbox berasal dari email login; berganti email tidak otomatis memindahkan kepemilikan.

## Mengedit tampilan dan memperbarui

| File | Yang diedit |
| --- | --- |
| `public/index.html` | Teks, struktur halaman, label retensi pesan |
| `public/style.css` | Font, warna, ukuran, layout, tema |
| `public/motion.js` | Animasi geometris, reveal, hover |
| `public/app.js` | Interaksi tombol, polling inbox, dialog |
| `src/index.js` | API, verifikasi Access, penerimaan email, cleanup |
| `src/policy.js` | Validasi username dan batas ukuran email |
| `migrations/` | Perubahan skema D1 |

Untuk domain lain, ganti juga teks domain di `index.html` (terutama suffix form username dan label hero); alamat yang sebenarnya dibuat API mengikuti `MAIL_DOMAIN`.

Uji dengan `npm run dev`, lalu `npm run deploy`. Bila ada migrasi baru, jalankan `npm run db:remote` sebelum deploy sesuai kebutuhan perubahan. Masa simpan pesan (default 30 hari) ditulis pada konstanta `RETENTION_SECONDS` di `src/index.js`, sedangkan umur inbox diatur lewat `INBOX_TTL_SECONDS` di vars; keduanya independen.

## Sebelum diunggah ke GitHub

File yang perlu disimpan: source `src/`, `public/`, `migrations/`, `test/`, `scripts/`, `package.json`, `package-lock.json`, `wrangler.example.jsonc`, `.dev.vars.example`, `.gitignore`, README ini, dan `README-AUTO.md`.

`.gitignore` mengecualikan konfigurasi produksi `wrangler.jsonc`, `.dev.vars`, dependency, cache Wrangler, serta helper `cloudflare.mjs` yang khusus instalasi lama. Helper tersebut bukan bagian prosedur setup akun baru. Screenshot pengujian lokal juga dikecualikan.

Jangan upload token, credential Wrangler, cookie login, ekspor database, atau isi email. ID akun/AUD bukan password, tetapi template publik sengaja memakai placeholder. README ini tidak memuat daftar email whitelist produksi.

Dari root repository, tinjau perubahan sebelum commit:

```sh
git status --short
git diff --cached
```

`.gitignore` tidak menghapus file yang telanjur dilacak Git. Jika konfigurasi privat sudah tracked, keluarkan dari index menggunakan `git rm --cached PATH_FILE` dengan path yang benar, lalu tinjau commit. Jika credential pernah masuk riwayat publik, cabut/rotasi credential tersebut; menghapus file pada commit terbaru saja tidak cukup.

## Troubleshooting

| Gejala | Pemeriksaan |
| --- | --- |
| Cloudflare sign-in restricted to members of the account | Periksa Restrict to account members pada provider Cloudflare, lalu login ulang |
| Login berhasil tetapi Worker 403 | Cocokkan team domain, AUD, Allow policy, dan email identitas |
| Email tidak masuk | Buat inbox terlebih dulu; cek MX, status Email Routing, catch-all Worker, aturan spesifik, ukuran email, dan batas pesan |
| Username dipakai akun lain | Gunakan email identitas pemilik yang sama atau pilih username lain |
| 429 saat membuka/membuat inbox | Batas 20 request/IP/jam, termasuk reopen otomatis saat reload |
| no such table | Terapkan migrasi pada D1 yang benar, lokal atau remote |
| Tampilan lama | Refresh Ctrl+Shift+R setelah deploy dan pastikan hostname yang dibuka benar |
| Deploy ke akun salah / database tidak ditemukan | Periksa `wrangler whoami`, `account_id`, dan `database_id` |

Log Worker bisa dilihat dengan `npx wrangler tail`. Hindari membagikan isi pesan atau identitas pengguna dari log. Biaya dan kuota mengikuti paket Cloudflare yang digunakan; periksa dashboard akun sendiri.
