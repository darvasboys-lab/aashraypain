import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const pain=source.slice(source.indexOf('function bedPain(id)'),source.indexOf('function occupiedBedTile'));
const logic=source.slice(source.indexOf('const patientSortModes='),source.indexOf('function render(){'));
const fixture=`
let demoDay='2026-12-17';
const patients=['A1','A2','A3','B1','B2','B3'].map(id=>({id}));
const doctor=(id,score,day=demoDay,state='Completed',scale='NRS')=>({id,role:'Doctor',score,scale,day,state});
const records=[doctor('A1',0),doctor('A2',8),doctor('A3',3),doctor('B1',6,'2026-12-16'),doctor('B3',null,demoDay,'Not completed'),{id:'B2',role:'Counsellor',day:demoDay,state:'Completed'}];
const daily=(id,r)=>records.filter(x=>x.id===id&&x.day===demoDay&&x.role===r).at(-1);
const complete=(id,r)=>daily(id,r)?.state==='Completed';
const esc=x=>String(x), summaryDay=x=>x, status=x=>'score';
const signedAccount={role:'Doctor'}, archivedPatients=[{id:'old'}];
const renderDischargeArchive=()=>'<p>Archived</p>';
`;
const evaluate=expr=>JSON.parse(runInNewContext(fixture+pain+logic+';JSON.stringify('+expr+')',{}));
const order=mode=>evaluate('selectSortedPatients(patients,'+JSON.stringify(mode)+').map(p=>p.id)');
test('all five states cycle and return to All',()=>assert.deepEqual(evaluate("(()=>{let m='all';return Array.from({length:6},()=>{const old=m;m=nextPatientSortMode(m);return old})})()"),['all','high','low','unassessed','doctorPending','all']));
test('pain ranking is current and stable, with missing scores last',()=>{
 assert.deepEqual(order('all'),['A1','A2','A3','B1','B2','B3']);
 assert.deepEqual(order('high'),['A2','A3','A1','B1','B2','B3']);
 assert.deepEqual(order('low'),['A1','A3','A2','B1','B2','B3']);
});
test('unassessed and Doctor pending are distinct filters',()=>{
 assert.deepEqual(order('unassessed'),['B2','B3']);
 assert.deepEqual(order('doctorPending'),['B1','B2','B3']);
});
test('sort belongs to active Patient list only; full count and archive preserved',()=>{
 const active=evaluate("(patientSortMode='doctorPending',renderPatientDirectory(patients,'<p>Sample</p>',3))");
 assert.match(active,/patient-sort-button/);assert.match(active,/Patient list <span>6/);assert.match(active,/3 of 6/);
 const archive=evaluate("(patientDirectoryTab='archive',renderPatientDirectory(patients,'',0))");
 assert.doesNotMatch(archive,/patient-sort-button/);assert.match(archive,/Archived/);
 assert.match(evaluate("(patientSortMode='doctorPending',renderPatientDirectory(patients,'',0))"),/No matching patients/);
 const map=source.slice(source.indexOf('function renderBedMap(){'),source.indexOf('const patientSortModes='));
 assert.doesNotMatch(map,/patientSort|bedSort/);assert.match(map,/Cubicle/);
});
