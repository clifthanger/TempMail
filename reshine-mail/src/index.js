import PostalMime from 'postal-mime';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { MAX_BYTES, normalizeAlias, active, textFromHtml } from './policy.js';
const now = () => Math.floor(Date.now()/1000);
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const token = () => [...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
let accessKeys;
const RETENTION_SECONDS=2592000; // 30 days — how long messages stay readable inside an inbox
// Pick the mail domain from the hostname the request came in on (mail.<domain>), limited to MAIL_DOMAINS.
function mailDomainFor(url,env) {
  const list=String(env.MAIL_DOMAINS || env.MAIL_DOMAIN || '').split(',').map(s=>s.trim()).filter(Boolean);
  const host=(url.hostname||'').replace(/^mail\./,'');
  if(host && list.includes(host)) return host;
  return list[0] || env.MAIL_DOMAIN;
}
async function privateAccess(request,env) {
  if(!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return false;
  try {
    const issuer='https://'+env.ACCESS_TEAM_DOMAIN;
    accessKeys ||= createRemoteJWKSet(new URL(issuer+'/cdn-cgi/access/certs'));
    const {payload}=await jwtVerify(request.headers.get('Cf-Access-Jwt-Assertion') || '',accessKeys,{issuer,audience:env.ACCESS_AUD});
    return payload.email ? payload : false;
  } catch { return false; }
}
async function auth(request,env,id,owner) {
  if(owner) {
    const owned=await env.DB.prepare('SELECT * FROM inboxes WHERE id=? AND owner_key=?').bind(id,owner).first();
    if(owned) return owned;
  }
  const secret = request.headers.get('Authorization')?.replace(/^Bearer /,'');
  if (!secret || !/^[a-f0-9]{64}$/.test(secret)) return null;
  const box = await env.DB.prepare('SELECT * FROM inboxes WHERE id = ? AND token_hash = ?').bind(id,await hash(secret)).first();
  return active(box,now()) && (!box.owner_key || box.owner_key===owner) ? box : null;
}
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    const local=env.DEV_LOCAL==='true';
    const identity=local ? {email:'local@example.test'} : await privateAccess(request,env);
    if(env.PUBLIC_ENABLED !== 'true' && !identity) return url.pathname.startsWith('/api/') ? json({error:'Akses pribadi belum dikonfigurasi atau sesi tidak valid.'},403) : new Response('Reshine Mail: layanan pribadi. Akses Cloudflare Access sedang dikonfigurasi.',{status:403,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
    const owner=identity ? await hash(identity.email.toLowerCase()) : null;
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) return json({error:'Origin tidak diizinkan.'},403);
    // Production is locked until Cloudflare Access protects the hostname or public mode is explicitly enabled.
    try {
      if (url.pathname==='/api/inboxes' && request.method==='POST') {
        if (Number(request.headers.get('Content-Length'))>1024) return json({error:'Request terlalu besar.'},413);
        const perHour=Number(env.INBOX_PER_HOUR ?? 0);
        if(perHour>0) {
          const ip=request.headers.get('CF-Connecting-IP') || 'local';
          const bucket=await hash(ip+':'+Math.floor(now()/3600));
          const rate=await env.DB.prepare('INSERT INTO rate_limits(bucket,hits,expires_at) VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits').bind(bucket,now()+7200).first();
          if(rate.hits>perHour) return json({error:'Batas '+perHour+' inbox per jam tercapai.'},429);
        }
        const input=await request.json();
        const alias=normalizeAlias(input.alias || 'r'+token().slice(0,12));
        const address=alias+'@'+mailDomainFor(url,env), id=crypto.randomUUID(), secret=token(), expires=now()+Number(env.INBOX_TTL_SECONDS || 2592000);
        const existing=await env.DB.prepare('SELECT * FROM inboxes WHERE address=?').bind(address).first();
        const bearer=request.headers.get('Authorization')?.replace(/^Bearer /,'');
        const bearerHash=bearer && /^[a-f0-9]{64}$/.test(bearer) ? await hash(bearer) : null;
        // Reuse/claim rules: owner match (Access mode), expired rows (dead session, claimable by anyone),
        // buffered auto rows, exact token match, or any public-mode ownerless row (no masa tunggu by design).
        if(existing && ((owner && existing.owner_key===owner) || (owner && !existing.owner_key && existing.expires_at<=now()) || (bearerHash && existing.token_hash===bearerHash) || existing.owner_key==='auto' || existing.expires_at<=now() || (!owner && !existing.owner_key))) {
          const cleanup=!existing.owner_key && existing.expires_at<=now() ? env.DB.prepare('DELETE FROM messages WHERE inbox_id=?').bind(existing.id) : env.DB.prepare('DELETE FROM messages WHERE inbox_id=? AND received_at<=?').bind(existing.id,now()-RETENTION_SECONDS);
          await env.DB.batch([cleanup,env.DB.prepare('UPDATE inboxes SET owner_key=?, token_hash=?, expires_at=? WHERE id=?').bind(owner,await hash(secret),expires,existing.id)]);
          return json({id:existing.id,address,token:secret,expires_at:expires,reusable:true},200);
        }
        if(existing) return json({error:'Alamat ini digunakan akun lain atau belum dapat dibuka.'},409);
        try { await env.DB.prepare('INSERT INTO inboxes(id,address,token_hash,expires_at,created_at,owner_key) VALUES (?,?,?,?,?,?)').bind(id,address,await hash(secret),expires,now(),owner).run(); }
        catch(e) { if(String(e).includes('UNIQUE')) return json({error:'Alamat sudah dipakai atau masih dalam masa tunggu.'},409); throw e; }
        return json({id,address,token:secret,expires_at:expires,reusable:!!owner},201);
      }
      const match=url.pathname.match(/^\/api\/inboxes\/([a-f0-9-]+)(?:\/(messages))?$/);
      if(match) {
        const box=await auth(request,env,match[1],owner);
        if(!box) return json({error:'Inbox expired atau akses tidak valid.'},404);
        if(request.method==='GET' && match[2]) {
          const result=await env.DB.prepare('SELECT id,sender,subject,body,received_at FROM messages WHERE inbox_id=? AND received_at>? ORDER BY received_at DESC LIMIT 50').bind(box.id,now()-RETENTION_SECONDS).all();
          return json({messages:result.results,expires_at:box.expires_at});
        }
        if(request.method==='DELETE' && !match[2]) {
          await env.DB.prepare('DELETE FROM messages WHERE inbox_id=?').bind(box.id).run();
          return json({ok:true});
        }
      }
      return json({error:'Endpoint tidak ditemukan.'},404);
    } catch(e) { if(e.message?.startsWith('Gunakan') || e.message?.includes('dicadangkan')) return json({error:e.message},400); console.error('API failure',e.name); return json({error:'Permintaan gagal. Coba lagi.'},500); }
  },
  async email(message,env) {
    if(message.rawSize>MAX_BYTES) return message.setReject('Message exceeds 1 MiB');
    const toAddr=message.to.toLowerCase();
    let box=await env.DB.prepare('SELECT * FROM inboxes WHERE address=?').bind(toAddr).first();
    if(!active(box,now())) {
      // Mail to an address that has no inbox yet: buffer it in an 'auto' inbox (24h claim window)
      // instead of bouncing. Bound to the exact lowercase recipient address — never reassigned.
      if(box) return message.setReject('Inbox is not active');
      const newId=crypto.randomUUID();
      try { await env.DB.prepare("INSERT INTO inboxes(id,address,token_hash,expires_at,created_at,owner_key) VALUES (?,?,?,?,?,'auto')").bind(newId,toAddr,token(),now()+86400,now()).run(); }
      catch(e) { if(String(e).includes('UNIQUE')) return message.setReject('Inbox is not active'); throw e; }
      box=await env.DB.prepare('SELECT * FROM inboxes WHERE id=?').bind(newId).first();
    }
    const mail=await PostalMime.parse(await new Response(message.raw).arrayBuffer());
    let body=mail.text || '';
    if(!/https?:\/\//.test(body) && mail.html){const h=textFromHtml(mail.html);if(/https?:\/\//.test(h))body=body?body+'\n\n'+h:h;}
    if(!body)body=textFromHtml(mail.html || '');
    body=body.slice(0,100000);
    await env.DB.prepare('DELETE FROM messages WHERE inbox_id=? AND received_at<=?').bind(box.id,now()-RETENTION_SECONDS).run();
    await env.DB.prepare('INSERT INTO messages(id,inbox_id,sender,subject,body,received_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM inboxes WHERE id=? AND (owner_key IS NOT NULL OR expires_at>?)) AND (SELECT COUNT(*) FROM messages WHERE inbox_id=?)<50').bind(crypto.randomUUID(),box.id,message.from,String(mail.subject || '(Tanpa subjek)').slice(0,1000),body,now(),box.id,now(),box.id).run();
  },
  async scheduled(event,env) {
    const t=now();
    await env.DB.batch([env.DB.prepare("DELETE FROM messages WHERE received_at<=? OR inbox_id IN (SELECT id FROM inboxes WHERE (owner_key IS NULL AND expires_at<=?) OR (owner_key='auto' AND expires_at<=?))").bind(t-RETENTION_SECONDS,t,t),env.DB.prepare("DELETE FROM inboxes WHERE (owner_key IS NULL AND expires_at<?) OR (owner_key='auto' AND expires_at<?)").bind(t-86400,t),env.DB.prepare('DELETE FROM rate_limits WHERE expires_at<?').bind(t)]);
  }
};
