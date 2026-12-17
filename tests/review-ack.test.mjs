import test from 'node:test';
import assert from 'node:assert/strict';
import {identifyReviewPatterns} from '../src/review.mjs';
const day='2026-12-17',start='2026-12-17T04:00:00Z';
const visit=(i,seconds=5,patch={})=>({id:'admission-'+i,visitId:'visit-'+i,role:'OT',staff:'SAMPLE',accountId:'staff-1',state:'Completed',start,end:new Date(Date.parse(start)+seconds*1000).toISOString(),...patch});
test('timing acknowledgement key changes only when the reviewed short-visit set changes',async()=>{
 const rows=[visit(1),visit(2),visit(3)];
 const key=async (r,d=day)=>(await identifyReviewPatterns(d,r))[0].patternKey;
 const original=await key(rows);
 assert.match(original,/^[a-f0-9]{64}$/);
 assert.equal(await key([...rows].reverse()),original);
 assert.equal(await key([...rows,visit(4,45)]),original);
 assert.notEqual(await key([...rows,visit(4)]),original);
 assert.notEqual(await key(rows,'2026-12-18'),original);
 assert.notEqual(await key(rows.map(r=>({...r,accountId:'staff-2'}))),original);
});
