# Agent Deploy Guide — TempMail di Cloudflare Workers

> ## Super prompt untuk agent
>
> Salin prompt ini ke AI agent (Claude, Codex, Hermes, Cursor, dll) untuk meng-install TempMail ke akun Cloudflare dari nol:
>
> ```
> Baca dan pahami https://github.com/clifthanger/TempMail/blob/main/reshine-mail/docs/AGENT-DEPLOY.md.
> Clone repo https://github.com/clifthanger/TempMail lalu install aplikasinya ke akun Cloudflare saya
> mengikuti dokumen tersebut TEPAT urutan langkahnya. Detail yang saya set:
> - Domain utama: CONTOH.COM (sudah Active di akun Cloudflare saya)
> - Domain tambahan (opsional): –
> - Mode: PUBLIC_ENABLED=true (temp-mail publik)
> - Nama worker: reshine-mail
> - CLOUDFLARE_API_TOKEN sudah tersedia di environment; JANGAN menuliskannya ke file manapun.
> Selesai setelah verifikasi lolos: buat inbox = 201, klaim ulang alamat sama tanpa token = 200 reusable,
> cron terdaftar. Laporkan URL hasil, version ID, dan hasil tiap langkah verifikasi.
> ```
>
> (Untuk mode private Access, ganti `PUBLIC_ENABLED=true` dengan `false` dan beri tahu agent untuk mengikuti bagian Access di dokumen ini.)

> Dokumen ini ditulis untuk **AI agent** (Claude, Codex, Hermes, dsb.) yang ditugaskan meng-install TempMail ke Cloudflare Workers end-to-end. Semua perintah di bawah siap dieksekusi lewat shell. Panduan manusia ada di [README utama](../../README.md) dan [README.md](../README.md).

## Prasyarat

0. **Domain sudah aktif di akun Cloudflare.** Untuk akun yang benar-benar kosong: beli/pindahkan domain dulu (Dashboard → Add a domain → ikuti petunjuk nameserver → tunggu status **Active**, bisa 5 menit–24 jam). Semua langkah di bawah butuh zone yang sudah Active. Kalau belum ada domain sama sekali, beli dulu (Registrar Cloudflare bisa langsung aktif).
1. Node.js ≥ 22 (`node --version`), npm, git.
2. **Cloudflare API Token** dengan izin berikut (buat di dashboard → My Profile → API Tokens):

| Permission | Scope | Untuk |
|---|---|---|
| Workers Scripts | Edit | deploy worker |
| Account Settings | Read | resolve account_id |
| D1 | Edit | buat database & apply migrations |
| Workers Custom Domains / Zones | Edit | custom domain routes |
| Zone → Email Routing Addresses | Edit | catch-all rule |
| Zone → Zone Settings | Read | verifikasi zone |

Export token:

```sh
export CLOUDFLARE_API_TOKEN="TOKEN_DI_SINI"
```

## Langkah deploy (urut, jangan ditukar)

```sh
# 0. Clone & dependensi
git clone https://github.com/clifthanger/TempMail.git
cd TempMail/reshine-mail
npm ci

# 1. Verifikasi token & dapatkan account_id
npx wrangler whoami

# 2. Salin config
cp wrangler.example.jsonc wrangler.jsonc
# EDIT wrangler.jsonc: name, account_id (dari wrangler whoami),
# routes[].pattern (mis. mail.domainlu.com), vars MAIL_DOMAIN & MAIL_DOMAINS,
# d1_databases.database_id (diisi setelah step 3)

# 3. Buat database D1 dan catat database_id dari outputnya
npx wrangler d1 create reshine-mail

# 4. Apply migrations (skema inboxes/messages/rate_limits)
npx wrangler d1 migrations apply reshine-mail --remote

# 5. Deploy worker (routes + assets + cron ikut dari wrangler.jsonc)
npx wrangler deploy
```

## Konfigurasi penting (di `wrangler.jsonc` → `vars`)

| Var | Default saran | Arti |
|---|---|---|
| `MAIL_DOMAIN` | domain utama | fallback suffix alamat |
| `MAIL_DOMAINS` | daftar dipisah koma | semua domain yang dilayani; suffix mengikuti hostname `mail.<domain>` yang dibuka |
| `INBOX_TTL_SECONDS` | `2592000` | umur inbox (30 hari) |
| `INBOX_PER_HOUR` | `0` | rate limit buat-inbox per IP/jam; 0 = off |
| `PUBLIC_ENABLED` | `true` untuk temp-mail publik, `false` untuk mode private Access | mode akses |

