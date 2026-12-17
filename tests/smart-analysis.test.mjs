import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const {buildSmartAnalysis,analysisPct,analysisPctLabel,analysisSelectedDay,selectAnalysisChildren,isDeveloperAccount,developerLast}=new Function(source.slice(source.indexOf('/* HOD Smart Analysis'),source.indexOf('let analysisTab='))+';return {buildSmartAnalysis,analysisPct,analysisPctLabel,analysisSelectedDay,selectAnalysisChildren,isDeveloperAccount,developerLast};')();
const day='2026-12-17',prev='2026-12-16';
const patient=(id,ward='PHO Ward',extra={})=>({id,name:id,ward,bed:id,admittedAt:'2026-12-14T12:00:00Z',...extra});
const visit=(id,role,date,time,extra={})=>({id,role,day:date,end:date+'T'+time+':00Z',state:'Completed',staff:'Sample staff',accountId:role==='Doctor'?'d':'c',...extra});
test('daily analysis counts unique patients, repeat visits, discharges and missing scores correctly',()=>{
 const patients=[patient('A'),patient('B'),patient('C','OPD'),patient('D','PHO Ward',{dischargedAt:day+'T05:30:00Z'}),patient('E','PHO Ward',{dischargedAt:prev+'T05:30:00Z'}),patient('F')];
 const rows=[visit('A','Doctor',prev,'04:00',{scale:'NRS',score:8}),visit('A','Doctor',day,'04:00',{scale:'NRS',score:6}),visit('A','Doctor',day,'05:00',{scale:'NRS',score:2}),visit('A','Counsellor',prev,'04:00',{notes:'Child: psychological distress: Marked distress; Parent / caregiver distress: Some distress'}),visit('A','Counsellor',day,'06:00',{notes:'Child: psychological distress: Some distress; Parent / caregiver distress: Marked distress'}),visit('B','Doctor',prev,'04:00',{scale:'FLACC',score:3}),visit('B','Doctor',day,'04:00',{scale:'NRS',score:7}),visit('C','Counsellor',day,'05:00',{notes:'Child: psychological distress: Not assessed'}),visit('D','Doctor',day,'04:30',{scale:'NRS',score:0}),visit('F','Doctor',day,'05:00',{state:'Declined'})];
 const staff=[{id:'d',name:'Doctor',role:'Doctor',status:'approved'},{id:'c',name:'Counsellor',role:'Counsellor',status:'approved'},{id:'o',name:'OT',role:'OT',status:'approved'},{id:'r',name:'Resident',role:'Resident',status:'approved'}];
 const d=buildSmartAnalysis(patients,rows,staff,day);
 assert.deepEqual([d.total,d.seen,d.completed,d.notCompleted],[5,4,6,1]);
 assert.deepEqual(d.painCounts,{none:1,mild:1,raised:0,high:1,pending:2});
 assert.deepEqual(d.painChange,{lower:1,same:0,higher:0,unknown:4});
 assert.equal(d.stressChange.lower,1);
 assert.equal(d.children.find(c=>c.patient.id==='A').caregiver.outcome,'higher');
 assert.equal(d.children.find(c=>c.patient.id==='B').pain.reason,'Pain scale changed');
 assert.equal(d.people.find(g=>g.label==='Doctor').seen,3);
 assert.equal(d.people.find(g=>g.label==='Doctor').completed,4);
 assert.equal(d.people.find(g=>g.label==='Occupational Therapist').seen,0);
 assert.ok(!d.people.some(g=>g.name==='Resident'));
 assert.equal(buildSmartAnalysis(patients,rows,staff,day,'OPD').total,1);
});
test('no inferred distress score and latest invalid or non-completed assessment is pending',()=>{
 const p=[patient('A')],r=[visit('A','Doctor',day,'01:00',{scale:'FPS-R',score:4}),visit('A','Doctor',day,'02:00',{scale:'FPS-R',score:5}),visit('A','Counsellor',day,'03:00',{notes:'Child seems stressed and had a difficult night.'})];
 const x=buildSmartAnalysis(p,r,[],day).children[0];
 assert.equal(x.pain.tone,'pending');
 assert.equal(x.child.outcome,'unknown');
 assert.equal(x.child.label,'Not documented on this date');
});
test('separate staff with the same name and exclude non-completed visits from seen count',()=>{
 const p=[patient('A')],r=[visit('A','OT',day,'01:00',{accountId:'a',staff:'Same'}),visit('A','OT',day,'02:00',{accountId:'b',staff:'Same',state:'Unable to assess'})];
 const d=buildSmartAnalysis(p,r,[],day);
 assert.equal(d.people.length,2);assert.equal(d.people.reduce((n,g)=>n+g.seen,0),1);
 assert.equal(d.notCompleted,1);
});

