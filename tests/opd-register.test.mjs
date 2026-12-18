import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {opdExportRoute,opdStatus,closeOpd,validateOpdRegister,requestOpdSync,OPD_LIST_HEADERS} from '../src/opd-register.mjs';
const token='d'.repeat(64),aggregate='a'.repeat(64);
const now=Date.parse('2026-12-18T13:30:00Z');
const root='https://pgich-aashray-staff.example.workers.dev/api/reporting/opd';
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE staff_accounts(id TEXT PRIMARY KEY);INSERT INTO staff_accounts VALUES('hod'),('doctor');CREATE TABLE patients(id TEXT PRIMARY KEY,name TEXT);CREATE TABLE admissions(id TEXT PRIMARY KEY,ward TEXT,discharged_at TEXT,discharged_by TEXT,patient_id TEXT REFERENCES patients(id),admitted_at TEXT);CREATE TABLE visits(id TEXT PRIMARY KEY,admission_id TEXT REFERENCES admissions(id),role TEXT,state TEXT,day TEXT,ended_at TEXT);");
 db.exec(readFileSync(new URL('../migrations/0018_opd_register.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('../migrations/0020_opd_manual_sync.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('../migrations/0021_opd_patient_list.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO patients VALUES('p1','Synthetic A'),('p2','Synthetic B'),('p3','Synthetic ward'),('p4','Synthetic late');INSERT INTO admissions VALUES('opd1','OPD',NULL,NULL,'p1','2026-12-18T03:00:00Z'),('opd2','OPD',NULL,NULL,'p2','2026-12-18T03:01:00Z'),('ward1','PHO Ward',NULL,NULL,'p3','2026-12-18T03:02:00Z');INSERT INTO visits VALUES('v1','opd1','Counsellor','Completed','2026-12-18','2026-12-18T12:00:00Z'),('v2','opd2','Counsellor','Completed','2026-12-18','2026-12-18T12:01:00Z');INSERT INTO opd_register VALUES('v1','Synthetic A','Synthetic parent A','Synthetic diagnosis','Distress Thermometer',0,NULL),('v2','Synthetic B','Synthetic parent B','Synthetic diagnosis','Other instrument',4,NULL)");
 const DB={prepare(sql){const make=(args=[])=>({bind(...a){return make(a)},async all(){return {results:db.prepare(sql).all(...args)}},async first(){return db.prepare(sql).get(...args)},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}}}});return make()},async batch(stmts){db.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}};
 return {db,env:{DB,AASHRAY_HOSTED_DEMO:'1',AASHRAY_OPD_EXPORT_TOKEN:token,AASHRAY_REPORT_TOKEN:aggregate}};
}
const get=(auth=token)=>new Request(root,{headers:{Authorization:'Bearer '+auth}});
const post=(receipts,rosterReceipts=[])=>new Request(root,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({receipts,rosterReceipts})});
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
  const {rows,rosterRows}=await (await opdExportRoute(get(),env,now)).json();
  assert.equal(rosterRows.length,2);
  const rosterReceipts=rosterRows.map(r=>({id:r.values[9],digest:r.digest}));
  assert.equal(rows.length,2);
  assert.equal(rows[0].values[5],0);
  assert.deepEqual(await opdStatus(env),{enabled:true,total:2,ready:0,namesSynced:0,registerAvailable:2,manualSync:null});
  assert.equal((await closeOpd(env,'hod',2,now)).status,409);
  const receipts=rows.map(r=>({id:r.values[7],digest:r.digest}));
  assert.equal((await opdExportRoute(post([{...receipts[0],digest:'0'.repeat(64)}]),env,now)).status,409);
  assert.equal((await opdExportRoute(post([receipts[0]]),env,now)).status,200);
  assert.equal((await closeOpd(env,'hod',2,now)).status,409);
  assert.equal((await opdExportRoute(post(receipts),env,now)).status,200);
  assert.equal((await closeOpd(env,'hod',2,now)).status,409);
  assert.equal((await opdExportRoute(post(receipts,rosterReceipts),env,now)).status,200);
  assert.equal((await opdExportRoute(post(receipts,rosterReceipts),env,now)).status,200);
  assert.equal((await (await opdExportRoute(get(),env,now)).json()).rows.length,0);
  db.exec("INSERT INTO visits VALUES('open','opd1','Doctor',NULL,NULL,NULL)");
  assert.equal((await closeOpd(env,'hod',2,now)).status,409);
  db.exec("DELETE FROM visits WHERE id='open';INSERT INTO admissions VALUES('late','OPD',NULL,NULL,'p4','2026-12-18T03:03:00Z')");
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
 const ctx={PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='AASHRAY_OPD_EXPORT_TOKEN'?token:aggregate})},Utilities:{formatDate:()=>'19'},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},SpreadsheetApp:{openById:()=>({getSheetByName:()=>sheet}),flush(){}},UrlFetchApp:{fetch(url,o){if(o.method==='post'){acks++;assert.equal(JSON.parse(o.payload).receipts[0].id,'v1');return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({ok:true,count:1,rosterCount:0})}}return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({version:1,headers,rows:[{values:row,digest:'a'.repeat(64)}],rosterHeaders:OPD_LIST_HEADERS,rosterRows:[]})}}},console:{log(){}}};
 badRead=true;assert.throws(()=>runInNewContext(source+'\nsyncOpdRegister();',ctx),/readback mismatch/);
 assert.equal(acks,0);assert.equal(grid.length,2);
 badRead=false;runInNewContext(source+'\nsyncOpdRegister();',{...ctx});assert.equal(acks,1);assert.equal(grid.length,2);
});