Mode private (opsional): buat aplikasi Access dulu — Dashboard → Zero Trust → Access → Applications → Add self-hosted app (domain: `mail.domainlu.com`, policy: Allow untuk email lu) → copy **AUD tag** dari halaman aplikasi → isi `ACCESS_TEAM_DOMAIN` (mis. `<team>.cloudflareaccess.com`) dan `ACCESS_AUD` di vars. Tanpa dua var ini, mode private tidak aktif dan worker menolak request kecuali `PUBLIC_ENABLED=true`.

## Email Routing (wajib, per domain)

Untuk **setiap** domain di `MAIL_DOMAINS`, buat catch-all lewat API atau dashboard:

```sh
ZONE_ID=$(npx wrangler zones list --json | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const z=JSON.parse(d).find(z=>z.name==='DOMAINLU.COM');console.log(z.id)})")

curl -s -X PUT "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/email/routing/rules" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  -d '{"actions":[{"type":"worker","value":["reshine-mail"]}],"matchers":[{"field":"to","type":"all"}],"name":"tempmail catch-all","enabled":true}'
```

Pastikan MX dan SPF mengarah ke Cloudflare (Email Routing → Settings → Enable).

## Verifikasi (jangan di-skip)

```sh
# 1. Worker hidup & assets ter-serve
curl -sI https://mail.domainlu.com/ | head -1

# 2. Buat inbox → harus 201 + token
curl -s -X POST https://mail.domainlu.com/api/inboxes \
  -H "Origin: https://mail.domainlu.com" -H "Content-Type: application/json" \
  -d '{"alias":"smoketest1"}'

# 3. Klaim ulang alamat sama TANPA token → harus 200 reusable (bukan 409)
curl -s -X POST https://mail.domainlu.com/api/inboxes \
  -H "Origin: https://mail.domainlu.com" -H "Content-Type: application/json" \
  -d '{"alias":"smoketest1"}'

# 4. Cron terdaftar
npx wrangler deployments list | tail -5
```

E2E email delivery butuh email masuk nyata: kirim dari akun eksternal ke `smoketest1@domainlu.com`, lalu `GET /api/inboxes/<id>/messages` dengan Bearer token dari step 2. Email yang datang **sebelum** inbox dibuat juga boleh — auto-buffer menyimpannya sampai 24 jam.

## Juga jangan

- **Jangan** jalankan `wrangler d1 execute` dengan token yang tidak punya permission D1 — akan gagal `7403`. Jika hanya butuh deploy ulang worker (tanpa perubahan skema), token Workers-only cukup.
- **Jangan** deploy dari repo yang berbeda dengan yang live tanpa diff dulu. Ambil worker live: `curl -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" https://api.cloudflare.com/client/v4/accounts/<acc>/workers/scripts/<name>` (respons multipart; bandingkan modul utamanya). Live version selalu menang atas asumsi repo.
- **Jangan** ubah skema D1 tanpa migration file baru di `migrations/`. Status quo desain: semua fitur baru harus bisa jalan dengan tabel `inboxes`/`messages`/`rate_limits` yang ada (contoh: buffering email pakai sentinel `owner_key='auto'`, bukan tabel baru).
- Rollback: simpan snapshot source sebelum edit, dan `npx wrangler rollback` dari output `deployments list` bila deploy baru bermasalah.

## Perilaku by design (bukan bug, tidak perlu "diperbaiki")

1. **Tidak ada masa tunggu klaim** — inbox public aktif boleh dibuka ulang siapa pun yang tahu nama alamatnya; token di browser adalah bukti kepemilikan.
2. **Retensi 30 hari** — `RETENTION_SECONDS=2592000` di `src/index.js` dan `INBOX_TTL_SECONDS=2592000` di vars.
3. **Auto-buffer 24 jam** untuk email ke alamat yang belum dibuka, di-key exact lowercase address.
4. Maks. 50 pesan per inbox; pesan ke-51 tidak disimpan.
5. Multi-domain: `mailDomainFor()` memilih suffix dari hostname, dibatasi `MAIL_DOMAINS`.
