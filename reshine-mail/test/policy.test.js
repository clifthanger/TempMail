import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeAlias,active,textFromHtml} from '../src/policy.js';
test('custom addresses normalize and reject reserved or invalid names',()=>{assert.equal(normalizeAlias(' Test '),'test');for(const value of ['admin','a@b','../x','a..b','x'.repeat(33),''])assert.throws(()=>normalizeAlias(value));});
test('expiration denies exactly at expiry',()=>{assert.equal(active({expires_at:100},99),true);assert.equal(active({expires_at:100},100),false);assert.equal(active(null,1),false);});
test('HTML-only mail falls back to inert readable text',()=>{assert.equal(textFromHtml('<style>x</style><script>alert(1)</script><p>Hello &amp; bye</p>').trim(),'Hello & bye');});

test('owned reusable address stays active after original expiry',()=>{assert.equal(active({owner_key:'owner',expires_at:1},100),true);});
