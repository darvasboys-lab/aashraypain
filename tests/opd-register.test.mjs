import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {opdExportRoute,opdStatus,closeOpd,validateOpdRegister,requestOpdSync} from '../src/opd-register.mjs';
const token='d'.repeat(64),aggregate='a'.repeat(64);
const now=Date.parse('2026-12-18T13:30:00Z');
const root='https://pgich-aashray-staff.example.workers.dev/api/reporting/opd';
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE staff_accounts(id TEXT PRIMARY KEY);INSERT INTO staff_accounts VALUES('hod'),('doctor');CREATE TABLE admissions(id TEXT PRIMARY KEY,ward TEXT,discharged_at TEXT,discharged_by TEXT);CREATE TABLE visits(id TEXT PRIMARY KEY,admission_id TEXT REFERENCES admissions(id),role TEXT,state TEXT,day TEXT,ended_at TEXT);");
 db.exec(readFileSync(new URL('../migrations/0018_opd_register.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('../migrations/0020_opd_manual_sync.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO admissions VALUES('opd1','OPD',NULL,NULL),('opd2','OPD',NULL,NULL),('ward1','PHO Ward',NULL,NULL);INSERT INTO visits VALUES('v1','opd1','Counsellor','Completed','2026-12-18','2026-12-18T12:00:00Z'),('v2','opd2','Counsellor','Completed','2026-12-18','2026-12-18T12:01:00Z');INSERT INTO opd_register VALUES('v1','Synthetic A','Synthetic parent A','Synthetic diagnosis','Distress Thermometer',0,NULL),('v2','Synthetic B','Synthetic parent B','Synthetic diagnosis','Other instrument',4,NULL)");
 const DB={prepare(sql){const make=(args=[])=>({bind(...a){return make(a)},async all(){return {results:db.prepare(sql).all(...args)}},async first(){return db.prepare(sql).get(...args)},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}}}});return make()},async batch(stmts){db.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}};
 return {db,env:{DB,AASHRAY_HOSTED_DEMO:'1',AASHRAY_OPD_EXPORT_TOKEN:token,AASHRAY_REPORT_TOKEN:aggregate}};
}
const get=(auth=token)=>new Request(root,{headers:{Authorization:'Bearer '+auth}});
const post=receipts=>new Request(root,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({receipts})});
test('OPD score capture needs named instrument and allows zero without changing pain scoring',()=>{
 const x={parentName:'Example parent',diagnosis:'Example diagnosis',instrument:'Distress Thermometer',score:0};
 assert.equal(validateOpdRegister(x).score,0);
 for(const patch of [{score:null},{score:'0'},{score:11},{instrument:''},{parentName:''},{diagnosis:''}])assert.throws(()=>validateOpdRegister({...x,...patch}));
});
test('separate token, cutoff, exact receipts, retries, open visits and atomic OPD closure',async()=>{
 const {db,env}=fixture();
 try{
  assert.equal((await opdExportRoute(get(),{...env,AASHRAY_OPD_EXPORT_TOKEN:undefined},now)).status,503);
  assert.equal((await opdExportRoute(get(aggregate),env,now)).status,401);
  assert.equal((await opdExportRoute(get(),env,now-1)).status,409);
  const rows=(await (await opdExportRoute(get(),env,now)).json()).rows;
  assert.equal(rows.length,2);
  assert.equal(rows[0].values[5],0);
  assert.deepEqual(await opdStatus(env),{enabled:true,total:2,ready:0,manualSync:null});
  assert.equal((await closeOpd(env,'hod',2,now)).status,409);
  const receipts=rows.map(r=>({id:r.values[7],digest:r.digest}));
  assert.equal((await opdExportRoute(post([{...receipts[0],digest:'0'.repeat(64)}]),env,now)).status,409);
  assert.equal((await opdExportRoute(post([receipts[0]]),env,now)).status,200);
  assert.equal((await closeOpd(env,'hod',2,now)).status,409);
  assert.equal((await opdExportRoute(post(receipts),env,now)).status,200);
  assert.equal((await opdExportRoute(post(receipts),env,now)).status,200);
  assert.equal((await (await opdExportRoute(get(),env,now)).json()).rows.length,0);
  db.exec("INSERT INTO visits VALUES('open','opd1','Doctor',NULL,NULL,NULL)");
  assert.equal((await closeOpd(env,'hod',2,now)).status,409);
  db.exec("DELETE FROM visits WHERE id='open';INSERT INTO admissions VALUES('late','OPD',NULL,NULL)");
  assert.equal((await closeOpd(env,'hod',2,now)).status,409);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM admissions WHERE discharged_at IS NULL").get().n,4);
  db.exec("DELETE FROM admissions WHERE id='late'");
  assert.equal((await closeOpd(env,'hod',2,now)).status,200);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM admissions WHERE ward='OPD' AND discharged_at IS NOT NULL").get().n,2);
  assert.equal(db.prepare("SELECT discharged_at FROM admissions WHERE id='ward1'").get().discharged_at,null);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM visits").get().n,2);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM opd_register").get().n,2);
 }finally{db.close()}
});

