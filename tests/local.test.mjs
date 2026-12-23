import {runInNewContext} from 'node:vm';
import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import {painScore,istDay} from '../src/scoring.mjs';import worker from '../src/worker.mjs';
const capacitySql=readFileSync(new URL('../migrations/0025_opd_capacity.sql',import.meta.url),'utf8');
const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../migrations/0001_demo.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0002_ward_bed_master.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0003_cr_last4.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0005_shared_registration.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0006_patient_sex.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0007_staff_accounts.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0008_staff_removal.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0009_discharge.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0010_discharged_purge.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0011_opd_slots.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0012_staff_presence.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0013_counsellor_scope.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0014_staff_messages.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0015_fourth_floor_25_beds.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0016_timing_review_ack.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0017_resident_access.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0018_opd_register.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0019_inpatient_detail_corrections.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0020_opd_manual_sync.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0021_opd_patient_list.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0022_ward_counsellor_details.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0023_registration_reviews.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0024_active_patient_corrections.sql',import.meta.url),'utf8'));
db.exec(capacitySql);
const DB={prepare(sql){const make=(args=[])=>({bind(...a){return make(a)},async all(){return {results:db.prepare(sql).all(...args)}},async first(){return db.prepare(sql).get(...args)},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}}}});return make()},async batch(stmts){db.exec('BEGIN');try{let out=[];for(const s of stmts)out.push(await s.run());db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}};
const env={DB,TEST_LEGACY_API:'1'};async function request(path,body,host='localhost:8787',origin='http://localhost:8787'){return worker.fetch(new Request('http://'+host+'/api/'+path,body?{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),env)}
test('scoring boundaries and incomplete items',()=>{assert.equal(painScore('NIPS',{0:1,1:2,2:1,3:1,4:1,5:1},null),7);assert.equal(painScore('FLACC',{0:2,1:2,2:2,3:2,4:2},null),10);assert.equal(painScore('NRS',{},0),0);assert.throws(()=>painScore('FPS-R',{},3));assert.throws(()=>painScore('FLACC',{0:0},null));assert.throws(()=>painScore('NIPS',{0:2,1:2,2:1,3:1,4:1,5:1},null));assert.equal(istDay('2026-12-15T19:00:00Z'),'2026-12-16')});
test('local data, verification, scoring, persistence, immutable audit',async()=>{let r=await request('data');assert.equal(r.status,200);assert.equal((await r.json()).patients.length,4);assert.equal((await request('data',undefined,'example.com')).status,403);let b={id:'DEMO-1001',name:'Demo Child A',crLast4:'0001',staffName:'demo doctor',designation:'Resident',role:'Doctor'};assert.equal((await request('start',{...b,name:'wrong'})).status,400);assert.equal((await request('start',b,'localhost:8787','http://evil.test')).status,403);r=await request('start',b);assert.equal(r.status,200);let v=await r.json();let finish={visitId:v.id,state:'Completed',scale:'NRS',items:{},direct:11,notes:'Fictional note',plan:'Reassess'};assert.equal((await request('finish',finish)).status,400);assert.equal((await request('finish',{...finish,direct:4})).status,200);assert.equal((await request('finish',{...finish,direct:4})).status,409);let data=await (await request('data')).json();assert.equal(data.records.length,1);assert.equal(data.records[0].score,4);assert.equal(db.prepare('SELECT count(*) n FROM audit_events').get().n,2);assert.throws(()=>db.exec("UPDATE visits SET score=0 WHERE ended_at IS NOT NULL"));assert.throws(()=>db.exec('DELETE FROM audit_events'))});
test('counsellor records remain unscored; noncompletion needs reason',async()=>{let r=await request('start',{id:'DEMO-1002',name:'Demo Child B',crLast4:'0002',staffName:'Demo Counsellor',designation:'Counsellor',role:'Counsellor'});let v=await r.json();let b={visitId:v.id,state:'Completed',scale:'NRS',items:{},direct:0,notes:'',plan:''};assert.equal((await request('finish',b)).status,400);assert.equal((await request('finish',{...b,notes:'Fictional observation'})).status,200);let x=db.prepare('SELECT scale,score FROM visits WHERE id=?').get(v.id);assert.equal(x.scale,null);assert.equal(x.score,null)});

test('hosted login shell is public but patient APIs require session',async()=>{const url='https://pgich-aashray-demo.example.workers.dev';const henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'a'.repeat(64),ASSETS:{fetch:async()=>new Response('shell')}};assert.equal((await worker.fetch(new Request(url+'/'),henv)).status,200);assert.equal((await worker.fetch(new Request(url+'/api/data'),henv)).status,401);assert.equal((await worker.fetch(new Request('https://other.example.workers.dev/api/data'),henv)).status,403);assert.equal((await worker.fetch(new Request('http://pgich-aashray-demo.example.workers.dev/api/data'),henv)).status,403);});

test('exact 81 inpatient beds plus 15 OPD slots, ordering and valid occupancy',async()=>{const d=await (await request('data')).json();assert.deepEqual(d.wards.map(w=>[w.name,w.display_name,w.bed_count]),[['OPD','OPD',15],['PHO Ward','PHO Ward',24],['BMT Ward','BMT Ward',10],['PHO Day Care','Day Care Ward',20],['Fourth Floor','Fourth Floor',25],['Private 1','Private 1',1],['Private 2','Private 2',1]]);assert.equal(d.beds.length,96);assert.ok(d.beds.slice(0,15).every(b=>b.ward==='OPD'));assert.deepEqual(d.beds.filter(b=>b.ward==='OPD').map(b=>b.bed),Array.from({length:15},(_,i)=>String(i+1)));assert.deepEqual(d.beds.filter(b=>b.ward==='PHO Ward').map(b=>b.bed),[...'ABCDEF'].flatMap(c=>[1,2,3,4].map(n=>c+n)));assert.deepEqual(d.beds.filter(b=>b.ward==='BMT Ward').map(b=>b.bed),Array.from({length:10},(_,i)=>String(i+1)));assert.deepEqual(d.beds.filter(b=>b.ward==='PHO Day Care').map(b=>b.bed),Array.from({length:20},(_,i)=>'D'+(i+1)));assert.deepEqual(d.beds.filter(b=>b.ward==='Fourth Floor').map(b=>b.bed),Array.from({length:25},(_,i)=>String(i+1)));assert.deepEqual(d.patients.map(p=>[p.ward,p.bed]),['A1','A2','B1','B2'].map(b=>['PHO Ward',b]));assert.throws(()=>db.exec("UPDATE admissions SET bed='Z99' WHERE id='DEMO-1001'"));assert.throws(()=>db.exec("UPDATE admissions SET bed='A2' WHERE id='DEMO-1001'"));});
test('upgrade preserves existing visits and audit events',()=>{const upgraded=new DatabaseSync(':memory:');try{upgraded.exec(readFileSync(new URL('../migrations/0001_demo.sql',import.meta.url),'utf8'));upgraded.exec("INSERT INTO visits(id,admission_id,role,staff_id,started_at) VALUES('old-visit','DEMO-1003','Doctor','Demo Doctor','2026-12-15T01:00:00Z'); INSERT INTO audit_events VALUES('old-audit','old-visit','START','Demo Doctor','2026-12-15T01:00:00Z')");upgraded.exec(readFileSync(new URL('../migrations/0002_ward_bed_master.sql',import.meta.url),'utf8'));assert.equal(upgraded.prepare("SELECT bed FROM admissions WHERE id='DEMO-1003'").get().bed,'B1');assert.equal(upgraded.prepare("SELECT admission_id FROM visits WHERE id='old-visit'").get().admission_id,'DEMO-1003');assert.equal(upgraded.prepare("SELECT visit_id FROM audit_events WHERE id='old-audit'").get().visit_id,'old-visit');}finally{upgraded.close()}});

test('four role entry paths resolve to public login shell',async()=>{const seen=[];const henv={...env,AASHRAY_HOSTED_DEMO:'1',ASSETS:{fetch:async r=>{seen.push(new URL(r.url).pathname);return new Response('shell')}}};const base='https://pgich-aashray-demo.example.workers.dev';for(const path of ['/doctor','/counsellor','/ot','/hod','/ot/']){const r=await worker.fetch(new Request(base+path),henv);assert.equal(r.status,200);assert.equal(seen.at(-1),'/')}assert.equal(seen.length,5);});

test('CR strings preserve leading zeros and staff name is recorded in uppercase',async()=>{const b={id:'DEMO-1001',role:'Doctor',name:'DEMO CHILD A',crLast4:'0001',staffName:'demo staff',designation:'Resident'};for(const crLast4 of ['1','001','00001','00a1','0002',1])assert.equal((await request('start',{...b,crLast4})).status,400);assert.equal((await request('start',{...b,staffName:''})).status,400);const res=await request('start',b);assert.equal(res.status,200);const v=await res.json();assert.equal(db.prepare('SELECT staff_id FROM visits WHERE id=?').get(v.id).staff_id,'DEMO STAFF · Resident (self-reported demo Doctor)');assert.equal(db.prepare("SELECT cr_last4 FROM patients WHERE id='DEMO-1001'").get().cr_last4,'0001');assert.throws(()=>db.exec("UPDATE patients SET cr_last4='1' WHERE id='DEMO-1001'"));});

test('staff designation defaults to role link and preserves custom saved value',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf('function upperInput('));for(const [path,roleName] of [['/doctor','Doctor'],['/counsellor','Counsellor'],['/ot','Occupational Therapist'],['/hod','HOD']]){for(const [saved,want] of [[null,roleName],['{"name":"TEST","designation":""}',roleName],['{"name":"TEST","designation":"Senior Resident"}','Senior Resident'],['invalid',roleName]]){const result=runInNewContext(prefix+';getProfile().designation',{location:{pathname:path},localStorage:{getItem:()=>saved}});assert.equal(result,want)}}});

test('doctor prefix is normalized and first-launch profile detection works',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf('function upperInput('));const check=(path,saved,expr)=>runInNewContext(prefix+';'+expr,{location:{pathname:path},localStorage:{getItem:()=>saved}});assert.equal(check('/doctor',null,"formatStaffName('aman singh')"),'Dr. AMAN SINGH');assert.equal(check('/doctor',null,"formatStaffName('Dr. Aman Singh')"),'Dr. AMAN SINGH');assert.equal(check('/ot',null,"formatStaffName('sample staff')"),'SAMPLE STAFF');assert.equal(check('/doctor',null,'profileReady()'),false);assert.equal(check('/doctor','{"name":"Dr. TEST NAME","designation":"Doctor"}','profileReady()'),true);});

test('one-time sample reset clears sample encounters and history, keeps all beds and immutability',()=>{const fresh=new DatabaseSync(':memory:');const apply=n=>fresh.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));try{for(const n of ['0001_demo.sql','0002_ward_bed_master.sql','0003_cr_last4.sql'])apply(n);fresh.exec("INSERT INTO visits(id,admission_id,role,staff_id,started_at) VALUES('sample-visit','DEMO-1001','Doctor','TEST','2026-12-15T01:00:00Z'); INSERT INTO audit_events VALUES('sample-audit','sample-visit','START','TEST','2026-12-15T01:00:00Z')");apply('0004_reset_sample_data.sql');for(const table of ['patients','admissions','visits','audit_events'])assert.equal(fresh.prepare('SELECT count(*) n FROM '+table).get().n,0);assert.equal(fresh.prepare('SELECT count(*) n FROM ward_beds').get().n,71);assert.equal(fresh.prepare('SELECT count(*) n FROM ward_catalog').get().n,6);assert.equal(fresh.prepare("SELECT count(*) n FROM sqlite_master WHERE type='trigger' AND name IN ('visit_no_delete','audit_no_delete','visit_no_update','audit_no_update','admission_known_bed_insert','admission_known_bed_update')").get().n,6);}finally{fresh.close()}});
test('sample reset refuses any unrecognized patient',()=>{const fresh=new DatabaseSync(':memory:');try{for(const n of ['0001_demo.sql','0002_ward_bed_master.sql','0003_cr_last4.sql'])fresh.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));fresh.exec("INSERT INTO patients(id,name,months,cr_last4) VALUES('OTHER','Other',12,'0012')");assert.throws(()=>fresh.exec(readFileSync(new URL('../migrations/0004_reset_sample_data.sql',import.meta.url),'utf8')));assert.equal(fresh.prepare('SELECT count(*) n FROM patients').get().n,5);assert.equal(fresh.prepare("SELECT count(*) n FROM sqlite_master WHERE type='trigger' AND name IN ('visit_no_delete','audit_no_delete')").get().n,2);}finally{fresh.close()}});

test('all roles can register vacant beds, shared data reflects it, rejects overwrites and invalid CR',async()=>{const template={name:'sample child',crLast4:'0756',months:60,sex:'M',ward:'PHO Ward',bed:'C1',role:'Counsellor',staffName:'SAMPLE COUNSELLOR',designation:'Counsellor'};const startCount=db.prepare('SELECT count(*) n FROM patients').get().n;for(const patch of [{crLast4:'756'},{crLast4:756},{months:null},{sex:null},{sex:'X'},{bed:'Z9'},{role:'Unknown'},{name:''}])assert.equal((await request('register',{...template,...patch})).status,400);let res=await request('register',template);assert.equal(res.status,201);const {id}=await res.json();const shared=(await (await request('data')).json()).patients.find(p=>p.id===id);assert.equal(shared.name,'SAMPLE CHILD');assert.equal(shared.crLast4,'0756');assert.equal(shared.sex,'M');assert.equal(shared.bed,'C1');assert.equal(db.prepare('SELECT staff_role FROM admission_registration WHERE admission_id=?').get(id).staff_role,'Counsellor');assert.equal((await request('register',{...template,name:'DIFFERENT'})).status,409);assert.equal((await request('register',{...template,bed:'C2'})).status,409);assert.equal(db.prepare('SELECT count(*) n FROM patients').get().n,startCount+1);for(const role of ['Doctor','Counsellor','OT'])assert.equal((await request('start',{id,role,name:shared.name,crLast4:shared.crLast4,staffName:'TEST STAFF',designation:role})).status,200);for(const [i,role] of ['Doctor','OT','HOD'].entries())assert.equal((await request('register',{...template,role,name:'ANOTHER SAMPLE '+role,bed:'D'+(i+1),designation:role})).status,201);assert.equal((await request('register',template,'localhost:8787','http://evil.test')).status,403);});
test('empty start after reset supports registration and keeps 71 beds',()=>{const fresh=new DatabaseSync(':memory:');try{for(const n of ['0001_demo.sql','0002_ward_bed_master.sql','0003_cr_last4.sql','0004_reset_sample_data.sql','0005_shared_registration.sql'])fresh.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));assert.equal(fresh.prepare('SELECT count(*) n FROM patients').get().n,0);assert.equal(fresh.prepare('SELECT count(*) n FROM ward_beds').get().n,71);assert.equal(fresh.prepare('SELECT count(*) n FROM admission_registration').get().n,0)}finally{fresh.close()}});

