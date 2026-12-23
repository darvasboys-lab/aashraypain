import {validateWardCounsellorDetails} from './counsellor-details.mjs';
import {correctPatientDetails,releasePatientBed} from './patient-management.mjs';
import {validateOpdRegister,opdStatus,closeOpd,closePendingOpd,pendingClosedOpd,opdExportRoute,requestOpdSync} from './opd-register.mjs';
import {reportingRoute} from './reporting.mjs';
import {dailySheets} from './daily-sheets.mjs';
import {specialist} from '../public/specialist.mjs';
import {painScore,roles,states,istDay,allowedScales} from './scoring.mjs';
import {identifyReviewPatterns,REVIEW_SECONDS,REVIEW_COUNT} from './review.mjs';
import {getAccount,authRoute,wardAllowed} from './auth.mjs';
// Set at build time by deploy-staff.mjs. No staff or patient data in this endpoint.
const release=typeof AASHRAY_RELEASE==='number'?AASHRAY_RELEASE:1;
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(obj,status=200)=>Response.json(obj,{status,headers});
const canManageOpd=a=>['Doctor','HOD','Counsellor','OT'].includes(a?.role);
async function opdPanelFor(env,account){
 if(!canManageOpd(account))return null;
 const status=await opdStatus(env);
 if(wardAllowed(account,'OPD'))return status;
 const {blockers,...summary}=status;
 return {...summary,summaryOnly:true};
}
const clean=(v,n)=>{if(typeof v!=='string'||v.length>n)throw Error('Invalid text');return v.trim()};
export default {async scheduled(event,env){
 await dailySheets(event,env);
},async fetch(req,env){
 const url=new URL(req.url);
 // Public login shell; all patient APIs require approved staff sessions in hosted mode.
 const hosted=env.AASHRAY_HOSTED_DEMO==='1';
 if(hosted){if(url.protocol!=='https:'||!/^pgich-aashray-(?:demo|staff)\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname))return json({error:'Invalid demo host'},403)}
 else if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname))return json({error:'Local fictional prototype only'},403);
 const legacy=!hosted&&env.TEST_LEGACY_API==='1';
 if(url.pathname==='/aashray-release.json'&&req.method==='GET')return json({release});
 if(!url.pathname.startsWith('/api/')){
  const rolePages=['/doctor','/counsellor','/opd-counsellor','/ward-counsellor','/ot','/hod','/resident'];
  const path=url.pathname.replace(/\/$/,'');
  const pageUrl=new URL(req.url);
  if(rolePages.includes(path))pageUrl.pathname='/';
  const response=await env.ASSETS.fetch(rolePages.includes(path)?new Request(pageUrl,req):req);
  const protectedHeaders=new Headers(response.headers);
  for(const [k,v] of Object.entries(headers))protectedHeaders.set(k,v);
  protectedHeaders.set('X-Frame-Options','DENY');
  protectedHeaders.set('X-Robots-Tag','noindex, nofollow');
  const asset=new Response(response.body,{status:response.status,statusText:response.statusText,headers:protectedHeaders});
  if(response.ok&&req.method==='GET'&&protectedHeaders.get('Content-Type')?.includes('text/html')&&typeof HTMLRewriter!=='undefined'){
   asset.headers.delete('ETag');
   return new HTMLRewriter().on('html',{element(el){el.setAttribute('data-release',String(release))}}).transform(asset);
  }
  return asset;
 }
 if(url.pathname==='/api/reporting/opd')return opdExportRoute(req,env);
 if(url.pathname==='/api/reporting/daily')return reportingRoute(req,env);
 if(req.method==='POST'&&req.headers.get('Origin')!==url.origin)return json({error:'Same-origin request required'},403);
 try{
 const account=legacy?null:await getAccount(req,env);
 if(url.pathname.startsWith('/api/auth/')){
  const path=url.pathname.slice('/api/auth/'.length);
  if(req.method!=='POST')return json({error:'Method not allowed'},405);
  const raw=await req.text();if(raw.length>8000)return json({error:'Request too large'},413);
  return await authRoute(req,env,path,JSON.parse(raw),account);
 }
 if(!legacy&&!account)return json({error:'Sign in required'},401);
 // Default-deny every clinical/admin route for Resident, including future routes.
 if(account?.role==='Resident'&&!(url.pathname==='/api/data'&&req.method==='GET'))return json({error:'Resident access is read-only'},403);
 if(url.pathname==='/api/opd/yesterday'&&req.method==='GET'){
  if(!canManageOpd(account)||!wardAllowed(account,'OPD'))return json({error:'OPD access required'},403);
  const now=Date.now(),yesterday=istDay(now-86400000);
  const dates=url.searchParams.getAll('date'),day=dates[0]??yesterday;
  if(dates.length>1||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>yesterday||day.startsWith('0000')||
     !Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)
   return json({error:'Choose a valid date before today (IST).'},400);
  const startOfDay=Date.parse(day+'T00:00:00+05:30');
  // Slots are reused and may no longer exist. Group by admission, never by bed.
  const {results}=await env.DB.prepare(`
   SELECT a.id,a.bed,a.admitted_at AS admittedAt,a.discharged_at AS dischargedAt,
    p.name,p.months,p.sex,p.cr_last4 AS crLast4,
    v.role,v.staff_id AS staff,v.started_at AS start,v.ended_at AS end,v.state,
    v.scale,v.score,v.notes,v.plan,r.parent_name,r.diagnosis,r.instrument,r.score AS registerScore
   FROM admissions a JOIN patients p ON p.id=a.patient_id
   LEFT JOIN visits v ON v.admission_id=a.id AND v.ended_at IS NOT NULL
    AND (?='HOD' OR v.role=? OR v.role='Doctor')
   LEFT JOIN opd_register r ON r.visit_id=v.id AND v.role='Counsellor'
   WHERE a.ward='OPD' AND a.admitted_at>=? AND a.admitted_at<?
   ORDER BY CAST(a.bed AS INTEGER),a.admitted_at,a.id,v.ended_at,v.id
  `).bind(account.role,account.role,new Date(startOfDay).toISOString(),new Date(startOfDay+86400000).toISOString()).all();
  const list=new Map();
  for(const row of results){
   const {id,bed,admittedAt,dischargedAt,name,months,sex,crLast4,role,staff,start,end,state,scale,score,notes,plan}=row;
   if(!list.has(id))list.set(id,{bed,admittedAt,dischargedAt,name,months,sex,crLast4,visits:[]});
   if(!role)continue;
   const visit={ward:'OPD',role,end,state,scale,score};
   if(account.role==='HOD'||role===account.role){
    Object.assign(visit,{staff,start,notes,plan});
    if(row.instrument)visit.opdRegister={parentName:row.parent_name,diagnosis:row.diagnosis,instrument:row.instrument,score:row.registerScore};
   }
   list.get(id).visits.push(visit);
  }
  return json({day,yesterday,patients:[...list.values()]});
 }
 if(url.pathname==='/api/data'&&req.method==='GET'){
  const patients=await env.DB.prepare('SELECT a.id,p.name,p.months,p.sex,p.cr_last4 AS crLast4,a.ward,a.bed,a.admitted_at AS admittedAt,a.discharged_at AS dischargedAt FROM admissions a JOIN patients p ON p.id=a.patient_id LEFT JOIN ward_catalog w ON w.name=a.ward LEFT JOIN ward_beds b ON b.ward=a.ward AND b.bed=a.bed WHERE a.discharged_at IS NULL ORDER BY CASE WHEN w.name=\'OPD\' THEN 0 ELSE 1 END,w.display_order,b.sort_index,a.id').all();
  const rows=await env.DB.prepare('SELECT admission_id AS id,day,role,score,scale,items,notes,plan,started_at AS start,ended_at AS end,state,staff_id AS staff,id AS internalVisitId'+(account?.role==='HOD'?',staff_account_id AS accountId, id AS visitId':'')+' FROM visits WHERE ended_at IS NOT NULL ORDER BY ended_at,id').all();
  const wards=await env.DB.prepare('SELECT name,display_name,bed_count,display_order FROM ward_catalog ORDER BY CASE WHEN name=\'OPD\' THEN 0 ELSE 1 END,display_order').all();
  const beds=await env.DB.prepare('SELECT b.ward,b.bed,b.cubicle,b.sort_index FROM ward_beds b JOIN ward_catalog w ON w.name=b.ward ORDER BY CASE WHEN w.name=\'OPD\' THEN 0 ELSE 1 END,w.display_order,b.sort_index').all();
  const opdRows=account&&['Counsellor','HOD'].includes(account.role)&&wardAllowed(account,'OPD')?(await env.DB.prepare('SELECT visit_id,parent_name,diagnosis,instrument,score FROM opd_register').all()).results:[];
  const wardRows=account&&['Counsellor','HOD'].includes(account.role)&&(account.role==='HOD'||account.counsellorScope!=='OPD')?(await env.DB.prepare('SELECT visit_id,parent_name,diagnosis,instrument,score FROM ward_counsellor_details').all()).results:[];
  const opdMap=new Map(opdRows.map(r=>[r.visit_id,r])),wardMap=new Map(wardRows.map(r=>[r.visit_id,r]));
  for(const row of rows.results){const detail=opdMap.get(row.internalVisitId),wardDetail=wardMap.get(row.internalVisitId);delete row.internalVisitId;if(row.role==='Counsellor'&&detail)row.opdRegister={parentName:detail.parent_name,diagnosis:detail.diagnosis,instrument:detail.instrument,score:detail.score};if(row.role==='Counsellor'&&wardDetail)row.counsellorDetails={parentName:wardDetail.parent_name,diagnosis:wardDetail.diagnosis,instrument:wardDetail.instrument,score:wardDetail.score}}
  const visible=account?.role==='Resident'?rows.results.filter(r=>r.role==='Doctor').map(r=>({id:r.id,day:r.day,role:r.role,score:r.score,scale:r.scale,state:r.state,end:r.end})):legacy||account.role==='HOD'?rows.results:rows.results.filter(r=>r.role===account.role||r.role==='Doctor').map(r=>r.role===account.role?r:{id:r.id,day:r.day,role:r.role,score:r.score,scale:r.scale,state:r.state,staff:'',notes:'',plan:''});
  const archivedPatients=!legacy&&['Doctor','HOD'].includes(account.role)?(await env.DB.prepare("SELECT a.id,p.name,p.months,p.sex,p.cr_last4 AS crLast4,a.ward,a.bed,a.admitted_at AS admittedAt,a.discharged_at AS dischargedAt FROM admissions a JOIN patients p ON p.id=a.patient_id WHERE a.discharged_at IS NOT NULL ORDER BY a.discharged_at DESC,a.id").all()).results:[];
  const scopedPatients=patients.results.filter(p=>wardAllowed(account,p.ward)).map(p=>account?.role==='Resident'?{id:p.id,name:p.name,ward:p.ward,bed:p.bed,months:p.months,sex:p.sex}:p);
  const allowedIds=new Set([...scopedPatients,...archivedPatients].map(p=>p.id));
  return json({patients:scopedPatients,archivedPatients,records:visible.filter(r=>allowedIds.has(r.id)),wards:wards.results.filter(v=>wardAllowed(account,v.name)),beds:beds.results.filter(v=>wardAllowed(account,v.ward)),day:istDay(Date.now()),opdClosure:await opdPanelFor(env,account)});
 }
 if(req.method!=='POST')return json({error:'Not found'},404);
 const raw=await req.text();if(raw.length>16000)return json({error:'Request too large'},413);const b=JSON.parse(raw);
 if(account){
  // Only HOD can choose a clinical workflow. The authenticated account remains the author.
  b.role=account.role;b.staffName=account.name;b.designation=account.designation;
  if(url.pathname==='/api/start'){
   if(account.role==='HOD'){
    if(!roles.includes(b.clinicalRole))return json({error:'Select Doctor, Counsellor or OT assessment'},400);
    b.role=b.clinicalRole;
   }else if(b.clinicalRole!=null&&b.clinicalRole!==account.role)return json({error:'Clinical workflow not authorized for this account'},403);
  }
 }
 if(['/api/hod-review','/api/hod-review/ack'].includes(url.pathname)){
  if(!account||account.role!=='HOD')return json({error:'HOD only'},403);
  const day=istDay(Date.now());
  const rows=await env.DB.prepare("SELECT v.id AS visitId,v.admission_id AS id,v.role,v.staff_id AS staff,v.staff_account_id AS accountId,v.started_at AS start,v.ended_at AS end,v.state,a.ward,a.bed,p.name FROM visits v JOIN admissions a ON a.id=v.admission_id JOIN patients p ON p.id=a.patient_id WHERE v.day=? AND v.state='Completed' AND v.role IN ('OT','Counsellor') ORDER BY v.ended_at,v.id").bind(day).all();
  const alerts=await identifyReviewPatterns(day,rows.results);
  if(url.pathname.endsWith('/ack')){
   if(b.day!==day||!Array.isArray(b.keys)||!b.keys.length||b.keys.length>200||b.keys.some(k=>typeof k!=='string'||!/^[a-f0-9]{64}$/.test(k)))return json({error:'Review changed. Refresh and acknowledge again.'},409);
   const keys=[...new Set(b.keys)],current=new Set(alerts.map(g=>g.patternKey));
   if(keys.some(k=>!current.has(k)))return json({error:'New timing activity detected. Review the updated alerts.'},409);
   const now=new Date().toISOString();
   await env.DB.batch(keys.map(k=>env.DB.prepare("INSERT INTO timing_review_ack(hod_id,day,pattern_key,acknowledged_at) VALUES(?,?,?,?) ON CONFLICT(hod_id,day,pattern_key) DO NOTHING").bind(account.id,day,k,now)));
  }
  const reviewed=await env.DB.prepare("SELECT pattern_key,acknowledged_at FROM timing_review_ack WHERE hod_id=? AND day=?").bind(account.id,day).all();
  const ack=new Map(reviewed.results.map(r=>[r.pattern_key,r.acknowledged_at]));
  return json({day,seconds:REVIEW_SECONDS,count:REVIEW_COUNT,alerts:alerts.map(g=>({...g,acknowledgedAt:ack.get(g.patternKey)||null}))});
 }
 if(url.pathname==='/api/opd/request-sync'){
  if(!canManageOpd(account))return json({error:'Approved clinical staff only'},403);
  return await requestOpdSync(env,account.id);
 }
 if(url.pathname==='/api/opd/closed-review'){
  if(!['Doctor','HOD'].includes(account?.role))return json({error:'Archive access required'},403);
  return await pendingClosedOpd(env);
 }
 if(url.pathname==='/api/opd/close'){
  if(!canManageOpd(account))return json({error:'Approved clinical staff only'},403);
  if(b.confirmation==='CLOSE OPD WITH PENDING WORK')return await closePendingOpd(env,account.id,b);
  if(b.confirmation!=='CLOSE OPD')return json({error:'Confirm OPD closure'},400);
  return closeOpd(env,account.id,b.expected);
 }
 if(url.pathname==='/api/patient/edit')return await correctPatientDetails(env,account,b);
 if(url.pathname==='/api/discharge')return await releasePatientBed(env,account,b);
 if(url.pathname==='/api/purge-discharged'){
  if(!account||account.role!=='HOD')return json({error:'HOD only'},403);
  const id=clean(b.id,100),cr=clean(b.crLast4,4);
  if(!/^[0-9]{4}$/.test(cr)||b.confirmation!=='DELETE'||b.authorized!==true)return json({error:'Confirm CR, DELETE and retention authorization'},400);
  const p=await env.DB.prepare("SELECT a.patient_id FROM admissions a JOIN patients p ON p.id=a.patient_id WHERE a.id=? AND a.discharged_at IS NOT NULL AND p.cr_last4=? AND (SELECT COUNT(*) FROM admissions WHERE patient_id=a.patient_id)=1").bind(id,cr).first();
  if(!p)return json({error:'Not an eligible discharged record or CR does not match'},409);
  await env.DB.prepare('INSERT INTO patient_purge_requests(admission_id,actor,cr_last4,at,patient_id) VALUES(?,?,?,?,?)').bind(id,account.id,cr,new Date().toISOString(),p.patient_id).run();
  return json({ok:true});
 }
 if(url.pathname==='/api/opd/add-slot'){
  if(!account||!['Doctor','Counsellor','OT','HOD'].includes(account.role))return json({error:'Approved staff only'},403);
  if(!wardAllowed(account,'OPD'))return json({error:'OPD access required'},403);
  // The capacity trigger also updates ward_catalog; D1 change metadata can
  // include that update. Confirm the actual inserted slot via RETURNING.
  if(!await env.DB.prepare("SELECT name FROM ward_catalog WHERE name='OPD'").first())return json({error:'OPD catalogue not initialized; apply database migrations'},409);
  // Fill gaps before any higher occupied slots retained during the capacity reset.
  const slot=await env.DB.prepare(`INSERT INTO ward_beds(ward,bed,cubicle,sort_index)
   SELECT 'OPD',CAST(n AS TEXT),NULL,n FROM (
    SELECT MIN(b.sort_index)+1 AS n FROM ward_beds b
    WHERE b.ward='OPD' AND NOT EXISTS (
     SELECT 1 FROM ward_beds x WHERE x.ward='OPD' AND x.sort_index=b.sort_index+1
    )
   ) RETURNING bed,sort_index`).first();
  if(!slot?.bed)return json({error:'Unable to confirm new OPD slot. Refresh the directory before retrying.'},500);
  return json({ok:true,bed:slot.bed},201);
 }
 if(url.pathname==='/api/register'){
  if(![...roles,'HOD'].includes(b.role))throw Error('Invalid role');
  const name=clean(b.name,100).toUpperCase().replace(/\s+/g,' '),cr=clean(b.crLast4,4);
  const staffName=clean(b.staffName,100),designation=clean(b.designation,100);
  const ward=clean(b.ward,100),bed=clean(b.bed,30),months=b.months;
  if(!wardAllowed(account,ward))return json({error:'Patient is outside your assigned counselling area'},403);
  if(!name||!/^[0-9]{4}$/.test(cr))throw Error('Enter patient name and four CR digits');
  if(!Number.isInteger(months)||months<0||months>1440)throw Error('Enter age in years or months');
  if(!['M','F'].includes(b.sex))throw Error('Select M or F');
  if(!staffName||!designation)throw Error('Complete staff settings first');
  if(!await env.DB.prepare('SELECT 1 AS ok FROM ward_beds WHERE ward=? AND bed=?').bind(ward,bed).first())throw Error('Unknown bed');
  const occupied=()=>env.DB.prepare('SELECT id FROM admissions WHERE ward=? AND bed=? AND discharged_at IS NULL').bind(ward,bed).first();
  if(await occupied())return json({error:'Bed already registered. Return to the list to see the shared record.'},409);
  const patientId=crypto.randomUUID(),admissionId=crypto.randomUUID(),now=new Date().toISOString();
  const matchSQL=`SELECT a.id,a.ward,a.bed,a.admitted_at AS admittedAt,p.name,p.months,p.sex,p.cr_last4 AS cr
   FROM admissions a JOIN patients p ON p.id=a.patient_id
   WHERE a.discharged_at IS NULL AND p.name=? COLLATE NOCASE AND p.cr_last4=? ORDER BY a.id`;
  const lookup=async()=> (await env.DB.prepare(matchSQL).bind(name,cr).all()).results;
  const matches=await lookup(),doctor=account?.role==='Doctor';
  if(b.reviewToken!=null&&!doctor)return json({error:'Only a signed-in doctor can confirm a separate patient.'},403);
  // Bind the confirmation to this doctor, the submitted form and every active match.
  async function tokenFor(rows){
   const enc=new TextEncoder();
   const key=await crypto.subtle.importKey('raw',enc.encode(env.STAFF_AUTH_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
   const data=JSON.stringify(['registration-review',account.id,ward,bed,name,cr,months,b.sex,rows.map(m=>[m.id,m.ward,m.bed,m.admittedAt,m.name,m.months,m.sex,m.cr])]);
   return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(data)))));
  }
  async function conflict(rows){
   if(!rows.length)return json({error:'The active records changed. Check the details and save again.'},409);
   const visible=rows.filter(m=>wardAllowed(account,m.ward));
   return json({error:'Matching name and last four CR digits found.',matches:visible.map(({id,...m})=>m),
    restricted:visible.length!==rows.length,reviewToken:doctor?await tokenFor(rows):null},409);
  }
  if(matches.length||b.reviewToken!=null){
   if(!matches.length||!doctor||!b.reviewToken||b.reviewToken!==await tokenFor(matches))return conflict(matches);
  }
  const review=[];
  if(matches.length){
   // Recheck the whole snapshot inside D1's atomic batch, including changes during review.
   review.push(env.DB.prepare(`INSERT INTO registration_reviews(admission_id,doctor_id,reviewed_at,matched_ids,snapshot_current)
    WITH current_matches AS (${matchSQL})
    SELECT ?,?,?,?,(SELECT count(*) FROM current_matches)=? AND NOT EXISTS (
      SELECT id,ward,bed,admittedAt,name,months,sex,cr FROM current_matches
      EXCEPT SELECT value->>'$.id',value->>'$.ward',value->>'$.bed',value->>'$.admittedAt',
       value->>'$.name',value->>'$.months',value->>'$.sex',value->>'$.cr' FROM json_each(?)
    )`).bind(name,cr,admissionId,account.id,now,JSON.stringify(matches.map(m=>m.id)),matches.length,JSON.stringify(matches)));
  }
  try{
   await env.DB.batch([
    ...review,
    env.DB.prepare('INSERT INTO patients(id,name,months,cr_last4,sex) VALUES(?,?,?,?,?)').bind(patientId,name,months,cr,b.sex),
    env.DB.prepare('INSERT INTO admissions(id,patient_id,ward,bed,admitted_at) VALUES(?,?,?,?,?)').bind(admissionId,patientId,ward,bed,now),
    env.DB.prepare('INSERT INTO admission_registration(admission_id,staff_role,staff_name,designation,registered_at,staff_account_id) VALUES(?,?,?,?,?,?)').bind(admissionId,b.role,staffName,designation,now,account?.id||null)
   ]);
  }catch(e){
   if(await occupied())return json({error:'Bed already registered by another staff member. Return to the list.'},409);
   if(/Matching active patient already registered|review_snapshot_changed/.test(String(e.message)))return conflict(await lookup());
   throw e;
  }
  return json({id:admissionId},201);
 }
 if(url.pathname==='/api/start'){
  if(!roles.includes(b.role))throw Error('Invalid role');const p=await env.DB.prepare('SELECT a.id,a.ward,p.name,p.cr_last4 AS cr_last4 FROM admissions a JOIN patients p ON p.id=a.patient_id WHERE a.id=? AND a.discharged_at IS NULL').bind(b.id).first();
  if(p&&!wardAllowed(account,p.ward))return json({error:'Patient is outside your assigned counselling area'},403);
  const cr=clean(b.crLast4,4);
  if(!/^[0-9]{4}$/.test(cr))throw Error('Enter exactly four CR digits, including leading zeros');
  if(!p||clean(b.name,100).toUpperCase().replace(/\s+/g,' ')!==p.name.toUpperCase().replace(/\s+/g,' ')||cr!==p.cr_last4)throw Error('Name and CR number do not match');
  const staffName=clean(b.staffName,100).toUpperCase(),designation=clean(b.designation,100);
  if(!staffName||!designation)throw Error('Enter name and designation in Settings first');
  const id=crypto.randomUUID(),start=new Date().toISOString(),staff=staffName+' · '+designation+(account?.role==='HOD'?' · HOD account':account?'':' (self-reported demo '+b.role+')');
  await env.DB.batch([env.DB.prepare('INSERT INTO visits(id,admission_id,role,staff_id,started_at,staff_account_id) VALUES(?,?,?,?,?,?)').bind(id,p.id,b.role,staff,start,account?.id||null),env.DB.prepare('INSERT INTO audit_events VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),id,'START',staff,start)]);
  return json({id,start});
 }
 if(url.pathname==='/api/finish'){
  const v=await env.DB.prepare('SELECT * FROM visits WHERE id=?').bind(b.visitId).first();if(!v||v.ended_at)return json({error:'Unknown or already completed visit'},409);
  if(account&&(v.staff_account_id!==account.id||(v.role!==account.role&&account.role!=='HOD')))return json({error:'Only the original assessor may finish this visit'},403);
   const admission=await env.DB.prepare('SELECT id,ward FROM admissions WHERE id=? AND discharged_at IS NULL').bind(v.admission_id).first();
   if(!admission)return json({error:'Patient discharged; assessment is closed'},409);
   if(!wardAllowed(account,admission.ward))return json({error:'Patient is outside your assigned counselling area'},403);
  if(!states.includes(b.state))throw Error('Invalid outcome');let notes=clean(b.notes,4000);const plan=clean(b.plan,4000),done=b.state==='Completed';if((!done||v.role!=='Doctor')&&!notes)throw Error('Observations or reason required');
  const opdDetails=done&&v.role==='Counsellor'&&admission.ward==='OPD'?validateOpdRegister(b.opdRegister):null;
  const wardDetails=done&&v.role==='Counsellor'&&admission.ward!=='OPD'?validateWardCounsellorDetails(b.counsellorDetails):null;
  const opdPatient=opdDetails?await env.DB.prepare('SELECT p.name FROM patients p JOIN admissions a ON a.patient_id=p.id WHERE a.id=?').bind(v.admission_id).first():null;
  const scored=done&&v.role==='Doctor';const scale=scored?b.scale:null;
  if(scored){const p=await env.DB.prepare('SELECT p.months FROM admissions a JOIN patients p ON p.id=a.patient_id WHERE a.id=?').bind(v.admission_id).first();if(!p||!allowedScales(p.months).includes(scale))throw Error('Scale is not available for this age group');}
  const score=scored?painScore(scale,b.items,b.direct):null;
  let formal=[];
  if(b.specialist?.length){if(!done||v.role==='Doctor')throw Error('Formal results require a completed counsellor or OT visit');const p=await env.DB.prepare('SELECT p.months FROM admissions a JOIN patients p ON p.id=a.patient_id WHERE a.id=?').bind(v.admission_id).first();if(!p)throw Error('Patient not found');formal=specialist.evaluate(b.specialist,v.role,p.months);notes=clean([notes,specialist.describe(formal)].filter(Boolean).join('\n'),4000)}
  const items=scored?JSON.stringify({items:b.items,direct:b.direct}):formal.length?JSON.stringify({specialist:formal}):null;
  const end=new Date().toISOString(),day=istDay(end);const auditId=crypto.randomUUID();
  const writes=[env.DB.prepare('UPDATE visits SET ended_at=?,day=?,state=?,scale=?,score=?,items=?,notes=?,plan=?,protocol_version=? WHERE id=? AND ended_at IS NULL').bind(end,day,b.state,scale,score,items,notes,plan,scored?'draft-pain-protocol-v1':formal.length?'draft-specialist-2026-12-15':null,v.id),env.DB.prepare('INSERT INTO audit_events SELECT ?,id,?,?,? FROM visits WHERE id=? AND changes()=1').bind(auditId,'FINISH',v.staff_id,end,v.id)];
  if(opdDetails)writes.push(env.DB.prepare('INSERT INTO opd_register(visit_id,patient_name,parent_name,diagnosis,instrument,score) SELECT ?,?,?,?,?,? WHERE changes()=1').bind(v.id,opdPatient.name,opdDetails.parentName,opdDetails.diagnosis,opdDetails.instrument,opdDetails.score));
  if(wardDetails)writes.push(env.DB.prepare('INSERT INTO ward_counsellor_details(visit_id,parent_name,diagnosis,instrument,score) SELECT ?,?,?,?,? WHERE changes()=1').bind(v.id,wardDetails.parentName,wardDetails.diagnosis,wardDetails.instrument,wardDetails.score));
  const out=await env.DB.batch(writes);
  if(out[0].meta.changes!==1)return json({error:'Already completed'},409);return json({ok:true});
 }
 return json({error:'Not found'},404);
 }catch(e){return json({error:e.message?.startsWith('D1_')?'Database error':String(e.message||'Invalid request')},400)}
}};

