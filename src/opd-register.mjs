import {istDay} from './scoring.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export const OPD_LIST_HEADERS=['Registration date (IST)','Patient name','Parent / caregiver name','Diagnosis','Assessment instrument','Score','Counselling status','Encounter status','Assessment date (IST)','Encounter ID','Assessment ID'];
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
const latestOutcomeId="(SELECT v.id FROM visits v WHERE v.admission_id=a.id AND v.role='Counsellor' AND v.ended_at IS NOT NULL ORDER BY v.ended_at DESC,v.id DESC LIMIT 1)";
const latestRegisterId="(SELECT v.id FROM visits v JOIN opd_register r ON r.visit_id=v.id WHERE v.admission_id=a.id AND v.role='Counsellor' AND v.state='Completed' ORDER BY v.ended_at DESC,v.id DESC LIMIT 1)";
// Keep the original receipt format for unchanged names. A new correction ID
// invalidates old or in-flight roster receipts without overwriting signed assessments.
const nameRevision="COALESCE((SELECT c.id FROM patient_detail_corrections c WHERE c.admission_id=a.id AND c.old_name<>c.new_name ORDER BY c.rowid DESC LIMIT 1),'')";
const rosterVersion=`(json_array(a.admitted_at,a.discharged_at,${latestOutcomeId},${latestRegisterId}) || ${nameRevision})`;
const rosterVerified=`EXISTS(SELECT 1 FROM opd_patient_list_receipts pr WHERE pr.admission_id=a.id AND pr.snapshot_version=${rosterVersion})`;
const rosterState=`SELECT a.id,a.admitted_at,a.discharged_at,p.name,latest.state AS outcome,
 registered.id AS assessment_id,registered.day AS assessment_day,r.parent_name,r.diagnosis,r.instrument,r.score,
 json_array(a.admitted_at,a.discharged_at,latest.id,registered.id) || ${nameRevision} AS snapshot_version,pr.snapshot_version AS verified_version
 FROM admissions a JOIN patients p ON p.id=a.patient_id
 LEFT JOIN visits latest ON latest.id=${latestOutcomeId}
 LEFT JOIN visits registered ON registered.id=${latestRegisterId}
 LEFT JOIN opd_register r ON r.visit_id=registered.id
 LEFT JOIN opd_patient_list_receipts pr ON pr.admission_id=a.id
 WHERE a.ward='OPD'`;
const pendingRoster=`SELECT * FROM (${rosterState}) WHERE verified_version IS NULL OR verified_version<>snapshot_version`;
const rosterValues=r=>[istDay(r.admitted_at),r.name,r.parent_name??'',r.diagnosis??'',r.instrument??'',r.score??'',
 r.outcome==='Completed'?(r.assessment_id?'Completed':'Completed – details not recorded'):(r.outcome||'Pending counselling'),
 r.discharged_at?'Closed':'Active',r.assessment_day??'',r.id,r.assessment_id??''];
const readyClause=`EXISTS(SELECT 1 FROM opd_register r JOIN visits v ON v.id=r.visit_id
 WHERE v.admission_id=a.id AND v.role='Counsellor' AND v.state='Completed' AND r.exported_at IS NOT NULL
 AND v.id=(SELECT latest.id FROM visits latest WHERE latest.admission_id=a.id AND latest.role='Counsellor' AND latest.state='Completed' ORDER BY latest.ended_at DESC,latest.id DESC LIMIT 1))
 AND NOT EXISTS(SELECT 1 FROM opd_register pending JOIN visits pv ON pv.id=pending.visit_id WHERE pv.admission_id=a.id AND pending.exported_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM visits open WHERE open.admission_id=a.id AND open.ended_at IS NULL)
 AND ${rosterVerified}`;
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
// Stable order lets the confirmation bind to this exact set of encounters and open visits.
const opdCohort=`SELECT a.id,a.admitted_at,
  (SELECT c.id FROM patient_detail_corrections c WHERE c.admission_id=a.id ORDER BY c.rowid DESC LIMIT 1) AS correction,
  (${readyClause}) AS ready,(${rosterVerified}) AS synced,${latestRegisterId} IS NOT NULL AS registered,
  (SELECT group_concat(id,',') FROM (SELECT id FROM visits WHERE admission_id=a.id AND ended_at IS NULL ORDER BY id)) AS unfinished
  FROM admissions a WHERE a.ward='OPD' AND a.discharged_at IS NULL ORDER BY a.admitted_at,a.id`;