test('new patient button and vacant bed choices work with zero patients and after occupancy',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));const result=runInNewContext(prefix+`;wards=[{name:'PHO Ward',display_name:'PHO Ward'},{name:'BMT Ward',display_name:'BMT Ward'}];beds=[{ward:'PHO Ward',bed:'A1'},{ward:'PHO Ward',bed:'A2'},{ward:'BMT Ward',bed:'1'}];patients=[];const empty=vacantBeds('All wards').length;const options=regBedOptions('PHO Ward','A1');patients=[{ward:'PHO Ward',bed:'A1'}];({empty,options,after:regBedOptions('PHO Ward',''),other:vacantBeds('BMT Ward').length})`,{location:{pathname:'/doctor'},localStorage:{getItem:()=>null}});assert.equal(result.empty,3);assert.match(result.options,/value="A1" selected/);assert.doesNotMatch(result.after,/value="A1"/);assert.match(result.after,/value="A2"/);assert.equal(result.other,1);assert.match(source,/class="primary add-patient" onclick="showAddPatient\(\)"/);});

test('bed pain colours use current completed doctor scores, distinguish stale and missing, and retain scale denominator',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));const check=(rows)=>runInNewContext(prefix+';demoDay="2026-12-15";records=rows;bedPain("P")',{location:{pathname:'/ot'},localStorage:{getItem:()=>null},rows});const r=(score,scale='NRS',day='2026-12-15',role='Doctor',state='Completed')=>({id:'P',score,scale,day,role,state});for(const [n,tone] of [[0,'none'],[1,'mild'],[3,'mild'],[4,'raised'],[6,'raised'],[7,'high'],[10,'high']])assert.equal(check([r(n)]).tone,tone);assert.equal(check([r(7,'NIPS')]).label,'7/7');assert.equal(check([r(0,'NRS','2026-12-14')]).label,'Last 0/10');assert.equal(check([r(0,'NRS','2026-12-14')]).tone,'pending');assert.equal(check([]).tone,'pending');assert.equal(check([r(null,null,'2026-12-15','Counsellor')]).tone,'pending');assert.equal(check([r(8),r(0)]).tone,'none');assert.equal(check([r(0),r(null,null,'2026-12-15','Doctor','Unable to assess')]).tone,'pending');assert.equal(check([r(8,'NIPS')]).tone,'pending');assert.equal(check([r(3,'FPS-R')]).tone,'pending');assert.equal(check([r(8),r(null,null,'2026-12-15','OT')]).tone,'high');});

test('automatic scale matches protocol age boundaries and permitted fallbacks',async()=>{const {allowedScales}=await import('../src/scoring.mjs');const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));for(const [m,want] of [[0,'NIPS'],[1,'FLACC'],[47,'FLACC'],[48,'FPS-R'],[95,'FPS-R'],[96,'NRS']]){assert.equal(allowedScales(m)[0],want);assert.equal(runInNewContext(prefix+';scaleFor({months:m})',{location:{pathname:'/doctor'},localStorage:{getItem:()=>null},m}),want)}assert.deepEqual(allowedScales(60),['FPS-R','FLACC']);assert.deepEqual(allowedScales(108),['NRS','FPS-R','FLACC']);assert.equal(db.prepare("SELECT sex FROM patients WHERE id='DEMO-1001'").get().sex,null);assert.throws(()=>db.exec("UPDATE patients SET sex='X' WHERE id='DEMO-1001'"));});

test('OT quick observations preserve selected findings, optional plan and no invented numerical score',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));const check=expr=>runInNewContext(prefix+';'+expr,{location:{pathname:'/ot'},localStorage:{getItem:()=>null}});const x=check("compileOT([0,1,3,null,2],[0,6],'','')");assert.match(x.notes,/ADL \/ daily activities: Age-appropriate independence/);assert.match(x.notes,/Mobility: Moves with help \/ device/);assert.match(x.notes,/Muscle strength: Not assessed/);assert.doesNotMatch(x.notes,/Joint movement/);assert.match(x.plan,/ADL training, Caregiver education/);assert.throws(()=>check("compileOT([3,3,3,3,3],[],'','')"));assert.match(check("compileOT([null,null,null,null,null],[],'Specific observation','').notes"),/Specific observation/);assert.doesNotMatch(check('otOptions()'),/checked/);});

test('counsellor quick choices preserve child and caregiver observations without inventing scores',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));const check=expr=>runInNewContext(prefix+';'+expr,{location:{pathname:'/counsellor'},localStorage:{getItem:()=>null}});const x=check("compileCounsellor([1,null,0,3,2,null,4,null],[0,2,4],'','Follow-up tomorrow')");assert.match(x.notes,/Child: psychological distress: Some distress/);assert.match(x.notes,/Parent \/ caregiver distress: Marked distress/);assert.match(x.notes,/Child: sleep: Not assessed/);assert.match(x.notes,/Caregiver burnout: Not applicable/);assert.doesNotMatch(x.notes,/Family psychosocial distress/);assert.match(x.plan,/Individual child counselling, Procedural anxiety support, Play-based intervention/);assert.match(x.plan,/Follow-up tomorrow/);assert.throws(()=>check("compileCounsellor([3,4,3,4,3,4,3,4],[],'','')"));assert.match(check("compileCounsellor([],[],'Specific observation','').notes"),/Specific observation/);assert.doesNotMatch(check('counsellorOptions()'),/checked/);assert.match(check('counsellorOptions()'),/Bereavement support needs/);});

test('timing review flags repeated short completed visits only, not proof of misconduct',async()=>{const {shortVisitReview}=await import('../src/review.mjs');const r=(sec,patch={})=>({id:'A',role:'OT',staff:'SAMPLE OT',state:'Completed',start:'2026-12-15T04:00:00Z',end:new Date(Date.parse('2026-12-15T04:00:00Z')+sec*1000).toISOString(),...patch});assert.equal(shortVisitReview([r(5),r(9)]).length,0);const groups=shortVisitReview([r(5),r(9,{id:'B'}),r(29),r(30),r(1,{role:'Doctor'}),r(1,{state:'Declined'}),r(-1),r(4,{staff:'OTHER'}),r(5,{role:'Counsellor'})]);assert.equal(groups.length,1);assert.equal(groups[0].short.length,3);assert.equal(groups[0].total,4);assert.equal(groups[0].patients,2);});
test('HOD review is account-gated, role spoofing rejected and login revocation works',async()=>{const base='https://pgich-aashray-demo.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'b'.repeat(64)};const call=(path,body,cookie='')=>worker.fetch(new Request(base+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie},...(body?{body:JSON.stringify(body)}:{})}),henv);for(const [username,role] of [['testhod','HOD'],['testot','OT']])assert.equal((await call('auth/signup',{username,pin:'0123',role,name:'TEST '+role,designation:role})).status,201);assert.equal((await call('auth/login',{username:'testhod',pin:'0123'})).status,403);db.prepare("UPDATE staff_accounts SET status='approved' WHERE username='testhod'").run();let h=await call('auth/login',{username:'testhod',pin:'0123'});assert.equal(h.status,200);const hc=h.headers.get('Set-Cookie').split(';')[0];assert.match(h.headers.get('Set-Cookie'),/HttpOnly/);assert.match(h.headers.get('Set-Cookie'),/Secure/);assert.equal((await call('hod-review',{},hc)).status,200);assert.equal((await call('hod-review',{})).status,401);const ot=db.prepare("SELECT id FROM staff_accounts WHERE username='testot'").get();assert.equal((await call('auth/staff-action',{id:ot.id,status:'approved'},hc)).status,200);const o=await call('auth/login',{username:'testot',pin:'0123'});assert.equal(o.status,200);const oc=o.headers.get('Set-Cookie').split(';')[0];assert.equal((await call('hod-review',{role:'HOD'},oc)).status,403);assert.equal((await call('auth/staff',{},oc)).status,403);assert.equal((await call('auth/staff-profile',{id:ot.id},oc)).status,403);assert.equal((await call('auth/staff-profile',{id:ot.id})).status,401);assert.equal((await call('auth/staff-action',{id:ot.id,status:'approved'},oc)).status,403);const visit=await call('start',{id:'DEMO-1001',name:'Demo Child A',crLast4:'0001',role:'Doctor',staffName:'FAKE',designation:'FAKE'},oc);assert.equal(visit.status,200);const v=await visit.json();const saved=db.prepare('SELECT role,staff_account_id FROM visits WHERE id=?').get(v.id);assert.equal(saved.role,'OT');assert.equal(saved.staff_account_id,ot.id);const profile=await (await call('auth/staff-profile',{id:ot.id},hc)).json();assert.equal(profile.profile.id,ot.id);assert.equal(profile.visits.length,1);assert.equal(profile.visits[0].visitId,v.id);assert.equal(Object.hasOwn(profile.profile,'pin_hash'),false);assert.equal(Object.hasOwn(profile.profile,'salt'),false);assert.match(h.headers.get('Set-Cookie'),/Max-Age=2592000/);const hs=db.prepare("SELECT s.token_hash FROM staff_sessions s JOIN staff_accounts a ON a.id=s.account_id WHERE a.username='testhod'").get();db.prepare('UPDATE staff_sessions SET expires_at=? WHERE token_hash=?').run(Date.now()+3600000,hs.token_hash);const renewal=await call('auth/session',{},hc);assert.match(renewal.headers.get('Set-Cookie'),/Max-Age=2592000/);assert.equal((await call('finish',{visitId:v.id,state:'Completed',notes:'test',plan:''},hc)).status,403);assert.equal((await call('auth/staff-action',{id:ot.id,status:'revoked'},hc)).status,200);assert.equal((await call('data',null,oc)).status,401);
assert.equal((await call('auth/staff-action',{id:ot.id,status:'approved'},hc)).status,200);
const o2=await call('auth/login',{username:'testot',pin:'0123'});assert.equal(o2.status,200);const oc2=o2.headers.get('Set-Cookie').split(';')[0];
assert.equal((await call('auth/staff-action',{id:ot.id,status:'removed'},oc2)).status,403);
assert.equal((await call('auth/staff-action',{id:ot.id,status:'removed'},hc)).status,200);
assert.equal((await call('data',null,oc2)).status,401);
assert.equal((await call('auth/login',{username:'testot',pin:'0123'})).status,403);
assert.equal((await call('auth/staff-action',{id:ot.id,status:'approved'},hc)).status,404);
assert.equal((await call('auth/staff-action',{id:ot.id,status:'removed'},hc)).status,404);
const hodId=db.prepare("SELECT id FROM staff_accounts WHERE username='testhod'").get().id;
assert.equal((await call('auth/staff-action',{id:hodId,status:'removed'},hc)).status,404);
const removed=await (await call('auth/staff-profile',{id:ot.id},hc)).json();
assert.equal(removed.profile.status,'removed');assert.equal(removed.profile.removed_by,hodId);assert.equal(removed.visits[0].visitId,v.id);
const list=await (await call('auth/staff',{},hc)).json();assert.equal(list.staff.find(s=>s.id===ot.id).status,'removed');
});
test('historic doctor rows use their own pain score and unscored rows stay neutral',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));const check=(row)=>runInNewContext(prefix+';recordedPain(row)',{location:{pathname:'/hod'},localStorage:{getItem:()=>null},row});assert.equal(check({role:'Doctor',state:'Completed',scale:'NIPS',score:7}).label,'7/7');assert.equal(check({role:'Doctor',state:'Completed',scale:'NRS',score:0}).tone,'none');assert.equal(check({role:'OT',state:'Completed',scale:null,score:null}),null);assert.equal(check({role:'Doctor',state:'Declined',scale:null,score:null}),null);});

test('unauthenticated hosted access remains closed even with legacy test flag or old shared password',async()=>{const e={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'c'.repeat(64),DEMO_PASSWORD:'a'.repeat(32)};const base='https://pgich-aashray-demo.example.workers.dev';const r=await worker.fetch(new Request(base+'/api/data',{headers:{Authorization:'Basic '+btoa('aashray:'+e.DEMO_PASSWORD)}}),e);assert.equal(r.status,401);});

test('header timing badge is visible only to authenticated HOD and counts flagged staff patterns',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));const check=(account,data,error='')=>runInNewContext(prefix+';reviewBadge(account,data,error)',{location:{pathname:'/hod'},localStorage:{getItem:()=>null},account,data,error});const data={alerts:[{},{}]};assert.equal(check(null,data).visible,false);assert.equal(check({role:'OT'},data).count,0);assert.equal(check({role:'Doctor'},data).visible,false);assert.equal(check({role:'HOD'},data).count,2);assert.equal(check({role:'HOD'},{alerts:[{acknowledgedAt:'2026-12-17T10:00:00Z'},{}]}).count,1);assert.equal(check({role:'HOD'},{alerts:[{acknowledgedAt:'2026-12-17T10:00:00Z'}]}).count,0);assert.equal(check({role:'HOD'},{alerts:[]}).count,0);assert.match(check({role:'HOD'},null,'offline').label,/unavailable/);assert.doesNotMatch(source,/<div id="hod-review">.*reviewPanel/);});

test('staff shortcut counts only pending accounts for authenticated HOD and remains separate from dashboard',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));const check=(account,list)=>runInNewContext(prefix+';staffBadge(account,list)',{location:{pathname:'/hod'},localStorage:{getItem:()=>null},account,list});const rows=[{status:'pending'},{status:'approved'},{status:'pending'},{status:'revoked'}];assert.equal(check({role:'HOD'},rows).count,2);assert.equal(check({role:'HOD'},[]).count,0);for(const account of [null,{role:'Doctor'},{role:'Counsellor'},{role:'OT'}]){assert.equal(check(account,rows).visible,false);assert.equal(check(account,rows).count,0)}assert.doesNotMatch(source,/renderProgress\(ps\)\}.*staffPanel\(\)/);const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');assert.match(html,/id="review-bell"[\s\S]*id="staff-shortcut"[\s\S]*class="settings-button account-settings"/);});

test('clinical summary is a single paragraph with real dates and no fabricated discharge',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));const p={id:'x',name:'Sample Child',months:144,sex:'M',ward:'PHO Ward',bed:'A1',crLast4:'7586',admittedAt:'2026-12-12T05:00:00Z'};const r=(day,score,scale='NRS',state='Completed')=>({id:'x',role:'Doctor',day,end:day+'T08:00:00Z',score,scale,state,notes:'',plan:''});const run=(rows,patient=p,today='2026-12-15',planned=false)=>runInNewContext(prefix+';buildPatientSummary(p,rows,today,planned).text',{location:{pathname:'/doctor'},localStorage:{getItem:()=>null},p:patient,rows,today,planned});const rows=[r('2026-12-12',8),r('2026-12-13',4),r('2026-12-15',0)];const normal=run(rows);assert.match(normal,/The patient Sample Child, CR number 7586, 12-year-old\/male, was admitted to the PHO Ward on 12 Dec 26 with an initial documented pain profile of Numerical Rating Scale 8\/10/);assert.match(normal,/On 13 Dec 26, the pain score was Numerical Rating Scale 4\/10/);assert.match(normal,/Numerical Rating Scale 0\/10 \(no pain\)/);assert.doesNotMatch(normal,/\n|AASHRAY|last 4|amber|green| IST|being discharged/);assert.match(run(rows,p,'2026-12-15',true),/Finally, the patient is being discharged with the last documented pain score of Numerical Rating Scale 0\/10/);assert.match(run(rows,{...p,dischargedAt:'2026-12-15T09:00:00Z'}),/was discharged on 15 Dec 26/);assert.match(run([]),/No completed pain score/);assert.match(run([r('2026-12-12',8)]),/No more recent valid pain score/);assert.match(run([r('2026-12-12',8),r('2026-12-15',null,null,'Unable to assess')]),/unable to assess with no valid score/);assert.doesNotMatch(run(rows,{...p,sex:null}),/male|female/);});

