import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const block=source.slice(source.indexOf('function selectBedWard('),source.indexOf('function render(){'));
test('all ward labels visible; only chosen ward beds shown; vacant bed identifier only',()=>{
 const ctx={ward:'All wards',wards:[{name:'PHO',display_name:'PHO Ward',bed_count:2},{name:'BMT',display_name:'BMT Ward',bed_count:1}],beds:[{ward:'PHO',bed:'A1',cubicle:'A'},{ward:'PHO',bed:'A2',cubicle:'A'},{ward:'BMT',bed:'B9'}],patients:[{ward:'PHO',bed:'A1',name:'Sample'}],bedDirectoryWard:null,esc:s=>String(s),occupiedBedTile:()=>'<button>Sample A1</button>',bedPainLegend:()=>'',document:{querySelector:()=>null}};
 runInNewContext(block,ctx);
 const render=()=>runInNewContext('renderBedMap()',ctx);
 let html=render();assert.match(html,/PHO Ward/);assert.match(html,/BMT Ward/);assert.doesNotMatch(html,/openRegistration\(/);
 runInNewContext('selectBedWard(0)',ctx);html=render();assert.match(html,/Sample A1/);assert.match(html,/<strong>A2<\/strong>/);assert.doesNotMatch(html,/<strong>B9<\/strong>|\+ Add/);
 runInNewContext('selectBedWard(1)',ctx);html=render();assert.match(html,/<strong>B9<\/strong>/);assert.doesNotMatch(html,/Sample A1|<strong>A2<\/strong>/);
 runInNewContext('selectBedWard(1)',ctx);assert.doesNotMatch(render(),/openRegistration\(/);
});
