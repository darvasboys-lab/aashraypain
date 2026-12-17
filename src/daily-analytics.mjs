// Exact pure Smart Analysis logic from the UI. Parity test guards subsequent changes.
/* HOD Smart Analysis — recorded outcomes only, no inferred clinical scores. */
// Existing designated developer account; this is presentation only, not a permission grant.
function isDeveloperAccount(a){return a?.developer===true||(a?.username==='amansi'&&a?.role==='Doctor')}
function developerLast(a,b){return Number(isDeveloperAccount(a))-Number(isDeveloperAccount(b))}
function developerDisplayName(a,fallback){return isDeveloperAccount(a)?'Dr. Aman Singh':fallback}
function selectAnalysisChildren(children,filter){
 if(filter==='pain')return children.filter(c=>['high','raised','mild'].includes(c.pain.tone));
 if(filter==='pending')return children.filter(c=>c.pain.tone==='pending');
 if(filter==='improved')return children.filter(c=>c.pain.outcome==='lower');
 if(filter==='worse')return children.filter(c=>c.pain.outcome==='higher'||c.child.outcome==='higher');
 return children;
}
const analysisTones=[['none','Green · 0','#34c759'],['mild','Yellow · 1–3','#ffcc00'],['raised','Orange · 4–6','#ff9500'],['high','Red · 7+','#ff3b30'],['pending','Pending','#b9c2cf']];
const analysisChanges=[['lower','Reduced','#34c759'],['same','Unchanged','#9ba9ba'],['higher','Increased','#ff9500'],['unknown','Not comparable','#d9dfe7']];
const analysisDayOf=value=>{const n=Date.parse(value||'');return Number.isFinite(n)?new Date(n+19800000).toISOString().slice(0,10):''};
const analysisValidPain=r=>r?.state==='Completed'&&['NIPS','FLACC','FPS-R','NRS'].includes(r.scale)&&Number.isInteger(r.score)&&r.score>=0&&r.score<=(r.scale==='NIPS'?7:10)&&(r.scale!=='FPS-R'||r.score%2===0);
const analysisScore=r=>r.score+'/'+(r.scale==='NIPS'?7:10);
const analysisOutcome=(a,b)=>a<b?'lower':a>b?'higher':'same';
function analysisEarlier(rows,current,valid,day){
 const prior=rows.slice(0,rows.indexOf(current)).filter(valid),sameDay=prior.filter(r=>r.day===day);
 return sameDay[0]||prior.at(-1)||null;
}
function analysisPain(rows,day){
 const today=rows.filter(r=>r.day===day).at(-1);
 if(!analysisValidPain(today))return {tone:'pending',label:'Pending',outcome:'unknown',reason:today?'No valid completed pain score on this date':'No pain assessment on this date'};
 const tone=today.score===0?'none':today.score<=3?'mild':today.score<=6?'raised':'high';
 const prior=analysisEarlier(rows,today,analysisValidPain,day);
 return {tone,label:analysisScore(today),scale:today.scale,current:today.score,day:today.day,prior:prior?.score,priorDay:prior?.day,priorScale:prior?.scale,priorLabel:prior?analysisScore(prior):null,outcome:prior&&prior.scale===today.scale?analysisOutcome(today.score,prior.score):'unknown',reason:!prior?'No earlier valid score':prior.scale!==today.scale?'Pain scale changed':null};
}
const analysisObservationFields={
 child:{role:'Counsellor',field:'Child: psychological distress',choices:['No concern reported / observed','Some distress','Marked distress']},
 caregiver:{role:'Counsellor',field:'Parent / caregiver distress',choices:['No concern reported / observed','Some distress','Marked distress']},
 mobility:{role:'OT',field:'Mobility',choices:['Age-appropriate mobility','Moves with help / device','Very limited movement']}
};
function analysisObservationValue(r,definition){
 if(r?.state!=='Completed'||typeof r.notes!=='string')return null;
 const prefix=definition.field+': ';
 const parts=r.notes.split(/;\s+|\r?\n/).filter(x=>x.startsWith(prefix));
 if(parts.length!==1)return null;
 const index=definition.choices.indexOf(parts[0].slice(prefix.length).trim());
 return index<0?null:index;
}
function analysisObservation(rows,day,definition){
 const today=rows.filter(r=>r.day===day).at(-1),value=analysisObservationValue(today,definition);
 if(value===null)return {outcome:'unknown',reason:'No comparable observation on this date',label:'Not documented on this date'};
 const prior=analysisEarlier(rows,today,r=>analysisObservationValue(r,definition)!==null,day);
 const previous=analysisObservationValue(prior,definition);
 return {outcome:previous===null?'unknown':analysisOutcome(value,previous),label:definition.choices[value],priorLabel:previous===null?null:definition.choices[previous],priorDay:prior?.day,day:today.day,reason:previous===null?'No earlier comparable observation':null};
}
function analysisPct(n,total){return Number.isFinite(n)&&Number.isFinite(total)&&total>0?Math.round(n/total*100):null}
function analysisPctLabel(n,total){const p=analysisPct(n,total);return p===null?'—':p+'%'}
function analysisCounts(values,keys){return Object.fromEntries(keys.map(k=>[k,values.filter(v=>v===k).length]))}
function analysisSelectedDay(day,period){
 if(period!=='yesterday')return day;
 const stamp=Date.parse(day+'T00:00:00Z');
 return Number.isFinite(stamp)?new Date(stamp-86400000).toISOString().slice(0,10):day;
}
function buildSmartAnalysis(allPatients,allRecords,staffAccounts,day,selectedWard='All wards',includeCurrentRoster=true){
 const scoped=allPatients.filter(p=>(selectedWard==='All wards'||p.ward===selectedWard)&&(!p.admittedAt||analysisDayOf(p.admittedAt)<=day)&&(!p.dischargedAt||analysisDayOf(p.dischargedAt)>=day));
 const ids=new Set(scoped.map(p=>p.id));
 const ordered=allRecords.filter(r=>ids.has(r.id)&&r.day<=day).slice().sort((a,b)=>String(a.end||a.day).localeCompare(String(b.end||b.day))||String(a.visitId||'').localeCompare(String(b.visitId||'')));
 const byPatient=new Map(scoped.map(p=>[p.id,[]]));for(const r of ordered)byPatient.get(r.id).push(r);
 const children=scoped.map(p=>{
  const rr=byPatient.get(p.id),forRole=r=>rr.filter(x=>x.role===r);
  return {patient:p,pain:analysisPain(forRole('Doctor'),day),child:analysisObservation(forRole('Counsellor'),day,analysisObservationFields.child),caregiver:analysisObservation(forRole('Counsellor'),day,analysisObservationFields.caregiver),mobility:analysisObservation(forRole('OT'),day,analysisObservationFields.mobility),today:rr.filter(r=>r.day===day)};
 });
 const childMap=new Map(children.map(c=>[c.patient.id,c]));
 const today=ordered.filter(r=>r.day===day&&['Doctor','Counsellor','OT'].includes(r.role));
 const groups=new Map(),team=['Doctor','OPD Counsellor','Ward Counsellor','Occupational Therapist'];
 const area=(role,w)=>role==='Counsellor'?(w==='OPD'?'OPD Counsellor':'Ward Counsellor'):role==='OT'?'Occupational Therapist':role;
 const accounts=new Map(staffAccounts.map(a=>[a.id,a]));
 function groupFor(key,name,label,account){
  // Historical records may lack account IDs; recognize the exact developer display name for ordering only.
  const normalized=String(name||'').toLowerCase().replace(/\(developer\)/g,'').replace(/^\s*dr\.?\s+/,'').trim().replace(/\s+/g,' ');
  const developer=isDeveloperAccount(account)||(label==='Doctor'&&normalized==='aman singh');
  if(!groups.has(key))groups.set(key,{key,name:developer?'Dr. Aman Singh':name,label,developer,visits:[]});
  return groups.get(key);
 }
 // Include approved staff even if no visit is documented today.
 for(const a of staffAccounts.filter(a=>a.status==='approved'&&['Doctor','Counsellor','OT'].includes(a.role)&&(includeCurrentRoster||isDeveloperAccount(a)||String(a.name||'').toLowerCase().replace(/\(developer\)/g,'').replace(/^\s*dr\.?\s+/,'').trim().replace(/\s+/g,' ')==='aman singh'))){
  const areas=a.role==='Counsellor'?(a.counsellorScope==='OPD'?['OPD Counsellor']:a.counsellorScope==='Ward'?['Ward Counsellor']:['OPD Counsellor','Ward Counsellor']):[area(a.role,'')];
  for(const label of areas){
   if(selectedWard!=='All wards'&&((label==='OPD Counsellor'&&selectedWard!=='OPD')||(label==='Ward Counsellor'&&selectedWard==='OPD')))continue;
   groupFor(JSON.stringify([a.id,label]),a.name,label,a);
  }
 }
 for(const r of today){
  const p=childMap.get(r.id).patient,label=area(r.role,p.ward);
  const key=JSON.stringify([r.accountId||'legacy:'+String(r.staff||'Unlinked staff').trim().toUpperCase(),label]);
  groupFor(key,accounts.get(r.accountId)?.name||r.staff||'Unlinked staff',label,accounts.get(r.accountId)).visits.push(r);
 }
 const done=today.filter(r=>r.state==='Completed');
 const people=[...groups.values()].map(g=>{
  const completed=g.visits.filter(r=>r.state==='Completed'),seen=[...new Set(completed.map(r=>r.id))];
  return {...g,completed:completed.length,seen:seen.length,painCounts:analysisCounts(seen.map(id=>childMap.get(id).pain.tone),analysisTones.map(x=>x[0]))};
 }).sort((a,b)=>developerLast(a,b)||team.indexOf(a.label)-team.indexOf(b.label)||b.seen-a.seen||a.name.localeCompare(b.name));
 const byTeam=team.map(label=>{
  const entries=today.filter(r=>area(r.role,childMap.get(r.id).patient.ward)===label),completed=entries.filter(r=>r.state==='Completed');
  const eligible=children.filter(c=>label==='OPD Counsellor'?c.patient.ward==='OPD':label==='Ward Counsellor'?c.patient.ward!=='OPD':true).length;
  return {label,eligible,completed:completed.length,seen:new Set(completed.map(r=>r.id)).size,attempts:entries.length-completed.length};
 });
 const workEligible=byTeam.reduce((n,t)=>n+t.eligible,0),workDone=byTeam.reduce((n,t)=>n+t.seen,0);
 const allDisciplinesDone=children.filter(c=>['Doctor','Counsellor','OT'].every(r=>c.today.some(v=>v.role===r&&v.state==='Completed'))).length;
 return {day,children,people,byTeam,workEligible,workDone,allDisciplinesDone,total:children.length,seen:new Set(done.map(r=>r.id)).size,completed:done.length,notCompleted:today.length-done.length,painCounts:analysisCounts(children.map(c=>c.pain.tone),analysisTones.map(x=>x[0])),painChange:analysisCounts(children.map(c=>c.pain.outcome),analysisChanges.map(x=>x[0])),stressChange:analysisCounts(children.map(c=>c.child.outcome),analysisChanges.map(x=>x[0]))};
}

export {buildSmartAnalysis,analysisCounts};
