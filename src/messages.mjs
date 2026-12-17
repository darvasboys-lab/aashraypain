// Internal coordination only. No patient records or cross-account mailbox access.
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=100;
export async function messageRoute(env,path,b,account,rateLimit,presenceWindowMs=120000){
 if(!account||account.status!=='approved')return response({error:'Sign in required'},401);
 if(!b||typeof b!=='object'||Array.isArray(b))return response({error:'Invalid request'},400);
 const actor=account.id,db=env.DB;
 if(path==='messages/count'){
  const row=await db.prepare("SELECT COUNT(*) AS unread FROM staff_messages WHERE recipient_id=? AND read_at IS NULL").bind(actor).first();
  return response({unread:row.unread});
 }
 if(path==='messages/contacts'){
  // Same two-minute verified-session window as the staff dashboard. Only expose a boolean, never session identifiers or timestamps.
  const now=Date.now();
  const rows=await db.prepare("SELECT a.id,a.name,a.role,a.designation,a.counsellor_scope AS counsellorScope,CASE WHEN a.username='amansi' AND a.role='Doctor' AND a.resident_status IS NULL THEN 1 ELSE 0 END AS developer,CASE WHEN EXISTS(SELECT 1 FROM staff_sessions s WHERE s.account_id=a.id AND s.expires_at>? AND s.last_seen_at>? AND s.last_seen_at<=?) THEN 1 ELSE 0 END AS online FROM staff_accounts a WHERE a.status='approved' AND a.removed_at IS NULL ORDER BY a.name,a.id").bind(now,now-presenceWindowMs,now).all();
  return response({contacts:rows.results.filter(r=>r.id!==actor).map(r=>({...r,developer:r.developer===1,online:r.online===1})),onlineCount:rows.results.filter(r=>r.online===1).length,selfOnline:rows.results.some(r=>r.id===actor&&r.online===1)});
 }
 if(path==='messages/list'){
  if(!['inbox','sent'].includes(b.box))return response({error:'Choose Inbox or Sent'},400);
  const offset=b.offset??0;
  if(!Number.isInteger(offset)||offset<0||offset>1000000)return response({error:'Invalid page'},400);
  // Both clauses are fixed literals; the actor is always taken from the session.
  const own=b.box==='inbox'?'m.recipient_id':'m.sender_id';
  const rows=await db.prepare("SELECT m.id,m.sender_id AS senderId,m.recipient_id AS recipientId,m.body,m.sent_at AS sentAt,m.read_at AS readAt,s.name AS senderName,s.role AS senderRole,s.counsellor_scope AS senderScope,r.name AS recipientName,r.role AS recipientRole,r.counsellor_scope AS recipientScope FROM staff_messages m JOIN staff_accounts s ON s.id=m.sender_id JOIN staff_accounts r ON r.id=m.recipient_id WHERE "+own+"=? ORDER BY m.sent_at DESC,m.id DESC LIMIT 51 OFFSET ?").bind(actor,offset).all();
  return response({messages:rows.results.slice(0,50),more:rows.results.length>50});
 }
 if(path==='messages/read'){
  if(!validId(b.id))return response({error:'Invalid message'},400);
  const out=await db.prepare("UPDATE staff_messages SET read_at=COALESCE(read_at,?) WHERE id=? AND recipient_id=?").bind(new Date().toISOString(),b.id,actor).run();
  return out.meta.changes?response({ok:true}):response({error:'Message not found'},404);
 }
 if(path==='messages/send'){
  const to=b.recipientId,nonce=b.requestId,body=typeof b.body==='string'?b.body.trim():'';
  if(!validId(to)||to===actor||typeof nonce!=='string'||! /^[a-f0-9-]{36}$/i.test(nonce)||!body||body.length>1500)return response({error:'Select a staff member and enter a message (up to 1500 characters)'},400);
  const previous=()=>db.prepare("SELECT id,recipient_id,body FROM staff_messages WHERE sender_id=? AND request_id=?").bind(actor,nonce).first();
  const existing=await previous();
  if(existing)return existing.recipient_id===to&&existing.body===body?response({ok:true,id:existing.id}):response({error:'Message request already used'},409);
  if(!await rateLimit())return response({error:'Too many messages. Try again in a minute.'},429);
  const id=crypto.randomUUID(),now=new Date().toISOString();
  const result=await db.prepare("INSERT INTO staff_messages(id,sender_id,recipient_id,request_id,body,sent_at) SELECT ?,a.id,r.id,?,?,? FROM staff_accounts a,staff_accounts r WHERE a.id=? AND r.id=? AND a.status='approved' AND r.status='approved' AND a.removed_at IS NULL AND r.removed_at IS NULL ON CONFLICT(sender_id,request_id) DO NOTHING").bind(id,nonce,body,now,actor,to).run();
  if(result.meta.changes)return response({ok:true,id},201);
  const retry=await previous();
  if(retry&&retry.recipient_id===to&&retry.body===body)return response({ok:true,id:retry.id});
  return response({error:'Recipient is no longer available or message could not be sent'},409);
 }
 return response({error:'Not found'},404);
}
