import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
const run=async({expired=false,size=100,html=false}={})=>{
 let saved,rejected;
 const env={DB:{prepare(sql){return{bind(...args){return{async first(){return{id:'test',expires_at:Math.floor(Date.now()/1000)+(expired?-1:100)};},async run(){saved=args;}};}};}}};
 const raw='From: sender@example.com\r\nTo: test@reshine.my.id\r\nSubject: Inbox test\r\nMIME-Version: 1.0\r\nContent-Type: '+(html?'text/html':'text/plain')+'; charset=utf-8\r\n\r\n'+(html?'<p>Code 123456</p><script>bad()</script>':'Code 123456');
 await worker.email({to:'test@reshine.my.id',from:'sender@example.com',rawSize:size,raw:new Blob([raw]).stream(),setReject(s){rejected=s;}},env);
 return{saved,rejected};
};
test('real MIME parser stores received message',async()=>{const r=await run();assert.equal(r.saved[3],'Inbox test');assert.equal(r.saved[4].trim(),'Code 123456');assert.equal(r.rejected,undefined);});
test('HTML-only message is stored as text without scripts',async()=>{const r=await run({html:true});assert.equal(r.saved[4].trim(),'Code 123456');});
test('inactive and oversized emails are rejected before storage',async()=>{for(const options of [{expired:true},{size:1048577}]){const r=await run(options);assert.ok(r.rejected);assert.equal(r.saved,undefined);}});