test('coverage denominators are discipline-specific, deduplicated, and ward-filtered',()=>{
 const p=[patient('A'),patient('B'),patient('C','OPD')];
 const r=[visit('A','Doctor',day,'01:00'),visit('A','Doctor',day,'02:00'),visit('A','OT',day,'03:00'),visit('A','Counsellor',day,'04:00'),visit('B','Doctor',day,'05:00',{state:'Declined'}),visit('C','Counsellor',day,'06:00')];
 const d=buildSmartAnalysis(p,r,[],day);
 assert.deepEqual(d.byTeam.map(t=>[t.label,t.seen,t.eligible]),[['Doctor',1,3],['OPD Counsellor',1,1],['Ward Counsellor',1,2],['Occupational Therapist',1,3]]);
 assert.deepEqual([d.workDone,d.workEligible,d.allDisciplinesDone],[4,9,1]);
 assert.equal(analysisPct(d.workDone,d.workEligible),44);
 const o=buildSmartAnalysis(p,r,[],day,'OPD');
 assert.equal(o.byTeam.find(t=>t.label==='Ward Counsellor').eligible,0);
 assert.deepEqual([o.workDone,o.workEligible],[1,3]);
 assert.equal(analysisPctLabel(0,0),'—');
 assert.equal(analysisPctLabel(0,3),'0%');
 assert.equal(analysisPctLabel(3,3),'100%');
 const empty=buildSmartAnalysis([],[],[],day);
 assert.equal(analysisPct(empty.workDone,empty.workEligible),null);
});

test('yesterday uses the historical cohort and ignores later assessments and current-only roster',()=>{
 const p=[patient('A'),patient('B','OPD',{admittedAt:day+'T02:00:00Z'}),patient('C','PHO Ward',{dischargedAt:prev+'T05:00:00Z'}),patient('D','PHO Ward',{dischargedAt:day+'T05:00:00Z'})];
 const r=[visit('A','Doctor',prev,'03:00',{scale:'NRS',score:7}),visit('A','Doctor',day,'03:00',{scale:'NRS',score:0}),visit('B','Doctor',day,'04:00',{scale:'NRS',score:1}),visit('C','OT',prev,'04:00'),visit('D','Counsellor',prev,'04:00',{notes:'Child: psychological distress: Some distress'}),visit('D','Counsellor',day,'04:00',{notes:'Child: psychological distress: Marked distress'})];
 const d=buildSmartAnalysis(p,r,[{id:'new',name:'New staff',role:'Doctor',status:'approved'}],analysisSelectedDay(day,'yesterday'),'All wards',false);
 assert.equal(d.day,prev);assert.equal(d.total,3);assert.equal(d.seen,3);
 assert.equal(d.children.find(c=>c.patient.id==='A').pain.current,7);
 assert.equal(d.children.find(c=>c.patient.id==='D').child.label,'Some distress');
 assert.ok(!d.children.some(c=>c.patient.id==='B'));
 assert.ok(!d.people.some(g=>g.name==='New staff'));
 assert.equal(analysisSelectedDay('2027-01-01','yesterday'),'2026-12-31');
 assert.equal(analysisSelectedDay('2028-03-01','yesterday'),'2028-02-29');
 assert.equal(analysisSelectedDay(day,'today'),day);
});

