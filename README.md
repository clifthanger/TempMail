# TempMail / Reshine Mail

Temporary email pribadi dengan alamat yang dapat dipakai ulang, berjalan di Cloudflare Workers, D1, Email Routing, dan Access. Tiap pesan tersedia selama satu jam.

## Mulai

```sh
git clone https://github.com/clifthanger/TempMail.git
cd TempMail/reshine-mail
npm ci
npm run setup
```

Installer memerlukan Cloudflare API token dengan izin yang sesuai. Pilih akun/domain aktif dan masukkan email whitelist; resource lainnya memakai nama default.

- [Panduan instalasi otomatis dan izin API token](reshine-mail/README-AUTO.md)
- [Panduan manual, penggunaan, dan pengembangan](reshine-mail/README.md)

Untuk membaca rencana tanpa mengubah resource: `npm run setup -- --plan`.

Tes installer memakai API tiruan dan belum menggantikan pengujian deploy pada akun baru serta pengiriman email uji. Jangan unggah token atau konfigurasi produksi ke repository.