const cohortQuery=`SELECT json_group_array(json_array(id,admitted_at,ready,synced,registered,unfinished,correction)) AS snapshot FROM (${opdCohort})`;
async function readCohort(env){
 const {snapshot}=await env.DB.prepare(cohortQuery).first();
 const results=JSON.parse(snapshot).map(([id,admitted_at,ready,synced,registered,unfinished])=>({id,admitted_at,ready,synced,registered,unfinished}));
 return {results,snapshot,revision:await digest(snapshot)};
}
export async function pendingClosedOpd(env){
 const {results}=await env.DB.prepare(`SELECT a.id,
  EXISTS(SELECT 1 FROM visits v WHERE v.admission_id=a.id AND v.ended_at IS NULL) AS unfinished,
  ${latestRegisterId} IS NULL AS missing,
  NOT (${rosterVerified}) AS rosterPending,
  EXISTS(SELECT 1 FROM opd_register r JOIN visits v ON v.id=r.visit_id WHERE v.admission_id=a.id AND r.exported_at IS NULL) AS exportPending
  FROM admissions a WHERE a.ward='OPD' AND a.discharged_at IS NOT NULL ORDER BY a.discharged_at DESC,a.id`).all();
 return reply({rows:results.map(r=>({id:r.id,reasons:[
  r.unfinished?'Unfinished visit':'',r.missing?'Counselling register incomplete':'',
  r.rosterPending?'Closed list sync pending':'',r.exportPending?'Assessment sync pending':''
 ].filter(Boolean)})).filter(r=>r.reasons.length)});
}
export async function closePendingOpd(env,actor,body,now=Date.now()){
 const {results,snapshot,revision}=await readCohort(env);
 const pending=results.filter(x=>!x.ready).length;
 const stale=()=>reply({error:'OPD records changed. Review the refreshed list and confirm again.'},409);
 if(!results.length||body.expected!==results.length||body.pending!==pending||body.revision!==revision)return stale();
 // The discharge trigger closes access to unfinished forms. Do not edit visits, scores or export receipts.
 const out=await env.DB.prepare(`WITH current_list AS MATERIALIZED (${cohortQuery})
  UPDATE admissions SET discharged_at=?,discharged_by=?
  WHERE ward='OPD' AND discharged_at IS NULL AND (SELECT snapshot FROM current_list)=?`)
  .bind(new Date(now).toISOString(),actor,snapshot).run();
 if(out.meta.changes!==results.length)return stale();
 return reply({ok:true,closed:out.meta.changes,pending});
}
export async function opdStatus(env,now=Date.now()){
 const {results,revision}=await readCohort(env);
 const latest=await env.DB.prepare(latestManual).first();
 const blockers=results.filter(r=>!r.ready).map(r=>({id:r.id,reason:r.unfinished?'Unfinished visit':
  !r.registered?'Counselling register incomplete':!r.synced?'Patient list sync pending':'Assessment sync pending'}));
 const today=istDay(now);
 return {revision,unfinishedCount:results.filter(r=>r.unfinished).length,enabled:validSecret(env),total:results.length,ready:results.length-blockers.length,
  namesSynced:results.filter(r=>r.synced).length,registerAvailable:results.filter(r=>r.registered).length,
  earlier:results.filter(r=>istDay(r.admitted_at)<today).length,blockers,manualSync:publicManual(latest,now)};
}
export async function closeOpd(env,actor,expected,now=Date.now()){
 if(!validSecret(env))return reply({error:'OPD register sync is not enabled'},409);
 if(!Number.isInteger(expected)||expected<=0)return reply({error:'Refresh the OPD list and confirm again'},409);
 // One statement guards the entire active OPD cohort, including concurrent registration and open visits.
 const result=await env.DB.prepare(`WITH cohort AS MATERIALIZED (SELECT a.id,CASE WHEN ${readyClause} THEN 1 ELSE 0 END AS ready FROM admissions a WHERE a.ward='OPD' AND a.discharged_at IS NULL)
 UPDATE admissions SET discharged_at=?,discharged_by=? WHERE id IN (SELECT id FROM cohort) AND (SELECT COUNT(*) FROM cohort)=? AND NOT EXISTS(SELECT 1 FROM cohort WHERE ready=0) AND NOT EXISTS(${activeManual})`).bind(new Date(now).toISOString(),actor,expected,now).run();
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
  if(manual&&!request)return req.method==='GET'?reply({version:1,requestId:null,headers:OPD_HEADERS,rows:[],rosterHeaders:OPD_LIST_HEADERS,rosterRows:[]}):reply({error:'Manual request expired or already completed'},409);
  if(req.method==='GET'){
   // Bound the combined batch to keep database operations within free Worker limits.
   const roster=await env.DB.prepare(pendingRoster+' ORDER BY admitted_at,id LIMIT 40').all();
   const result=await env.DB.prepare(allPending+' ORDER BY v.ended_at,v.id LIMIT ?').bind(40-roster.results.length).all();
   return reply({version:1,...(manual?{requestId:request.id}:{}),headers:OPD_HEADERS,rows:await Promise.all(result.results.map(async r=>{const row=values(r);return {values:row,digest:await digest(row)}})),rosterHeaders:OPD_LIST_HEADERS,rosterRows:await Promise.all(roster.results.map(async r=>{const row=rosterValues(r);return {values:row,digest:await digest(row)}}))});
  }
  const raw=await req.text();if(raw.length>32000)return reply({error:'Request too large'},413);
  const {receipts,rosterReceipts=[],requestId}=JSON.parse(raw);
  if(manual&&requestId!==request.id)return reply({error:'Manual request changed. Retry the sync.'},409);
  const validReceipts=list=>Array.isArray(list)&&list.length<=40&&new Set(list.map(x=>x?.id)).size===list.length&&!list.some(x=>typeof x?.id!=='string'||!/^[-a-zA-Z0-9]{1,100}$/.test(x.id)||!/^([a-f0-9]{64})$/.test(x.digest));
  if(!validReceipts(receipts)||!validReceipts(rosterReceipts)||receipts.length+rosterReceipts.length>40||(!manual&&!receipts.length&&!rosterReceipts.length))return reply({error:'Invalid receipts'},400);
  const statements=[];
  const lookup=async(base,column,list)=>list.length?new Map((await env.DB.prepare(base+' AND '+column+' IN ('+list.map(()=>'?').join(',')+')').bind(...list.map(x=>x.id)).all()).results.map(r=>[r.id,r])):new Map();
  const [registerById,rosterById]=await Promise.all([lookup(allPending.replace(' AND r.exported_at IS NULL',''),'v.id',receipts),lookup(rosterState,'a.id',rosterReceipts)]);
  for(const x of receipts){
   const r=registerById.get(x.id);
   if(!r||await digest(values(r))!==x.digest)return reply({error:'Receipt does not match register'},409);
   statements.push(env.DB.prepare('UPDATE opd_register SET exported_at=? WHERE visit_id=? AND exported_at IS NULL').bind(new Date(now).toISOString(),x.id));
  }
  for(const x of rosterReceipts){
   const r=rosterById.get(x.id);
   if(!r||await digest(rosterValues(r))!==x.digest)return reply({error:'Receipt does not match patient list'},409);
   statements.push(env.DB.prepare(`INSERT INTO opd_patient_list_receipts(admission_id,snapshot_version,digest,exported_at) VALUES(?,?,?,?)
    ON CONFLICT(admission_id) DO UPDATE SET snapshot_version=excluded.snapshot_version,digest=excluded.digest,exported_at=excluded.exported_at`).bind(r.id,r.snapshot_version,x.digest,new Date(now).toISOString()));
  }
  if(statements.length)await env.DB.batch(statements);
  let complete=false;
  // Recheck the entire pending register atomically. A newly completed assessment or larger
  // backlog keeps the job queued for the next poll; an empty batch never claims unsaved rows.
  if(manual){
   const done=await env.DB.prepare(`UPDATE opd_manual_sync_requests SET completed_at=? WHERE id=? AND completed_at IS NULL AND expired_at IS NULL AND expires_at>? AND NOT EXISTS(${allPending}) AND NOT EXISTS(${pendingRoster})`).bind(now,request.id,now).run();
   complete=done.meta.changes===1;
  }
  return reply({ok:true,count:receipts.length,rosterCount:rosterReceipts.length,...(manual?{complete}:{})});
 }catch{return reply({error:'OPD register sync failed'},500)}
}
