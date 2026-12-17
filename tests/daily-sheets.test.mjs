import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {HEADERS,reportRows,rowForDay,reportDay,writeReport,dailySheets} from '../src/daily-sheets.mjs';
const day='2026-12-17',stamp='2026-12-17T18:45:00.000Z';
const p=[{id:'opd-private',ward:'OPD'},{id:'ward-private',ward:'PHO'}];
const visits=[
 {id:p[0].id,day,role:'Counsellor',state:'Completed',staff:'Private Name',notes:'Child: psychological distress: Some distress'},
 {id:p[1].id,day,role:'Doctor',state:'Completed',score:0,scale:'NRS',staff:'Private Name'},
 {id:p[1].id,day:'2026-12-16',role:'Doctor',state:'Completed',score:4,scale:'NRS',staff:'Private Name'}
];
const rows=reportRows(p,visits,day,stamp),names=Object.keys(HEADERS);
test('UI calculation parity',()=>{
 const ui=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const server=readFileSync(new URL('../src/daily-analytics.mjs',import.meta.url),'utf8');
 const section=ui.slice(ui.indexOf('/* HOD Smart Analysis'),ui.indexOf('let analysisTab='));
 assert.ok(server.includes(section));
});
test('IST date, fixed row and bounds',()=>{
 assert.equal(reportDay(Date.parse(stamp)),day);
 assert.equal(reportDay(Date.parse('2026-12-17T20:15:00Z')),day);
 assert.equal(rowForDay(day),2);
 assert.equal(rowForDay('2026-12-18'),3);
 assert.throws(()=>rowForDay('2026-12-16'));
});
test('aggregate fields, scope and no private content',()=>{
 assert.equal(rows.Doctor[15],1);
 assert.equal(rows['OPD Counsellor'][2],1);
 assert.equal(rows['Ward Counsellor'][2],0);
 assert.equal(rows['Daily Summary'][1],2);
 assert.ok(!JSON.stringify(rows).includes('Private Name'));
 assert.ok(!JSON.stringify(rows).includes('ward-private'));
 assert.ok(!JSON.stringify(rows).includes('Some distress'));
});
const mock=(mode,seen)=>async(url,options)=>{
 if(url.includes(':batchGet')){
  const valueRanges=names.flatMap(n=>[{values:[HEADERS[n]]},mode==='moved'&&n==='Doctor'?{values:[[],[day]]}:{},mode==='synced'&&n==='Sync Log'?{values:[[day,stamp,'Success','1']]}:{}]);
  return {ok:true,json:async()=>({valueRanges})};
 }
 seen.push(JSON.parse(options.body));
 return {ok:true,json:async()=>({totalUpdatedSheets:7})};
};
test('fixed rows raw batch write; subsequent retries skip; moved dates fail closed',async()=>{
 const seen=[];
 await writeReport('fake-id','fake-token',day,rows,mock('empty',seen));
 assert.equal(seen.length,1);
 assert.equal(seen[0].valueInputOption,'RAW');
 assert.equal(seen[0].data.length,7);
 assert.ok(seen[0].data.every(d=>d.range.includes('!A2:')));
 assert.equal((await writeReport('fake-id','fake-token',day,rows,mock('synced',seen))).alreadySynced,true);
 assert.equal(seen.length,1);
 await assert.rejects(()=>writeReport('fake-id','fake-token',day,rows,mock('moved',seen)));
 assert.equal(seen.length,1);
});
test('disabled export cannot query or send data',async()=>{
 assert.deepEqual(await dailySheets({},{}),{disabled:true});
});