test('designated developer stays last regardless of clinical role or name and is shown on both dates',()=>{
 const staff=[{id:'dev',username:'amansi',name:'AMAN',role:'Doctor',status:'approved'},{id:'doc',username:'other',name:'Dr. Aman Singh Rathore',role:'Doctor',status:'approved'},{id:'ot',name:'OT',role:'OT',status:'approved'}];
 const d=buildSmartAnalysis([patient('A')],[],staff,day);
 assert.equal(d.people.at(-1).name,'Dr. Aman Singh');assert.equal(d.people.at(-1).developer,true);
 assert.equal(d.people.filter(g=>g.developer).length,1);
 assert.equal(buildSmartAnalysis([],[],staff,prev,'All wards',false).people.at(-1).developer,true);
 assert.equal(isDeveloperAccount(staff[1]),false);
 assert.equal(staff.slice().sort(developerLast).at(-1).id,'dev');
 const recorded=buildSmartAnalysis([patient('A')],[visit('A','Doctor',day,'01:00',{accountId:'dev',scale:'NRS',score:3})],staff,day);
 assert.equal(recorded.people.at(-1).completed,1);assert.equal(recorded.completed,1);
});
test('pain improved filter includes partial relief and resolution, never unchanged or incomparable scores',()=>{
 const p=['A','B','C','D','E','F'].map(id=>patient(id));
 const r=[visit('A','Doctor',prev,'04:00',{scale:'NRS',score:8}),visit('A','Doctor',day,'04:00',{scale:'NRS',score:2}),visit('B','Doctor',prev,'04:00',{scale:'NRS',score:3}),visit('B','Doctor',day,'04:00',{scale:'NRS',score:0}),visit('C','Doctor',prev,'04:00',{scale:'NRS',score:0}),visit('C','Doctor',day,'04:00',{scale:'NRS',score:0}),visit('D','Doctor',prev,'04:00',{scale:'FLACC',score:8}),visit('D','Doctor',day,'04:00',{scale:'NRS',score:2}),visit('E','Doctor',day,'04:00',{scale:'NRS',score:0}),visit('F','Doctor',prev,'04:00',{scale:'NRS',score:2}),visit('F','Doctor',day,'04:00',{scale:'NRS',score:6})];
 const d=buildSmartAnalysis(p,r,[],day);
 assert.deepEqual(selectAnalysisChildren(d.children,'improved').map(c=>c.patient.id),['A','B']);
});

test('developer display name aliases and legacy visit names are recognized without the original username',()=>{
 const staff=[{id:'dev',username:'another-login',name:'Dr. AMAN SINGH SIKARWAR',role:'Doctor',status:'approved'},{id:'ot',name:'Therapist',role:'OT',status:'approved'}];
 const d=buildSmartAnalysis([patient('A')],[],staff,day);
 assert.equal(d.people.at(-1).name,'Dr. Aman Singh');
 assert.equal(d.people.at(-1).developer,true);
 assert.equal(isDeveloperAccount({name:'Dr. Aman Singh (Developer)',role:'Doctor'}),true);
 assert.equal(isDeveloperAccount({name:'Dr. Aman Singh Rathore',role:'Doctor'}),false);
 assert.equal(isDeveloperAccount({name:'Aman Singh',role:'OT'}),false);
 const legacy=buildSmartAnalysis([patient('A')],[visit('A','Doctor',day,'01:00',{accountId:null,staff:'DR. AMAN SINGH · Doctor',scale:'NRS',score:4}),visit('A','OT',day,'02:00',{staff:'Therapist'})],[],day);
 assert.equal(legacy.people.at(-1).developer,true);
 assert.equal(legacy.people.at(-1).name,'Dr. Aman Singh');
 assert.equal(legacy.completed,2);
});
test('staff work renders the developer at the end even if incoming rows are out of order',()=>{
 const render=new Function('esc','staffLoaded','staffError',source.slice(source.indexOf('/* HOD Smart Analysis'),source.indexOf('function render(){nav()'))+';return {analysisStaff,buildSmartAnalysis};')(String,true,'');
 const d=render.buildSmartAnalysis([],[],[{id:'dev',username:'different',name:'DR. AMAN SINGH',role:'Doctor',status:'approved'},{id:'ot',name:'Therapist',role:'OT',status:'approved'}],day);
 d.people.reverse();
 const html=render.analysisStaff(d);
 assert.ok(html.indexOf('Therapist')>=0);
 assert.ok(html.indexOf('Dr. Aman Singh')>html.indexOf('Therapist'));
 assert.ok(html.includes('(Developer)'));
 assert.ok(html.includes('App development only'));
});
