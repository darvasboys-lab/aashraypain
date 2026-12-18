const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export const OPD_HEADERS=['Assessment date (IST)','Patient name','Parent / caregiver name','Diagnosis','Assessment instrument','Score','Encounter ID','Assessment ID'];
const tidy=(value,max)=>{
 if(typeof value!=='string'||!value.trim()||value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw Error('Enter complete OPD register details');
 return value.trim();
};
export function validateOpdRegister(raw){
 if(!raw||typeof raw!=='object')throw Error('Complete the OPD patient register');
 const parentName=tidy(raw.parentName,150),diagnosis=tidy(raw.diagnosis,250),instrument=tidy(raw.instrument,100);
 const score=raw.score;
 if(typeof score!=='number'||!Number.isFinite(score)||Math.abs(score)>100000)throw Error('Enter the recorded numerical score');
 if(/^(distress thermometer|dt)$/i.test(instrument)&&(score<0||score>10||!Number.isInteger(score)))throw Error('Distress Thermometer score must be an integer from 0 to 10');
 return {parentName,diagnosis,instrument,score};
}
const validSecret=env=>typeof env.AASHRAY_OPD_EXPORT_TOKEN==='string'&&/^[a-f0-9]{64}$/.test(env.AASHRAY_OPD_EXPORT_TOKEN)&&env.AASHRAY_OPD_EXPORT_TOKEN!==env.AASHRAY_REPORT_TOKEN;
const readyClause=`EXISTS(SELECT 1 FROM opd_register r JOIN visits v ON v.id=r.visit_id
 WHERE v.admission_id=a.id AND v.role='Counsellor' AND v.state='Completed' AND r.exported_at IS NOT NULL
 AND v.id=(SELECT latest.id FROM visits latest WHERE latest.admission_id=a.id AND latest.role='Counsellor' AND latest.state='Completed' ORDER BY latest.ended_at DESC,latest.id DESC LIMIT 1))
 AND NOT EXISTS(SELECT 1 FROM opd_register pending JOIN visits pv ON pv.id=pending.visit_id WHERE pv.admission_id=a.id AND pending.exported_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM visits open WHERE open.admission_id=a.id AND open.ended_at IS NULL)`;
const REQUEST_WINDOW_MS=15*60*1000;
const activeManual=`SELECT id,requested_at,expires_at,completed_at,expired_at FROM opd_manual_sync_requests
 WHERE completed_at IS NULL AND expired_at IS NULL AND expires_at>?`;
const latestManual='SELECT requested_at,expires_at,completed_at,expired_at FROM opd_manual_sync_requests ORDER BY requested_at DESC,rowid DESC LIMIT 1';
const publicManual=(row,now)=>row?{
 state:row.completed_at!==null?'completed':row.expired_at!==null||row.expires_at<=now?'expired':'pending',
 requestedAt:new Date(row.requested_at).toISOString(),
 completedAt:row.completed_at===null?null:new Date(row.completed_at).toISOString(),
 expiresAt:new Date(row.expires_at).toISOString()
}:null;
export async function requestOpdSync(env,actor,now=Date.now()){
 if(!validSecret(env))return reply({error:'OPD register sync is not enabled'},409);
 // D1 batch serializes expiry and creation; duplicate clicks reuse the only pending request.
 await env.DB.batch([
  env.DB.prepare('UPDATE opd_manual_sync_requests SET expired_at=? WHERE completed_at IS NULL AND expired_at IS NULL AND expires_at<=?').bind(now,now),
  env.DB.prepare(`INSERT INTO opd_manual_sync_requests(id,requested_by,requested_at,expires_at)
   SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM opd_manual_sync_requests WHERE completed_at IS NULL AND expired_at IS NULL)`).bind(crypto.randomUUID(),actor,now,now+REQUEST_WINDOW_MS)
 ]);
 const row=await env.DB.prepare(activeManual).bind(now).first()||await env.DB.prepare(latestManual).first();
 if(!row)return reply({error:'Unable to queue manual sync. Refresh before retrying.'},409);
 return reply({ok:true,manualSync:publicManual(row,now)},202);
}
export async function opdStatus(env,now=Date.now()){
 const row=await env.DB.prepare(`SELECT COUNT(*) AS total,COALESCE(SUM(CASE WHEN ${readyClause} THEN 1 ELSE 0 END),0) AS ready FROM admissions a WHERE a.ward='OPD' AND a.discharged_at IS NULL`).first();
 const latest=await env.DB.prepare(latestManual).first();
 return {enabled:validSecret(env),total:Number(row.total),ready:Number(row.ready),manualSync:publicManual(latest,now)};
}
export async function closeOpd(env,actor,expected,now=Date.now()){
 if(!validSecret(env))return reply({error:'OPD register sync is not enabled'},409);
 if(!Number.isInteger(expected)||expected<=0)return reply({error:'Refresh the OPD list and confirm again'},409);
 // One statement guards the entire active OPD cohort, including concurrent registration and open visits.
 const result=await env.DB.prepare(`WITH cohort AS MATERIALIZED (SELECT a.id,CASE WHEN ${readyClause} THEN 1 ELSE 0 END AS ready FROM admissions a WHERE a.ward='OPD' AND a.discharged_at IS NULL)
 UPDATE admissions SET discharged_at=?,discharged_by=? WHERE id IN (SELECT id FROM cohort) AND (SELECT COUNT(*) FROM cohort)=? AND NOT EXISTS(SELECT 1 FROM cohort WHERE ready=0)`).bind(new Date(now).toISOString(),actor,expected).run();
 if(result.meta.changes!==expected)return reply({error:'OPD has unsynced or unfinished assessments, or the list changed. Refresh and try again.'},409);
 return reply({ok:true,closed:expected});
}
const allPending=`SELECT v.day,r.patient_name,r.parent_name,r.diagnosis,r.instrument,r.score,v.admission_id,v.id
 FROM opd_register r JOIN visits v ON v.id=r.visit_id JOIN admissions a ON a.id=v.admission_id
 WHERE a.ward='OPD' AND v.role='Counsellor' AND v.state='Completed' AND r.exported_at IS NULL`;
const values=r=>[r.day,r.patient_name,r.parent_name,r.diagnosis,r.instrument,r.score,r.admission_id,r.id];
const digest=async row=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(row)))),b=>b.toString(16).padStart(2,'0')).join('');
export async function opdExportRoute(req,env,now=Date.now()){
 const url=new URL(req.url);
 if(env.AASHRAY_HOSTED_DEMO!=='1'||url.protocol!=='https:'||!/^pgich-aashray-staff\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname))return reply({error:'Not found'},404);
 if(!validSecret(env))return reply({error:'OPD export disabled'},503);
 const auth=req.headers.get('Authorization')||'',secret=env.AASHRAY_OPD_EXPORT_TOKEN;
 if(!/^Bearer [a-f0-9]{64}$/.test(auth))return reply({error:'Unauthorized'},401);
 let diff=0;for(let i=0;i<64;i++)diff|=secret.charCodeAt(i)^auth.charCodeAt(i+7);
 if(diff!==0)return reply({error:'Unauthorized'},401);
 if(!['GET','POST'].includes(req.method))return reply({error:'Method not allowed'},405);
 const manual=url.searchParams.get('manual')==='1';
 if(manual&&req.method==='GET'&&url.searchParams.get('check')==='1')return reply({ok:true,version:1});
 if(!manual&&new Date(now+19800000).getUTCHours()<19)return reply({error:'OPD sync opens at 19:00 IST'},409);
 try{
  // Manual polling is token-authenticated and cannot fetch patient rows without a live staff request.
  const request=manual?await env.DB.prepare(activeManual).bind(now).first():null;
  if(manual&&!request)return req.method==='GET'?reply({version:1,requestId:null,headers:OPD_HEADERS,rows:[]}):reply({error:'Manual request expired or already completed'},409);
  if(req.method==='GET'){
   const result=await env.DB.prepare(allPending+' ORDER BY v.ended_at,v.id LIMIT 100').all();
   return reply({version:1,...(manual?{requestId:request.id}:{}),headers:OPD_HEADERS,rows:await Promise.all(result.results.map(async r=>{const row=values(r);return {values:row,digest:await digest(row)}}))});
  }
  const raw=await req.text();if(raw.length>16000)return reply({error:'Request too large'},413);
  const {receipts,requestId}=JSON.parse(raw);
  if(manual&&requestId!==request.id)return reply({error:'Manual request changed. Retry the sync.'},409);
  if(!Array.isArray(receipts)||(!manual&&receipts.length<1)||receipts.length>100||new Set(receipts.map(x=>x?.id)).size!==receipts.length||receipts.some(x=>typeof x?.id!=='string'||!/^[-a-zA-Z0-9]{1,100}$/.test(x.id)||!/^([a-f0-9]{64})$/.test(x.digest)))return reply({error:'Invalid receipts'},400);
  const statements=[];
  for(const x of receipts){
   const r=await env.DB.prepare(allPending.replace(' AND r.exported_at IS NULL','')+' AND v.id=?').bind(x.id).first();
   if(!r||await digest(values(r))!==x.digest)return reply({error:'Receipt does not match register'},409);
   statements.push(env.DB.prepare('UPDATE opd_register SET exported_at=? WHERE visit_id=? AND exported_at IS NULL').bind(new Date(now).toISOString(),x.id));
  }
  if(statements.length)await env.DB.batch(statements);
  let complete=false;
  // Recheck the entire pending register atomically. A newly completed assessment or >100-row
  // backlog keeps the job queued for the next poll; an empty batch never claims unsaved rows.
  if(manual){
   const done=await env.DB.prepare(`UPDATE opd_manual_sync_requests SET completed_at=? WHERE id=? AND completed_at IS NULL AND expired_at IS NULL AND expires_at>? AND NOT EXISTS(${allPending})`).bind(now,request.id,now).run();
   complete=done.meta.changes===1;
  }
  return reply({ok:true,count:receipts.length,...(manual?{complete}:{})});
 }catch{return reply({error:'OPD register sync failed'},500)}
}