test('Apps Script acknowledges only exact readback, escapes formula-like fields and retries without duplicates',async()=>{
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../integrations/pho-apps-script.gs',import.meta.url),'utf8');
 const row=['2026-12-18','=Synthetic Name','+Synthetic parent','Synthetic diagnosis','Distress Thermometer',0,'opd1','v1'],headers=['Assessment date (IST)','Patient name','Parent / caregiver name','Diagnosis','Assessment instrument','Score','Encounter ID','Assessment ID'];
 let grid=[headers.slice()],badRead=false,acks=0;
 const sheet={getLastRow:()=>grid.length,getMaxRows:()=>1000,getRange(index,col,height,width){
   return {getDisplayValues:()=>[grid[index-1]?.map((v,i)=>badRead&&index>1&&i===1?'unexpected':String(v))||Array(width).fill('')],
   getValues:()=>[grid[index-1]||Array(width).fill('')],getFormulas:()=>[Array(width).fill('')],
   setNumberFormats(){},setValues([vals]){assert.ok(vals.every((v,i)=>i===5?typeof v==='number':v.startsWith("'")));grid[index-1]=vals.map(v=>typeof v==='string'?v.slice(1):v);},
   createTextFinder(id){return {matchEntireCell(){return this},findAll(){return grid.map((v,i)=>v[7]===id?{getRow:()=>i+1}:null).filter(Boolean)}}}}
 }};
 const ctx={PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='AASHRAY_OPD_EXPORT_TOKEN'?token:aggregate})},Utilities:{formatDate:()=>'19'},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},SpreadsheetApp:{openById:()=>({getSheetByName:()=>sheet}),flush(){}},UrlFetchApp:{fetch(url,o){if(o.method==='post'){acks++;assert.equal(JSON.parse(o.payload).receipts[0].id,'v1');return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({ok:true,count:1})}}return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({version:1,headers,rows:[{values:row,digest:'a'.repeat(64)}]})}}},console:{log(){}}};
 badRead=true;assert.throws(()=>runInNewContext(source+'\nsyncOpdRegister();',ctx),/readback mismatch/);
 assert.equal(acks,0);assert.equal(grid.length,2);
 badRead=false;runInNewContext(source+'\nsyncOpdRegister();',{...ctx});assert.equal(acks,1);assert.equal(grid.length,2);
});

