import {painScore,roles,states,istDay} from './scoring.mjs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(obj,status=200)=>Response.json(obj,{status,headers});
const clean=(v,n)=>{if(typeof v!=='string'||v.length>n)throw Error('Invalid text');return v.trim()};
export default {async fetch(req,env){
 const url=new URL(req.url);
 // Explicit local prototype only. Never accept real patient records or expose remote demo API.
 if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname))return json({error:'Local fictional prototype only'},403);
 if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(req);
 if(req.method==='POST'&&req.headers.get('Origin')!==url.origin)return json({error:'Same-origin request required'},403);
 try{
 if(url.pathname==='/api/data'&&req.method==='GET'){
  const patients=await env.DB.prepare('SELECT a.id,p.name,p.months,a.ward,a.bed FROM admissions a JOIN patients p ON p.id=a.patient_id WHERE a.discharged_at IS NULL ORDER BY a.ward,a.bed').all();
  const rows=await env.DB.prepare('SELECT admission_id AS id,day,role,score,scale,items,notes,plan,started_at AS start,ended_at AS end,state,staff_id AS staff FROM visits WHERE ended_at IS NOT NULL ORDER BY ended_at,id').all();
  return json({patients:patients.results,records:rows.results,day:istDay(Date.now())});
 }
 if(req.method!=='POST')return json({error:'Not found'},404);
 const raw=await req.text();if(raw.length>16000)return json({error:'Request too large'},413);const b=JSON.parse(raw);
 if(url.pathname==='/api/start'){
  if(!roles.includes(b.role))throw Error('Invalid role');const p=await env.DB.prepare('SELECT a.id,p.name,p.id AS hospital_id FROM admissions a JOIN patients p ON p.id=a.patient_id WHERE a.id=? AND a.discharged_at IS NULL').bind(b.id).first();
  if(!p||clean(b.name,100).toLowerCase()!==p.name.toLowerCase()||clean(b.hospitalId,100).toUpperCase()!==p.hospital_id)throw Error('Identifiers do not match');
  const id=crypto.randomUUID(),start=new Date().toISOString(),staff='Demo '+b.role;
  await env.DB.batch([env.DB.prepare('INSERT INTO visits(id,admission_id,role,staff_id,started_at) VALUES(?,?,?,?,?)').bind(id,p.id,b.role,staff,start),env.DB.prepare('INSERT INTO audit_events VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),id,'START',staff,start)]);
  return json({id,start});
 }
 if(url.pathname==='/api/finish'){
  const v=await env.DB.prepare('SELECT * FROM visits WHERE id=?').bind(b.visitId).first();if(!v||v.ended_at)return json({error:'Unknown or already completed visit'},409);
  if(!states.includes(b.state))throw Error('Invalid outcome');const notes=clean(b.notes,4000),plan=clean(b.plan,4000),done=b.state==='Completed';if((!done||v.role!=='Doctor')&&!notes)throw Error('Observations or reason required');
  const scored=done&&v.role==='Doctor';const scale=scored?b.scale:null,score=scored?painScore(scale,b.items,b.direct):null;const items=scored?JSON.stringify({items:b.items,direct:b.direct}):null;
  const end=new Date().toISOString(),day=istDay(end);const auditId=crypto.randomUUID();
  const out=await env.DB.batch([env.DB.prepare('UPDATE visits SET ended_at=?,day=?,state=?,scale=?,score=?,items=?,notes=?,plan=?,protocol_version=? WHERE id=? AND ended_at IS NULL').bind(end,day,b.state,scale,score,items,notes,plan,scored?'draft-pain-protocol-v1':null,v.id),env.DB.prepare('INSERT INTO audit_events SELECT ?,id,?,?,? FROM visits WHERE id=? AND changes()=1').bind(auditId,'FINISH',v.staff_id,end,v.id)]);
  if(out[0].meta.changes!==1)return json({error:'Already completed'},409);return json({ok:true});
 }
 return json({error:'Not found'},404);
 }catch(e){return json({error:e.message?.startsWith('D1_')?'Database error':String(e.message||'Invalid request')},400)}
}};
