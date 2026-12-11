# Reshine Mail — instalasi otomatis

Installer interaktif untuk memasang project ini pada akun Cloudflare dan domain milik sendiri. Ditulis dalam JavaScript/Node.js, berjalan di Windows, macOS, dan Linux. Untuk langkah manual lihat [README.md](README.md).

## Mulai cepat

Install Git dan Node.js 22+ yang didukung Wrangler, lalu:

```sh
git clone https://github.com/clifthanger/TempMail.git
cd TempMail/reshine-mail
npm ci
npm run setup
```

Jalankan dari folder yang berisi `package.json`. Jika project ada di subfolder, masuk ke `reshine-mail` terlebih dahulu. Di Windows PowerShell, gunakan `npm.cmd` bila `npm.ps1` ditolak execution policy.

Installer meminta API token secara tersembunyi, menampilkan akun/domain aktif yang dapat diakses, lalu meminta email whitelist. Sebelum perubahan, installer menampilkan rencana dan meminta pengguna mengetik domain tujuan. Tidak perlu mengisi App ID, AUD, Database ID, atau Zone ID secara manual.

**Login Cloudflare di browser saja belum cukup untuk otomatisasi ini.** OAuth `wrangler login` tidak menyediakan semua izin Access yang diperlukan. Login ke dashboard untuk membuat API token satu kali; installer dan Wrangler kemudian memakai token yang sama. Password Cloudflare tidak pernah diminta installer.

## Persiapan Cloudflare dan API token

