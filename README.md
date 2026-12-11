# TempMail

Temporary email self-hosted di Cloudflare Workers + D1 + Email Routing. Alamat bisa dipakai ulang kapan saja, mendukung banyak domain dari satu deployment, deteksi OTP & magic link otomatis.

> Instalasi paling gampang: pakai AI agent. Kirim prompt ini ke agent lu (Claude, Codex, Hermes, dll):
> *"Baca `reshine-mail/docs/AGENT-DEPLOY.md` di https://github.com/clifthanger/TempMail, lalu install ke akun Cloudflare saya. Domain: `contoh.com`. Ikuti semua langkah dan verifikasi sampai selesai."*
>
> Mau manual? Ikuti panduan copas di bawah.

## Fitur

- Alamat kustom 1–32 karakter, dibuka ulang kapan saja tanpa masa tunggu
- Email yang datang sebelum inbox dibuat tetap diterima (auto-buffer 24 jam)
- Inbox & pesan tersimpan 30 hari, maks. 50 pesan per inbox
- Badge `OTP <kode>` di daftar pesan — klik untuk salin; tombol "Buka Magic Link" di preview
- Multi-domain: satu worker melayani `MAIL_DOMAINS`, suffix alamat mengikuti hostname yang dibuka
- Public mode (tanpa login) atau private (Cloudflare Access)

## Instalasi manual (copas)

Prasyarat: Node.js 22+, git, akun Cloudflare dengan **domain yang sudah Active**, dan [API token](https://dash.cloudflare.com/profile/api-tokens) dengan izin: Workers Scripts (Edit), D1 (Edit), Zone (Read), DNS (Edit), Email Routing Rules (Edit), Workers Routes (Edit), Zone Settings (Edit).

```sh
# 1. Clone & install dependensi
git clone https://github.com/clifthanger/TempMail.git
cd TempMail/reshine-mail
npm ci

# 2. Login Cloudflare & lihat account_id
npx wrangler login
npx wrangler whoami

# 3. Salin config, lalu edit (lihat tabel di bawah)
cp wrangler.example.jsonc wrangler.jsonc

# 4. Buat database D1 — catat database_id dari outputnya
npx wrangler d1 create reshine-mail

# 5. Isi database_id di wrangler.jsonc, lalu apply migrations
npx wrangler d1 migrations apply reshine-mail --remote

# 6. Deploy
npx wrangler deploy
```

Yang diedit di `wrangler.jsonc`:

| Bagian | Isi |
| --- | --- |
| `account_id` | dari `wrangler whoami` |
| `routes[0].pattern` | hostname web, mis. `mail.contoh.com` |
| `vars.MAIL_DOMAIN` | domain email, mis. `contoh.com` |
| `vars.MAIL_DOMAINS` | semua domain yang dilayani, dipisah koma |
| `vars.PUBLIC_ENABLED` | `"true"` = temp-mail publik tanpa login; `"false"` = private via Cloudflare Access |
| `d1_databases[0].database_id` | hasil langkah 4 |

Bila ingin lebih dari satu domain, tambahkan juga route `{ "pattern": "mail.domain2.com", "custom_domain": true }` dan masukkan domainnya ke `MAIL_DOMAINS`.

## Aktifkan email masuk

Untuk **setiap** domain:

1. Dashboard Cloudflare → pilih domain → **Email Routing**.
2. **Enable Email Routing** → ikuti wizard (record MX/TXT dibuat otomatis).
3. Aturan **Catch-all** → action **Send to a Worker** → pilih worker yang tadi dideploy.
4. Untuk private mode: buat aplikasi **Cloudflare Access (Self-hosted)** untuk hostname web, lalu isi `ACCESS_TEAM_DOMAIN` dan `ACCESS_AUD` di `wrangler.jsonc` dan deploy ulang.

## Uji

1. Buka `https://mail.contoh.com` → buat inbox, mis. `tespertama`.
2. Kirim email dari Gmail/layanan lain ke `tespertama@contoh.com`.
3. Pesan muncul dalam 5 detik (auto-refresh). Email yang dikirim sebelum inbox dibuat juga sudah menunggu di dalam.
4. Buka ulang nama yang sama kapan pun — inbox kebuka lagi beserta pesan lama.

Kalau email tidak masuk: cek status Email Routing, catch-all sudah menunjuk ke worker, dan MX terpasang. Debug log: `npx wrangler tail`.

## Pengembangan lokal (opsional)

```sh
cp .dev.vars.example .dev.vars   # berisi DEV_LOCAL=true
npm run db:local
npm run dev                      # http://127.0.0.1:8787
```

Data D1 lokal terpisah dari produksi. Tes: `node --test` (smoke test butuh server dev hidup).

## Instalasi otomatis (alternatif)

`npm run setup` menjalankan installer interaktif (buat Access, DNS, deploy sekali jalan). Panduannya: [README-AUTO.md](reshine-mail/README-AUTO.md).
