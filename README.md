# TempMail / Reshine Mail

Temporary email pribadi dengan alamat yang bisa dipakai ulang kapan saja, berjalan di Cloudflare Workers + D1 + Email Routing. Mendukung banyak domain sekaligus (mis. `mail.reshine.my.id`, `mail.klp.my.id`, `mail.hen.my.id`, `mail.craftie.my.id`) dari satu deployment.

## Fitur

- **Alamat kustom** — pilih nama sendiri (1–32 karakter), atau klik "Email baru" untuk nama acak.
- **Buka ulang kapan saja** — tidak ada masa tunggu. Ketik nama yang sama, inbox langsung kebuka lagi; frontend menyimpan riwayat token di browser sehingga buka ulang bekerja bahkan setelah tab ditutup.
- **Email sebelum inbox dibuat tetap diterima (auto-buffer)** — email yang datang ke alamat yang belum pernah dibuat tidak dibounce; ia ditampung maksimal 24 jam dan otomatis muncul begitu inbox dengan alamat yang sama dibuat. Penyimpanan terikat pada alamat penerima persis (lowercase), tidak pernah berpindah ke alamat lain.
- **Retensi 30 hari** — inbox aktif 30 hari (`INBOX_TTL_SECONDS`), pesan di dalamnya tersimpan & terbaca 30 hari. Maksimal 50 pesan per inbox.
- **Deteksi OTP & magic link** — badge `OTP <kode>` muncul langsung di daftar pesan; klik badge untuk menyalin tanpa membuka email. Di dalam preview tersedia tombol "Salin kode" dan "Buka Magic Link" (tab baru).
- **Multi-domain** — satu worker melayani beberapa domain; suffix alamat mengikuti hostname yang dibuka, dan tiap domain adalah inbox yang independen (`nama@a.com` ≠ `nama@b.com`).
- **Dua mode akses** — public (`PUBLIC_ENABLED=true`, tanpa login) atau private (Cloudflare Access; inbox terikat ke akun dan tidak bisa diambil orang lain).
- **Kebersihan otomatis** — cron workers membersihkan pesan >30 hari, inbox ownerless yang expired, dan rate-limit entries.

## API (ringkas)

| Endpoint | Keterangan |
|---|---|
| `POST /api/inboxes` | Buat / klaim ulang inbox `{ "alias": "nama" }` → `{ id, address, token, expires_at }`. Token = bukti kepemilikan, simpan. |
| `GET /api/inboxes/:id/messages` | Daftar pesan (header `Authorization: Bearer <token>`). |
| `DELETE /api/inboxes/:id` | Hapus semua pesan, alamat tetap aktif. |

## Mulai cepat

```sh
git clone https://github.com/clifthanger/TempMail.git
cd TempMail/reshine-mail
npm ci
npm run setup
```

Installer otomatis membuat D1, migrations, secret, dan deploy. Pilih akun/domain aktif dan masukkan email whitelist; resource lainnya memakai nama default.

- **[Panduan manusia](reshine-mail/README.md)** — instalasi manual, konfigurasi, penggunaan, pengembangan.
- **[Panduan agen](reshine-mail/docs/AGENT-DEPLOY.md)** — daftar perintah siap-eksekusi untuk AI agent yang meng-install ke Cloudflare Workers end-to-end, termasuk izin API token yang dibutuhkan dan cara verifikasi hasil deploy.

## Struktur

```
reshine-mail/
├── src/index.js          # Worker: API + email handler + cron
├── src/policy.js         # Normalisasi alias, validasi, konstanta
├── public/               # Frontend (vanilla JS, tanpa build step)
├── migrations/           # Skema D1
├── scripts/setup.mjs     # Installer otomatis interaktif
└── test/                 # Unit + smoke test (node --test)
```