test('manual OPD sync honors a live staff request before 7 PM, coalesces duplicate clicks and requires exact verified receipts',async()=>{
 const {db,env}=fixture(),early=now-3*3600000,manual=root+'?manual=1';
 const poll=(auth=token)=>new Request(manual,{headers:{Authorization:'Bearer '+auth}});
 const send=(requestId,receipts)=>new Request(manual,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({requestId,receipts})});
 try{
  assert.equal((await opdExportRoute(poll(aggregate),env,early)).status,401);
  assert.equal((await opdExportRoute(get(),env,early)).status,409);
  const idle=await (await opdExportRoute(poll(),env,early)).json();
  assert.equal(idle.requestId,null);assert.equal(idle.rows.length,0);
  assert.equal((await opdExportRoute(new Request(manual+'&check=1',{headers:{Authorization:'Bearer '+token}}),env,early)).status,200);
  assert.equal((await requestOpdSync({...env,AASHRAY_OPD_EXPORT_TOKEN:undefined},'hod',early)).status,409);
  const ask=await requestOpdSync(env,'hod',early);assert.equal(ask.status,202);assert.equal((await ask.json()).manualSync.state,'pending');
  const duplicate=await requestOpdSync(env,'doctor',early+1000);assert.equal(duplicate.status,202);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM opd_manual_sync_requests').get().n,1);
  const payload=await (await opdExportRoute(poll(),env,early+2000)).json();
  assert.equal(payload.rows.length,2);assert.match(payload.requestId,/^[a-f0-9-]{36}$/);
  assert.equal((await closeOpd(env,'hod',2,early+2000)).status,409);
  const receipts=payload.rows.map(r=>({id:r.values[7],digest:r.digest}));
  assert.equal((await opdExportRoute(send('wrong-job',receipts),env,early+2000)).status,409);
  assert.equal((await opdExportRoute(send(payload.requestId,[{...receipts[0],digest:'0'.repeat(64)}]),env,early+2000)).status,409);
  assert.equal((await (await opdExportRoute(send(payload.requestId,[]),env,early+2000)).json()).complete,false);
  const partial=await (await opdExportRoute(send(payload.requestId,[receipts[0]]),env,early+3000)).json();assert.equal(partial.complete,false);assert.equal(partial.count,1);
  db.exec("INSERT INTO visits VALUES('v3','opd1','Counsellor','Completed','2026-12-18','2026-12-18T12:02:00Z');INSERT INTO opd_register VALUES('v3','Synthetic A','Synthetic parent A','Synthetic diagnosis','Other instrument',3,NULL)");
  assert.equal((await (await opdExportRoute(send(payload.requestId,[receipts[1]]),env,early+4000)).json()).complete,false);
  const remaining=await (await opdExportRoute(poll(),env,early+5000)).json();
  assert.equal(remaining.rows.length,1);
  const completed=await (await opdExportRoute(send(payload.requestId,remaining.rows.map(r=>({id:r.values[7],digest:r.digest}))),env,early+6000)).json();
  assert.equal(completed.complete,true);
  assert.equal((await opdStatus(env,early+6000)).manualSync.state,'completed');
  assert.equal((await opdStatus(env,early+6000)).ready,2);
  assert.equal((await (await opdExportRoute(poll(),env,early+7000)).json()).requestId,null);
  assert.equal((await opdExportRoute(get(),env,early+7000)).status,409); // automatic cutoff unchanged
  // No rows pending is a valid explicit manual check; it still cannot close unfinished assessments.
  assert.equal((await requestOpdSync(env,'doctor',early+7000)).status,202);
  const noRows=await (await opdExportRoute(poll(),env,early+8000)).json();
  assert.equal(noRows.rows.length,0);assert.notEqual(noRows.requestId,payload.requestId);
  assert.equal((await (await opdExportRoute(send(noRows.requestId,[]),env,early+9000)).json()).complete,true);
  assert.equal((await requestOpdSync(env,'hod',early+10000)).status,202);
  const expiredAt=early+10000+15*60000;
  assert.equal((await opdStatus(env,expiredAt)).manualSync.state,'expired');
  assert.equal((await (await opdExportRoute(poll(),env,expiredAt)).json()).requestId,null);
  assert.equal((await requestOpdSync(env,'doctor',expiredAt)).status,202);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM opd_manual_sync_requests WHERE expired_at IS NOT NULL').get().n,1);
  assert.equal((await closeOpd(env,'hod',2,expiredAt)).status,200);
 }finally{db.close()}
});

test('Apps Script manual listener installs without changing daily trigger, stays idle and acknowledges an empty pending register',async()=>{
 const {runInNewContext}=await import('node:vm'),source=readFileSync(new URL('../integrations/pho-apps-script.gs',import.meta.url),'utf8');
 const headers=['Assessment date (IST)','Patient name','Parent / caregiver name','Diagnosis','Assessment instrument','Score','Encounter ID','Assessment ID'];
 const id='01234567-1234-1234-1234-0123456789ab';let job=null,postCount=0,triggerInterval=0,deleted=[],sheetReads=0;
 const daily={getHandlerFunction:()=>'scheduledAashraySync'},existing={getHandlerFunction:()=>'pollOpdManualSync'};
 const ctx={PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='AASHRAY_OPD_EXPORT_TOKEN'?token:aggregate})},Utilities:{formatDate:()=>'10'},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},SpreadsheetApp:{openById(){sheetReads++;throw Error('No sheet access expected')}},ScriptApp:{getProjectTriggers:()=>[daily,existing],deleteTrigger:t=>deleted.push(t.getHandlerFunction()),newTrigger(name){assert.equal(name,'pollOpdManualSync');return {timeBased(){return this},everyMinutes(n){triggerInterval=n;return this},create(){}}}},UrlFetchApp:{fetch(url,o){assert.match(url,/manual=1/);assert.equal(o.headers.Authorization,'Bearer '+token);let result;if(url.includes('check=1'))result={version:1,ok:true};else if(o.method==='post'){postCount++;assert.deepEqual(JSON.parse(o.payload),{receipts:[],requestId:id});result={ok:true,count:0,complete:true};job=null}else result={version:1,requestId:job,headers,rows:[]};return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(result)}}},console:{log(){}}};
 runInNewContext(source+'\ninstallOpdManualSync();pollOpdManualSync();',{...ctx});
 assert.deepEqual(deleted,['pollOpdManualSync']);assert.equal(triggerInterval,1);assert.equal(postCount,0);assert.equal(sheetReads,0);
 job=id;runInNewContext(source+'\npollOpdManualSync();',{...ctx});
 assert.equal(postCount,1);assert.equal(sheetReads,0);
});
