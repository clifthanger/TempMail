import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {client, domainName, emails, inspect, configuration, provision} from './setup-lib.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('npm run setup [-- --plan]\nToken: CLOUDFLARE_API_TOKEN atau prompt tersembunyi. Lihat README-AUTO.md.\n--plan: baca resource dan tampilkan rencana tanpa menulis apa pun.');
  process.exit(0);
}
if (args.some(a => a !== '--plan')) throw Error('Opsi tidak dikenal. Gunakan --help.');
const planOnly = args.includes('--plan');
const stateDir = path.join(root, '.setup'), statePath = path.join(stateDir, 'state.json');
const readJson = async p => JSON.parse((await fs.readFile(p, 'utf8')).replace(/^\uFEFF/, ''));
const exists = async p => fs.access(p).then(() => true, () => false);
let rl, secret = process.env.CLOUDFLARE_API_TOKEN || '';
async function hiddenToken() {
  if (!process.stdin.isTTY) throw Error('Untuk mode non-TTY, set CLOUDFLARE_API_TOKEN.');
  process.stdout.write('Cloudflare API token (input disembunyikan): ');
  const muted = new Writable({write(chunk, encoding, callback) {callback();}});
  const prompt = createInterface({input: process.stdin, output: muted, terminal: true});
  try {return (await prompt.question('')).trim();} finally {prompt.close(); process.stdout.write('\n');}
}
async function choose(label, items, describe) {
  if (!items.length) throw Error('Tidak ada ' + label + ' yang dapat diakses token.');
  items.forEach((item, i) => console.log(`${i + 1}. ${describe(item)}`));
  if (items.length === 1) return items[0];
  const index = Number(await rl.question(`Pilih ${label} (nomor): `)) - 1;
  if (!Number.isInteger(index) || !items[index]) throw Error('Pilihan tidak valid.');
  return items[index];
}
async function main() {
  console.log('Reshine Mail — installer Cloudflare\nAutentikasi memakai API token. Token tidak disimpan ke file.');
  secret ||= await hiddenToken();
  if (!secret || /\s/.test(secret)) throw Error('Token kosong/tidak valid.');
  rl = createInterface({input: process.stdin, output: process.stdout});
  const api = client(secret);
  let state = await exists(statePath) ? await readJson(statePath) : {};
  let selection = state.selection;
  if (!selection) {
    const accounts = await api.list('/accounts');
    const account = await choose('akun', accounts, a => `${a.name} (${a.id})`);
    const zones = await api.list('/zones?account.id=' + account.id + '&status=active');
    const zone = await choose('domain aktif', zones, z => z.name);
    const domain = domainName(zone.name);
    console.log(`Web: mail.${domain}; alamat inbox: USERNAME@${domain}`);
    const whitelist = emails(await rl.question('Email login yang diizinkan (pisahkan koma): '));
    selection = {accountId: account.id, zoneId: zone.id, domain, whitelist};
    state = {selection};
  } else {
    console.log('Melanjutkan instalasi dari .setup/state.json.');
    const zone = await api('/zones/' + selection.zoneId);
    if (zone.account.id !== selection.accountId || zone.name !== selection.domain || zone.status !== 'active') throw Error('Domain/akun state tidak lagi cocok atau belum aktif.');
    domainName(selection.domain); emails(selection.whitelist.join(','));
  }
  const found = await inspect(api, selection, state);
  console.log(`\nRENCANA\nAkun: ${selection.accountId}\nDomain email: ${selection.domain}\nWeb: mail.${selection.domain}\nWhitelist: ${selection.whitelist.join(', ')}\nWorker / D1: reshine-mail\nAccess app: ${found.app?.id || 'buat otomatis'}\nTeam: ${found.org?.auth_domain || 'buat otomatis'}\nMX/SPF Cloudflare + catch-all → Worker; cron setiap 5 menit.\nProvider Cloudflare khusus dibuat tanpa batas keanggotaan akun; akses web tetap dibatasi whitelist.\nProvider baru bisa muncul pada aplikasi lain yang mengaktifkan semua identity provider.`);
  const configPath = path.join(root, 'wrangler.jsonc');
  if (await exists(configPath)) console.log('Konfigurasi lokal yang ada akan dicadangkan ke .setup sebelum ditulis ulang.');
  if (planOnly) {console.log('\nMode --plan selesai. Tidak ada perubahan lokal/cloud.'); return;}
  if ((await rl.question('\nKetik domain email di atas untuk menjalankan rencana: ')).trim() !== selection.domain) throw Error('Dibatalkan tanpa perubahan.');
  await fs.mkdir(stateDir, {recursive: true});
  const save = async () => {
    await fs.writeFile(statePath + '.tmp', JSON.stringify(state, null, 2) + '\n', {mode: 0o600});
    await fs.rename(statePath + '.tmp', statePath);
  };
  await save();
  const template = await readJson(path.join(root, 'wrangler.example.jsonc'));
  const run = async commands => {
    // Invoke Node directly: no shell interpolation, works on Windows/macOS/Linux.
    const cli = path.join(root, 'node_modules/wrangler/bin/wrangler.js');
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [cli, ...commands, '--config', configPath], {cwd: root, stdio: 'inherit', env: {...process.env, CLOUDFLARE_API_TOKEN: secret, CLOUDFLARE_ACCOUNT_ID: selection.accountId, CI: 'true', WRANGLER_SEND_METRICS: 'false'}});
      child.once('error', reject); child.once('exit', code => code === 0 ? resolve() : reject(Error(`Wrangler ${commands[0]} gagal (exit ${code}). Jalankan ulang installer untuk melanjutkan.`)));
    });
  };
  await provision({api, selection, state, found, save, run, configure: async (id, org, app) => {
    const config = configuration(template, selection, id, org, app);
    if (await exists(configPath)) await fs.copyFile(configPath, path.join(stateDir, 'wrangler-backup-' + Date.now() + '.jsonc'));
    await fs.writeFile(configPath, JSON.stringify(config, null, 2) + '\n');
    // Only replace the known domain labels, leaving the user's layout/copy intact.
    const htmlPath = path.join(root, 'public/index.html');
    const html = await fs.readFile(htmlPath, 'utf8');
    const updated = html.replace(/@(?:reshine\.my\.id|example\.com)/g, '@' + selection.domain).replace(/RESHINE\.MY\.ID/g, selection.domain.toUpperCase());
    if (updated !== html) {await fs.copyFile(htmlPath, path.join(stateDir, 'index-backup-' + Date.now() + '.html')); await fs.writeFile(htmlPath, updated);}
  }});
}
main().catch(e => {console.error('\nSetup berhenti:', String(e.message).split(secret || '\0').join('[redacted]')); console.error('Resource yang sudah dibuat tidak dihapus. Perbaiki penyebab lalu jalankan ulang. Lihat README-AUTO.md.'); process.exitCode = 1;}).finally(() => rl?.close());
