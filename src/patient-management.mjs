import {wardAllowed} from './auth.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const clinicalStaff=a=>!!a&&['Doctor','Counsellor','OT','HOD'].includes(a.role);
const digits=v=>typeof v==='string'&&/^[0-9]{4}$/.test(v);
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=100;
const text=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v)?v.trim():'';
const normalizeName=v=>text(v,100).toUpperCase().replace(/\s+/g,' ');
const age=v=>Number.isInteger(v)&&v>=0&&v<=1440;
const fetchActive=(env,id)=>env.DB.prepare('SELECT a.id,a.ward,p.name,p.months,p.sex,p.cr_last4 AS crLast4 FROM admissions a JOIN patients p ON p.id=a.patient_id WHERE a.id=? AND a.discharged_at IS NULL').bind(id).first();

export async function correctPatientDetails(env,account,b,now=Date.now()){
 if(!clinicalStaff(account))return reply({error:'Approved clinical staff only'},403);
 if(!validId(b.id)||!digits(b.confirmCr)||b.samePatient!==true)return reply({error:'Confirm current CR and that this is the same patient'},400);
 const before=b.previous,after=b.details,reason=text(b.reason,250);
 if(!before||!after||!reason||!text(before.name,100)||!digits(before.crLast4)||!age(before.months)||![null,'M','F'].includes(before.sex))return reply({error:'Complete the patient details and correction reason'},400);
 const name=normalizeName(after.name),cr=after.crLast4,months=after.months,sex=after.sex;
 if(!name||!digits(cr)||!age(months)||!['M','F'].includes(sex))return reply({error:'Enter valid name, CR, age and sex'},400);
 const p=await fetchActive(env,b.id);
 if(!p)return reply({error:'Patient is no longer active. Refresh the list.'},409);
 if(p.ward==='OPD'||!wardAllowed(account,p.ward))return reply({error:'This correction is available only for your assigned inpatient wards'},403);
 if(b.confirmCr!==p.crLast4)return reply({error:'Current CR does not match'},409);
 if(p.name!==before.name||p.crLast4!==before.crLast4||p.months!==before.months||p.sex!==before.sex)return reply({error:'Patient details changed. Reopen the record before correcting it.'},409);
 if(name===p.name&&cr===p.crLast4&&months===p.months&&sex===p.sex)return reply({error:'No patient details changed'},400);
 // One INSERT and its database trigger check old identity, actor, active admission, scope, duplicate patient,
 // and update the same patient atomically. Existing visit/admission IDs and history remain untouched.
 try{
  const row=await env.DB.prepare('INSERT INTO patient_detail_corrections(id,admission_id,actor,at,reason,old_name,old_cr,old_months,old_sex,new_name,new_cr,new_months,new_sex) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id').bind(crypto.randomUUID(),p.id,account.id,new Date(now).toISOString(),reason,p.name,p.crLast4,p.months,p.sex,name,cr,months,sex).first();
  if(!row?.id)return reply({error:'Unable to confirm correction. Refresh before trying again.'},409);
 }catch(e){
  if(String(e.message).includes('CORRECTION_CONFLICT'))return reply({error:'Record changed or matching active patient exists. Refresh and review identifiers.'},409);
  throw e;
 }
 return reply({ok:true});
}
export async function releasePatientBed(env,account,b,now=Date.now()){
 if(!clinicalStaff(account))return reply({error:'Approved clinical staff only'},403);
 if(!validId(b.id)||!digits(b.crLast4))return reply({error:'Enter exactly four CR digits'},400);
 const p=await fetchActive(env,b.id);
 if(!p)return reply({error:'Admission already discharged or unavailable'},409);
 if(!wardAllowed(account,p.ward))return reply({error:'Patient is outside your assigned counselling area'},403);
 // Preserve the previous OPD-specific workflow and its bulk receipt gate.
 if(p.ward==='OPD'&&!['Doctor','HOD'].includes(account.role))return reply({error:'OPD discharge requires Doctor or HOD'},403);
 if(p.ward!=='OPD'&&b.confirmedDischarge!==true)return reply({error:'Confirm that the patient has already been clinically discharged'},400);
 const out=await env.DB.prepare("UPDATE admissions SET discharged_at=?,discharged_by=? WHERE id=? AND ward=? AND discharged_at IS NULL AND EXISTS(SELECT 1 FROM patients p WHERE p.id=admissions.patient_id AND p.cr_last4=?) AND EXISTS(SELECT 1 FROM staff_accounts s WHERE s.id=? AND s.role=? AND s.status='approved' AND s.removed_at IS NULL AND s.resident_status IS NULL AND (s.role<>'Counsellor' OR s.counsellor_scope IS NULL OR (s.counsellor_scope='Ward' AND admissions.ward<>'OPD')))").bind(new Date(now).toISOString(),account.id,p.id,p.ward,b.crLast4,account.id,account.role).run();
 if(!out.meta.changes)return reply({error:'Admission already discharged or CR does not match'},409);
 return reply({ok:true});
}