test('full pain scale names and all same-day scores appear in copied summary; visit thread is newest first',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));const p={id:'x',name:'Sample',months:100,ward:'PHO Ward',bed:'A1',crLast4:'0001'};const r=(day,score,scale,end)=>({id:'x',role:'Doctor',day,score,scale,state:'Completed',start:day+'T02:00:00Z',end:day+'T'+end+'Z'});const rows=[r('2026-12-12',8,'NRS','04:00:00'),r('2026-12-12',5,'NRS','08:00:00'),r('2026-12-15',0,'FLACC','08:00:00'),{id:'x',role:'OT',day:'2026-12-14',state:'Completed',start:'2026-12-14T04:00:00Z',end:'2026-12-14T05:00:00Z',notes:'Sample mobility'}];const run=expr=>runInNewContext(prefix+';'+expr,{location:{pathname:'/hod'},localStorage:{getItem:()=>null},p,rows});const summary=run("buildPatientSummary(p,rows,'2026-12-15').text");assert.match(summary,/12 Dec 26/);assert.match(summary,/Numerical Rating Scale 8\/10/);assert.match(summary,/Numerical Rating Scale 5\/10/);assert.match(summary,/Face, Legs, Activity, Cry, Consolability Scale 0\/10/);assert.equal(run("fullPainScale('NIPS')"),'Neonatal Infant Pain Scale');assert.equal(run("fullPainScale('FPS-R')"),'Faces Pain Scale – Revised');const thread=run('visitThread(rows)');assert.ok(thread.indexOf('15 Dec 26')<thread.indexOf('14 Dec 26'));assert.ok(thread.indexOf('14 Dec 26')<thread.indexOf('12 Dec 26'));assert.match(thread,/thread-none/);assert.match(thread,/thread-high/);assert.match(thread,/thread-pending/);assert.match(thread,/Sample mobility/);});

test('discharge frees bed, preserves admission history, requires authorized role and blocks stale visits',async()=>{
 const base='https://pgich-aashray-demo.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'d'.repeat(64)};
 const call=(path,body,cookie='')=>worker.fetch(new Request(base+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.48'},...(body?{body:JSON.stringify(body)}:{})}),henv);
 const cookies={};
 for(const [username,role] of [['dischargedoc','Doctor'],['dischargeot','OT']]){
  assert.equal((await call('auth/signup',{username,pin:'1234',role,name:'SAMPLE '+role,designation:role})).status,201);
  db.prepare("UPDATE staff_accounts SET status='approved' WHERE username=?").run(username);
  const login=await call('auth/login',{username,pin:'1234'});assert.equal(login.status,200);cookies[role]=login.headers.get('Set-Cookie').split(';')[0];
 }
 const reg={ward:'BMT Ward',bed:'10',name:'SAMPLE DISCHARGE',crLast4:'9876',sex:'F',months:120};
 const admission=await call('register',reg,cookies.Doctor);assert.equal(admission.status,201);const {id}=await admission.json();
 const begin={id,name:reg.name,crLast4:reg.crLast4};
 const v=await (await call('start',begin,cookies.Doctor)).json();
 assert.equal((await call('finish',{visitId:v.id,state:'Completed',scale:'NRS',items:{},direct:2,notes:'Sample',plan:''},cookies.Doctor)).status,200);
 const unfinished=await (await call('start',begin,cookies.Doctor)).json();
 assert.equal((await call('discharge',{id,crLast4:'9876'},cookies.OT)).status,400);
 assert.equal((await call('discharge',{id,crLast4:'0000',confirmedDischarge:true},cookies.Doctor)).status,409);
 assert.equal((await call('discharge',{id,crLast4:'9876',confirmedDischarge:true},cookies.OT)).status,200);
 assert.equal((await call('discharge',{id,crLast4:'9876',confirmedDischarge:true},cookies.Doctor)).status,409);
 assert.equal((await call('start',begin,cookies.Doctor)).status,400);
 assert.equal((await call('finish',{visitId:unfinished.id,state:'Completed',scale:'NRS',items:{},direct:1,notes:'',plan:''},cookies.Doctor)).status,409);
 const data=await (await call('data',null,cookies.Doctor)).json();
 assert.equal(data.patients.some(p=>p.id===id),false);assert.equal(data.archivedPatients.some(p=>p.id===id),true);assert.equal(data.records.find(v=>v.id===id).score,2);
 const next=await call('register',{...reg,name:'SAMPLE NEXT',crLast4:'9877'},cookies.Doctor);assert.equal(next.status,201);assert.notEqual((await next.json()).id,id);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM visits WHERE admission_id=?').get(id).n,2);
 assert.ok(db.prepare('SELECT discharged_by FROM admissions WHERE id=?').get(id).discharged_by);
});

test('staff signup requires exactly four numeric digits including leading zeros',async()=>{const base='https://pgich-aashray-staff.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'e'.repeat(64)};const call=pin=>worker.fetch(new Request(base+'/api/auth/signup',{method:'POST',headers:{Origin:base,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.81'},body:JSON.stringify({username:'pincheck',pin,role:'Doctor',name:'SAMPLE',designation:'Doctor'})}),henv);for(const bad of ['123','12345','12a4','sample-passphrase',1234])assert.equal((await call(bad)).status,400);assert.equal((await call('0042')).status,201);});

test('staff titles are idempotent and duplicate prefixes collapse for every role',()=>{const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const prefix=source.slice(0,source.indexOf('function upperInput('));const run=(name,r)=>runInNewContext(prefix+';formatStaffName(name,r)',{location:{pathname:'/'},localStorage:{getItem:()=>null},name,r});for(const r of ['Doctor','HOD','Counsellor','OT']){for(const n of ['Dr. Dr. Sample Name','DR DR SAMPLE NAME','Dr.Sample Name','dr. dr Dr.Sample Name']){assert.equal(run(n,r),'Dr. SAMPLE NAME');assert.equal(run(run(n,r),r),'Dr. SAMPLE NAME');}assert.equal(run('Dr. Dr.',r),'');}assert.equal(run('Sample Name','Doctor'),'Dr. SAMPLE NAME');assert.equal(run('Sample Name','OT'),'SAMPLE NAME');assert.equal(run('Dravid Kumar','OT'),'DRAVID KUMAR');});

test('HOD purge removes only the authorized discharged record and leaves a non-identifying log',async()=>{
 const base='https://pgich-aashray-staff.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'f'.repeat(64)};
 const call=(path,body,cookie='')=>worker.fetch(new Request(base+'/api/'+path,{method:'POST',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.99'},body:JSON.stringify(body)}),henv);
 const cookies={};for(const [username,role] of [['purgehod','HOD'],['purgedoc','Doctor']]){assert.equal((await call('auth/signup',{username,pin:'0042',role,name:'TEST '+role,designation:role})).status,201);db.prepare("UPDATE staff_accounts SET status='approved' WHERE username=?").run(username);const l=await call('auth/login',{username,pin:'0042'});assert.equal(l.status,200);cookies[role]=l.headers.get('Set-Cookie').split(';')[0];}
 const bed=db.prepare("SELECT b.ward,b.bed FROM ward_beds b WHERE NOT EXISTS(SELECT 1 FROM admissions a WHERE a.ward=b.ward AND a.bed=b.bed AND a.discharged_at IS NULL) LIMIT 1").get();const reg={...bed,name:'PURGE TEST',crLast4:'0042',months:120,sex:'M'};const r=await call('register',reg,cookies.Doctor);assert.equal(r.status,201);const {id}=await r.json();const p=db.prepare('SELECT patient_id FROM admissions WHERE id=?').get(id).patient_id;const v=await (await call('start',{id,name:reg.name,crLast4:reg.crLast4},cookies.Doctor)).json();assert.equal((await call('finish',{visitId:v.id,state:'Completed',scale:'NRS',items:{},direct:1,notes:'Sample',plan:''},cookies.Doctor)).status,200);
 const q={id,crLast4:'0042',confirmation:'DELETE',authorized:true};assert.equal((await call('purge-discharged',q,cookies.HOD)).status,409);assert.equal((await call('discharge',{id,crLast4:'0042',confirmedDischarge:true},cookies.Doctor)).status,200);assert.equal((await call('purge-discharged',q,cookies.Doctor)).status,403);assert.equal((await call('purge-discharged',{...q,authorized:false},cookies.HOD)).status,400);assert.equal((await call('purge-discharged',{...q,crLast4:'9998'},cookies.HOD)).status,409);
 assert.throws(()=>db.prepare('DELETE FROM visits WHERE id=?').run(v.id));assert.equal((await call('purge-discharged',q,cookies.HOD)).status,200);for(const [table,col,value] of [['patients','id',p],['admissions','id',id],['admission_registration','admission_id',id],['visits','admission_id',id],['audit_events','visit_id',v.id]])assert.equal(db.prepare('SELECT COUNT(*) n FROM '+table+' WHERE '+col+'=?').get(value).n,0,table);assert.equal(db.prepare('SELECT COUNT(*) n FROM patient_purge_requests').get().n,0);assert.equal(db.prepare('SELECT COUNT(*) n FROM patient_purge_log').get().n,1);assert.throws(()=>db.exec('DELETE FROM patient_purge_log'));assert.ok(db.prepare("SELECT id FROM patients WHERE id='DEMO-1001'").get());assert.equal((await call('purge-discharged',q,cookies.HOD)).status,409);
});

test('approved OPD slot creation persists and updates shared catalogue',async()=>{const base='https://pgich-aashray-staff.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'9'.repeat(64)};const call=(path,body,cookie='')=>worker.fetch(new Request(base+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.154'},...(body?{body:JSON.stringify(body)}:{})}),henv);assert.equal((await call('opd/add-slot',{})).status,401);assert.equal((await call('auth/signup',{username:'opdtest',pin:'0042',role:'OT',name:'OPD SAMPLE',designation:'OT'})).status,201);db.prepare("UPDATE staff_accounts SET status='approved' WHERE username='opdtest'").run();const login=await call('auth/login',{username:'opdtest',pin:'0042'});assert.equal(login.status,200);const cookie=login.headers.get('Set-Cookie').split(';')[0];for(const n of [16,17]){const added=await call('opd/add-slot',{},cookie);assert.equal(added.status,201);assert.deepEqual(await added.json(),{ok:true,bed:String(n)});}const data=await (await call('data',null,cookie)).json();assert.equal(data.wards.find(w=>w.name==='OPD').bed_count,17);assert.deepEqual(data.beds.filter(b=>b.ward==='OPD').map(b=>b.bed),Array.from({length:17},(_,i)=>String(i+1)));assert.equal(data.beds.filter(b=>b.ward!=='OPD').length,81);assert.equal((await call('register',{ward:'OPD',bed:'7',name:'OPD EXAMPLE',crLast4:'1234',months:120,sex:'M'},cookie)).status,201);db.exec("WITH RECURSIVE n(i) AS (SELECT 18 UNION ALL SELECT i+1 FROM n WHERE i<1000) INSERT INTO ward_beds(ward,bed,cubicle,sort_index) SELECT 'OPD',CAST(i AS TEXT),NULL,i FROM n");const extra=await call('opd/add-slot',{},cookie);assert.equal(extra.status,201);assert.equal((await extra.json()).bed,'1001');assert.equal(db.prepare("SELECT bed_count FROM ward_catalog WHERE name='OPD'").get().bed_count,1001);assert.equal(db.prepare("SELECT COUNT(*) n FROM ward_beds WHERE ward!='OPD'").get().n,81);assert.ok(db.prepare("SELECT id FROM admissions WHERE ward='OPD' AND bed='7'").get());
 db.exec('SAVEPOINT legacy_opd');
 db.exec("UPDATE admissions SET bed='132' WHERE ward='OPD' AND bed='7' AND discharged_at IS NULL");
 db.exec(capacitySql);
 const slots=()=>db.prepare("SELECT bed FROM ward_beds WHERE ward='OPD' ORDER BY sort_index").all().map(x=>x.bed);
 const initial=Array.from({length:15},(_,i)=>String(i+1));
 assert.deepEqual(slots(),[...initial,'132']);
 assert.equal((await (await call('opd/add-slot',{},cookie)).json()).bed,'16');
 assert.deepEqual(slots(),[...initial,'16','132']);
 db.exec("UPDATE admissions SET discharged_at='2026-12-23T12:00:00Z' WHERE ward='OPD' AND discharged_at IS NULL");
 assert.deepEqual(slots(),initial);
 assert.equal(db.prepare("SELECT bed_count FROM ward_catalog WHERE name='OPD'").get().bed_count,15);
 assert.ok(db.prepare("SELECT id FROM admissions WHERE ward='OPD' AND bed='132' AND discharged_at IS NOT NULL").get());
 db.exec('ROLLBACK TO legacy_opd; RELEASE legacy_opd');
});

