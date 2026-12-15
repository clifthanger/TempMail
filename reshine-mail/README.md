# Panduan detail (manusia)

Web inbox temporary email di Cloudflare Workers + D1 + Email Routing. Tidak perlu VPS atau mesin yang terus menyala setelah deploy. Panduan cepat ada di [README utama](../README.md); dokumen ini memperdalam konfigurasi. Untuk instalasi oleh AI agent: [docs/AGENT-DEPLOY.md](docs/AGENT-DEPLOY.md).

## Cara kerja

- **Dua mode akses.** `PUBLIC_ENABLED=false` (default): login via Cloudflare Access, hanya email dalam Allow policy yang boleh masuk, dan alamat terikat pada identitas login. `PUBLIC_ENABLED=true`: tanpa login; siapa pun yang tahu nama alamat bisa membukanya — token di browser adalah satu-satunya bukti kepemilikan.
- Buat alamat acak atau username kustom, misalnya `test@example.com`.
- **Buka ulang kapan saja tanpa masa tunggu.** Ketik nama yang sama → inbox kebuka lagi. Frontend menyimpan riwayat token per browser (localStorage), jadi buka ulang bekerja bahkan setelah tab ditutup. Inbox public yang expired boleh diklaim ulang siapa saja.
- **Email yang datang sebelum inbox dibuat tetap diterima (auto-buffer).** Worker menampungnya maksimal 24 jam pada alamat penerima persis (lowercase) dan pesan langsung muncul begitu inbox dengan alamat itu dibuat. Tidak pernah berpindah ke alamat lain.
- **Retensi 30 hari.** Inbox aktif 30 hari (`INBOX_TTL_SECONDS`), pesan tersimpan & terbaca 30 hari, maksimal 50 pesan per inbox. Cron menghapus data kedaluwarsa setiap lima menit.
- **Deteksi OTP & magic link.** Badge `OTP <kode>` tampil langsung di daftar pesan — klik untuk menyalin tanpa membuka email. Di preview tersedia tombol "Salin kode" dan "Buka Magic Link", dan URL di isi email dirender sebagai hyperlink (buka tab baru) dengan label domain.
- **Multi-domain.** Satu worker melayani semua domain di `MAIL_DOMAINS`; suffix mengikuti hostname yang dibuka, tiap domain = inbox independen.
- Hanya menerima email: belum mendukung kirim, balas, atau penyimpanan lampiran. HTML ditampilkan sebagai teks.

Batas implementasi: 1 MiB/email, 50 pesan per inbox, dan rate limit `INBOX_PER_HOUR` inbox per IP per jam (0 = tanpa batas). Penerimaan OTP bergantung pada kebijakan situs pengirim; tidak semua situs menerima domain temporary email.

## Konfigurasi

File `wrangler.example.jsonc` adalah template publik. Salin menjadi `wrangler.jsonc`, lalu isi:

| Bagian | Nilai |
| --- | --- |
| `name` | Nama Worker, misalnya `reshine-mail` |
| `account_id` | Account ID dari `wrangler whoami` |
| `routes[].pattern` | Hostname web per domain, mis. `mail.example.com` (custom domain) |
| `vars.MAIL_DOMAIN` | Domain utama alamat email, mis. `example.com` |
| `vars.MAIL_DOMAINS` | Semua domain yang dilayani, dipisah koma |
| `vars.INBOX_TTL_SECONDS` | Umur inbox dalam detik (default 2592000 = 30 hari) |
| `vars.INBOX_PER_HOUR` | Rate limit buat-inbox per IP/jam; `0` = tanpa batas |
| `vars.PUBLIC_ENABLED` | `"true"` (public) atau `"false"` (private Access) |
| `d1_databases[0].database_id` | ID database D1 hasil `wrangler d1 create` |

Hostname web dan domain email berbeda fungsi: `mail.example.com` untuk membuka web, `test@example.com` untuk menerima email. Pertahankan binding `DB` dan `ASSETS`, pengaturan assets, cron, dan migrations pada template.

## Menyiapkan login Cloudflare Access (mode private)

1. Buka Cloudflare One / Zero Trust dan buat tim bila belum ada. Catat team domain, misalnya `nama-tim.cloudflareaccess.com`.
2. Pada Access controls → Applications, tambah aplikasi **Self-hosted** untuk `mail.example.com`. Lindungi semua path, bukan hanya `/api`.
3. Tambah policy **Allow**, selector **Emails**, lalu isi email yang boleh masuk.
4. Pilih metode login. Untuk pengguna di luar anggota akun Cloudflare, nonaktifkan **Restrict to account members** pada provider Cloudflare — mereka tetap harus lolos Allow policy dan tidak mendapat akses dashboard.
5. Pilih durasi sesi, misalnya 24 jam. Salin **Application Audience (AUD)** dari detail aplikasi.
6. Isi `ACCESS_TEAM_DOMAIN` dan `ACCESS_AUD` di `wrangler.jsonc`, lalu deploy ulang.

Worker memverifikasi tanda tangan JWT, issuer, audience, dan email dari Access. Salah AUD/team domain menghasilkan 403. Workers.dev dan preview URL dinonaktifkan pada template.

## Deploy & email masuk

```sh
npx wrangler d1 migrations apply reshine-mail --remote
npx wrangler deploy
```

Lalu di dashboard, per domain: **Email Routing** → enable (record MX/TXT otomatis) → **Catch-all** → action **Send to a Worker** → pilih worker ini. Panduan resmi: [route emails](https://developers.cloudflare.com/email-service/get-started/route-emails/).

## Uji instalasi

1. Buka hostname web; buat username kustom, misalnya `tespertama`.
2. Kirim email dari layanan lain ke `tespertama@example.com`. Pesan tampil dalam 5 detik. Email yang dikirim sebelum inbox dibuat juga menunggu di dalam.
3. Tutup tab, buka lagi, ketik nama yang sama — inbox kebuka beserta pesan lama.
4. Setelah 30 hari, pesan lama dibersihkan cron.

## Troubleshooting

| Gejala | Pemeriksaan |
| --- | --- |
| Login berhasil tetapi Worker 403 (mode Access) | Cocokkan team domain, AUD, Allow policy, dan email identitas |
| Email tidak masuk | Cek MX, status Email Routing, catch-all Worker, aturan spesifik, ukuran email, batas 50 pesan |
| 429 saat membuat/membuka inbox | Rate limit `INBOX_PER_HOUR` tercapai; naikkan nilainya atau set `0` |
| no such table | Terapkan migrasi pada D1 yang benar (`wrangler d1 migrations apply ... --remote`) |
| Tampilan lama | Hard refresh (Ctrl+Shift+R) setelah deploy |
| Deploy ke akun salah | Periksa `wrangler whoami`, `account_id`, dan `database_id` |

Log Worker: `npx wrangler tail`. Jangan membagikan isi pesan atau identitas pengguna dari log.

## Struktur kode

| File | Isi |
| --- | --- |
| `src/index.js` | API, handler email masuk, cron cleanup |
| `src/policy.js` | Validasi username, batas ukuran email |
| `public/` | Frontend vanilla JS tanpa build step |
| `migrations/` | Skema D1 |
| `scripts/setup.mjs` | Installer otomatis interaktif |
| `test/` | Unit + smoke test (`node --test`) |

Masa simpan pesan (default 30 hari) ada pada konstanta `RETENTION_SECONDS` di `src/index.js`; umur inbox diatur `INBOX_TTL_SECONDS` di vars — keduanya independen.
