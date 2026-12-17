import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const logic=source.slice(source.indexOf('function bedPain(id)'),source.indexOf('function selectBedWard(index)'));
const fixture=`
let demoDay='2026-12-17';
const beds=['A1','A2','A3','B1','B2','B3','B4'].map(bed=>({ward:'PHO',bed,cubicle:bed[0]}));
const patients=beds.filter(b=>b.bed!=='B4').map(b=>({...b,id:b.bed,name:'Sample '+b.bed}));
const doctor=(id,score,day=demoDay,state='Completed',scale='NRS')=>({id,role:'Doctor',score,scale,day,state});
const records=[doctor('A1',0),doctor('A2',8),doctor('A3',3),doctor('B1',6,'2026-12-16'),doctor('B3',null,demoDay,'Not completed'),{id:'B2',role:'Counsellor',day:demoDay,state:'Completed'}];
const daily=(id,r)=>records.filter(x=>x.id===id&&x.day===demoDay&&x.role===r).at(-1);
const complete=(id,r)=>daily(id,r)?.state==='Completed';
const esc=x=>String(x), summaryDay=x=>x, status=x=>'score';
let role='Doctor';
const selected={display_name:'PHO Ward'};
`;
const evaluate=expr=>JSON.parse(runInNewContext(fixture+logic+';JSON.stringify('+expr+')',{}));
const order=mode=>evaluate('selectSortedBeds(beds,'+JSON.stringify(mode)+').map(r=>r.b.bed)');
test('all five states cycle and return to All',()=>assert.deepEqual(evaluate("(()=>{let m='all';return Array.from({length:6},()=>{const old=m;m=nextBedSortMode(m);return old})})()"),['all','high','low','unassessed','doctorPending','all']));
test('pain ranking is current, stable, and places missing scores then empty beds last',()=>{
 assert.deepEqual(order('all'),['A1','A2','A3','B1','B2','B3','B4']);
 assert.deepEqual(order('high'),['A2','A3','A1','B1','B2','B3','B4']);
 assert.deepEqual(order('low'),['A1','A3','A2','B1','B2','B3','B4']);
});
test('unassessed and Doctor pending are distinct filters and exclude vacant beds',()=>{
 assert.deepEqual(order('unassessed'),['B2','B3']);
 assert.deepEqual(order('doctorPending'),['B1','B2','B3']);
 assert.deepEqual(evaluate("selectSortedBeds(beds.filter(b=>b.bed==='A1'),'doctorPending')"),[]);
});
test('All preserves cubicles and vacant registration; filtered modes flatten only displayed beds',()=>{
 const all=evaluate("bedGroupsFor(beds,selected)");
 assert.match(all,/Cubicle A/);assert.match(all,/Cubicle B/);assert.match(all,/openRegistration\(6\)/);
 const pending=evaluate("(bedSortMode='doctorPending',bedGroupsFor(beds,selected))");
 assert.doesNotMatch(pending,/Cubicle A|openRegistration|Sample A1/);
 assert.match(pending,/Sample B1/i);
 assert.match(evaluate("(bedSortMode='doctorPending',bedGroupsFor(beds.slice(0,3),selected))"),/No matching patients/);
});