1. Tambahkan domain ke Cloudflare, arahkan nameserver, dan tunggu status **Active**. Installer hanya memilih zone aktif yang sudah ada; tidak membeli atau memindahkan domain.
2. Gunakan domain yang belum dipakai email lain dan hostname `mail.DOMAIN` yang belum digunakan.
3. Login ke [Cloudflare API Tokens](https://dash.cloudflare.com/profile/api-tokens), pilih **Create Custom Token**.
4. Batasi resource ke akun dan zone yang akan dipakai, lalu berikan izin berikut. Dashboard dapat memakai label **Edit** sebagai padanan API **Write**.

| Scope | Izin |
| --- | --- |
| Account | Account Settings — Read (daftar akun) |
| Account | Workers Scripts — Edit |
| Account | D1 — Edit |
| Account | Access: Apps and Policies — Edit |
| Account | Access: Organizations, Identity Providers, and Groups — Edit |
| Zone | Zone — Read |
| Zone | DNS — Edit |
| Zone | Zone Settings — Edit (aktivasi DNS Email Routing) |
| Zone | Email Routing Rules — Edit |
| Zone | Workers Routes — Edit |

Token harus dapat membaca resource selain membuat/mengeditnya. Jika menerima 403, periksa izin dan cakupan akun/zone. Nama izin mengikuti dokumentasi Cloudflare saat panduan dibuat; API akan menunjukkan endpoint yang ditolak.

Jika Cloudflare meminta onboarding/ketentuan paket Zero Trust di dashboard, selesaikan dahulu. Installer mencoba membuat organisasi Access saat endpoint organisasi mengembalikan 404; kegagalan lain dihentikan, bukan dianggap organisasi belum ada.

Token hanya berada dalam memori proses dan environment child Wrangler, tidak disimpan dalam state atau konfigurasi. Alternatif prompt, set `CLOUDFLARE_API_TOKEN` melalui secret manager/environment sesi sebelum menjalankan installer. Jangan simpan token dalam source, `.json`, command yang akan dibagikan, atau README.

## Input dan default

| Nilai | Sumber/default |
| --- | --- |
| Akun | Pilih dari daftar API; otomatis bila hanya satu |
| Domain email | Pilih domain aktif; contoh `example.com` |
| Email whitelist | Input pengguna, dipisahkan koma |
| URL web | `https://mail.example.com` |
| Worker | `reshine-mail` |
| Database D1 | `reshine-mail` |
| Binding D1/assets | `DB` / `ASSETS` |
| Access app | `Reshine Mail Private` |
| Access policy | `Reshine whitelist` |
| Login provider | Cloudflare, provider khusus `Reshine Mail Login` |
| Sesi login | 24 jam |
| Masa simpan pesan | 30 hari (maks. 50 pesan per inbox) |
| Cleanup | Cron setiap 5 menit |

Email whitelist adalah **email akun login Cloudflare**, misalnya Gmail pengguna. Itu berbeda dengan alamat temporary `test@example.com`. Username temporary dibuat di web setelah instalasi, bukan sebagai resource Cloudflare terpisah. Karena itu tidak perlu menanyakan username inbox di installer.

Provider baru memakai `restrict_to_account_members: false` agar pengguna whitelist tidak perlu menjadi anggota dashboard akun pemilik. Aplikasi ini hanya menerima provider khusus tersebut dan policy whitelist. Installer tidak mengubah provider lama. Perhatikan: provider baru dapat tampil pada aplikasi Access lain yang disetel menerima semua identity provider. Jika akun sudah punya konfigurasi SSO kompleks, tinjau mode rencana terlebih dahulu.

Nama resource sengaja seragam: installer mendukung satu instalasi default per akun. Untuk beberapa layanan dalam satu akun, gunakan konfigurasi manual dengan nama berbeda.

## Flow otomatis

1. Autentikasi API token dan pilih akun/domain.
2. Baca resource serta periksa benturan Worker, database, hostname, Access, MX, dan catch-all.
3. Tampilkan rencana. Sampai tahap ini tidak ada perubahan.
4. Setelah pengguna mengetik domain, simpan state lokal.
5. Buat organisasi Access bila belum ada, provider login khusus, aplikasi, dan policy whitelist; baca App ID/AUD otomatis.
6. Buat D1 dan baca UUID database.
7. Tulis `wrangler.jsonc` dari template, cadangkan konfigurasi lama, dan sesuaikan label domain pada HTML bawaan.
8. Jalankan migrasi remote dan deploy Worker beserta assets, custom domain, serta cron.
9. Aktifkan Email Routing dengan MX/SPF Cloudflare dan arahkan catch-all ke Worker.
10. Baca ulang status Email Routing/catch-all. Cetak URL jika status ready.

Layanan tetap memakai `PUBLIC_ENABLED=false`; Access disiapkan sebelum Worker dipublikasikan. Domain/alamat yang tertera pada HTML bawaan diperbarui tanpa mengganti layout. Teks domain hasil kustomisasi bebas mungkin perlu diedit sendiri.

Installer memakai REST API resmi dan Wrangler yang terpasang melalui `npm ci`. Tidak membaca file OAuth internal Wrangler dan tidak bergantung pada path profil Windows.

## Lihat rencana tanpa deploy

```sh
npm run setup -- --plan
```

Mode ini tetap perlu token dan membaca Cloudflare, tetapi tidak menulis konfigurasi, state, DNS, atau resource cloud. Untuk bantuan:

```sh
npm run setup -- --help
```

## Bila gagal / menjalankan ulang

Jalankan kembali:

```sh
npm run setup
```

File `.setup/state.json` menyimpan pilihan akun/domain, whitelist, dan ID resource yang dibuat. Installer membaca resource terbaru, menggunakan kembali resource yang tercatat, dan mengulang migrasi/deploy yang aman dijalankan ulang. Token diminta lagi bila tidak tersedia di environment. State serta backup dikecualikan dari Git.

Tidak ada rollback otomatis: resource yang berhasil dibuat tetap tersedia saat langkah berikutnya gagal. Ini mencegah kehilangan database atau konfigurasi yang sudah berjalan. Jika koneksi putus tepat setelah Cloudflare membuat resource tetapi sebelum ID tersimpan, installer dapat mendeteksi nama bentrok dan berhenti. Tinjau resource di dashboard dan selesaikan/recover secara manual; jangan menghapus database berisi data demi mengulang setup.

Installer menolak menimpa Worker/database/Access yang sudah ada tanpa state kepemilikan. Jadi **jangan menjalankannya untuk mengambil alih instalasi manual lama**, termasuk instalasi produksi awal project. Gunakan README manual untuk instalasi tersebut. Jangan mengedit state sembarangan untuk melewati pemeriksaan benturan.

Pada akun baru yang berbeda, gunakan clone/folder bersih agar state instalasi lama tidak tercampur. Untuk mengganti whitelist setelah instalasi, kelola policy melalui dashboard. Menjalankan ulang installer akan menyelaraskan policy ke whitelist yang tersimpan dalam state; perbarui `selection.whitelist` di state hanya bila memang ingin menyelaraskan daftar baru dan tinjau rencana sebelum lanjut.

## Uji setelah selesai

1. Buka URL dalam incognito: pastikan muncul login Access.
2. Login menggunakan akun Cloudflare yang emailnya masuk whitelist.
3. Klik Nama kustom dan buat misalnya `test`.
4. Kirim email dari Gmail/layanan lain ke `test@DOMAIN`. Email yang datang sebelum inbox dibuat juga diterima (auto-buffer, ditampung sampai 24 jam).
5. Periksa pesan masuk. Alamat bisa dibuka ulang dengan identitas login yang sama, sementara pesan tersimpan 30 hari.

Status ready dari API belum membuktikan SMTP end-to-end; pengiriman email uji tetap perlu dilakukan. DNS dan sertifikat custom domain mungkin membutuhkan waktu propagasi. Jika wizard Email Routing meminta verifikasi destination address atau persetujuan lain, selesaikan di dashboard lalu jalankan ulang. Installer tidak dapat mengotomatisasi verifikasi kepemilikan email dari mailbox luar.

## Pengembangan dan deploy berikutnya

Installer untuk provisioning awal dan recovery. Untuk edit rutin:

```sh
# Lokal: siapkan .dev.vars dari .dev.vars.example dahulu
npm run db:local
npm run dev
```

Deploy berikutnya dengan `npm run deploy` dan autentikasi Wrangler yang sesuai (API token environment atau `wrangler login`). Jika ada migrasi baru, terapkan `npm run db:remote`. Jangan set `DEV_LOCAL=true` pada produksi. Installer menolak secret produksi bernama `DEV_LOCAL` pada Worker yang dipakainya.

## File dan pengujian

- `scripts/setup.mjs`: CLI, prompt, state lokal, pemanggilan Wrangler.
- `scripts/setup-lib.mjs`: API client, preflight, provisioning, pembentukan konfigurasi.
- `test/setup.test.mjs`: pengujian API tiruan; tidak memakai token atau menghubungi Cloudflare.
- `wrangler.example.jsonc`: template publik.
- `.setup/`: state dan backup privat lokal, tidak diunggah Git.

```sh
npm run test:setup
```

Tes mencakup validasi input, preflight tanpa mutasi, penolakan resource/MX bentrok, urutan provisioning, lanjut setelah kegagalan migrasi, whitelist, pagination, serta penyamaran token pada error. Tetap diperlukan uji integrasi pada akun baru untuk memastikan permission/paket dan perilaku API aktual; tes tiruan tidak menjamin semua akun Cloudflare memiliki entitlement yang sama.

## Referensi resmi

- [Cloudflare sebagai identity provider](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/cloudflare/)
- [Organisasi Access](https://developers.cloudflare.com/api/resources/zero_trust/subresources/organizations/methods/create/)
- [Aplikasi Access](https://developers.cloudflare.com/api/resources/zero_trust/subresources/access/subresources/applications/methods/create/)
- [Aktivasi DNS Email Routing](https://developers.cloudflare.com/api/resources/email_routing/subresources/dns/methods/create/)
- [Catch-all](https://developers.cloudflare.com/api/resources/email_routing/subresources/rules/subresources/catch_alls/methods/update/)
