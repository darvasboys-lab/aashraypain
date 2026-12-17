// Staff evaluation only: four-digit PIN with server-side attempt limits. Not clinical production authentication.
import {messageRoute} from './messages.mjs';
export const SESSION_SECONDS=30*24*60*60;
const RENEW_AFTER_MS=24*60*60*1000;
export const PRESENCE_WINDOW_MS=120000;
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const randomHex=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const same=(a,b)=>{let d=a.length^b.length;for(let i=0;i<b.length;i++)d|=(a.charCodeAt(i)||0)^b.charCodeAt(i);return d===0};
const formatStaffName=(name,r)=>{const upper=String(name||'').trim().replace(/\s+/g,' ').toUpperCase();const prefix=/^(?:DR(?:\.\s*|\s+|$))+/i;const titled=prefix.test(upper);const base=upper.replace(prefix,'').trim();return base?((r==='Doctor'||titled)?'Dr. '+base:base):''};
export function counsellorDesignation(scope){return scope==='OPD'?'OPD Counsellor':scope==='Ward'?'Ward Counsellor':'Counsellor'}
export function wardAllowed(account,ward){
 if(account?.role!=='Counsellor'||account.counsellorScope==null)return true;
 return account.counsellorScope==='OPD'?ward==='OPD':account.counsellorScope==='Ward'?typeof ward==='string'&&ward!=='OPD':false;
}
const effectiveRole=a=>a.resident_status!=null?'Resident':a.role;
const effectiveStatus=a=>a.resident_status??a.status;
const publicAccount=a=>({id:a.id,username:a.username,name:a.name,role:effectiveRole(a),designation:a.role==='Counsellor'&&a.counsellor_scope?counsellorDesignation(a.counsellor_scope):a.designation,status:effectiveStatus(a),counsellorScope:a.counsellor_scope??null});
const username=s=>typeof s==='string'?s.trim().toLowerCase():'';
const pinValid=s=>typeof s==='string'&&/^[0-9]{4}$/.test(s);
const legacyPasswordValid=s=>typeof s==='string'&&s.length>=12&&s.length<=128&&s.trim().length>=12;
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
 const a=await env.DB.prepare("SELECT a.* FROM staff_sessions s JOIN staff_accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>? AND a.removed_at IS NULL AND (a.status='approved' OR a.resident_status='approved')").bind(await digest(t),Date.now()).first();
 return a?publicAccount(a):null;
}
export async function authRoute(req,env,path,b,account){
 if(!okKey(env))return response({error:'Staff login not configured'},503);
 if(path==='session'){
  if(!account)return response({account:null});
  const token=cookie(req),hash=await digest(token),now=Date.now(),expires=now+SESSION_SECONDS*1000;
  const renewed=await env.DB.prepare("UPDATE staff_sessions SET expires_at=? WHERE token_hash=? AND expires_at>? AND expires_at<? AND account_id=? AND EXISTS(SELECT 1 FROM staff_accounts WHERE id=? AND removed_at IS NULL AND (status='approved' OR resident_status='approved'))").bind(expires,hash,now,expires-RENEW_AFTER_MS,account.id,account.id).run();
  return response({account},200,renewed.meta.changes?{'Set-Cookie':cookieHeader(req,token,SESSION_SECONDS)}:{});
 }
 if(path==='signup'||path==='login'){
  const user=username(b.username),pin=b.pin,ip=req.headers.get('CF-Connecting-IP')||'local';
  if(!await limit(env,'ip:'+path+':'+await digest(ip),path==='signup'?12:40,15))return response({error:'Too many attempts. Try later.'},429);
  if(!validUser(user)||!(pinValid(pin)||(path==='login'&&legacyPasswordValid(pin))))return response({error:'Enter a valid username and four-digit PIN.'},400);
  if(path==='signup'){
   const role=b.role,scope=role==='Counsellor'?b.counsellorScope:null,name=typeof b.name==='string'?formatStaffName(b.name,role):'',designation=role==='Resident'?'Resident':role==='Counsellor'?counsellorDesignation(scope):typeof b.designation==='string'?b.designation.trim():'';
   if(role==='Counsellor'&&!['OPD','Ward'].includes(scope))return response({error:'Choose OPD Counsellor or Ward Counsellor'},400);
   if(!['Doctor','Counsellor','OT','HOD','Resident'].includes(role)||!name||name.length>95||!designation||designation.length>100)return response({error:'Enter name and designation'},400);
   const salt=randomHex(16),hash=await pinHash(pin,salt,env);
   try{await env.DB.prepare("INSERT INTO staff_accounts(id,username,name,role,designation,salt,pin_hash,status,created_at,counsellor_scope,resident_status) VALUES(?,?,?,?,?,?,?,'pending',?,?,?)").bind(crypto.randomUUID(),user,name,role==='Resident'?'OT':role,designation,salt,hash,new Date().toISOString(),scope,role==='Resident'?'pending':null).run()}catch(e){if(/unique/i.test(String(e.message)))return response({error:'Username unavailable'},409);throw e}
   return response({pending:true},201);
  }
  if(!await limit(env,'user:'+await digest(user),5,15))return response({error:'Too many attempts. Try again in 15 minutes.'},429);
  const a=await env.DB.prepare('SELECT * FROM staff_accounts WHERE username=?').bind(user).first();
  const h=await pinHash(pin,a?.salt||'00000000000000000000000000000000',env);
  if(!a||!same(h,a.pin_hash))return response({error:'Incorrect username or PIN'},401);
  if(a.removed_at)return response({error:'Account removed. Contact HOD.'},403);
  if(effectiveStatus(a)!=='approved')return response({error:effectiveStatus(a)==='pending'?'Account awaiting approval':'Account access revoked'},403);
  const token=randomHex(32),age=SESSION_SECONDS;
  await env.DB.batch([env.DB.prepare('DELETE FROM staff_sessions WHERE expires_at<=?').bind(Date.now()),env.DB.prepare('INSERT INTO staff_sessions(token_hash,account_id,expires_at) VALUES(?,?,?)').bind(await digest(token),a.id,Date.now()+age*1000)]);
  return response({account:publicAccount(a)},200,{'Set-Cookie':cookieHeader(req,token,age)});
 }
 if(!account)return response({error:'Sign in required'},401);
 if(account.role==='Resident'&&!['logout','presence'].includes(path))return response({error:'Resident access is read-only'},403);
 if(path.startsWith('messages/'))return messageRoute(env,path,b,account,()=>limit(env,'messages:'+account.id,30,1),PRESENCE_WINDOW_MS);
 if(path==='logout'){
  await env.DB.prepare('DELETE FROM staff_sessions WHERE token_hash=?').bind(await digest(cookie(req))).run();
  return response({ok:true},200,{'Set-Cookie':cookieHeader(req,'',0)});
 }
 if(path==='presence'){
  const now=Date.now();
  await env.DB.prepare("UPDATE staff_sessions SET last_seen_at=? WHERE token_hash=? AND account_id=? AND expires_at>? AND last_seen_at<=? AND EXISTS(SELECT 1 FROM staff_accounts WHERE id=? AND (status='approved' OR resident_status='approved') AND removed_at IS NULL)").bind(now,await digest(cookie(req)),account.id,now,now-30000,account.id).run();
  return response({ok:true});
 }
 if(path==='staff'){
  if(account.role!=='HOD')return response({error:'HOD only'},403);
  const now=Date.now();
  const rows=await env.DB.prepare("SELECT a.id,a.username,a.name,CASE WHEN a.resident_status IS NOT NULL THEN 'Resident' ELSE a.role END AS role,a.designation,a.counsellor_scope AS counsellorScope,CASE WHEN a.removed_at IS NOT NULL THEN 'removed' ELSE COALESCE(a.resident_status,a.status) END AS status,a.created_at,a.approved_at,a.removed_at,a.removed_by,CASE WHEN (a.status='approved' OR a.resident_status='approved') AND a.removed_at IS NULL AND EXISTS(SELECT 1 FROM staff_sessions s WHERE s.account_id=a.id AND s.expires_at>? AND s.last_seen_at>? AND s.last_seen_at<=?) THEN 1 ELSE 0 END AS online FROM staff_accounts a WHERE a.role<>'HOD' ORDER BY CASE COALESCE(a.resident_status,a.status) WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,a.name").bind(now,now-PRESENCE_WINDOW_MS,now).all();
  return response({staff:rows.results});
 }
 if(path==='staff-profile'){
  if(account.role!=='HOD')return response({error:'HOD only'},403);
  if(typeof b.id!=='string'||b.id.length>100)return response({error:'Invalid account'},400);
  const target=await env.DB.prepare("SELECT id,username,name,CASE WHEN resident_status IS NOT NULL THEN 'Resident' ELSE role END AS role,designation,counsellor_scope AS counsellorScope,CASE WHEN removed_at IS NOT NULL THEN 'removed' ELSE COALESCE(resident_status,status) END AS status,created_at,approved_at,removed_at,removed_by FROM staff_accounts WHERE id=? AND role<>'HOD'").bind(b.id).first();
  if(!target)return response({error:'Staff account not found'},404);
  const day=new Date(Date.now()+19800000).toISOString().slice(0,10);
  const visits=await env.DB.prepare("SELECT v.id AS visitId,v.admission_id AS patientId,v.day,v.started_at AS start,v.ended_at AS end,v.role,v.state,v.scale,v.score,v.notes,v.plan,a.ward,a.bed,p.name FROM visits v JOIN admissions a ON a.id=v.admission_id JOIN patients p ON p.id=a.patient_id WHERE v.staff_account_id=? ORDER BY v.started_at DESC,v.id DESC LIMIT 100").bind(target.id).all();
  const registrations=await env.DB.prepare("SELECT r.registered_at AS time,a.ward,a.bed,p.name FROM admission_registration r JOIN admissions a ON a.id=r.admission_id JOIN patients p ON p.id=a.patient_id WHERE r.staff_account_id=? ORDER BY r.registered_at DESC LIMIT 100").bind(target.id).all();
  const summary=await env.DB.prepare("SELECT COUNT(*) AS completed,COUNT(DISTINCT admission_id) AS patients FROM visits WHERE staff_account_id=? AND day=? AND state='Completed'").bind(target.id,day).first();
  const totals=await env.DB.prepare("SELECT COUNT(*) AS visits FROM visits WHERE staff_account_id=?").bind(target.id).first();
  const timing=await env.DB.prepare("SELECT COUNT(*) AS timedCompleted,AVG(ROUND((julianday(ended_at)-julianday(started_at))*86400)) AS averageSeconds FROM visits WHERE staff_account_id=? AND state='Completed' AND julianday(started_at) IS NOT NULL AND julianday(ended_at) IS NOT NULL AND julianday(ended_at)>=julianday(started_at)").bind(target.id).first();
  const regTotal=await env.DB.prepare("SELECT COUNT(*) AS registrations FROM admission_registration WHERE staff_account_id=?").bind(target.id).first();
  return response({profile:target,day,summary:{...summary,...totals,...regTotal,...timing},visits:visits.results,registrations:registrations.results});
 }
 if(path==='staff-scope'){
  if(account.role!=='HOD')return response({error:'HOD only'},403);
  if(typeof b.id!=='string'||b.id.length>100||!['OPD','Ward'].includes(b.scope))return response({error:'Choose a valid counselling area'},400);
  const target=await env.DB.prepare("SELECT id,counsellor_scope FROM staff_accounts WHERE id=? AND role='Counsellor' AND removed_at IS NULL").bind(b.id).first();
  if(!target)return response({error:'Counsellor account not found'},404);
  if(target.counsellor_scope===b.scope)return response({ok:true});
  const out=await env.DB.batch([
   env.DB.prepare("UPDATE staff_accounts SET counsellor_scope=?,designation=? WHERE id=? AND role='Counsellor' AND removed_at IS NULL AND counsellor_scope IS NOT ?").bind(b.scope,counsellorDesignation(b.scope),b.id,b.scope),
   env.DB.prepare("DELETE FROM staff_sessions WHERE account_id=? AND changes()=1").bind(b.id)
  ]);
  if(!out[0].meta.changes)return response({error:'Account changed; refresh and retry'},409);
  return response({ok:true});
 }
 if(path==='staff-action'){
  if(account.role!=='HOD')return response({error:'HOD only'},403);
  if(!['approved','revoked','removed'].includes(b.status)||typeof b.id!=='string'||b.id.length>100)return response({error:'Invalid action'},400);
  if(b.status==='removed'){
   const now=new Date().toISOString();
   const out=await env.DB.batch([env.DB.prepare("UPDATE staff_accounts SET status=CASE WHEN resident_status IS NULL THEN 'revoked' ELSE 'pending' END,resident_status=CASE WHEN resident_status IS NULL THEN NULL ELSE 'revoked' END,removed_at=?,removed_by=? WHERE id=? AND role<>'HOD' AND removed_at IS NULL").bind(now,account.id,b.id),env.DB.prepare("DELETE FROM staff_sessions WHERE account_id=? AND EXISTS(SELECT 1 FROM staff_accounts WHERE id=? AND role<>'HOD' AND removed_at IS NOT NULL)").bind(b.id,b.id)]);
   if(!out[0].meta.changes)return response({error:'Staff account not found or already removed'},404);
   return response({ok:true});
  }
  const out=await env.DB.prepare("UPDATE staff_accounts SET status=CASE WHEN resident_status IS NULL THEN ? ELSE 'pending' END,resident_status=CASE WHEN resident_status IS NULL THEN NULL ELSE ? END,approved_at=?,approved_by=? WHERE id=? AND role<>'HOD' AND removed_at IS NULL").bind(b.status,b.status,new Date().toISOString(),account.id,b.id).run();
  if(!out.meta.changes)return response({error:'Staff account not found'},404);
  if(b.status==='revoked')await env.DB.prepare('DELETE FROM staff_sessions WHERE account_id=?').bind(b.id).run();
  return response({ok:true});
 }
 return response({error:'Not found'},404);
}
