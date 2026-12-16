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

test('ward bottom bar represents distinct occupied beds, and animates from the previous occupancy',()=>{
 const ctx={wards:[{name:'PHO',display_name:'PHO Ward',bed_count:4},{name:'BMT',display_name:'BMT Ward',bed_count:1}],beds:[{ward:'PHO',bed:'A1'},{ward:'PHO',bed:'A2'},{ward:'PHO',bed:'A3'},{ward:'PHO',bed:'A4'},{ward:'BMT',bed:'B1'}],patients:[{ward:'PHO',bed:'A1'},{ward:'PHO',bed:'A1'},{ward:'PHO',bed:'A2'}],bedDirectoryWard:null,esc:s=>String(s),document:{querySelector:id=>id==='#bed-ward-button-0'?{dataset:{ward:'PHO',occupancy:'25'}}:null}};
 runInNewContext(block,ctx);const render=()=>runInNewContext('renderBedMap()',ctx);let html=render();assert.match(html,/data-occupancy="50" style="--occupancy:50%;--occupancy-from:25%"/);assert.match(html,/data-occupancy="0" style="--occupancy:0%;--occupancy-from:0%"/);assert.match(html,/aria-label="PHO Ward · 2 of 4 beds occupied"/);assert.match(html,/class="ward-occupancy-track"/);assert.doesNotMatch(html,/class="ward-tile-count"|class="ward-tile-liquid"|2\/4 occupied/);ctx.patients=ctx.beds.slice();html=render();assert.match(html,/data-occupancy="100"/);ctx.patients=[];html=render();assert.match(html,/data-occupancy="0" style="--occupancy:0%;--occupancy-from:25%"/);assert.equal(runInNewContext('wardOccupancyPercent(5,0)',ctx),0);assert.equal(runInNewContext('wardOccupancyPercent(5,4)',ctx),100);
});

test('ward indicator is a thin horizontal bar with reduced-motion support',()=>{const css=readFileSync(new URL('../public/aashray.css',import.meta.url),'utf8');assert.match(css,/\.ward-occupancy-track\{[^}]*height:4px/);assert.match(css,/@keyframes ward-occupancy-width\{from\{width:var\(--occupancy-from,0%\)\}to\{width:var\(--occupancy,0%\)\}\}/);assert.doesNotMatch(css,/\.ward-tile-liquid/);assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.ward-occupancy-fill\{animation:none\}\}/);});

test('OPD starts with five slots and only OPD has add more',()=>{const ctx={wards:[{name:'OPD',display_name:'OPD',bed_count:5},{name:'PHO',display_name:'PHO Ward',bed_count:1}],beds:[...Array.from({length:5},(_,i)=>({ward:'OPD',bed:String(i+1)})),{ward:'PHO',bed:'A1'}],patients:[],bedDirectoryWard:'OPD',esc:String,bedPainLegend:()=>'',document:{querySelector:()=>null}};runInNewContext(block,ctx);let html=runInNewContext('renderBedMap()',ctx);assert.match(html,/id="opd-add-slot"/);assert.match(html,/<strong>5<\/strong>/);assert.match(html,/0\/1 inpatient occupied/);ctx.bedDirectoryWard='PHO';assert.doesNotMatch(runInNewContext('renderBedMap()',ctx),/id="opd-add-slot"/);});

test('ward grid keeps two normal widths and splits private rooms into equal half-width tiles',()=>{
 const css=readFileSync(new URL('../public/aashray.css',import.meta.url),'utf8');
 assert.match(css,/\.ward-picker\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)\}/);
 assert.match(css,/\.ward-picker>\.ward-tile\{grid-column:span 2;min-width:0\}/);
 assert.match(css,/\.ward-picker>\.ward-tile\[data-ward="Private 1"\],\.ward-picker>\.ward-tile\[data-ward="Private 2"\]\{grid-column:span 1;/);
});
