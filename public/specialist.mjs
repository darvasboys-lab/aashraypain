// Draft source-derived result capture. Use official proformas; no questionnaire text reproduced.
// Scoring mappings: forwarded documents dated 15 Dec 2026. Clinical approval pending.
const fields=(names,min,max,step=1)=>names.map(name=>({name,min,max,step}));
const catalog=[
 {id:'distress',name:'Distress Thermometer (NCCN 1.2025)',role:'Counsellor',respondents:['Adult caregiver'],recall:'Past week, including today',fields:fields(['Distress rating'],0,10),note:'Use the supplied official form; no severity cutoff supplied.'},
 {id:'ghq12',name:'General Health Questionnaire (GHQ-12)',role:'Counsellor',respondents:['Adult caregiver'],recall:'Recent / past two weeks',count:12,options:[0,1,2,3],note:'Enter printed item points. Uses supplied 0–3 Likert scoring, not binary scoring.'},
 {id:'zbi4',name:'Zarit Burden Interview – 4-item screen',role:'Counsellor',respondents:['Adult caregiver'],recall:'Caregiver burden screening',count:4,options:[0,1,2,3,4],note:'Enter printed item points; 8 or above is high burden in supplied guideline.'},
 {id:'zbi12',name:'Zarit Burden Interview – 12-item short form',role:'Counsellor',respondents:['Adult caregiver'],recall:'Periodic caregiver assessment',count:12,options:[0,1,2,3,4],note:'Supplied bands overlap at 10; that boundary is not automatically classified.'},
 {id:'zbi22',name:'Zarit Burden Interview – 22-item revised',role:'Counsellor',respondents:['Adult caregiver'],recall:'Detailed caregiver assessment',fields:fields(['Official total'],0,88),note:'Supplied form has duplicated numbering and an overlapping cutoff; use a verified official total, not item transcription.'},
 {id:'dass21',name:'Depression, Anxiety and Stress Scale (DASS-21)',role:'Counsellor',respondents:['Adult caregiver'],recall:'Past week',count:21,options:[0,1,2,3],note:'Enter printed item points. Each subscale is multiplied by 2.'},
 {id:'cries13',name:"Children’s Impact of Event Scale (CRIES-13)",role:'Counsellor',respondents:['Child self-report'],minAge:96,recall:'Trauma-specific; independent reader',count:13,options:[0,1,3,5],note:'For children aged 8+ able to read independently; screening, not diagnosis. No CRIES-13 total cutoff assigned.'},
 {id:'sdqself',name:'Strengths and Difficulties Questionnaire – self-report (11–17)',role:'Counsellor',respondents:['Child self-report'],minAge:132,maxAge:216,recall:'Past six months',count:25,options:[0,1,2],note:'Enter response positions 0=Not true, 1=Somewhat true, 2=Certainly true; reverse items calculated automatically. Complete all 25 for this prototype.'},
 {id:'pedsql',name:'Pediatric Quality of Life Inventory (PedsQL 4.0)',role:'Counsellor',respondents:['Child self-report','Parent proxy'],minAge:96,maxAge:156,recall:'Past month; supplied ages 8–12 forms',fields:fields(['Physical functioning','Emotional functioning','Social functioning','School functioning','Total score'],0,100,0.01),note:'Record externally calculated official scores only. Scoring manual and electronic reproduction permission pending.'},
 {id:'mfs',name:'PedsQL Multidimensional Fatigue Scale',role:'OT',respondents:['Parent proxy'],minAge:24,maxAge:228,recall:'Past month; parent report ages 2–18',fields:fields(['General fatigue','Sleep/rest fatigue','Cognitive fatigue','Total fatigue score'],0,100,0.01),note:'Record official externally calculated scores. Scoring manual and digital permission pending.'},
 {id:'cars2',name:'Childhood Autism Rating Scale – Second Edition (CARS2-ST)',role:'Counsellor',respondents:['Clinician rating'],minAge:24,recall:'Specialist assessment, not a daily screen',fields:fields(['Official total raw score'],15,60,0.5),note:'Use a qualified assessor and licensed form. Supplied front page says not to score it; no automatic severity/T-score interpretation.'},
 {id:'promis29',name:'PROMIS-29 Profile v2.0 (adult, retired)',role:'Counsellor',respondents:['Adult caregiver'],recall:'Adult profile; version-specific external scoring',fields:[...fields(['Physical function T-score','Anxiety T-score','Depression T-score','Fatigue T-score','Sleep disturbance T-score','Social participation T-score','Pain interference T-score'],0,100,0.01),...fields(['Pain intensity'],0,10)],note:'Historical/external result capture only. Supplied manual identifies v2.0 as retired; obtain current approved adult form before prospective administration.'}
];
function eligible(role,months){return catalog.filter(c=>c.role===role&&(c.minAge===undefined||months>=c.minAge)&&(c.maxAge===undefined||months<c.maxAge))}
function sum(a){return a.reduce((n,x)=>n+x,0)}
function at(a,items){return sum(items.map(i=>a[i-1]))}
function band(n,cuts,labels){return labels[cuts.findIndex(c=>n<=c)]||labels.at(-1)}
const severity=['Normal','Mild','Moderate','Severe','Extremely severe'];
function resultFor(c,a){
 if(c.id==='ghq12'){const n=sum(a);return {Total:n,Interpretation:n<=12?'No concerns':n<=24?'Offer referral if desired':'Strongly suggest referral'}}
 if(c.id==='zbi4'){const n=sum(a);return {Total:n,Interpretation:n>=8?'High burden':'Below supplied high-burden threshold'}}
 if(c.id==='zbi12'){const n=sum(a);return {Total:n,Interpretation:n===10?'Boundary overlaps; review':n<10?'No to mild burden':n<=20?'Mild to moderate burden':'High burden'}}
 if(c.id==='zbi22'){const n=a[0];return {Total:n,Interpretation:n===21?'Boundary overlaps; review':n<21?'No to mild burden':n<=40?'Mild to moderate burden':n<=60?'Moderate to severe burden':'Severe burden'}}
 if(c.id==='dass21'){
  const d=2*at(a,[3,5,10,13,16,17,21]),x=2*at(a,[2,4,7,9,15,19,20]),s=2*at(a,[1,6,8,11,12,14,18]);
  return {Depression:d,'Depression severity':band(d,[9,13,20,27],severity),Anxiety:x,'Anxiety severity':band(x,[7,9,14,19],severity),Stress:s,'Stress severity':band(s,[14,18,25,33],severity)}
 }
 if(c.id==='cries13')return {Intrusion:at(a,[1,4,8,9]),Avoidance:at(a,[2,6,7,10]),Arousal:at(a,[3,5,11,12,13]),Total:sum(a)};
 if(c.id==='sdqself'){
  const b=a.map((v,i)=>[7,11,14,21,25].includes(i+1)?2-v:v);
  const emotional=at(b,[3,8,13,16,24]),conduct=at(b,[5,7,12,18,22]),hyperactivity=at(b,[2,10,15,21,25]),peer=at(b,[6,11,14,19,23]),prosocial=at(b,[1,4,9,17,20]);
  return {Emotional:emotional,Conduct:conduct,Hyperactivity:hyperactivity,Peer:peer,Prosocial:prosocial,'Total difficulties':emotional+conduct+hyperactivity+peer,Internalising:emotional+peer,Externalising:conduct+hyperactivity}
 }
 return Object.fromEntries(c.fields.map((f,i)=>[f.name,a[i]]))
}
const contexts=['Admission','Periodic','Discharge','Clinically indicated'];
function evaluate(input,role,months){
 if(input===undefined||input===null)return [];
 if(!Array.isArray(input)||input.length>12)throw Error('Invalid specialist assessment list');
 const used=new Set();
 return input.map(x=>{
  const c=eligible(role,months).find(y=>y.id===x?.id);
  if(!c||!c.respondents.includes(x.respondent)||!contexts.includes(x.context)||x.confirmed!==true)throw Error('Confirm appropriate official form, respondent and assessment context');
  const key=c.id+'|'+x.respondent;if(used.has(key))throw Error('Duplicate assessment for this respondent');used.add(key);
  const a=x.values;if(!Array.isArray(a)||a.length!==(c.count||c.fields.length))throw Error('Complete all result fields');
  if(c.count){if(a.some(v=>!c.options.includes(v)))throw Error('Invalid or missing item score')}
  else if(a.some((v,i)=>{const f=c.fields[i];return typeof v!=='number'||!Number.isFinite(v)||v<f.min||v>f.max||Math.abs(v/f.step-Math.round(v/f.step))>1e-6}))throw Error('Invalid or missing score');
  return {id:c.id,name:c.name,respondent:x.respondent,context:x.context,values:a,result:resultFor(c,a),method:c.count?'calculated from official item responses':'official result entered',version:'2026-12-15-proformas-draft'};
 });
}
function describe(results){return results.map(x=>x.name+' ('+x.respondent+'; '+x.context+'): '+Object.entries(x.result).map(([k,v])=>k+' '+v).join('; ')).join('\n')}
const specialist=Object.freeze({catalog,eligible,evaluate,describe,contexts});
export {specialist};
