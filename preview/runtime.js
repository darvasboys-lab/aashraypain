// Browser-only synthetic demonstration. Never calls a network API or stores data persistently.
const roleNames={Doctor:'Doctor',Counsellor:'Counsellor',OT:'Occupational Therapist',HOD:'HOD',Resident:'Resident'};
const allRoles=['Doctor','OT','Counsellor','HOD','Resident'];
const today=()=>istDay(Date.now());
const clone=x=>JSON.parse(JSON.stringify(x));
const uuid=()=>crypto.randomUUID();
const wards=[['OPD','OPD',5],['PHO Ward','PHO Ward',24],['BMT Ward','BMT Ward',10],['PHO Day Care','Day Care Ward',20],['Fourth Floor','Fourth Floor',25],['Private 1','Private 1',1],['Private 2','Private 2',1]] .map(([name,display_name,bed_count],i)=>({name,display_name,bed_count,display_order:i+1}));
const beds=wards.flatMap(w=>Array.from({length:w.bed_count},(_,i)=>{const cubicle=w.name==='PHO Ward'?'ABCDEF'[Math.floor(i/4)]:null;return {ward:w.name,bed:cubicle?cubicle+(i%4+1):w.name==='PHO Day Care'?'D'+(i+1):w.name.startsWith('Private')?w.name:String(i+1),cubicle,sort_index:i+1}}));
const account=r=>({id:'sample-'+r,username:'demo-'+r.toLowerCase(),name:'DEMO '+r.toUpperCase(),designation:roleNames[r],role:r,status:'approved'});
let staff=[...roles.map(account),account('Resident'),{...account('OT'),id:'sample-pending',username:'demo-new-user',name:'DEMO NEW USER',status:'pending'}];
const dateAt=(days,h=4)=>{const d=new Date(Date.now()+19800000);return new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()+days,h,0,0)).toISOString()};
let patients=[
 {id:'sample-p1',name:'SAMPLE CHILD A',months:144,sex:'M',crLast4:'0001',ward:'PHO Ward',bed:'A1',admittedAt:dateAt(-3),dischargedAt:null},
 {id:'sample-p2',name:'SAMPLE CHILD B',months:24,sex:'F',crLast4:'0002',ward:'PHO Ward',bed:'A2',admittedAt:dateAt(-2),dischargedAt:null},
 {id:'sample-p3',name:'SAMPLE CHILD C',months:60,sex:'M',crLast4:'0003',ward:'BMT Ward',bed:'1',admittedAt:dateAt(-1),dischargedAt:null}
];
let visits=[],registrations=[];
function seed(p,r,days,score,scale,notes,plan){
 const start=dateAt(days),end=new Date(Date.parse(start)+120000).toISOString();
 visits.push({id:p.id,visitId:uuid(),accountId:account(r).id,role:r,staff:account(r).name,day:istDay(end),state:'Completed',scale,score,notes,plan,start,end});
}
seed(patients[0],'Doctor',-3,8,'NRS','Sample initial assessment.','Reassess pain.');
seed(patients[0],'Doctor',-2,5,'NRS','Sample follow-up.','Continue comfort measures.');
seed(patients[0],'Doctor',-1,2,'NRS','Sample improvement.','Continue reassessment.');
seed(patients[0],'Doctor',0,0,'NRS','Sample: comfortable at rest.','Routine reassessment.');
seed(patients[0],'OT',0,null,null,'Sample: moves with some help.','Mobility and ADL training.');
seed(patients[0],'Counsellor',0,null,null,'Sample: reduced participation.','Individual counselling.');
seed(patients[1],'Doctor',0,4,'FLACC','Sample observed pain.','Reassess.');
const patientInfo=v=>{const p=patients.find(p=>p.id===v.id);return {name:p?.name||'Sample patient',ward:p?.ward,bed:p?.bed}};
const previewReviewAcks=new Map();
async function api(path,b,r){
 if(!allRoles.includes(r))throw Error('Invalid demonstration role');
 if(r==='Resident'&&path!=='data')throw Error('Resident access is read-only');
 if(path==='data'){
  const records=visits.filter(v=>v.end&&(r==='HOD'||v.role===r||v.role==='Doctor')).map(v=>r==='HOD'||v.role===r?v:{id:v.id,day:v.day,role:v.role,score:v.score,scale:v.scale,state:v.state,staff:'',notes:'',plan:''}).sort((a,b)=>String(a.end||a.day).localeCompare(String(b.end||b.day)));
  const active=patients.filter(p=>!p.dischargedAt),archivedPatients=['Doctor','HOD'].includes(r)?patients.filter(p=>p.dischargedAt):[],ids=new Set([...active,...archivedPatients].map(p=>p.id));return clone({patients:r==='Resident'?active.map(p=>({id:p.id,name:p.name,ward:p.ward,bed:p.bed,months:p.months,sex:p.sex})):active,archivedPatients,wards,beds,records:records.filter(v=>ids.has(v.id)).map(v=>r==='Resident'?{id:v.id,role:v.role,score:v.score,scale:v.scale,state:v.state,day:v.day}:v),day:today()});
 }
 if(path==='discharge'){
  if(!['Doctor','HOD'].includes(r))throw Error('Doctor or HOD only');
  const p=patients.find(p=>p.id===b.id&&!p.dischargedAt&&p.crLast4===b.crLast4);if(!p)throw Error('Admission already discharged or CR does not match');
  p.dischargedAt=new Date().toISOString();return {ok:true};
 }
 if(path==='opd/add-slot'){const w=wards.find(w=>w.name==='OPD');const n=++w.bed_count;beds.push({ward:'OPD',bed:String(n),cubicle:null,sort_index:n});return {ok:true,bed:String(n)};}
 if(path==='register'){
  if(!b.name||!/^[0-9]{4}$/.test(b.crLast4)||!['M','F'].includes(b.sex)||!Number.isInteger(b.months)||b.months<0||b.months>1440)throw Error('Invalid sample patient details');
  if(!beds.some(x=>x.ward===b.ward&&x.bed===b.bed)||patients.some(p=>!p.dischargedAt&&p.ward===b.ward&&p.bed===b.bed))throw Error('Select a vacant bed');
  const p={id:uuid(),name:b.name,crLast4:b.crLast4,sex:b.sex,months:b.months,ward:b.ward,bed:b.bed,admittedAt:new Date().toISOString(),dischargedAt:null};
  patients.push(p);registrations.push({...p,accountId:account(r).id,time:p.admittedAt});return {id:p.id};
 }
 if(path==='start'){
  if(!roles.includes(r))throw Error('Select a clinical role');
  const p=patients.find(p=>!p.dischargedAt&&p.id===b.id&&p.crLast4===b.crLast4&&p.name===b.name);if(!p)throw Error('Sample patient not found');
  const v={id:p.id,visitId:uuid(),accountId:account(r).id,role:r,staff:account(r).name,start:new Date().toISOString(),end:null};visits.push(v);return {id:v.visitId,start:v.start};
 }
 if(path==='finish'){
  const v=visits.find(v=>v.visitId===b.visitId&&v.role===r&&!v.end);if(!v||!states.includes(b.state))throw Error('Invalid sample visit');
  const done=b.state==='Completed',scored=done&&r==='Doctor';
  if((!done||r!=='Doctor')&&!b.notes)throw Error('Enter observations or reason');
  const p=patients.find(p=>p.id===v.id);if(p?.dischargedAt)throw Error('Patient discharged; assessment is closed');if(scored&&!allowedScales(p.months).includes(b.scale))throw Error('Scale not available for this age');
  const score=scored?painScore(b.scale,b.items,b.direct):null,end=new Date().toISOString();
  const formal=b.specialist?.length?(done&&r!=='Doctor'?specialist.evaluate(b.specialist,r,p.months):(()=>{throw Error('Invalid formal assessment role or state')})()):[];Object.assign(v,{end,day:istDay(end),state:b.state,scale:scored?b.scale:null,score,notes:[b.notes,specialist.describe(formal)].filter(Boolean).join('\n'),plan:b.plan,items:formal.length?JSON.stringify({specialist:formal}):null});return {ok:true};
 }
 if(r!=='HOD')throw Error('HOD only');
 if(path==='hod-review'||path==='hod-review/ack'){
  if(r!=='HOD')throw Error('HOD only');
  const day=today(),alerts=await identifyReviewPatterns(day,visits.filter(v=>v.day===day).map(v=>({...v,...patientInfo(v)})));
  if(path.endsWith('/ack')){
   if(b.day!==day||!Array.isArray(b.keys)||b.keys.some(k=>!alerts.some(g=>g.patternKey===k)))throw Error('Review changed. Refresh and acknowledge again.');
   for(const k of b.keys)previewReviewAcks.set(k,new Date().toISOString());
  }
  return {day,seconds:REVIEW_SECONDS,count:REVIEW_COUNT,alerts:alerts.map(g=>({...g,acknowledgedAt:previewReviewAcks.get(g.patternKey)||null}))};
 }
 if(path==='auth/staff')return clone({staff});
 if(path==='auth/staff-action'){const s=staff.find(s=>s.id===b.id);if(!s||s.role==='HOD'||s.status==='removed'||!['approved','revoked','removed'].includes(b.status))throw Error('Invalid sample action');s.status=b.status;return {ok:true}}
 if(path==='auth/staff-profile'){const profile=staff.find(s=>s.id===b.id);if(!profile)throw Error('Sample account not found');const vv=visits.filter(v=>v.accountId===profile.id),rr=registrations.filter(v=>v.accountId===profile.id),done=vv.filter(v=>v.day===today()&&v.state==='Completed');return clone({profile,day:today(),summary:{completed:done.length,patients:new Set(done.map(v=>v.id)).size,visits:vv.length,registrations:rr.length},visits:vv.map(v=>({...v,...patientInfo(v)})),registrations:rr})}
 throw Error('This action is not available in the isolated demonstration');
}
globalThis.AASHRAY_PREVIEW=Object.freeze({api,account});
