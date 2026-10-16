export const RESOURCE = 'reshine-mail';
export function domainName(value) {
  const name = value.trim().toLowerCase().replace(/\.$/, '');
  if (name.length > 253 || !name.includes('.') || !name.split('.').every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s))) throw Error('Domain tidak valid. Masukkan domain saja, tanpa https:// atau path.');
  return name;
}
export function emails(value) {
  const list = [...new Set(value.split(/[,\s]+/).filter(Boolean).map(s => s.toLowerCase()))];
  if (!list.length || list.some(s => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s))) throw Error('Isi minimal satu email whitelist yang valid.');
  return list;
}
export function client(secret, fetcher = fetch) {
  async function request(path, method = 'GET', body) {
    const response = await fetcher('https://api.cloudflare.com/client/v4' + path, {
      method, signal: AbortSignal.timeout(30000),
      headers: {Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json'},
      ...(body === undefined ? {} : {body: JSON.stringify(body)})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      // Do not log request headers, credentials, or whole API responses.
      const message = (data.errors || []).map(e => `${e.code}: ${e.message}`).join('; ').split(secret).join('[redacted]');
      const error = Error(`${method} ${path.split('?')[0]} (${response.status}): ${message || 'Cloudflare API gagal'}`);
      error.status = response.status;
      throw error;
    }
    return data;
  }
  const api = async (...args) => (await request(...args)).result;
  api.list = async path => {
    const all = [];
    for (let page = 1; ; page++) {
      const data = await request(path + (path.includes('?') ? '&' : '?') + `per_page=50&page=${page}`);
      if (!Array.isArray(data.result)) throw Error('List API bukan array: ' + path);
      all.push(...data.result);
      if (!data.result_info || data.result.length < 50 || (data.result_info.total_pages && page >= data.result_info.total_pages)) return all;
    }
  };
  api.optional = async path => {try {return await api(path);} catch(e) {if(e.status === 404) return null; throw e;}};
  return api;
}
export async function inspect(api, selection, state = {}) {
  const {accountId, zoneId, domain} = selection;
  const a = `/accounts/${accountId}`, z = `/zones/${zoneId}`;
  const [dbs, workers, apps, providers, org, mx, hostRecords, catchAll, routing, domains, rules] = await Promise.all([
    api.list(a + '/d1/database'), api.list(a + '/workers/scripts'), api.list(a + '/access/apps'),
    api.list(a + '/access/identity_providers'), api.optional(a + '/access/organizations'),
    api.list(z + '/dns_records?type=MX'), api.list(z + '/dns_records?name=' + encodeURIComponent('mail.' + domain)),
    api.optional(z + '/email/routing/rules/catch_all'), api(z + '/email/routing'), api.list(a + '/workers/domains'), api.list(z + '/email/routing/rules')
  ]);
  const db = dbs.find(d => d.name === RESOURCE), worker = workers.find(w => w.id === RESOURCE);
  const app = apps.find(p => p.domain === 'mail.' + domain);
  if (db && db.uuid !== state.databaseId) throw Error('Database reshine-mail sudah ada dan bukan milik state installer ini. Gunakan panduan manual atau akun baru.');
  if (worker && !state.workerClaimed) throw Error('Worker reshine-mail sudah ada. Installer menolak menimpa Worker yang bukan miliknya.');
  if (app && app.id !== state.appId) throw Error('Hostname sudah memiliki aplikasi Access. Gunakan panduan manual.');
  if (apps.some(p => p.domain?.startsWith('mail.' + domain + '/'))) throw Error('Ada aplikasi Access pada subpath hostname ini. Tinjau manual terlebih dahulu.');
  if (mx.some(r => r.name === domain && !/\.mx\.cloudflare\.net\.?$/i.test(r.content))) throw Error('Domain memakai MX layanan lain. Installer tidak mengganti layanan email yang sudah ada.');
  if (catchAll?.enabled && !catchAll.actions?.every(r => r.type === 'worker' && r.value?.length === 1 && r.value[0] === RESOURCE)) throw Error('Catch-all aktif mengarah ke tujuan lain. Installer tidak menimpanya.');
  if (rules.some(r => r.enabled && r.matchers?.some(m => m.type === 'literal'))) throw Error('Ada aturan routing alamat spesifik yang aktif. Tinjau manual terlebih dahulu agar tidak mengalihkan pesan dari inbox.');
  const ownedHost = domains.find(d => d.hostname === 'mail.' + domain);
  if ((hostRecords.length || ownedHost) && (!state.workerClaimed || ownedHost?.service !== RESOURCE)) throw Error('Hostname web sudah dipakai. Installer menolak mengganti DNS/custom domain yang bukan miliknya.');
  if (worker) {
    const secrets = await api(a + `/workers/scripts/${RESOURCE}/secrets`);
    if (secrets.some(s => s.name === 'DEV_LOCAL')) throw Error('Hapus secret DEV_LOCAL dari Worker produksi sebelum melanjutkan.');
  }
  return {db, worker, app, providers, org, routing, catchAll};
}
export function configuration(template, selection, databaseId, org, app) {
  if (!databaseId || !org?.auth_domain || !app?.aud) throw Error('Database ID, team domain, atau AUD kosong.');
  const config = structuredClone(template);
  config.name = RESOURCE;
  config.account_id = selection.accountId;
  config.routes = [{pattern: 'mail.' + selection.domain, custom_domain: true}];
  config.vars.MAIL_DOMAIN = selection.domain;
  config.vars.ACCESS_TEAM_DOMAIN = org.auth_domain;
  config.vars.ACCESS_AUD = app.aud;
  config.vars.PUBLIC_ENABLED = 'false';
  delete config.vars.DEV_LOCAL;
  config.d1_databases[0].database_id = databaseId;
  config.d1_databases[0].database_name = RESOURCE;
  return config;
}
export async function provision({api, selection, state, found, save, configure, run, log = console.log}) {
  const a = `/accounts/${selection.accountId}`, z = `/zones/${selection.zoneId}`;
  let org = found.org;
  if (!org) {
    log('Membuat organisasi Access…');
    org = await api(a + '/access/organizations', 'POST', {name: 'Reshine Mail'});
  }
  // A dedicated provider avoids weakening other apps that select a different provider.
  let provider = found.providers.find(p => p.id === state.providerId);
  if (!provider) {
    log('Membuat provider login Cloudflare khusus installer…');
    provider = await api(a + '/access/identity_providers', 'POST', {name: 'Reshine Mail Login', type: 'cloudflare', config: {restrict_to_account_members: false}});
    state.providerId = provider.id; await save();
  } else if (provider.type !== 'cloudflare' || provider.config?.restrict_to_account_members !== false) {
    throw Error('Provider installer berubah. Periksa pengaturan identity provider sebelum melanjutkan.');
  }
  let app = found.app;
  if (!app) {
    log('Membuat aplikasi Access…');
    app = await api(a + '/access/apps', 'POST', {name: 'Reshine Mail Private', domain: 'mail.' + selection.domain, type: 'self_hosted', session_duration: '24h', allowed_idps: [provider.id], auto_redirect_to_identity: true, http_only_cookie_attribute: true});
    state.appId = app.id; await save();
  }
  const policiesPath = a + `/access/apps/${app.id}/policies`;
  const policies = await api.list(policiesPath);
  if (policies.some(p => p.id !== state.policyId)) throw Error('Aplikasi memiliki policy di luar state installer. Tinjau manual agar tidak memperluas akses.');
  const policy = {name: 'Reshine whitelist', decision: 'allow', precedence: 1, include: selection.whitelist.map(email => ({email: {email}})), exclude: [], require: []};
  const savedPolicy = await api(policiesPath + (state.policyId ? '/' + state.policyId : ''), state.policyId ? 'PUT' : 'POST', policy);
  state.policyId = savedPolicy.id; await save();
  // Reconcile owned app login settings, including on a resumed run.
  app = await api(a + '/access/apps/' + app.id, 'PUT', {name: 'Reshine Mail Private', domain: 'mail.' + selection.domain, type: 'self_hosted', session_duration: '24h', allowed_idps: [provider.id], auto_redirect_to_identity: true, http_only_cookie_attribute: true});
  let db = found.db;
  if (!db) {
    log('Membuat D1…');
    db = await api(a + '/d1/database', 'POST', {name: RESOURCE});
    state.databaseId = db.uuid; await save();
  }
  await configure(db.uuid, org, app);
  log('Menerapkan migrasi dan deploy Worker…');
  await run(['d1', 'migrations', 'apply', 'DB', '--remote']);
  // Claim intent before deploy so a completed upload followed by CLI failure can resume.
  state.workerClaimed = true; await save();
  await run(['deploy']);
  if (!found.routing.enabled || found.routing.status !== 'ready') {
    log('Mengaktifkan Email Routing dan MX/SPF…');
    await api(z + '/email/routing/dns', 'POST');
  }
  log('Menghubungkan catch-all ke Worker…');
  await api(z + '/email/routing/rules/catch_all', 'PUT', {name: 'Reshine Mail', enabled: true, matchers: [{type: 'all'}], actions: [{type: 'worker', value: [RESOURCE]}]});
  const routing = await api(z + '/email/routing');
  const rule = await api(z + '/email/routing/rules/catch_all');
  if (!routing.enabled || routing.status !== 'ready' || !rule.enabled || !rule.actions?.some(r => r.type === 'worker' && r.value?.includes(RESOURCE))) throw Error('Deploy selesai tetapi Email Routing belum ready. Periksa dashboard, lalu jalankan ulang installer.');
  state.completedAt = new Date().toISOString(); await save();
  log(`Selesai: https://mail.${selection.domain}\nLogin, buat nama kustom, lalu kirim email uji dari layanan lain.`);
}
