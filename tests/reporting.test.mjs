import test from 'node:test';
import assert from 'node:assert/strict';
import {reportingRoute} from '../src/reporting.mjs';
const token='a'.repeat(64),env={AASHRAY_HOSTED_DEMO:'1',AASHRAY_REPORT_TOKEN:token};
const now=Date.parse('2026-12-17T19:00:00Z');
const root='https://pgich-aashray-staff.pho-pews-demo-2026.workers.dev/api/reporting/daily';
const request=(query='',auth=token,method='GET',url=root)=>new Request(url+query,{method,headers:auth?{Authorization:'Bearer '+auth}:{}});
test('report API fails closed and only loads after authentication',async()=>{
 let reads=0;const load=async()=>{reads++;return {}};
 assert.equal((await reportingRoute(request('',null),env,now,load)).status,401);
 assert.equal((await reportingRoute(request('','b'.repeat(64)),env,now,load)).status,401);
 assert.equal((await reportingRoute(request(),{},now,load)).status,404);
 assert.equal((await reportingRoute(request(),{AASHRAY_HOSTED_DEMO:'1'},now,load)).status,503);
 assert.equal((await reportingRoute(request('',token,'POST'),env,now,load)).status,405);
 assert.equal((await reportingRoute(request('',token,'GET',root.replace('-staff.','-demo.')),env,now,load)).status,404);
 assert.equal((await reportingRoute(request('?day=2026-12-18'),env,now,load)).status,400);
 assert.equal((await reportingRoute(request('?day=2026-12-16'),env,now,load)).status,400);
 assert.equal((await reportingRoute(request('?check=1'),env,now,load)).status,200);
 assert.equal(reads,0);
 const response=await reportingRoute(request(),env,now,load);
 assert.equal(response.status,200);
 assert.equal((await response.json()).day,'2026-12-17');
 assert.equal(response.headers.get('Cache-Control'),'no-store');
 assert.equal(reads,1);
});

test('same-day report unlocks at exactly 19:00 IST with fixed cutoff for retries',async()=>{
 let args=[];const load=async(...a)=>{args.push(a);return {}};
 const before=Date.parse('2026-12-17T13:29:59Z'),at=Date.parse('2026-12-17T13:30:00Z'),later=Date.parse('2026-12-17T17:00:00Z');
 assert.equal((await reportingRoute(request('?day=2026-12-17'),env,before,load)).status,400);
 assert.equal(args.length,0);
 for(const time of [at,later]){
  const response=await reportingRoute(request('?day=2026-12-17'),env,time,load);
  assert.equal(response.status,200);
  assert.equal((await response.json()).day,'2026-12-17');
 }
 assert.equal(args.length,2);
 assert.equal(args[0][2],'2026-12-17T13:30:00.000Z');
 assert.equal(args[1][2],args[0][2]);
});