test('assigned counsellors have separate authenticated data and write access; HOD can reassign without changing history',async()=>{
 const base='https://pgich-aashray-staff.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'7'.repeat(64)};
 const call=(path,body,cookie='')=>worker.fetch(new Request(base+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.173'},...(body?{body:JSON.stringify(body)}:{})}),henv);
 const cookies={},ids={};
 assert.equal((await call('auth/signup',{username:'scopemissing',pin:'1234',role:'Counsellor',name:'SAMPLE MISSING',designation:'Counsellor'})).status,400);
 for(const [user,r,scope] of [['scopehod','HOD',null],['scopeopd','Counsellor','OPD'],['scopeward','Counsellor','Ward'],['scopeot','OT',null]]){
  assert.equal((await call('auth/signup',{username:user,pin:'1234',role:r,counsellorScope:scope,name:'SAMPLE '+user,designation:r})).status,201);
  db.prepare("UPDATE staff_accounts SET status='approved' WHERE username=?").run(user);
  ids[user]=db.prepare('SELECT id FROM staff_accounts WHERE username=?').get(user).id;
  const login=await call('auth/login',{username:user,pin:'1234'});assert.equal(login.status,200);cookies[user]=login.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await login.json()).account.counsellorScope,scope);
 }
 const all=await (await call('data',null,cookies.scopehod)).json();
 const opd=all.patients.find(p=>p.ward==='OPD'),ward=all.patients.find(p=>p.ward!=='OPD');
 assert.ok(opd&&ward);
 const o=await (await call('data',null,cookies.scopeopd)).json(),w=await (await call('data',null,cookies.scopeward)).json();
 assert.deepEqual(o.wards.map(x=>x.name),['OPD']);assert.ok(o.patients.length&&o.patients.every(x=>x.ward==='OPD'));assert.ok(o.beds.every(x=>x.ward==='OPD'));assert.ok(o.records.every(x=>o.patients.some(p=>p.id===x.id)));
 assert.ok(w.patients.length&&w.patients.every(x=>x.ward!=='OPD'));assert.ok(w.wards.every(x=>x.name!=='OPD'));assert.ok(w.beds.every(x=>x.ward!=='OPD'));assert.ok(w.records.every(x=>w.patients.some(p=>p.id===x.id)));
 const start=p=>({id:p.id,name:p.name,crLast4:p.crLast4,role:'Doctor'});
 assert.equal((await call('start',start(ward),cookies.scopeopd)).status,403);
 assert.equal((await call('start',start(opd),cookies.scopeward)).status,403);
 assert.equal((await call('register',{ward:ward.ward,bed:ward.bed,name:'SCOPE TEST',crLast4:'9999',months:60,sex:'F'},cookies.scopeopd)).status,403);
 assert.equal((await call('opd/add-slot',{},cookies.scopeward)).status,403);
 assert.equal((await call('auth/staff-scope',{id:ids.scopeopd,scope:'Ward'},cookies.scopeward)).status,403);
 const begin=await call('start',start(opd),cookies.scopeopd);assert.equal(begin.status,200);const v=await begin.json();
 assert.equal((await call('finish',{visitId:v.id,state:'Completed',notes:'Synthetic observation',plan:''},cookies.scopeopd)).status,400);
 assert.equal((await call('finish',{visitId:v.id,state:'Completed',notes:'Synthetic observation',plan:'',opdRegister:{parentName:'Synthetic Parent',diagnosis:'Synthetic diagnosis',instrument:'Distress Thermometer',score:4}},cookies.scopeopd)).status,200);
 assert.equal(db.prepare('SELECT score FROM opd_register WHERE visit_id=?').get(v.id).score,4);
 // Ward counsellors can independently record available patient details, without inventing a score.
 const wardBegin=await call('start',start(ward),cookies.scopeward);assert.equal(wardBegin.status,200);const wardV=await wardBegin.json();
 const wardFinish={visitId:wardV.id,state:'Completed',notes:'Synthetic ward observations',plan:''};
 assert.equal((await call('finish',{...wardFinish,counsellorDetails:{score:0}},cookies.scopeward)).status,400);
 assert.equal((await call('finish',{...wardFinish,counsellorDetails:{parentName:'Synthetic Ward Parent',diagnosis:'Synthetic ward diagnosis',score:null}},cookies.scopeward)).status,200);
 assert.equal(db.prepare('SELECT score FROM ward_counsellor_details WHERE visit_id=?').get(wardV.id).score,null);
 assert.equal(db.prepare('SELECT score FROM visits WHERE id=?').get(wardV.id).score,null);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM opd_register WHERE visit_id=?').get(wardV.id).n,0);
 assert.throws(()=>db.prepare('UPDATE ward_counsellor_details SET score=1 WHERE visit_id=?').run(wardV.id));
 assert.throws(()=>db.prepare('DELETE FROM ward_counsellor_details WHERE visit_id=?').run(wardV.id));
 const wardAgain=await (await call('start',start(ward),cookies.scopeward)).json();
 const scoredDetails={parentName:'Synthetic Ward Parent',diagnosis:'Synthetic ward diagnosis',instrument:'Distress Thermometer',score:0};
 assert.equal((await call('finish',{...wardFinish,visitId:wardAgain.id,counsellorDetails:scoredDetails},cookies.scopeward)).status,200);
 assert.equal(db.prepare('SELECT score FROM ward_counsellor_details WHERE visit_id=?').get(wardAgain.id).score,0);
 assert.equal(db.prepare('SELECT score FROM visits WHERE id=?').get(wardAgain.id).score,null);
 const wardData=await (await call('data',null,cookies.scopeward)).json();
 assert.ok(wardData.records.some(r=>r.id===ward.id&&r.counsellorDetails?.score===0));
 assert.ok(wardData.records.some(r=>r.id===ward.id&&r.counsellorDetails?.score===null));
 assert.ok(!wardData.records.some(r=>r.opdRegister));
 const opdData=await (await call('data',null,cookies.scopeopd)).json();
 assert.ok(opdData.records.some(r=>r.id===opd.id&&r.opdRegister?.score===4));
 assert.ok(!opdData.records.some(r=>r.counsellorDetails));
 const hodData=await (await call('data',null,cookies.scopehod)).json();
 assert.ok(hodData.records.some(r=>r.counsellorDetails?.score===0));
 assert.ok(hodData.records.some(r=>r.opdRegister?.score===4));

 assert.equal((await call('opd/close',{expected:1,confirmation:'CLOSE OPD'},cookies.scopeopd)).status,409);
 assert.equal(wardData.opdClosure.summaryOnly,true);assert.ok(!('blockers' in wardData.opdClosure));assert.ok(opdData.opdClosure.total>0);
 assert.equal((await call('opd/close',{expected:1,confirmation:'CLOSE OPD',role:'Doctor'},cookies.scopeward)).status,409);
 assert.ok(opdData.opdClosure.blockers.some(x=>x.id===opd.id&&x.reason==='Patient list sync pending'));
 assert.equal((await call('opd/close',{expected:1,confirmation:'CLOSE OPD'},cookies.scopehod)).status,409);
 assert.equal((await call('opd/request-sync',{},cookies.scopeopd)).status,409);
 assert.equal((await call('opd/request-sync',{},cookies.scopehod)).status,409);
 henv.AASHRAY_OPD_EXPORT_TOKEN='d'.repeat(64);
 assert.equal((await call('opd/request-sync',{},cookies.scopeopd)).status,202);
 assert.equal((await call('opd/request-sync',{},cookies.scopehod)).status,202);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM opd_manual_sync_requests WHERE requested_by=?').get(ids.scopeopd).n,1);
 const confirm={expected:opdData.opdClosure.total,confirmation:'CLOSE OPD'};
 assert.equal((await call('opd/close',confirm,cookies.scopeopd)).status,409);
 db.exec('SAVEPOINT verified_opd');
 try{
  db.prepare('UPDATE opd_manual_sync_requests SET completed_at=requested_at+1 WHERE completed_at IS NULL').run();
  db.prepare("UPDATE admissions SET discharged_at=? WHERE ward='OPD' AND id<>? AND discharged_at IS NULL").run(new Date().toISOString(),opd.id);
  db.prepare('UPDATE opd_register SET exported_at=? WHERE visit_id=?').run(new Date().toISOString(),v.id);
  db.prepare('INSERT INTO opd_patient_list_receipts SELECT id,json_array(admitted_at,discharged_at,?,?),?,? FROM admissions WHERE id=?').run(v.id,v.id,'0'.repeat(64),new Date().toISOString(),opd.id);
  const verified=(await (await call('data',null,cookies.scopeopd)).json()).opdClosure;
  assert.equal(verified.ready,1);
  assert.equal((await call('opd/close',{...confirm,expected:2},cookies.scopeopd)).status,409);
  for(const user of ['scopeopd','scopeward','scopeot','scopehod']){
   db.exec('SAVEPOINT close_role');
   assert.equal((await call('opd/close',{...confirm,expected:1},cookies[user])).status,200);
   assert.equal(db.prepare('SELECT discharged_by FROM admissions WHERE id=?').get(opd.id).discharged_by,ids[user]);
   db.exec('ROLLBACK TO close_role; RELEASE close_role');
  }
  assert.ok(db.prepare('SELECT 1 FROM visits WHERE id=?').get(v.id));
 }finally{db.exec('ROLLBACK TO verified_opd; RELEASE verified_opd')}
 for(const user of ['scopeward','scopeot']){
  assert.equal((await call('opd/request-sync',{},cookies[user])).status,202);
  assert.equal((await call('opd/close',confirm,cookies[user])).status,409);
 }
 // Synthetic closure with a pending sync, an unexported assessment, and a newly opened visit.
 const manualBody=s=>({confirmation:'CLOSE OPD WITH PENDING WORK',expected:s.total,pending:s.total-s.ready,revision:s.revision});
 const oldStatus=(await (await call('data',null,cookies.scopeward)).json()).opdClosure;
 assert.equal((await call('opd/close',{...manualBody(oldStatus),revision:'wrong'},cookies.scopeward)).status,409);
 db.exec('SAVEPOINT before_unfinished');
 db.prepare("INSERT INTO visits(id,admission_id,role,staff_id,started_at) VALUES('pending-opd',?,'Doctor','SAMPLE',?)").run(opd.id,new Date().toISOString());
 assert.equal((await call('opd/close',manualBody(oldStatus),cookies.scopeward)).status,409);
 const current=(await (await call('data',null,cookies.scopeot)).json()).opdClosure;
 assert.ok(current.unfinishedCount>0);
 assert.equal((await call('opd/close',{...manualBody(current),pending:-1},cookies.scopeot)).status,409);
 const oldHistory=db.prepare('SELECT * FROM visits WHERE admission_id=? ORDER BY id').all(opd.id);
 for(const user of ['scopeopd','scopeward','scopeot','scopehod']){
  db.exec('SAVEPOINT close_pending');
  const closed=await call('opd/close',manualBody(current),cookies[user]);
  assert.equal(closed.status,200,await closed.clone().text());
  assert.equal((await closed.json()).closed,current.total);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM admissions WHERE ward='OPD' AND discharged_at IS NULL").get().n,0);
  assert.equal(db.prepare('SELECT discharged_at FROM admissions WHERE id=?').get(ward.id).discharged_at,null);
  assert.equal(db.prepare('SELECT discharged_by FROM admissions WHERE id=?').get(opd.id).discharged_by,ids[user]);
  assert.deepEqual(db.prepare('SELECT * FROM visits WHERE admission_id=? ORDER BY id').all(opd.id),oldHistory);
  assert.equal(db.prepare('SELECT exported_at FROM opd_register WHERE visit_id=?').get(v.id).exported_at,null);
  assert.equal((await call('opd/closed-review',{},cookies.scopeward)).status,403);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM ward_beds WHERE ward='OPD'").get().n,15);
  const review=await (await call('opd/closed-review',{},cookies.scopehod)).json();
  const reasons=review.rows.find(x=>x.id===opd.id).reasons;
  assert.ok(reasons.includes('Unfinished visit'));assert.ok(reasons.includes('Assessment sync pending'));
  assert.equal((await call('opd/close',manualBody(current),cookies[user])).status,409);
  db.exec('ROLLBACK TO close_pending; RELEASE close_pending');
 }
 db.exec('ROLLBACK TO before_unfinished; RELEASE before_unfinished');
 delete henv.AASHRAY_OPD_EXPORT_TOKEN;

 const before=db.prepare('SELECT role,staff_account_id,ended_at FROM visits WHERE id=?').get(v.id);
 assert.equal((await call('auth/staff-scope',{id:ids.scopeopd,scope:'Ward'},cookies.scopehod)).status,200);
 assert.equal((await call('data',null,cookies.scopeopd)).status,401);
 assert.deepEqual(db.prepare('SELECT role,staff_account_id,ended_at FROM visits WHERE id=?').get(v.id),before);
 const again=await call('auth/login',{username:'scopeopd',pin:'1234'});assert.equal(again.status,200);const newCookie=again.headers.get('Set-Cookie').split(';')[0];
 assert.equal((await again.json()).account.counsellorScope,'Ward');
 assert.equal((await call('start',start(opd),newCookie)).status,403);
 const profile=await (await call('auth/staff-profile',{id:ids.scopeopd},cookies.scopehod)).json();assert.equal(profile.profile.counsellorScope,'Ward');assert.ok(profile.visits.some(x=>x.visitId===v.id&&x.ward==='OPD'));
 await call('auth/presence',{},newCookie);
 const list=await (await call('auth/staff',{},cookies.scopehod)).json();assert.equal(list.staff.find(x=>x.id===ids.scopeopd).online,1);
 await call('auth/logout',{},newCookie);
 const after=await (await call('auth/staff',{},cookies.scopehod)).json();assert.equal(after.staff.find(x=>x.id===ids.scopeopd).online,0);
});

