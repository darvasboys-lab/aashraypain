import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {runInNewContext} from 'node:vm';import {wardAllowed,counsellorDesignation} from '../src/auth.mjs';import {shortVisitReview} from '../src/review.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),js=read('public/app.js'),worker=read('src/worker.mjs'),auth=read('src/auth.mjs');
test('server area policy preserves legacy access but separates assigned counsellors',()=>{for(const [scope,opd,ward] of [['OPD',true,false],['Ward',false,true],[null,true,true],['bad',false,false]]){const a={role:'Counsellor',counsellorScope:scope};assert.equal(wardAllowed(a,'OPD'),opd);assert.equal(wardAllowed(a,'PHO Ward'),ward);}assert.equal(wardAllowed({role:'Doctor'},'OPD'),true);assert.equal(counsellorDesignation('OPD'),'OPD Counsellor');assert.equal(counsellorDesignation('Ward'),'Ward Counsellor');});
test('read and write scope enforcement and HOD assignment are server-side',()=>{assert.match(worker,/scopedPatients=patients\.results\.filter\(p=>wardAllowed\(account,p\.ward\)\)/);assert.match(worker,/wards:wards\.results\.filter\(v=>wardAllowed\(account,v\.name\)\)/);for(const needle of ["wardAllowed(account,'OPD')","wardAllowed(account,ward)","wardAllowed(account,p.ward)","wardAllowed(account,admission.ward)"])assert.ok(worker.includes(needle),needle);assert.match(auth,/if\(path==='staff-scope'\)\{\s*if\(account\.role!=='HOD'\)/);assert.match(auth,/DELETE FROM staff_sessions WHERE account_id=\? AND changes\(\)=1/);assert.match(auth,/role==='Counsellor'&&!\['OPD','Ward'\]\.includes\(scope\)/);});
test('HOD progress assigns counselling denominator by admission area, and separates labels',()=>{const prefix=js.slice(0,js.indexOf("document.querySelector('#settings-dialog').addEventListener"));const ctx={location:{pathname:'/hod'},localStorage:{getItem:()=>null},v:[{ward:'OPD'},{ward:'PHO Ward'},{ward:'BMT Ward'}]};const out=runInNewContext(prefix+';hodProgressGroups(v).map(([label,r,p])=>[label,r,p.length])',ctx);assert.deepEqual(JSON.parse(JSON.stringify(out)),[['Doctor','Doctor',3],['OPD Counsellor','Counsellor',1],['Ward Counsellor','Counsellor',2],['Occupational Therapist','OT',3]]);assert.match(js,/All applicable disciplines/);assert.match(js,/OPDCounsellor','Outpatient psychosocial care/);assert.match(js,/WardCounsellor','Inpatient psychosocial care/);});
test('timing review separates OPD and ward counsellor patterns without rewriting original records',()=>{const make=(ward,i)=>({id:ward+i,role:'Counsellor',staff:'SAMPLE',accountId:'1',state:'Completed',start:'2026-12-17T05:00:00Z',end:'2026-12-17T05:00:10Z',ward});const rows=['OPD','PHO Ward'].flatMap(w=>[0,1,2].map(i=>make(w,i)));assert.deepEqual(shortVisitReview(rows).map(x=>x.role).sort(),['OPD Counsellor','Ward Counsellor']);assert.ok(rows.every(r=>r.role==='Counsellor'));});
test('dashboard presence separates assigned roles, excludes pending and unassigned staff, and replaces online count',()=>{
 const prefix=js.slice(0,js.indexOf("document.querySelector('#settings-dialog').addEventListener"));
 const list=[{role:'Doctor',status:'approved',online:1},{role:'Counsellor',counsellorScope:'OPD',status:'approved',online:0},{role:'Counsellor',counsellorScope:'Ward',status:'approved',online:1},{role:'Counsellor',status:'approved',online:1},{role:'OT',status:'pending',online:1}];
 const ctx={location:{pathname:'/hod'},localStorage:{getItem:()=>null},list};
 const out=runInNewContext(prefix+';["Doctor","OPD Counsellor","Ward Counsellor","Occupational Therapist"].map(r=>rolePresenceState(r,list,true,"").online)',ctx);
 assert.deepEqual(JSON.parse(JSON.stringify(out)),[true,false,true,false]);
 assert.equal(runInNewContext(prefix+';rolePresenceState("Doctor",list,true,"failed").online',ctx),false);
 assert.match(js,/presenceVerifiedAt>0&&Date\.now\(\)-presenceVerifiedAt<120000/);
 assert.match(js,/data-presence-role/);assert.doesNotMatch(js,/dashboardPresenceHtml\(\)|count\+' online'/);
});

test('offline dashboard dots render no visible marker and update hidden state',()=>{
 const prefix=js.slice(0,js.indexOf("document.querySelector('#settings-dialog').addEventListener"));
 const ctx={location:{pathname:'/hod'},localStorage:{getItem:()=>null}};
 assert.equal(runInNewContext(prefix+';presenceDotHtml({online:false,label:"Offline"})',ctx),'');
 assert.match(runInNewContext(prefix+';presenceDotHtml({online:true,label:"Online"})',ctx),/staff-presence online/);
 assert.match(js,/el\.hidden=!state\.online/);
 assert.match(read('public/aashray.css'),/\.role-presence-action\[hidden\],#personal-presence:empty\{display:none\}/);
});
