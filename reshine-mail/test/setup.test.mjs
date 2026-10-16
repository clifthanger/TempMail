import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {client, domainName, emails, inspect, configuration, provision} from '../scripts/setup-lib.mjs';

const selection = {accountId: 'account', zoneId: 'zone', domain: 'example.com', whitelist: ['owner@example.net']};
function fake() {
  const calls = [], resources = {
    '/accounts/account/d1/database': [], '/accounts/account/workers/scripts': [],
    '/accounts/account/access/apps': [], '/accounts/account/access/identity_providers': [],
    '/accounts/account/access/organizations': {auth_domain: 'team.cloudflareaccess.com'},
    '/zones/zone/dns_records?type=MX': [], '/zones/zone/dns_records?name=mail.example.com': [],
    '/zones/zone/email/routing/rules/catch_all': {enabled: false},
    '/zones/zone/email/routing': {enabled: false, status: 'unconfigured'}, '/accounts/account/workers/domains': [],
    '/zones/zone/email/routing/rules': []
  };
  const api = async (url, method = 'GET', body) => {
    calls.push({url, method, body});
    if (method === 'GET') {
      if (!(url in resources)) throw Error('Unexpected GET ' + url);
      return structuredClone(resources[url]);
    }
    if (url.endsWith('/identity_providers')) {const p = {...body, id: 'idp'}; resources[url] = [p]; return p;}
    if (url.endsWith('/access/organizations')) {const p = {...body, auth_domain: 'team.cloudflareaccess.com'}; resources[url] = p; return p;}
    if (url.endsWith('/access/apps')) {const p = {...body, id: 'app', aud: 'aud'}; resources[url] = [p]; resources[url + '/app/policies'] = []; return p;}
    if (url.endsWith('/policies') || url.endsWith('/policies/policy')) {
      const p = {...body, id: 'policy'}; resources['/accounts/account/access/apps/app/policies'] = [p]; return p;
    }
    if (url.endsWith('/apps/app')) {const p = {...body, id: 'app', aud: 'aud'}; resources['/accounts/account/access/apps'] = [p]; return p;}
    if (url.endsWith('/d1/database')) {const p = {...body, uuid: 'db'}; resources[url] = [p]; return p;}
    if (url.endsWith('/email/routing/dns')) {resources['/zones/zone/email/routing'] = {enabled: true, status: 'ready'}; return {};}
    if (url.endsWith('/rules/catch_all')) {resources[url] = body; return body;}
    throw Error('Unexpected mutation ' + url);
  };
  api.list = api; api.optional = api;
  return {api, calls, resources};
}

assert.equal(domainName('EXAMPLE.COM.'), 'example.com');
for (const invalid of ['https://example.com', '../example.com', 'foo', 'x;echo.com', '-bad.com']) assert.throws(() => domainName(invalid));
assert.deepEqual(emails('A@b.com, a@b.com c@d.net'), ['a@b.com', 'c@d.net']);
assert.throws(() => emails(''));

for (const [url, value] of [
  ['/accounts/account/d1/database', [{name: 'reshine-mail', uuid: 'foreign'}]],
  ['/accounts/account/workers/scripts', [{id: 'reshine-mail'}]],
  ['/accounts/account/access/apps', [{id: 'foreign', domain: 'mail.example.com'}]],
  ['/zones/zone/dns_records?type=MX', [{name: 'example.com', content: 'mx.other.net'}]],
  ['/zones/zone/dns_records?name=mail.example.com', [{name: 'mail.example.com'}]],
  ['/zones/zone/email/routing/rules', [{enabled: true, matchers: [{type: 'literal'}]}]],
  ['/zones/zone/email/routing/rules/catch_all', {enabled: true, actions: [{type: 'forward', value: ['other@example.net']}]}]
]) {
  const f = fake(); f.resources[url] = value;
  await assert.rejects(inspect(f.api, selection));
  assert.ok(f.calls.every(c => c.method === 'GET'));
}

const template = JSON.parse(await fs.readFile(new URL('../wrangler.example.jsonc', import.meta.url), 'utf8'));
const f = fake(), state = {selection}, events = [];
f.resources['/accounts/account/access/organizations'] = null;
const found = await inspect(f.api, selection, state);
assert.ok(f.calls.every(c => c.method === 'GET'), 'preflight is read-only');
const invoke = async (snapshot, runner) => provision({api: f.api, selection, state, found: snapshot,
  save: async () => events.push('save'), log: () => {}, run: runner,
  configure: async (id, org, app) => {
    const config = configuration(template, selection, id, org, app);
    assert.equal(config.vars.ACCESS_AUD, 'aud'); assert.equal(config.vars.PUBLIC_ENABLED, 'false');
    assert.equal(config.routes[0].pattern, 'mail.example.com'); assert.equal(config.d1_databases[0].database_id, 'db');
    assert.equal(config.vars.DEV_LOCAL, undefined); events.push('configure');
  }});
await assert.rejects(invoke(found, async commands => {events.push(commands[0]); throw Error('simulated migration failure');}), /simulated/);
assert.equal(state.databaseId, 'db'); assert.equal(state.appId, 'app');
assert.equal(f.calls.filter(c => c.method === 'POST' && c.url.endsWith('/access/organizations')).length, 1);
assert.ok(!f.calls.some(c => c.method === 'POST' && c.url.endsWith('/email/routing/dns')), 'no MX change after failed migration');
const resumed = await inspect(f.api, selection, state);
await invoke(resumed, async commands => events.push(commands[0]));
assert.equal(f.calls.filter(c => c.method === 'POST' && c.url.endsWith('/d1/database')).length, 1, 'resume does not duplicate database');
assert.equal(f.calls.filter(c => c.method === 'POST' && c.url.endsWith('/access/apps')).length, 1, 'resume does not duplicate app');
assert.ok(state.completedAt); assert.ok(events.indexOf('configure') < events.indexOf('d1'));
const deployIndex = events.lastIndexOf('deploy'); assert.ok(deployIndex > events.lastIndexOf('d1'));
const policy = f.calls.find(c => c.url.endsWith('/policies') && c.method === 'POST').body;
assert.deepEqual(policy.include, [{email: {email: 'owner@example.net'}}]);

let pages = 0;
const paginated = client('secret', async () => {
  pages++; return {ok: true, json: async () => ({success: true, result: Array.from({length: pages === 1 ? 50 : 1}, (_, i) => ({id: `${pages}-${i}`})), result_info: {total_pages: 2}})};
});
assert.equal((await paginated.list('/accounts')).length, 51); assert.equal(pages, 2);
const forbidden = client('secret', async () => ({ok: false, status: 403, json: async () => ({success: false, errors: [{code: 10000, message: 'bad secret'}]})}));
await assert.rejects(forbidden('/accounts'), e => e.status === 403 && !e.message.includes('secret'));
console.log('PASS: validation, read-only preflight, resource/MX collision protection, provisioning order, interrupted-run resume, config and whitelist, pagination, auth failure redaction');
