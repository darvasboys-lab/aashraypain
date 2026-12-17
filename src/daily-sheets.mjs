import {buildSmartAnalysis,analysisCounts} from './daily-analytics.mjs';
const START='2026-12-17',DAY=86400000,MAX_ROW=4000;
const TOKEN='https://oauth2.googleapis.com/token';
const HEADERS={
 'Daily Summary':['Date (IST)','Eligible admissions','Admissions seen','Completed visits','Incomplete visits','Discipline coverage completed','Discipline coverage eligible','Coverage %','All 3 disciplines complete','Synced UTC'],
 'Doctor':['Date (IST)','Eligible admissions','Admissions seen','Completed visits','Incomplete visits','Coverage %','Green','Yellow','Orange','Red','Pending','Pain reduced','Pain unchanged','Pain increased','Not comparable','Pain relieved to zero'],
 'OPD Counsellor':['Date (IST)','Eligible admissions','Admissions seen','Completed visits','Incomplete visits','Coverage %','Child distress reduced','Child distress unchanged','Child distress increased','Child distress not comparable','Caregiver distress reduced','Caregiver distress unchanged','Caregiver distress increased','Caregiver distress not comparable'],
 'Ward Counsellor':['Date (IST)','Eligible admissions','Admissions seen','Completed visits','Incomplete visits','Coverage %','Child distress reduced','Child distress unchanged','Child distress increased','Child distress not comparable','Caregiver distress reduced','Caregiver distress unchanged','Caregiver distress increased','Caregiver distress not comparable'],
 'Occupational Therapist':['Date (IST)','Eligible admissions','Admissions seen','Completed visits','Incomplete visits','Coverage %','Mobility improved','Mobility unchanged','Mobility worsened','Mobility not comparable'],
 'Staff Performance':['Date (IST)','Doctor visits','OPD counselling visits','Ward counselling visits','OT visits','Completed visits','Incomplete visits','Active staff groups'],
 'Sync Log':['Date (IST)','Synced UTC','Status','Export version']
};
export {HEADERS};
export function reportDay(ms){return new Date(ms+19800000-DAY).toISOString().slice(0,10)}
export function rowForDay(day){
 const delta=(Date.parse(day+'T00:00:00Z')-Date.parse(START+'T00:00:00Z'))/DAY;
 const row=delta+2;
 if(!Number.isInteger(row)||row<2||row>MAX_ROW)throw Error('Export date outside register capacity');
 return row;
}
const fraction=(n,d)=>d>0?n/d:'';
const changeKeys=['lower','same','higher','unknown'];
const changes=(children,field)=>changeKeys.map(key=>children.filter(c=>c[field].outcome===key).length);
export function reportRows(patients,records,day,stamp){
 const a=buildSmartAnalysis(patients,records,[],day,'All wards',false);
 const [doc,opd,ward,ot]=a.byTeam;
 const base=t=>[day,t.eligible,t.seen,t.completed,t.attempts,fraction(t.seen,t.eligible)];
 const counsel=(t,c)=>[...base(t),...changes(c,'child'),...changes(c,'caregiver')];
 const rows={
  'Daily Summary':[day,a.total,a.seen,a.completed,a.notCompleted,a.workDone,a.workEligible,fraction(a.workDone,a.workEligible),a.allDisciplinesDone,stamp],
  'Doctor':[...base(doc),...['none','mild','raised','high','pending'].map(k=>a.painCounts[k]),...changes(a.children,'pain'),a.children.filter(c=>c.pain.outcome==='lower'&&c.pain.current===0).length],
  'OPD Counsellor':counsel(opd,a.children.filter(c=>c.patient.ward==='OPD')),
  'Ward Counsellor':counsel(ward,a.children.filter(c=>c.patient.ward!=='OPD')),
  'Occupational Therapist':[...base(ot),...changes(a.children,'mobility')],
  'Staff Performance':[day,doc.completed,opd.completed,ward.completed,ot.completed,a.completed,a.notCompleted,a.people.filter(p=>p.completed>0).length],
  'Sync Log':[day,stamp,'Success','1']
 };
 // Strict output allowlist: never serialize names, notes, account IDs or admission IDs.
 for(const [name,values] of Object.entries(rows)){
  if(values.length!==HEADERS[name].length||values[0]!==day||values.some((v,i)=>i>0&&typeof v!=='number'&&v!==''&&!(name==='Daily Summary'&&i===9&&v===stamp)&&!(name==='Sync Log'&&[stamp,'Success','1'].includes(v))))throw Error('Invalid aggregate report');
  if(values.some(v=>typeof v==='number'&&(!Number.isFinite(v)||v<0)))throw Error('Invalid numeric aggregate');
 }
 return rows;
}
const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const encoded=x=>b64url(new TextEncoder().encode(JSON.stringify(x)));
async function accessToken(secret,request){
 let sa;try{sa=JSON.parse(secret)}catch{throw Error('Invalid Sheets service-account secret')}
 if(sa?.type!=='service_account'||typeof sa.client_email!=='string'||!sa.client_email.endsWith('.gserviceaccount.com')||typeof sa.private_key!=='string')throw Error('Invalid Sheets service-account secret');
 const keyBytes=Uint8Array.from(atob(sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),c=>c.charCodeAt(0));
 const key=await crypto.subtle.importKey('pkcs8',keyBytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 const now=Math.floor(Date.now()/1000);
 const body=encoded({alg:'RS256',typ:'JWT'})+'.'+encoded({iss:sa.client_email,scope:'https://www.googleapis.com/auth/spreadsheets',aud:TOKEN,iat:now,exp:now+3600});
 const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,new TextEncoder().encode(body));
 const result=await request(TOKEN,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:body+'.'+b64url(new Uint8Array(sig))})});
 if(!result.ok)throw Error('Google token request failed: '+result.status);
 const {access_token}=await result.json();if(typeof access_token!=='string'||!access_token)throw Error('Missing Google access token');return access_token;
}
const a1=(name,range)=>"'"+name+"'!"+range;
const lastCol=n=>String.fromCharCode(64+n);
export async function writeReport(id,token,day,rows,request=fetch){
 if(!/^[A-Za-z0-9_-]+$/.test(id))throw Error('Invalid destination spreadsheet ID');
 const row=rowForDay(day),names=Object.keys(HEADERS),base='https://sheets.googleapis.com/v4/spreadsheets/'+id+'/values';
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
 for(const name of names){query.append('ranges',a1(name,'A1:'+lastCol(HEADERS[name].length)+'1'));query.append('ranges',a1(name,'A2:A4000'));query.append('ranges',a1(name,'A'+row+':'+lastCol(HEADERS[name].length)+row))}
 const response=await request(base+':batchGet?'+query,{headers});
 if(!response.ok)throw Error('Sheet verification failed: '+response.status);
 const result=await response.json();
 if(result.valueRanges?.length!==names.length*3)throw Error('Sheet schema mismatch');
 let synced=false;
 for(let i=0;i<names.length;i++){
  const name=names[i],h=result.valueRanges[3*i].values?.[0]||[],dates=result.valueRanges[3*i+1].values||[],existing=result.valueRanges[3*i+2].values?.[0]||[];
  if(JSON.stringify(h)!==JSON.stringify(HEADERS[name]))throw Error('Sheet headers changed: '+name);
  if(dates.some((v,j)=>v?.[0]===day&&j+2!==row))throw Error('Date moved or duplicated: '+name);
  if(existing.some(v=>v!==''&&v!==null)&&existing[0]!==day)throw Error('Target row already occupied: '+name);
  if(name==='Sync Log'&&existing[0]===day&&existing[2]==='Success')synced=true;
 }
 if(synced)return {alreadySynced:true,day};
 const data=names.map(name=>({range:a1(name,'A'+row+':'+lastCol(HEADERS[name].length)+row),values:[rows[name]]}));
 const write=await request(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({valueInputOption:'RAW',data})});
 if(!write.ok)throw Error('Daily report write failed: '+write.status);
 const resultWrite=await write.json();
 if(resultWrite.totalUpdatedSheets!==names.length)throw Error('Incomplete Sheets response');
 return {day,alreadySynced:false};
}
export async function dailySheets(event,env,request=fetch){
 if(env.AASHRAY_SHEETS_ENABLED!=='1')return {disabled:true};
 if(env.AASHRAY_HOSTED_DEMO!=='1'||!env.AASHRAY_SHEETS_ID||!env.AASHRAY_SHEETS_SERVICE_ACCOUNT)throw Error('Sheets export not configured');
 const day=reportDay(event.scheduledTime);rowForDay(day);
 const rows=await loadReport(env,day);
 const token=await accessToken(env.AASHRAY_SHEETS_SERVICE_ACCOUNT,request);
 return writeReport(env.AASHRAY_SHEETS_ID,token,day,rows,request);
}