test('manual OPD sync honors a live staff request before 7 PM, coalesces duplicate clicks and requires exact verified receipts',async()=>{
 const {db,env}=fixture(),early=now-3*3600000,manual=root+'?manual=1';
 const poll=(auth=token)=>new Request(manual,{headers:{Authorization:'Bearer '+auth}});
 const send=(requestId,receipts,rosterReceipts=[])=>new Request(manual,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({requestId,receipts,rosterReceipts})});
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
  const completed=await (await opdExportRoute(send(payload.requestId,remaining.rows.map(r=>({id:r.values[7],digest:r.digest})),remaining.rosterRows.map(r=>({id:r.values[9],digest:r.digest}))),env,early+6000)).json();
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
 const ctx={PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='AASHRAY_OPD_EXPORT_TOKEN'?token:aggregate})},Utilities:{formatDate:()=>'10'},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},SpreadsheetApp:{openById(){sheetReads++;throw Error('No sheet access expected')}},ScriptApp:{getProjectTriggers:()=>[daily,existing],deleteTrigger:t=>deleted.push(t.getHandlerFunction()),newTrigger(name){assert.equal(name,'pollOpdManualSync');return {timeBased(){return this},everyMinutes(n){triggerInterval=n;return this},create(){}}}},UrlFetchApp:{fetch(url,o){assert.match(url,/manual=1/);assert.equal(o.headers.Authorization,'Bearer '+token);let result;if(url.includes('check=1'))result={version:1,ok:true};else if(o.method==='post'){postCount++;assert.deepEqual(JSON.parse(o.payload),{receipts:[],rosterReceipts:[],requestId:id});result={ok:true,count:0,rosterCount:0,complete:true};job=null}else result={version:1,requestId:job,headers,rows:[],rosterHeaders:OPD_LIST_HEADERS,rosterRows:[]};return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(result)}}},console:{log(){}}};
 runInNewContext(source+'\ninstallOpdManualSync();pollOpdManualSync();',{...ctx});
 assert.deepEqual(deleted,['pollOpdManualSync']);assert.equal(triggerInterval,1);assert.equal(postCount,0);assert.equal(sheetReads,0);
 job=id;runInNewContext(source+'\npollOpdManualSync();',{...ctx});
 assert.equal(postCount,1);assert.equal(sheetReads,0);
});

