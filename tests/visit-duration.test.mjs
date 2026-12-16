import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const prefix=src.slice(0,src.indexOf("document.querySelector('#settings-dialog').addEventListener"));
const run=(expr,v)=>runInNewContext(prefix+';'+expr,{location:{pathname:'/hod'},localStorage:{getItem:()=>null},v});
test('visit duration derives from recorded times and formats minutes and seconds',()=>{
 const v={start:'2026-12-16T05:00:00Z',end:'2026-12-16T05:07:42Z'};
 assert.equal(run('visitElapsedSeconds(v)',v),462);
 assert.equal(run('durationText(visitElapsedSeconds(v))',v),'7 min 42 sec');
 assert.equal(run('durationText(3661)'), '1 hr 1 min 1 sec');
 assert.equal(run('durationText(18)'), '18 sec');
 assert.equal(run('durationText(0)'), '0 sec');
 assert.equal(run('profileVisitDuration(v)',v),'7 min 42 sec');
 assert.match(run('profileVisitTiming(v)',v),/16 Dec 26/);
 assert.match(run('profileVisitTiming(v)',v),/IST/);
});
test('missing or reversed times are not fabricated and midnight crossing shows both days',()=>{
 const start='2026-12-16T18:25:00Z',end='2026-12-16T18:40:00Z';
 assert.equal(run('visitElapsedSeconds(v)',{start}),null);
 assert.equal(run('profileVisitDuration(v)',{start}),'Not finished');
 assert.equal(run('visitElapsedSeconds(v)',{start:end,end:start}),null);
 assert.match(run('profileVisitTiming(v)',{start:'bad',end}),/Not recorded/);
 const out=run('profileVisitTiming(v)',{start,end});
 assert.equal(run('profileVisitDuration(v)',{start,end}),'15 min');assert.match(out,/16 Dec 26/);assert.match(out,/17 Dec 26/);
});
test('staff profile timeline associates duration with individual patient visits',()=>{
 const v={name:'SAMPLE CHILD',ward:'PHO Ward',bed:'A1',role:'OT',state:'Completed',day:'2026-12-16',start:'2026-12-16T05:00:00Z',end:'2026-12-16T05:00:18Z'};
 const out=run('visitThread([v],true)',v);assert.match(out,/SAMPLE CHILD/);assert.match(out,/18 sec/);assert.match(out,/class="profile-visit-meta"[^>]*>PHO Ward · Bed A1 · <span class="profile-duration-text">Duration: 18 sec<\/span><\/small>/);
 assert.doesNotMatch(run('visitThread([v],false)',v),/profile-visit-timing/);
});

test('timing stays inline without an extra box',()=>{const v={start:'2026-12-16T05:00:00Z',end:'2026-12-16T05:07:42Z'};const out=run('profileVisitTiming(v)',v);assert.match(out,/^<p class="profile-visit-timing">/);assert.doesNotMatch(out,/Duration:/);assert.doesNotMatch(out,/<div|<strong/);});