test('resident requires HOD approval and cannot mutate or access private clinical data',async()=>{
 const base='https://pgich-aashray-staff.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'7'.repeat(64)};
 const call=(path,body,cookie='')=>worker.fetch(new Request(base+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.205'},...(body?{body:JSON.stringify(body)}:{})}),henv);
 for(const [username,role] of [['residenthod','HOD'],['residentuser','Resident']]){
  assert.equal((await call('auth/signup',{username,pin:'0123',role,name:'SAMPLE '+role,designation:role})).status,201);
 }
 db.prepare("UPDATE staff_accounts SET status='approved' WHERE username='residenthod'").run();
 const h=await call('auth/login',{username:'residenthod',pin:'0123'});assert.equal(h.status,200);const hc=h.headers.get('Set-Cookie').split(';')[0];
 const id=db.prepare("SELECT id FROM staff_accounts WHERE username='residentuser'").get().id;
 assert.equal((await call('auth/login',{username:'residentuser',pin:'0123'})).status,403);
 const pending=(await (await call('auth/staff',{},hc)).json()).staff.find(s=>s.id===id);
 assert.equal(pending.role,'Resident');assert.equal(pending.status,'pending');
 assert.equal((await call('auth/staff-action',{id,status:'approved'},hc)).status,200);
 const storage=db.prepare('SELECT role,status,resident_status FROM staff_accounts WHERE id=?').get(id);
 assert.equal(storage.status,'pending');assert.equal(storage.resident_status,'approved');
 assert.throws(()=>db.prepare("UPDATE staff_accounts SET status='approved' WHERE id=?").run(id));
 const login=await call('auth/login',{username:'residentuser',pin:'0123'});assert.equal(login.status,200);const rc=login.headers.get('Set-Cookie').split(';')[0];assert.equal((await login.json()).account.role,'Resident');
 const data=await (await call('data',null,rc)).json();assert.ok(data.patients.length);assert.deepEqual(data.archivedPatients,[]);
 assert.ok(data.patients.every(p=>!('crLast4' in p)));
 assert.ok(data.records.every(r=>r.role==='Doctor'&&!('notes' in r)&&!('plan' in r)&&!('items' in r)&&!('staff' in r)));
 for(const path of ['register','start','finish','patient/edit','discharge','purge-discharged','opd/add-slot','opd/close','opd/closed-review','opd/request-sync','hod-review','hod-review/ack','auth/staff','auth/staff-action','auth/messages/contacts','auth/messages/send']){
  assert.equal((await call(path,{role:'HOD',id},rc)).status,403,path);
 }
 assert.equal((await call('auth/presence',{},rc)).status,200);
 assert.equal((await call('auth/staff-action',{id,status:'revoked'},hc)).status,200);
 assert.equal((await call('data',null,rc)).status,401);
 assert.equal((await call('auth/login',{username:'residentuser',pin:'0123'})).status,403);
});


test('inpatient corrections and confirmed bed release work for all approved clinical roles with audit and ward boundaries',async()=>{
 const base='https://pgich-aashray-staff.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'8'.repeat(64)};
 const call=(path,body,cookie='')=>worker.fetch(new Request(base+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.211'},...(body?{body:JSON.stringify(body)}:{})}),henv);
 const cookies={},actors={};
 for(const [label,role,scope] of [['doc','Doctor',null],['ward','Counsellor','Ward'],['ot','OT',null],['hod','HOD',null],['opd','Counsellor','OPD']]){
  const username='edit'+label;
  assert.equal((await call('auth/signup',{username,pin:'1234',role,counsellorScope:scope,name:'SAMPLE '+label,designation:role})).status,201);
  db.prepare("UPDATE staff_accounts SET status='approved' WHERE username=?").run(username);
  actors[label]=db.prepare('SELECT id FROM staff_accounts WHERE username=?').get(username).id;
  const login=await call('auth/login',{username,pin:'1234'});assert.equal(login.status,200);cookies[label]=login.headers.get('Set-Cookie').split(';')[0];
 }
 const beds=db.prepare("SELECT b.bed FROM ward_beds b WHERE b.ward='PHO Ward' AND NOT EXISTS(SELECT 1 FROM admissions a WHERE a.ward=b.ward AND a.bed=b.bed AND a.discharged_at IS NULL) LIMIT 4").all();
 assert.equal(beds.length,4);
 const fresh={name:'SYNTHETIC FIRST',crLast4:'0073',months:120,sex:'F'};
 const rr=await call('register',{...fresh,ward:'PHO Ward',bed:beds[0].bed},cookies.ward);assert.equal(rr.status,201);const {id}=await rr.json();
 const next={name:'SYNTHETIC OTHER',crLast4:'0074',months:120,sex:'M'};
 const regOther=await call('register',{...next,ward:'PHO Ward',bed:beds[1].bed},cookies.ot);assert.equal(regOther.status,201);const otherId=(await regOther.json()).id;
 const v=await (await call('start',{id,name:fresh.name,crLast4:fresh.crLast4},cookies.doc)).json();
 assert.equal((await call('finish',{visitId:v.id,state:'Completed',scale:'NRS',items:{},direct:2,notes:'Synthetic',plan:''},cookies.doc)).status,200);
 const oldVisit=db.prepare('SELECT * FROM visits WHERE id=?').get(v.id);
 const patch=(previous,details)=>({id,previous,details,reason:'Synthetic correction',confirmCr:previous.crLast4,samePatient:true});
 const first={...fresh,name:'SYNTHETIC CORRECTED',months:121};
 assert.equal((await call('patient/edit',patch(fresh,first))).status,401);
 assert.equal((await call('patient/edit',patch(fresh,first),cookies.opd)).status,403);
 assert.equal((await call('patient/edit',{...patch(fresh,first),samePatient:false},cookies.ward)).status,400);
 assert.equal((await call('patient/edit',{...patch(fresh,first),confirmCr:'9999'},cookies.ward)).status,409);
 assert.equal((await call('patient/edit',patch(fresh,next),cookies.ward)).status,409);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM patient_detail_corrections WHERE admission_id=?').get(id).n,0);
 assert.equal((await call('patient/edit',patch(fresh,first),cookies.ward)).status,200);
 // Race/stale payload and no-op checks.
 assert.equal((await call('patient/edit',patch(fresh,{...fresh,name:'STALE'}),cookies.doc)).status,409);
 assert.equal((await call('patient/edit',patch(first,first),cookies.doc)).status,400);
 const second={...first,sex:'M'};
 assert.equal((await call('patient/edit',patch(first,second),cookies.ot)).status,200);
 const third={...second,crLast4:'0075'};
 assert.equal((await call('patient/edit',patch(second,third),cookies.doc)).status,200);
 const fourth={...third,name:'SYNTHETIC FINAL'};
 assert.equal((await call('patient/edit',patch(third,fourth),cookies.hod)).status,200);
 const audit=db.prepare('SELECT actor,old_name,new_name,old_cr,new_cr,reason FROM patient_detail_corrections WHERE admission_id=? ORDER BY rowid').all(id);
 assert.deepEqual(audit.map(x=>x.actor),[actors.ward,actors.ot,actors.doc,actors.hod]);
 assert.equal(audit[0].old_name,fresh.name);assert.equal(audit.at(-1).new_name,fourth.name);assert.equal(audit[2].new_cr,'0075');
 assert.throws(()=>db.prepare("UPDATE patient_detail_corrections SET reason='changed' WHERE admission_id=?").run(id));
 assert.throws(()=>db.prepare('DELETE FROM patient_detail_corrections WHERE admission_id=?').run(id));
 assert.deepEqual(db.prepare('SELECT * FROM visits WHERE id=?').get(v.id),oldVisit);
 const updated=(await (await call('data',null,cookies.ward)).json()).patients.find(p=>p.id===id);
 for(const key of ['name','crLast4','months','sex'])assert.equal(updated[key],fourth[key]);
 const close={id,crLast4:fourth.crLast4,confirmedDischarge:true};
 assert.equal((await call('discharge',close,cookies.opd)).status,403);
 assert.equal((await call('discharge',{...close,confirmedDischarge:false},cookies.ward)).status,400);
 assert.equal((await call('discharge',{...close,crLast4:fresh.crLast4},cookies.ward)).status,409);
 assert.equal((await call('discharge',close,cookies.ward)).status,200);
 assert.equal(db.prepare('SELECT discharged_by FROM admissions WHERE id=?').get(id).discharged_by,actors.ward);
 assert.equal((await call('patient/edit',patch(fourth,{...fourth,name:'ARCHIVED'}),cookies.ward)).status,409);
 const replacement=await call('register',{...fresh,name:'SYNTHETIC REPLACEMENT',crLast4:'0076',ward:'PHO Ward',bed:beds[0].bed},cookies.ward);
 assert.equal(replacement.status,201);const newId=(await replacement.json()).id;assert.notEqual(newId,id);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM visits WHERE admission_id=?').get(newId).n,0);
 assert.deepEqual(db.prepare('SELECT * FROM visits WHERE id=?').get(v.id),oldVisit);
 assert.equal((await call('discharge',{id:otherId,crLast4:next.crLast4,confirmedDischarge:true},cookies.ot)).status,200);
 const regDoc=await call('register',{...fresh,name:'SYNTHETIC DOC',crLast4:'0077',ward:'PHO Ward',bed:beds[2].bed},cookies.doc);
 assert.equal(regDoc.status,201);assert.equal((await call('discharge',{id:(await regDoc.json()).id,crLast4:'0077',confirmedDischarge:true},cookies.doc)).status,200);
 const opd=(await (await call('data',null,cookies.hod)).json()).patients.find(p=>p.ward==='OPD');assert.ok(opd);
 const fixed={...opd,name:'OPD CHANGE',sex:opd.sex==='M'?'F':'M',months:17,crLast4:'0013'};
 const opc={...patch(opd,fixed),id:opd.id};
 assert.equal((await call('patient/edit',opc,cookies.ward)).status,403);
 const {opdExportRoute}=await import('../src/opd-register.mjs');
 const token='a'.repeat(64);
 const exportRoster=body=>opdExportRoute(new Request(base+'/api/reporting/opd',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token},...(body?{body:JSON.stringify(body)}:{})}),{...henv,AASHRAY_OPD_EXPORT_TOKEN:token},Date.parse('2026-12-22T15:00:00Z'));
 const fetchRow=async()=>(await (await exportRoster()).json()).rosterRows.find(r=>r.values[9]===opd.id);
 const receipt=row=>exportRoster({receipts:[],rosterReceipts:[{id:opd.id,digest:row.digest}]});
 const beforeRow=await fetchRow();assert.ok(beforeRow);
 assert.equal((await receipt(beforeRow)).status,200);assert.equal(await fetchRow(),undefined);
 const originalVisits=db.prepare('SELECT * FROM visits WHERE admission_id=? ORDER BY id').all(opd.id);
 const originalRegister=db.prepare('SELECT r.* FROM opd_register r JOIN visits v ON v.id=r.visit_id WHERE v.admission_id=?').all(opd.id);
 for(const r of ['ot','doc','hod','opd']){
  db.exec('SAVEPOINT correct_opd');
  const result=await call('patient/edit',opc,cookies[r]);assert.equal(result.status,200,await result.clone().text());
  const current=(await (await call('data',null,cookies[r])).json()).patients.find(p=>p.id===opd.id);
  for(const key of ['name','sex','months','crLast4','ward','bed'])assert.equal(current[key],fixed[key]);
  assert.equal((await call('patient/edit',opc,cookies[r])).status,409);
  assert.equal(db.prepare('SELECT actor FROM patient_detail_corrections WHERE admission_id=?').get(opd.id).actor,actors[r]);
  assert.deepEqual(db.prepare('SELECT * FROM visits WHERE admission_id=? ORDER BY id').all(opd.id),originalVisits);
  assert.deepEqual(db.prepare('SELECT r.* FROM opd_register r JOIN visits v ON v.id=r.visit_id WHERE v.admission_id=?').all(opd.id),originalRegister);
  assert.equal((await receipt(beforeRow)).status,409);
  const updated=await fetchRow();assert.equal(updated.values[1],fixed.name);
  if(r==='opd'){
   db.exec('RELEASE correct_opd');
   assert.equal((await receipt(updated)).status,200);assert.equal(await fetchRow(),undefined);
  }else db.exec('ROLLBACK TO correct_opd; RELEASE correct_opd');
 }
 for(const r of ['ward','opd','ot'])assert.equal((await call('discharge',{id:opd.id,crLast4:fixed.crLast4,confirmedDischarge:true},cookies[r])).status,403);
 // Retention-authorized HOD purge removes the correction audit as part of the existing purge.
 const purge={id,crLast4:fourth.crLast4,confirmation:'DELETE',authorized:true};
 assert.equal((await call('purge-discharged',purge,cookies.ward)).status,403);
 assert.equal((await call('purge-discharged',purge,cookies.hod)).status,200);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM patient_detail_corrections WHERE admission_id=?').get(id).n,0);
});
test('UI exposes in-scope corrections without changing discharge privileges',()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const check=(a,p)=>runInNewContext(prefix+';signedAccount=a;[canManageInpatient(p),canDischarge(p),patientEditButton(p),dischargeButton(p)]',{location:{pathname:'/'},localStorage:{getItem:()=>null},a,p});
 const p={id:'p',ward:'PHO Ward',dischargedAt:null};
 for(const r of ['Doctor','Counsellor','OT','HOD']){
  const x=check({role:r,counsellorScope:r==='Counsellor'?'Ward':null},p);
  assert.equal(x[0],true);assert.equal(x[1],true);assert.match(x[2],/Edit patient details/);assert.match(x[3],/Release bed/);
 }
 for(const a of [{role:'Counsellor',counsellorScope:'OPD'},{role:'Resident'}]){const x=check(a,p);assert.equal(x[0],false);assert.equal(x[1],false)}
 assert.equal(check({role:'Doctor'},{...p,ward:'OPD'})[0],false);
 assert.equal(check({role:'OT'},{...p,ward:'OPD'})[1],false);
 for(const a of [{role:'Doctor'},{role:'OT'},{role:'HOD'},{role:'Counsellor',counsellorScope:'OPD'}])assert.match(check(a,{...p,ward:'OPD'})[2],/Edit patient details/);
 for(const a of [{role:'Resident'},{role:'Counsellor',counsellorScope:'Ward'}])assert.equal(check(a,{...p,ward:'OPD'})[2],'');
 assert.equal(check({role:'HOD'},{...p,dischargedAt:'2026-12-18T00:00:00Z'})[0],false);
 assert.match(html,/id="edit-same-patient" type="checkbox" required/);assert.match(html,/id="discharge-confirmed" type="checkbox"/);
});
test('manual sync button is alongside verified close action with pending state and matching role gate',()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
 const check=(a,inputStatus)=>runInNewContext(prefix+';signedAccount=a;opdClosure=inputStatus;opdClosePanel()',{location:{pathname:'/'},localStorage:{getItem:()=>null},a,inputStatus});
 const status={enabled:true,total:3,ready:1,namesSynced:2,manualSync:null,revision:'demo'};
 const doc=check({role:'Doctor'},status);
 assert.match(doc,/2\/3 patient names synced · 1\/3 ready to close/);assert.match(doc,/opd-sync-actions/);assert.match(doc,/requestManualOpdSync\(\)">Sync now/);assert.match(doc,/closeOpdToday\(\)">Close OPD anyway/);
 const queued=check({role:'HOD'},{...status,manualSync:{state:'pending'}});
 assert.match(queued,/requestManualOpdSync\(\)" disabled>Sync queued/);
 assert.match(queued,/Waiting for Sheets verification/);
 const namesOnly=check({role:'HOD'},{...status,namesSynced:3,ready:0});
 assert.match(namesOnly,/class="opd-sync-verified"/);assert.match(namesOnly,/>✓ Names synced<\/button>/);
 assert.match(namesOnly,/closeOpdToday\(\)">Close OPD anyway/);assert.match(namesOnly,/Closing now locks unfinished visits/);
 const ready=check({role:'HOD'},{...status,namesSynced:3,ready:3});assert.match(ready,/>✓ Synced<\/button>/);assert.match(ready,/closeOpdToday\(\)">Close OPD for Today/);assert.match(ready,/Ready to close/);
 const changed=check({role:'HOD'},{...status,total:4,namesSynced:3,ready:3});assert.doesNotMatch(changed,/opd-sync-verified/);assert.match(changed,/>Sync now<\/button>/);
 const empty=check({role:'HOD'},{...status,total:0,namesSynced:0,ready:0});assert.doesNotMatch(empty,/opd-sync-verified/);
 const queuedReady=check({role:'HOD'},{...status,namesSynced:3,ready:3,manualSync:{state:'pending'}});assert.doesNotMatch(queuedReady,/opd-sync-verified/);assert.match(queuedReady,/closeOpdToday\(\)">Close OPD anyway/);
 assert.match(check({role:'Counsellor'},status),/Sync now/);
 assert.match(check({role:'Counsellor',counsellorScope:'Ward'},status),/Sync now/);
 assert.match(check({role:'OT'},status),/Sync now/);
 assert.equal(check({role:'Resident'},status),'');
 assert.match(check({role:'Counsellor',counsellorScope:'OPD'},status),/Sync now/);
 assert.match(check({role:'Counsellor',counsellorScope:'OPD'},{...status,namesSynced:3,ready:3}),/closeOpdToday\(\)">Close OPD for Today/);
});

test('every counsellor sees the same structured fields; ward scores are optional and OPD requirements remain',()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
 const render=(r,ward)=>runInNewContext(prefix+';role=r;counsellorRegisterFields({id:"test",name:"Synthetic",ward:inputWard})',{r,inputWard:ward,location:{pathname:'/'},localStorage:{getItem:()=>null}});
 for(const ward of ['OPD','PHO Ward','BMT']){
  const fields=render('Counsellor',ward);
  for(const label of ['Patient name','Parent / caregiver name','Diagnosis','Assessment instrument','Recorded score'])assert.ok(fields.includes(label));
  if(ward==='OPD')assert.match(fields,/id="opd-score"[^>]* required/);else assert.doesNotMatch(fields,/id="opd-score"[^>]* required/);
 }
 for(const r of ['Doctor','HOD','OT','Resident'])assert.equal(render(r,'PHO Ward'),'');
 const collect=(ward,values)=>runInNewContext(prefix+';collectCounsellorDetails({ward:inputWard})',{inputWard:ward,location:{pathname:'/'},localStorage:{getItem:()=>null},document:{querySelector:id=>({value:values[id]??''})}});
 assert.equal(collect('PHO Ward',{'#opd-parent':'Example'}).score,null);
 assert.equal(collect('PHO Ward',{'#opd-score':'0','#opd-instrument':'Distress Thermometer'}).score,0);
 assert.throws(()=>collect('PHO Ward',{'#opd-score':'0'}));
 assert.throws(()=>collect('OPD',{}));
 const history=runInNewContext(prefix+';counsellorDetailsHistory({counsellorDetails:{parentName:"Synthetic Parent",diagnosis:"Synthetic Diagnosis",instrument:"DT",score:0}})',{location:{pathname:'/'},localStorage:{getItem:()=>null}});
 assert.match(history,/Score: 0/);assert.match(history,/Synthetic Parent/);
});

test('HOD uses every clinical workflow with an unchanged authenticated identity and cannot overwrite other staff visits',async()=>{
 const base='https://pgich-aashray-staff.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'8'.repeat(64)};
 const call=(path,body,cookie='')=>worker.fetch(new Request(base+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.225'},...(body?{body:JSON.stringify(body)}:{})}),henv);
 const users=[['hodwork','HOD'],['hodworkot','OT'],['hodworkres','Resident']],cookies={},ids={};
 for(const [username,role] of users){
  assert.equal((await call('auth/signup',{username,pin:'0042',role,name:'SAMPLE '+username,designation:role})).status,201);
  db.prepare(role==='Resident'?"UPDATE staff_accounts SET resident_status='approved' WHERE username=?":"UPDATE staff_accounts SET status='approved' WHERE username=?").run(username);
  ids[username]=db.prepare('SELECT id FROM staff_accounts WHERE username=?').get(username).id;
  const login=await call('auth/login',{username,pin:'0042'});assert.equal(login.status,200);cookies[username]=login.headers.get('Set-Cookie').split(';')[0];
 }
 const data=await (await call('data',null,cookies.hodwork)).json();
 const ward=data.patients.find(p=>p.ward!=='OPD'&&p.months>=96),opd=data.patients.find(p=>p.ward==='OPD');assert.ok(ward&&opd);
 const start=(p,clinicalRole)=>({id:p.id,name:p.name,crLast4:p.crLast4,role:'Doctor',clinicalRole,staffName:'FAKE IDENTITY',designation:'FAKE'});
 assert.equal((await call('start',start(ward,'HOD'),cookies.hodwork)).status,400);
 assert.equal((await call('start',start(ward,'Doctor'),cookies.hodworkot)).status,403);
 assert.equal((await call('start',start(ward,'Doctor'),cookies.hodworkres)).status,403);
 assert.equal((await call('start',start(ward,'Doctor'))).status,401);
 const cases=[
  [ward,'Doctor',{scale:'NRS',items:{},direct:3}],
  [ward,'Counsellor',{counsellorDetails:{parentName:'Synthetic HOD parent',diagnosis:'Synthetic diagnosis',instrument:'Distress Thermometer',score:0}}],
  [opd,'Counsellor',{opdRegister:{parentName:'Synthetic HOD OPD parent',diagnosis:'Synthetic diagnosis',instrument:'Distress Thermometer',score:2}}],
  [ward,'OT',{}]
 ];
 for(const [patient,r,extra] of cases){
  const begun=await call('start',start(patient,r),cookies.hodwork);assert.equal(begun.status,200);const v=await begun.json();
  const stored=db.prepare('SELECT role,staff_account_id,staff_id FROM visits WHERE id=?').get(v.id);
  assert.equal(stored.role,r);assert.equal(stored.staff_account_id,ids.hodwork);assert.match(stored.staff_id,/HOD account/);assert.doesNotMatch(stored.staff_id,/FAKE/);
  const finish={visitId:v.id,state:'Completed',notes:'Synthetic clinical observations',plan:'',...extra};
  assert.equal((await call('finish',finish,cookies.hodworkot)).status,403);
  assert.equal((await call('finish',finish,cookies.hodwork)).status,200);
  assert.equal((await call('finish',finish,cookies.hodwork)).status,409);
  const written=db.prepare('SELECT score FROM visits WHERE id=?').get(v.id);
  assert.equal(written.score,r==='Doctor'?3:null);
  if(extra.opdRegister)assert.equal(db.prepare('SELECT score FROM opd_register WHERE visit_id=?').get(v.id).score,2);
  if(extra.counsellorDetails)assert.equal(db.prepare('SELECT score FROM ward_counsellor_details WHERE visit_id=?').get(v.id).score,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM audit_events WHERE visit_id=?').get(v.id).n,2);
 }
 const otherStart=await (await call('start',start(ward,'OT'),cookies.hodworkot)).json();
 assert.equal((await call('finish',{visitId:otherStart.id,state:'Completed',notes:'Synthetic',plan:''},cookies.hodwork)).status,403);
 assert.equal((await call('finish',{visitId:otherStart.id,state:'Completed',notes:'Synthetic',plan:''},cookies.hodworkot)).status,200);
 const updated=await (await call('data',null,cookies.hodwork)).json();
 const mine=updated.records.filter(r=>r.accountId===ids.hodwork);assert.equal(mine.length,4);
 assert.ok(mine.some(r=>r.opdRegister?.score===2));assert.ok(mine.some(r=>r.counsellorDetails?.score===0));
 assert.equal((await call('auth/staff',{},cookies.hodwork)).status,200);
 assert.equal((await call('hod-review',{},cookies.hodwork)).status,200);
 const session=await (await call('auth/session',{},cookies.hodwork)).json();assert.equal(session.account.role,'HOD');
});
test('HOD header workspace dropdown is account-gated, has HOD default, and stays disabled during active entry',()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const css=readFileSync(new URL('../public/aashray.css',import.meta.url),'utf8');
 const ctx={location:{pathname:'/hod'},localStorage:{getItem:()=>null}};
 assert.match(html,/<div class="header-actions"><select id="hod-workspace"[^>]* hidden><option value="HOD" selected>HOD/);
 for(const r of ['Doctor','Counsellor','OT'])assert.ok(html.includes('<option value="'+r+'">'+r+'</option>'));
 assert.doesNotMatch(source,/hodWorkspaceTabs/);assert.doesNotMatch(css,/\.hod-workspace-tabs/);
 assert.match(css,/\.header-line:has\(#hod-workspace:not\(\[hidden\]\)\) \.header-actions\{flex:1 0 100%;width:100%;max-width:100%;margin-left:0;gap:5px\}/);
 assert.match(css,/\.header-actions \.hod-workspace-select\{flex:1 1 0;width:0;min-width:0;/);
 assert.match(css,/\.hod-workspace-select:focus-visible\{outline:2px solid #[a-f0-9]+;outline-offset:-2px\}/);

 const check=(account,current,busy)=>JSON.parse(runInNewContext(prefix+';JSON.stringify(hodWorkspaceState(account,current,busy))',{...ctx,account,current,busy}));
 const hod={role:'HOD',id:'hod'};
 assert.deepEqual(check(hod,'HOD',false),{visible:true,value:'HOD',disabled:false});
 for(const r of ['Doctor','Counsellor','OT'])assert.deepEqual(check(hod,r,false),{visible:true,value:r,disabled:false});
 for(const r of ['Doctor','Counsellor','OT','Resident'])assert.deepEqual(check({role:r},r,false),{visible:false,value:'HOD',disabled:true});
 assert.deepEqual(check(hod,'Counsellor',true),{visible:true,value:'Counsellor',disabled:true});
 assert.deepEqual(check(null,'Counsellor',false),{visible:false,value:'HOD',disabled:true});
 const direct=(a,p)=>runInNewContext(prefix+';signedAccount=a;hodClinicalActions(p)',{...ctx,a,p});
 assert.match(direct(hod,{id:'synthetic',ward:'OPD'}),/Counselling/);
 assert.equal(direct(hod,{id:'synthetic',ward:'OPD',dischargedAt:'2026-12-18'}),'');
 assert.equal(direct({role:'Doctor'},{id:'synthetic'}),'');
 const state=awaitSwitch=>runInNewContext(prefix+';signedAccount={role:"HOD",id:"hod"};role="HOD";render=()=>{};'+awaitSwitch,{...ctx});
 assert.equal(state('switchRole("Counsellor");role'),'Counsellor');
 assert.equal(state('visit={verified:true};switchRole("Counsellor");role'),'HOD');
 assert.equal(state('switchRole("Resident");role'),'HOD');
});

test('HOD Smart Analysis charts count only documented observations; no pending or percentage slices',()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const section=source.slice(source.indexOf('/* HOD Smart Analysis'),source.indexOf('function trackAnalysisDetail'));
 const day='2026-12-18',previous='2026-12-17';
 const patients=['zero','red','yellow','unassessed','historic','invalid','counselled','incomplete'].map(id=>({id,name:id,ward:'PHO',bed:id}));
 const doctor=(id,day,score,state='Completed',scale='NRS',end=day+'T10:00:00Z')=>({id,day,role:'Doctor',state,score,scale,end,staff:'Test doctor'});
 const counsellor=(id,day,category)=>({id,day,role:'Counsellor',state:'Completed',notes:'Child: psychological distress: '+category,staff:'Test counsellor',end:day+'T11:00:00Z'});
 const records=[
  doctor('zero',previous,6),doctor('zero',day,0),doctor('red',day,8),
  doctor('yellow',previous,4,'Completed','FLACC'),doctor('yellow',day,2),
  doctor('historic',previous,3),doctor('invalid',day,15),doctor('incomplete',day,0,'Not completed'),
  counsellor('zero',previous,'Marked distress'),counsellor('zero',day,'Some distress'),
  counsellor('counselled',day,'No concern reported / observed')
 ];
 const ctx={
  patients,records,day,esc:x=>String(x??''),rolePresenceHtml:()=>'',wardName:x=>x,datefmt:x=>x,
  isDeveloperAccount:()=>false,developerLast:()=>0,staffLoaded:true,staffError:null
 };
 const result=runInNewContext(section+`
  const d=buildSmartAnalysis(patients,records,[],day);
  const empty=buildSmartAnalysis(patients,[],[],day);
  ({overview:analysisOverview(d),staff:analysisStaff(d),empty:analysisOverview(empty),
    pain:analysisChartTotal(d.painCounts,analysisRecordedPainTones),
    progress:analysisChartTotal(d.painChange,analysisComparableChanges),
    distress:analysisChartTotal(d.stressChange,analysisComparableChanges),
    seen:d.seen,cohort:d.total,storedPending:d.painCounts.pending})
 `,ctx);
 assert.equal(result.cohort,8);
 assert.equal(result.pain,3); // A valid zero is assessed; prior-day-only, invalid and absent scores are excluded.
 assert.equal(result.storedPending,5); // Existing underlying reporting and clinical history remain intact.
 assert.equal(result.progress,1); // Different scales and missing comparisons are excluded.
 assert.equal(result.distress,1);
 assert.equal(result.seen,5); // Unique children with completed visits across disciplines.
 assert.match(result.overview,/Pain distribution · 3 patients: Green · 0 1, Yellow · 1–3 1, Orange · 4–6 0, Red · 7\+ 1/);
 assert.match(result.overview,/Pain change · 1 patient: Reduced 1, Unchanged 0, Increased 0/);
 assert.match(result.overview,/Child distress change · 1 patient: Reduced 1, Unchanged 0, Increased 0/);
 assert.doesNotMatch(result.overview,/%|Pending|Not comparable|coverage|Not completed|of 8/);
 assert.doesNotMatch(result.staff,/%|title="Pending"|analysis-percent/);
 assert.match(result.empty,/No assessed patients on this date/);
 assert.match(result.empty,/No comparable pain scores on this date/);
 assert.doesNotMatch(result.empty,/conic-gradient/);
 const render=source.slice(source.indexOf('function progressLine('),source.indexOf('async function api('));
 const home=runInNewContext(render+';renderProgress([{id:"a",ward:"OPD"},{id:"b",ward:"PHO"}])',{role:'HOD',roles:['Doctor','Counsellor','OT'],complete:(id,r)=>id==='a'&&r==='Doctor',esc:x=>x,rolePresenceHtml:()=>''});
 assert.equal((home.match(/role="progressbar"/g)||[]).length,5);
 assert.match(home,/<strong>1<\/strong>/);
 assert.match(home,/OPD Counsellor[\s\S]*?<strong>0<\/strong>/);
 assert.equal((home.match(/<strong>[0-9]+<\/strong>/g)||[]).length,5);
 assert.match(home,/width:50%/);
 const emptyHome=runInNewContext(render+';renderProgress([])',{role:'HOD',roles:['Doctor','Counsellor','OT'],complete:()=>false,esc:x=>x,rolePresenceHtml:()=>''});
 assert.equal((emptyHome.match(/<strong>0<\/strong>/g)||[]).length,5);
 assert.equal(runInNewContext(source.slice(source.indexOf('function renderProgress('),source.indexOf('async function api('))+';renderProgress([])',{role:'Counsellor',doctorOverviewEnabled:()=>false,progressLine:()=>'<div>Daily progress</div>'}),'<div class="daily-progress"><div>Daily progress</div></div>');
});
test('active matches require an authenticated doctor and a current review',async()=>{
 const base='https://pgich-aashray-demo.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'d'.repeat(64)};
 const call=(path,body,cookie='')=>worker.fetch(new Request(base+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.89'},...(body?{body:JSON.stringify(body)}:{})}),henv);
 const cookies={};
 for(const [username,role] of [['reviewdoc','Doctor'],['reviewot','OT'],['reviewopd','Counsellor']]){
  assert.equal((await call('auth/signup',{username,pin:'1234',role,counsellorScope:'OPD',name:'SAMPLE '+role,designation:role})).status,201);
  db.prepare("UPDATE staff_accounts SET status='approved' WHERE username=?").run(username);
  const login=await call('auth/login',{username,pin:'1234'});assert.equal(login.status,200);cookies[role]=login.headers.get('Set-Cookie').split(';')[0];
 }
 const [a,b,c]=db.prepare("SELECT ward,bed FROM ward_beds w WHERE ward!='OPD' AND NOT EXISTS(SELECT 1 FROM admissions WHERE ward=w.ward AND bed=w.bed AND discharged_at IS NULL) LIMIT 3").all();
 const reg={name:'REVIEW TEST',crLast4:'0007',months:72,sex:'F'};
 const save=(loc,extra={},session=cookies.Doctor)=>call('register',{...reg,...loc,...extra},session);
 const original=await save(a);assert.equal(original.status,201);
 const id=(await original.json()).id;
 const staff=await (await save(b,{role:'Doctor'},cookies.OT)).json();
 assert.equal(staff.reviewToken,null);
 assert.equal(staff.matches[0].bed,a.bed);assert.equal(staff.matches[0].ward,a.ward);
 assert.equal(staff.matches[0].name,reg.name);assert.ok(staff.matches[0].admittedAt);
 const opd=db.prepare("SELECT ward,bed FROM ward_beds w WHERE ward='OPD' AND NOT EXISTS(SELECT 1 FROM admissions WHERE ward=w.ward AND bed=w.bed AND discharged_at IS NULL) LIMIT 1").get();
 assert.ok(opd);
 const limited=await (await save(opd,{role:'Doctor'},cookies.Counsellor)).json();
 assert.deepEqual(limited.matches,[]);assert.equal(limited.restricted,true);assert.equal(limited.reviewToken,null);
 const {reviewToken}=await (await save(b)).json();assert.ok(reviewToken);
 assert.equal((await save(b,{role:'Doctor',reviewToken},cookies.OT)).status,403);
 assert.equal((await save(c,{reviewToken})).status,409);
 assert.equal((await save(b,{reviewToken,months:73})).status,409);
 const stale=await (await save(c)).json();
 const approved=await save(b,{reviewToken});assert.equal(approved.status,201,await approved.clone().text());
 const second=(await approved.json()).id;
 assert.equal(db.prepare('SELECT matched_ids FROM registration_reviews WHERE admission_id=?').get(second).matched_ids,JSON.stringify([id]));
 assert.equal((await save(b,{reviewToken})).status,409);
 const changed=await save(c,{reviewToken:stale.reviewToken});assert.equal(changed.status,409);
 assert.equal((await changed.json()).matches.length,2);
 assert.equal(db.prepare('SELECT count(*) AS n FROM patients WHERE name=?').get(reg.name).n,2);
});
test('review card shows IST date, escapes names and keeps assessment intent',()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const render=runInNewContext(source.slice(source.indexOf('function registrationMatchHtml'),source.indexOf('async function registerPatient'))+';registrationMatchHtml',{esc:x=>x.replaceAll('<','&lt;')});
 const data={matches:[{name:'<TEST>',cr:'0007',ward:'Test Ward',bed:'1',admittedAt:'2026-12-20T22:00:00Z',sex:'M',months:72}]};
 const html=render(data,false);assert.match(html,/21 Dec,? 2026/);assert.match(html,/Test Ward · Bed 1/);
 assert.doesNotMatch(html,/<TEST>|confirm-separate/);
 assert.match(render({...data,reviewToken:'token'},true),/Reviewed — add another patient &amp; start assessment/);
});

test('search handles partial names, CR suffixes, leading zeros and all matching IDs',()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const find=runInNewContext(source.slice(source.indexOf('function findPatientMatches('),source.indexOf('function patientEditShortcut('))+';findPatientMatches');
 const a={id:'a',name:'TEST ONE',crLast4:'0021'},b={id:'b',name:'TEST TWO',crLast4:'0021'},c={id:'c',name:'ANOTHER',crLast4:'0012'};
 const ids=q=>Array.from(find(q,[a,b],[c]),x=>x.id);
 assert.deepEqual(ids('  st    On '),['a']);assert.deepEqual(ids('0021'),['a','b']);
 assert.deepEqual(ids('001'),['c']);assert.deepEqual(ids('  '),[]);assert.deepEqual(ids('10021'),[]);
 assert.deepEqual(ids('missing'),[]);
});

test('search limits archive visibility, opens the chosen admission and clears results on close',()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const input={value:'0021'},status={},results={replaceChildren(){this.innerHTML=''}};
 const search={open:true,close(){this.open=false},querySelector:q=>q==='input'?input:q==='[role=status]'?status:results};
 const fields={},edit={querySelector:q=>fields[q]??={reset(){}},showModal(){this.open=true}};
 const document={querySelector:q=>q==='#patient-search'?search:edit};
 const a={id:'a',name:'TEST <ONE>',crLast4:'0021',months:25,sex:'F',ward:'Test ward',bed:'4'};
 const b={...a,id:'b',name:'TEST TWO',bed:'7'},c={...a,id:'c',name:'PAST RECORD',dischargedAt:'2026-12-20T00:00:00Z'};
 const context={location:{pathname:'/'},localStorage:{getItem:()=>null},document,a,b,c};
 const prefix=source.slice(0,source.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
 runInNewContext(prefix+`;signedAccount={id:'staff',role:'Counsellor',counsellorScope:'Ward'};patients=[a,b];archivedPatients=[c];updatePatientSearch()`,context);
 assert.doesNotMatch(results.innerHTML,/PAST RECORD|<ONE>/);assert.match(results.innerHTML,/&lt;ONE&gt;/);
 assert.equal(status.textContent,'2 matches');
 runInNewContext("signedAccount.role='Doctor';updatePatientSearch()",context);
 assert.match(results.innerHTML,/PAST RECORD/);assert.equal((results.innerHTML.match(/Edit details/g)||[]).length,2);
 runInNewContext("editFromList('b')",context);
 assert.equal(edit.open,true);assert.equal(fields['#edit-name'].value,'TEST TWO');assert.equal(fields['#edit-new-cr'].value,'0021');
 assert.equal(runInNewContext("editPatientSnapshot.id",context),'b');
 assert.match(runInNewContext("patientEditShortcut({...a,ward:'OPD'})",context),/Edit details/);
 assert.equal(fields['#edit-age-years'].value,2);assert.equal(fields['#edit-age-months'].value,1);assert.equal(fields['#edit-sex'].value,'F');
 runInNewContext('resetPatientSearch()',context);assert.equal(input.value,'');assert.equal(results.innerHTML,'');
});

test('release counter bootstraps only on an old staff shell and serves uncached metadata',async()=>{
 const {liveRelease}=await import('../deploy-staff.mjs');
 assert.equal(await liveRelease(async url=>url.endsWith('.json')?new Response('',{status:404}):new Response('<title>AASHRAY</title>')),0);
 assert.equal(await liveRelease(async()=>Response.json({release:8})),8);
 await assert.rejects(()=>liveRelease(async()=>Response.json({release:-1})));
 await assert.rejects(()=>liveRelease(async()=>new Response('',{status:503})));
 const response=await worker.fetch(new Request('http://localhost/aashray-release.json'),env);
 assert.equal(response.headers.get('cache-control'),'no-store');
 assert.deepEqual(await response.json(),{release:1});
});
test('release badge, touch threshold, safe refresh, offline retry and form protection',async()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const events={},button={addEventListener:(key,fn)=>events[key]=fn},hint={},counter={},label={};
 const banner={querySelector:key=>({button,small:hint,strong:label,'.release-count':counter})[key]};
 let release=5,reloads=0,dialog=false,offline=false;
 const store=new Map(),guide={addEventListener:(key,fn)=>events[key]=fn,close(){this.open=false;dialog=false}},toast={};
 const elements={'#guide-count':counter,'#guide-dialog':guide,'#guide-button':{setAttribute(){}},'#refresh-hint':toast};
 const context={localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},setTimeout:()=>{},window:{scrollY:0,addEventListener:(key,fn)=>events[key]=fn},location:{reload:()=>reloads++},
  document:{hidden:false,documentElement:{dataset:{release:'2'}},querySelector:s=>s==='#app-update'?banner:s==='dialog[open]'?dialog:elements[s],addEventListener:(key,fn)=>events[key]=fn},
  setInterval:fn=>events.poll=fn,MutationObserver:class{observe(){}},AbortSignal,
  fetch:async()=>{if(offline)throw Error();return Response.json({release})},
  signedAccount:{id:'1'},screen:'list',opdClosing:false,opdSyncing:false,mailSending:false,hodReviewBusy:false,hodAckBusy:false};
 runInNewContext(source.slice(source.indexOf('function releaseGap('),source.indexOf("document.querySelector('#inbox-dialog').addEventListener"))+';installUpdateNotice()',context);
 const tick=()=>new Promise(resolve=>setImmediate(resolve));await tick();
 assert.equal(counter.textContent,'3');assert.equal(banner.hidden,false);
 for(const s of ['register','history','visit','analysis']){context.screen=s;await events.click();assert.equal(reloads,0)}
 context.screen='list';dialog=true;await events.click();assert.equal(reloads,0);dialog=false;
 const pending=events.click();context.screen='register';await pending;assert.equal(reloads,0);context.screen='list';
 offline=true;await events.click();assert.equal(reloads,0);assert.equal(banner.hidden,false);offline=false;
 release=2;await events.poll();assert.equal(banner.hidden,true);
 assert.equal(counter.textContent,'1');events['guide-read']();assert.equal(counter.hidden,true);
 context.signedAccount={id:'2'};await events.focus();assert.equal(counter.hidden,false);
 context.signedAccount={id:'1'};await events.focus();assert.equal(counter.hidden,true);
 release=3;await events.focus();assert.equal(counter.textContent,'1');
 events['guide-read']();assert.equal(counter.hidden,false);assert.equal(banner.hidden,false);
 guide.open=true;dialog=true;offline=true;await events.click();assert.equal(guide.open,false);
 assert.equal(reloads,0);assert.equal(toast.hidden,false);offline=false;
 const pull=async dy=>{
  events.touchstart({target:{closest:()=>null},touches:[{clientX:10,clientY:10}]});
  events.touchmove({touches:[{clientX:10,clientY:10+dy}]});events.touchend();await tick();
 };
 await pull(30);assert.equal(reloads,0);
 context.window.scrollY=200;await pull(90);assert.equal(reloads,0);
 context.window.scrollY=0;await pull(90);assert.equal(reloads,1);
});

test('staff page and update endpoint advertise the same build on every role page',async()=>{
 const previous=globalThis.HTMLRewriter;
 try{
  globalThis.HTMLRewriter=class{
   on(selector,handler){assert.equal(selector,'html');this.handler=handler;return this}
   transform(response){this.handler.element({setAttribute:(key,value)=>{response.headers.set('test-'+key,value)}});return response}
  };
  const host='https://pgich-aashray-staff.example.workers.dev';
  const target={AASHRAY_HOSTED_DEMO:'1',ASSETS:{fetch:async()=>new Response('<html></html>',{headers:{'Content-Type':'text/html; charset=UTF-8',ETag:'old'}})}};
  const {release}=await (await worker.fetch(new Request(host+'/aashray-release.json'),target)).json();
  for(const path of ['/','/hod','/doctor','/opd-counsellor','/ward-counsellor','/ot','/resident']){
   const page=await worker.fetch(new Request(host+path),target);
   assert.equal(page.headers.get('test-data-release'),String(release));
   assert.equal(page.headers.get('etag'),null);
  }
 }finally{if(previous===undefined)delete globalThis.HTMLRewriter;else globalThis.HTMLRewriter=previous}
});

test('OPD counsellor sees one sync panel above slots and a specific pending record',()=>{
 const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const ui=src.slice(0,src.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
 for(const selected of [null,'OPD']){
  const html=runInNewContext(ui+`;signedAccount={role:'Counsellor',counsellorScope:'OPD'};role='Counsellor';
   wards=[{name:'OPD',display_name:'OPD',bed_count:1}];bedDirectoryWard=selected;
   patients=[{id:'p',name:'SAMPLE <PATIENT>',ward:'OPD',bed:'5'}];
   opdClosure={enabled:true,total:1,ready:0,namesSynced:0,blockers:[{id:'p',reason:'Unfinished visit'}]};
   renderBedMap()`,{location:{pathname:'/'},localStorage:{getItem:()=>null},document:{querySelector:()=>null},selected});
  assert.equal((html.match(/opd-sync-actions/g)||[]).length,1);
  assert.ok(html.indexOf('opd-sync-actions')<html.indexOf('ward-picker'));
  assert.match(html,/Slot 5 · SAMPLE &lt;PATIENT&gt;/);assert.match(html,/Unfinished visit/);
  assert.match(html,/closeOpdToday\(\)" disabled/);
 }
});
test('deployment verification rejects a stale patient-search script or stylesheet',async()=>{
 const {matchingAssets}=await import('../deploy-staff.mjs');
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const get=async url=>new Response(readFileSync(new URL('../public'+new URL(url).pathname,import.meta.url),'utf8'));
 assert.equal(await matchingAssets(html,get),true);
 for(const stale of ['/app.js','/aashray.css'])assert.equal(await matchingAssets(html,url=>url.includes(stale)?new Response('previous version'):get(url)),false);
});

test('compact registration review separates OPD and bed matches and never invents hidden identities',()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const render=runInNewContext(source.slice(source.indexOf('function registrationMatchHtml'),source.indexOf('async function registerPatient'))+';registrationMatchHtml',{esc:x=>String(x).replaceAll('<','&lt;')});
 const p={name:'TEST CHILD',cr:'0034',ward:'OPD',bed:'8',months:0,sex:'F',admittedAt:'2026-12-21T12:00:00Z'};
 const view=render({matches:[p,{...p,ward:'Fourth Floor',bed:'2'}],reviewToken:'test'},false);
 assert.equal((view.match(/class="match-patient"/g)||[]).length,2);
 assert.match(view,/OPD · Slot 8/);assert.match(view,/Fourth Floor · Bed 2/);
 assert.match(view,/CR · 0034/);assert.match(view,/Female · 0 mo/);
 assert.match(view,/id="match-edit"/);assert.match(view,/id="confirm-separate"/);assert.doesNotMatch(view,/start assessment/);
 const hidden=render({matches:[],restricted:true},false);
 assert.match(hidden,/outside your assigned area/);assert.doesNotMatch(hidden,/match-patient|confirm-separate|TEST CHILD/);
});

test('Option C keeps admission boundaries, IST dates, all same-day visits and missing-score gaps',()=>{
 const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const ui=src.slice(0,src.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
 const p={id:'active',ward:'Fourth Floor',bed:'04',name:'SAMPLE',crLast4:'0004',admittedAt:'2026-12-10T19:00:00Z',months:120,sex:'F'};
 const entry=(day,score,hour='09',scale='NRS')=>({id:p.id,day:'2026-12-'+day,role:'Doctor',end:'2026-12-'+day+'T'+hour+':00:00Z',score,scale,state:'Completed',notes:'TEST '+hour,plan:'DEMO PLAN',staff:'SAMPLE'});
 const rows=[entry(11,3),entry(17,0),entry(18,3,'08','FLACC'),entry(20,7),entry(21,5),entry(21,3,'13'),{...entry(21,8,'14'),id:'old'},{...entry(21,null,'15'),state:'Declined'}];
 const ctx={location:{pathname:'/'},localStorage:{getItem:()=>null},p,rows};
 runInNewContext(ui+`;demoDay='2026-12-22';role='Doctor';patients=[p];pid=p.id;records=rows;visit={verified:false}`,ctx);
 const run=code=>runInNewContext(code,ctx);
 const t=run("admissionTrend(p,records,demoDay,'2026-12-21')");
 assert.equal(t.first,'2026-12-11');assert.equal(t.days.length,6);assert.equal(t.current.score,3);
 assert.equal(t.current.visits.length,3);assert.equal(t.days[0].score,0);assert.equal(t.days[2].pain,null);
 const chart=run("trendMarkup(p,'2026-12-21')");
 assert.equal((chart.match(/<line /g)||[]).length,1);
 assert.match(chart,/Yesterday/);assert.match(chart,/TEST 09/);assert.match(chart,/TEST 13/);assert.match(chart,/Declined/);
 assert.doesNotMatch(chart,/TEST 14/);assert.match(chart,/Earlier days/);
 assert.match(run("trendMarkup(p,null,'2026-12-16')"),/Later days/);
 assert.match(run("trendMarkup(p)"),/No visits recorded/);
 assert.match(run("let el={};renderVisit(el);el.innerHTML"),/admission-trend/);
 assert.match(run("el.innerHTML"),/verify\(\)/);
 assert.doesNotMatch(run("role='Resident';trendMarkup(p,'2026-12-21')"),/TEST 09|DEMO PLAN|SAMPLE/);
 assert.match(run("renderResidentHistory(el);el.innerHTML"),/admission-trend/);
});

test('home shows original ward cards above Patient list, with OPD actions inside OPD only',()=>{
 const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const prefix=src.slice(0,src.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(html,/<button id="guide-button"[^>]*onclick="openAppGuide\(\)"[^>]*>[^]*?id="guide-count"/);
 assert.ok(html.indexOf('id="guide-dialog"')<html.indexOf('id="app-update"'));
 for(const user of ['Doctor','HOD','Counsellor','OT','Resident']){
  const app={};
  const context={location:{pathname:'/'},localStorage:{getItem:()=>null},document:{querySelector:q=>q==='#app'?app:null},user};
  runInNewContext(prefix+`;nav=()=>{};role=user;signedAccount={role:user};demoDay='2026-12-22';
   wards=['OPD','PHO Ward','BMT Ward','Day Care Ward','Fourth Floor','Private 1','Private 2'].map(name=>({name,display_name:name,bed_count:1}));
   beds=wards.map(w=>({ward:w.name,bed:'1'}));
   opdClosure={enabled:true,total:1,ready:0,namesSynced:0};render()`,context);
  const home=app.innerHTML;
  assert.match(home,/id="bed-directory"[\s\S]*ward-picker[\s\S]*Patient list/);
  assert.equal((home.match(/class="ward-tile"/g)||[]).length,7);
  assert.doesNotMatch(home,/patient-tab-beds|opd-sync-actions/);
  assert.equal(home.includes('patient-tab-archive'),['Doctor','HOD'].includes(user));
  if(user!=='Resident')assert.match(home,/patient-search-trigger[\s\S]*id="bed-directory"/);
  runInNewContext("bedDirectoryWard='OPD';render()",context);
  assert.equal(app.innerHTML.includes('opd-sync-actions'),user!=='Resident');
  if(user==='Counsellor'){
   runInNewContext("wards.shift();beds.shift();bedDirectoryWard=null;opdClosure.summaryOnly=true;render()",context);
   assert.match(app.innerHTML,/<details class="ward-opd-summary" ontoggle="[^"]*"><summary>OPD sync &amp; closure/);
  }
 }
});

test('multi-recipient messages are private, atomic, retry-safe and compatible with one recipient',async()=>{
 const {messageRoute}=await import('../src/messages.mjs');
 const [sender,a,b,other]=db.prepare("SELECT id,status FROM staff_accounts WHERE status='approved' AND removed_at IS NULL AND resident_status IS NULL LIMIT 4").all();
 const call=(actor,path,body)=>messageRoute(env,'messages/'+path,body,actor,async()=>true);
 const group={recipientIds:[a.id,b.id,a.id],body:'Synthetic team update',requestId:crypto.randomUUID()};
 const send=payload=>call(sender,'send',payload);
 const list=async(user,box='inbox')=>(await (await call(user,'list',{box})).json()).messages;
 const first=await send(group);assert.equal(first.status,201);assert.equal((await first.json()).count,2);
 assert.equal((await send({...group,recipientIds:[b.id,a.id]})).status,200);
 assert.equal((await send({...group,recipientIds:[a.id]})).status,409);
 assert.equal((await send({...group,body:'Changed text'})).status,409);
 assert.equal((await list(sender,'sent')).length,2);
 const aa=await list(a),bb=await list(b);
 assert.equal(aa.length,1);assert.equal(bb.length,1);assert.notEqual(aa[0].id,bb[0].id);
 assert.equal(JSON.stringify(aa).includes(b.id),false);assert.deepEqual(await list(other),[]);
 assert.equal((await call(a,'read',{id:bb[0].id})).status,404);
 assert.equal((await call(a,'read',{id:aa[0].id})).status,200);
 assert.equal((await list(b))[0].readAt,null);
 for(const [ids,status] of [[[],400],[[a.id,sender.id],400],[[a.id,'unavailable'],409]]){
  assert.equal((await send({...group,recipientIds:ids,requestId:crypto.randomUUID()})).status,status);
 }
 assert.equal((await list(a)).length,1);
 const single={recipientId:a.id,body:'Single test',requestId:crypto.randomUUID()};
 assert.equal((await send(single)).status,201);assert.equal((await send(single)).status,200);
 assert.equal((await list(a)).length,2);
});

test('compose keeps multiple choices across staff refresh and removes unavailable choices',()=>{
 const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const prefix=src.slice(0,src.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
 const btn={},count={},clear={},list={scrollTop:42},error={},form={};
 const nodes={'#message-recipients':list,'#inbox-compose':form,'#inbox-compose button[type=submit]':btn,'#recipient-count':count,'#clear-recipients':clear,'#inbox-error':error};
 const ctx={location:{pathname:'/'},localStorage:{getItem:()=>null},document:{querySelector:q=>nodes[q]}};
 const run=s=>runInNewContext(s,ctx);
 run(prefix+`;mailbox='compose';mailContacts=[{id:'a',name:'DEMO A',role:'Doctor'},{id:'b',name:'DEMO B',role:'OT'}];paintMessageRecipients()`);
 assert.equal(btn.disabled,true);assert.match(list.innerHTML,/type="checkbox"/);
 run("chooseMessageRecipient('a',true);chooseMessageRecipient('b',true);mailContacts.reverse();paintMessageRecipients()");
 assert.equal(btn.textContent,'Send to 2 people');assert.equal(count.textContent,'2 selected');
 assert.equal((list.innerHTML.match(/ checked/g)||[]).length,2);assert.equal(list.scrollTop,42);
 run("chooseMessageRecipient('b',false)");assert.equal(count.textContent,'1 selected');
 run("chooseMessageRecipient('b',true);mailContacts.pop();paintMessageRecipients()");
 assert.equal(count.textContent,'1 selected');assert.match(error.textContent,/no longer available/);
 run('clearRecipients()');assert.equal(btn.disabled,true);assert.equal(count.textContent,'0 selected');
});

test('closing with pending work requires explicit confirmation and sends the reviewed revision',async()=>{
 const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const ui=src.slice(0,src.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
 const calls=[],prompts=[];
 const ctx={location:{pathname:'/'},localStorage:{getItem:()=>null},alert:()=>{},
  confirm:message=>{prompts.push(message);return false},calls};
 runInNewContext(ui+`;signedAccount={role:'OT',id:'test'};opdClosure={revision:'v1',enabled:true,total:10,earlier:3,ready:8,namesSynced:9,unfinishedCount:1,manualSync:{state:'pending'}};
  render=()=>{};load=async()=>{};api=async(path,body)=>{calls.push({path,body});return {closed:10}}`,ctx);
 await runInNewContext('closeOpdToday()',ctx);
 assert.equal(calls.length,0);assert.match(prompts[0],/3 from earlier days/);
 assert.match(prompts[0],/2 records pending/);assert.match(prompts[0],/unsaved entries cannot be recovered/);
 ctx.confirm=()=>true;
 await runInNewContext('closeOpdToday()',ctx);
 assert.equal(calls.length,1);assert.equal(calls[0].body.confirmation,'CLOSE OPD WITH PENDING WORK');
 assert.equal(calls[0].body.revision,'v1');assert.equal(calls[0].body.pending,2);
});

test('Yesterday OPD uses IST registrations, preserved slots and scoped history',async()=>{
 const base='https://pgich-aashray-demo.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'e'.repeat(64)};
 const call=(path,body,cookie='')=>worker.fetch(new Request(base+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.199'},...(body?{body:JSON.stringify(body)}:{})}),henv);
 const path='opd/yesterday',cookies={};
 assert.equal((await call(path)).status,401);
 for(const [username,role,counsellorScope] of [['ydayward','Counsellor','Ward'],['ydayopd','Counsellor','OPD'],['ydaydoc','Doctor',null]]){
  assert.equal((await call('auth/signup',{username,pin:'1234',role,counsellorScope,name:'SAMPLE '+role,designation:role})).status,201);
  db.prepare("UPDATE staff_accounts SET status='approved' WHERE username=?").run(username);
  const login=await call('auth/login',{username,pin:'1234'});
  cookies[username]=login.headers.get('Set-Cookie').split(';')[0];
 }
 assert.equal((await call(path,null,cookies.ydayward)).status,403);
 const day=istDay(Date.now()-86400000),at=n=>new Date(Date.parse(day+'T00:00:00+05:30')+n).toISOString();
 db.exec('SAVEPOINT yesterday');
 try{
  db.exec("INSERT INTO ward_beds(ward,bed,sort_index) VALUES('OPD','99991',99991)");
  for(const [id,t] of [['before',-1],['first',0],['last',86399999],['today',86400000]]){
   db.prepare("INSERT INTO patients(id,name,months,cr_last4,sex) VALUES(?,?,35,'0123','F')").run(id,'TEST <'+id+'>');
   db.prepare("INSERT INTO admissions(id,patient_id,ward,bed,admitted_at) VALUES(?,?,'OPD','99991',?)").run(id,id,at(t));
   if(id==='first')db.prepare("INSERT INTO visits(id,admission_id,role,staff_id,started_at,ended_at,day,state,scale,score,notes) VALUES('yvisit',?,'Doctor','SAMPLE',?,?,?,'Completed','FLACC',3,'private findings')").run(id,at(1),at(1000),day);
   db.prepare('UPDATE admissions SET discharged_at=? WHERE id=?').run(at(t+2000),id);
   db.exec("INSERT OR IGNORE INTO ward_beds(ward,bed,sort_index) VALUES('OPD','99991',99991)");
  }
  db.exec("DELETE FROM ward_beds WHERE ward='OPD' AND bed='99991'");
  const data=await (await call(path,null,cookies.ydaydoc)).json();
  assert.equal(data.day,day);
  assert.equal(data.yesterday,day);
  const older=istDay(Date.parse(day)-86400000);
  const earlier=await (await call(path+'?date='+older,null,cookies.ydaydoc)).json();
  assert.equal(earlier.day,older);
  assert.deepEqual(earlier.patients.filter(p=>p.bed==='99991').map(p=>p.name),['TEST <before>']);
  assert.equal((await call(path+'?date='+older,null,cookies.ydayward)).status,403);
  const sample=data.patients.filter(p=>p.bed==='99991');
  assert.deepEqual(sample.map(p=>p.name),['TEST <first>','TEST <last>']);
  assert.equal(sample[0].visits[0].notes,'private findings');
  assert.equal(sample[1].visits.length,0);
  const limited=await (await call(path,null,cookies.ydayopd)).json();
  assert.equal(limited.patients.find(p=>p.bed==='99991').visits[0].score,3);
  assert.doesNotMatch(JSON.stringify(limited),/private findings/);
  const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const ui=src.slice(0,src.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
  const html=runInNewContext(ui+';yesterdayOpdList(data)',{data,location:{pathname:'/'},localStorage:{getItem:()=>null},document:{querySelector:()=>null}});
  assert.match(html,/TEST &lt;first&gt;/);assert.match(html,/private findings/);assert.doesNotMatch(html,/onclick=/);
 }finally{db.exec('ROLLBACK TO yesterday; RELEASE yesterday')}
});

test('OPD date picker rejects invalid dates, duplicates, today and future dates',async()=>{
 const base='https://pgich-aashray-demo.example.workers.dev',henv={...env,AASHRAY_HOSTED_DEMO:'1',STAFF_AUTH_KEY:'e'.repeat(64)};
 const call=(path,body,cookie='')=>worker.fetch(new Request(base+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.201'},...(body?{body:JSON.stringify(body)}:{})}),henv);
 const username='dateopd',pin='1234';
 assert.equal((await call('auth/signup',{username,pin,role:'OT',name:'SAMPLE OT',designation:'OT'})).status,201);
 db.prepare("UPDATE staff_accounts SET status='approved' WHERE username=?").run(username);
 const cookie=(await call('auth/login',{username,pin})).headers.get('Set-Cookie').split(';')[0];
 const get=date=>call('opd/yesterday?date='+date,null,cookie);
 for(const date of ['',istDay(Date.now()),'2999-01-01','2025-02-29','2024-13-01','2024-02-29&date=2024-02-28']){
  assert.equal((await get(date)).status,400,date);
 }
 const leap=await get('2024-02-29');
 assert.equal(leap.status,200);
 assert.equal((await leap.json()).day,'2024-02-29');
});

test('OPD history ignores stale responses after changing the selected date',async()=>{
 const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const ui=src.slice(0,src.indexOf("document.querySelector('#inbox-dialog').addEventListener"));
 const listeners={},body={},title={},requests=new Map();
 const picker={validity:{valid:true},addEventListener:(event,fn)=>listeners[event]=fn};
 const dialog={setAttribute(){},addEventListener(){},showModal(){this.open=true},isConnected:true,
  querySelector:sel=>sel==='input'?picker:sel==='h2'?title:body};
 const document={querySelector:()=>null,createElement:()=>dialog,body:{append(){}}};
 const AASHRAY_PREVIEW={api:path=>new Promise(resolve=>requests.set(path,resolve))};
 const ready=runInNewContext(ui+";signedAccount={id:'test',role:'OT'};wards=[{name:'OPD'}];openYesterdayOpd()",
  {location:{pathname:'/'},localStorage:{getItem:()=>null},document,AASHRAY_PREVIEW});
 const yesterday='2026-12-22';
 requests.get('opd/yesterday')({day:yesterday,yesterday,patients:[]});
 await ready;
 assert.equal(picker.value,yesterday);assert.equal(picker.max,yesterday);
 for(const day of ['2026-12-20','2026-12-21']){picker.value=day;listeners.change()}
 for(const day of ['2026-12-21','2026-12-20']){
  requests.get('opd/yesterday?date='+day)({day,yesterday,patients:[]});
  await new Promise(resolve=>setImmediate(resolve));
 }
 assert.equal(picker.value,'2026-12-21');
 assert.match(body.innerHTML,/No OPD registrations on 21 Dec/);
 assert.equal(title.textContent,'OPD history');
});