test('all registered OPD names export even when the structured register is empty; later assessments refresh the same roster identity',async()=>{
 const {db,env}=fixture();
 try{
  db.exec("DELETE FROM opd_register;INSERT INTO admissions VALUES('late','OPD',NULL,NULL,'p4','2026-12-18T03:03:00Z')");
  const payload=await (await opdExportRoute(get(),env,now)).json();
  assert.equal(payload.rows.length,0);assert.equal(payload.rosterRows.length,3);
  const row=payload.rosterRows[0].values;
  assert.deepEqual(row,['2026-12-18','Synthetic A','','','','','Completed – details not recorded','Active','','opd1','']);
  assert.equal(payload.rosterRows[2].values[6],'Pending counselling');
  const receipts=payload.rosterRows.map(r=>({id:r.values[9],digest:r.digest}));
  assert.equal((await opdExportRoute(post([],[{...receipts[0],digest:'0'.repeat(64)}]),env,now)).status,409);
  assert.equal((await opdExportRoute(post([],receipts),env,now)).status,200);
  assert.equal((await opdStatus(env)).namesSynced,3);
  assert.equal((await opdStatus(env)).ready,0);
  assert.equal((await closeOpd(env,'hod',3,now)).status,409);
  assert.equal((await (await opdExportRoute(get(),env,now)).json()).rosterRows.length,0);
  db.exec("INSERT INTO visits VALUES('v3','opd1','Counsellor','Completed','2026-12-18','2026-12-18T12:02:00Z');INSERT INTO opd_register VALUES('v3','Synthetic A','Synthetic parent','Synthetic diagnosis','Distress Thermometer',0,NULL)");
  const changed=await (await opdExportRoute(get(),env,now)).json();
  assert.equal(changed.rosterRows.length,1);assert.equal(changed.rosterRows[0].values[9],'opd1');assert.equal(changed.rosterRows[0].values[5],0);
  assert.equal((await opdStatus(env)).namesSynced,2);
  assert.equal((await opdExportRoute(post([],receipts.slice(0,1)),env,now)).status,409);
  assert.equal((await opdExportRoute(post(changed.rows.map(r=>({id:r.values[7],digest:r.digest})),changed.rosterRows.map(r=>({id:r.values[9],digest:r.digest}))),env,now)).status,200);
  assert.equal((await opdStatus(env)).namesSynced,3);
  assert.equal((await opdStatus(env)).ready,1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM opd_patient_list_receipts').get().n,3);
 }finally{db.close()}
});

test('Apps Script creates patient list with blank fields, then updates the same ID with the recorded score without duplicates',async()=>{
 const {runInNewContext}=await import('node:vm'),source=readFileSync(new URL('../integrations/pho-apps-script.gs',import.meta.url),'utf8');
 const headers=['Assessment date (IST)','Patient name','Parent / caregiver name','Diagnosis','Assessment instrument','Score','Encounter ID','Assessment ID'];
 let row=['2026-12-18','=Synthetic Name','','','','','Pending counselling','Active','','opd1',''],ackCount=0,grid=[],inserted=[];
 const sheet={getLastRow:()=>grid.length,getMaxRows:()=>1000,setFrozenRows(n){assert.equal(n,1)},getRange(index,col,height,width){
  return {getDisplayValues:()=>[grid[index-1]?.map(String)||Array(width).fill('')],getValues:()=>[grid[index-1]||Array(width).fill('')],getFormulas:()=>[Array(width).fill('')],
   setNumberFormats(){},setValues([vals]){if(index===1){grid[0]=vals;return;}assert.ok(vals.every((v,i)=>i===5?(v===''||typeof v==='number'):(v===''||v.startsWith("'"))));grid[index-1]=vals.map(v=>typeof v==='string'&&v.startsWith("'")?v.slice(1):v)},
   createTextFinder(id){return {matchEntireCell(){return this},findAll(){return grid.map((v,i)=>v[col-1]===id?{getRow:()=>i+1}:null).filter(Boolean)}}}}
 }};
 const ss={getSheetByName:n=>inserted.includes(n)?sheet:null,insertSheet:n=>{inserted.push(n);return sheet}};
 const ctx={PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='AASHRAY_OPD_EXPORT_TOKEN'?token:aggregate})},Utilities:{formatDate:()=>'19'},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},SpreadsheetApp:{openById:()=>ss,flush(){}},UrlFetchApp:{fetch(url,o){let payload;if(o.method==='post'){ackCount++;assert.deepEqual(JSON.parse(o.payload),{receipts:[],rosterReceipts:[{id:'opd1',digest:'a'.repeat(64)}]});payload={ok:true,count:0,rosterCount:1}}else payload={version:1,headers,rows:[],rosterHeaders:OPD_LIST_HEADERS,rosterRows:[{values:row,digest:'a'.repeat(64)}]};return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(payload)}}},console:{log(){}}};
 runInNewContext(source+'\nsyncOpdRegister();',{...ctx});
 assert.deepEqual(inserted,['OPD Patient List']);assert.equal(grid.length,2);assert.deepEqual(Array.from(grid[1]),row);
 row=['2026-12-18','=Synthetic Name','Synthetic parent','Synthetic diagnosis','Distress Thermometer',0,'Completed','Active','2026-12-18','opd1','v1'];
 runInNewContext(source+'\nsyncOpdRegister();',{...ctx});runInNewContext(source+'\nsyncOpdRegister();',{...ctx});
 assert.equal(ackCount,3);assert.equal(grid.length,2);assert.deepEqual(Array.from(grid[1]),row);
});
