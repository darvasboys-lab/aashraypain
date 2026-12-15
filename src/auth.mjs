// Test-environment staff authentication. A four-digit PIN is not sufficient for clinical deployment.
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const randomHex=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const same=(a,b)=>{let d=a.length^b.length;for(let i=0;i<b.length;i++)d|=(a.charCodeAt(i)||0)^b.charCodeAt(i);return d===0};
const publicAccount=a=>({id:a.id,username:a.username,name:a.name,role:a.role,designation:a.designation,status:a.status});
const username=s=>typeof s==='string'?s.trim().toLowerCase():'';
const pinValid=s=>typeof s==='string'&&/^[0-9]{4}$/.test(s);
const validUser=s=>/^[a-z0-9][a-z0-9._-]{1,31}$/.test(s);
const okKey=env=>typeof env.STAFF_AUTH_KEY==='string'&&/^[a-f0-9]{64}$/.test(env.STAFF_AUTH_KEY);
async function pinHash(pin,salt,env){
 const key=await crypto.subtle.importKey('raw',enc.encode(env.STAFF_AUTH_KEY+':'+pin),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:100000,hash:'SHA-256'},key,256));
}
async function limit(env,bucket,max,minutes){
 const window=Math.floor(Date.now()/(minutes*60000));
 const r=await env.DB.prepare('INSERT INTO staff_rate_limits(bucket,window,attempts) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN window=excluded.window THEN attempts+1 ELSE 1 END,window=excluded.window RETURNING attempts').bind(bucket,window).first();
 return r.attempts<=max;
}
function cookie(req){const m=(req.headers.get('Cookie')||'').match(/(?:^|;\s*)ashray_session=([a-f0-9]{64})(?:;|$)/);return m?.[1]||''}
function cookieHeader(req,token,maxAge){return 'ashray_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(new URL(req.url).protocol==='https:'?'; Secure':'')}
const response=(data,status=200,extra={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...extra}});
export async function getAccount(req,env){
 if(!okKey(env))return null;
 const t=cookie(req);if(!t)return null;
 const a=await env.DB.prepare("SELECT a.* FROM staff_sessions s JOIN staff_accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>? AND a.status='approved'").bind(await digest(t),Date.now()).first();
 return a?publicAccount(a):null;
}
export async function authRoute(req,env,path,b,account){
 if(!okKey(env))return response({error:'Staff login not configured'},503);
 if(path==='session')return response({account});
 if(path==='signup'||path==='login'){
  const user=username(b.username),pin=b.pin,ip=req.headers.get('CF-Connecting-IP')||'local';
  if(!await limit(env,'ip:'+path+':'+await digest(ip),path==='signup'?12:40,15))return response({error:'Too many attempts. Try later.'},429);
  if(!validUser(user)||!pinValid(pin))return response({error:'Enter username (2–32 letters/numbers/dot/dash) and four-digit PIN.'},400);
  if(path==='signup'){
   const role=b.role,name=typeof b.name==='string'?b.name.trim().toUpperCase():'',designation=typeof b.designation==='string'?b.designation.trim():'';
   if(!['Doctor','Counsellor','OT','HOD'].includes(role)||!name||name.length>95||!designation||designation.length>100)return response({error:'Enter name and designation'},400);
   const salt=randomHex(16),hash=await pinHash(pin,salt,env);
   try{await env.DB.prepare("INSERT INTO staff_accounts(id,username,name,role,designation,salt,pin_hash,status,created_at) VALUES(?,?,?,?,?,?,?,'pending',?)").bind(crypto.randomUUID(),user,name,role,designation,salt,hash,new Date().toISOString()).run()}catch(e){if(/unique/i.test(String(e.message)))return response({error:'Username unavailable'},409);throw e}
   return response({pending:true},201);
  }
  if(!await limit(env,'user:'+await digest(user),5,15))return response({error:'Too many attempts. Try again in 15 minutes.'},429);
  const a=await env.DB.prepare('SELECT * FROM staff_accounts WHERE username=?').bind(user).first();
  const h=await pinHash(pin,a?.salt||'00000000000000000000000000000000',env);
  if(!a||!same(h,a.pin_hash))return response({error:'Incorrect username or PIN'},401);
  if(a.status!=='approved')return response({error:a.status==='pending'?'Account awaiting approval':'Account access revoked'},403);
  const token=randomHex(32),age=12*60*60;
  await env.DB.batch([env.DB.prepare('DELETE FROM staff_sessions WHERE expires_at<=?').bind(Date.now()),env.DB.prepare('INSERT INTO staff_sessions(token_hash,account_id,expires_at) VALUES(?,?,?)').bind(await digest(token),a.id,Date.now()+age*1000)]);
  return response({account:publicAccount(a)},200,{'Set-Cookie':cookieHeader(req,token,age)});
 }
 if(!account)return response({error:'Sign in required'},401);
 if(path==='logout'){
  await env.DB.prepare('DELETE FROM staff_sessions WHERE token_hash=?').bind(await digest(cookie(req))).run();
  return response({ok:true},200,{'Set-Cookie':cookieHeader(req,'',0)});
 }
 if(path==='staff'){
  if(account.role!=='HOD')return response({error:'HOD only'},403);
  const rows=await env.DB.prepare("SELECT id,username,name,role,designation,status,created_at,approved_at FROM staff_accounts WHERE role<>'HOD' ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,name").all();
  return response({staff:rows.results});
 }
 if(path==='staff-action'){
  if(account.role!=='HOD')return response({error:'HOD only'},403);
  if(!['approved','revoked'].includes(b.status)||typeof b.id!=='string')return response({error:'Invalid action'},400);
  const out=await env.DB.prepare("UPDATE staff_accounts SET status=?,approved_at=?,approved_by=? WHERE id=? AND role<>'HOD'").bind(b.status,new Date().toISOString(),account.id,b.id).run();
  if(!out.meta.changes)return response({error:'Staff account not found'},404);
  if(b.status==='revoked')await env.DB.prepare('DELETE FROM staff_sessions WHERE account_id=?').bind(b.id).run();
  return response({ok:true});
 }
 return response({error:'Not found'},404);
}