export async function loadReport(env,day,cutoff=null){
 rowForDay(day);
 const start=new Date(Date.parse(day+'T00:00:00Z')-19800000).toISOString(),end=new Date(Date.parse(start)+DAY).toISOString();
 const upper=cutoff||end;const cmp=cutoff?'<=':'<';
 // Use only fields needed for aggregate reporting. D1 batch gives a consistent read.
 const [p,v]=await env.DB.batch([
  env.DB.prepare("SELECT id,ward,admitted_at AS admittedAt,discharged_at AS dischargedAt FROM admissions WHERE julianday(admitted_at)"+cmp+"julianday(?) AND (discharged_at IS NULL OR julianday(discharged_at)>=julianday(?))").bind(upper,start),
  env.DB.prepare("SELECT v.admission_id AS id,v.day,v.role,v.score,v.scale,v.notes,v.ended_at AS end,v.state,v.staff_id AS staff,v.staff_account_id AS accountId,v.id AS visitId FROM visits v JOIN admissions a ON a.id=v.admission_id WHERE v.ended_at IS NOT NULL AND v.day<=? AND julianday(v.ended_at)"+cmp+"julianday(?) AND julianday(a.admitted_at)"+cmp+"julianday(?) AND (a.discharged_at IS NULL OR julianday(a.discharged_at)>=julianday(?)) ORDER BY v.ended_at,v.id").bind(day,upper,upper,start)
 ]);
 return reportRows(p.results,v.results,day,new Date().toISOString());
}
