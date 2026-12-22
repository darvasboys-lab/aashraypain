// Run from the Aashray checkout. Serialize staff deployments so each gets its own number.
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const origin='https://pgich-aashray-staff.pho-pews-demo-2026.workers.dev';
export async function liveRelease(fetcher=fetch){
 const get=path=>fetcher(origin+path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
 const result=await get('/aashray-release.json');
 if(result.ok&&result.headers.get('content-type')?.includes('application/json')){
  const {release}=await result.json();
  if(Number.isSafeInteger(release)&&release>0&&release<Number.MAX_SAFE_INTEGER)return release;
  throw Error('Invalid release number');
 }
 // Bootstrap only from a recognizable older Aashray shell.
 if(result.status===404||(result.ok&&result.headers.get('content-type')?.includes('text/html'))){
  const page=await get('/');
  const html=await page.text();
  if(page.ok&&html.includes('<title>AASHRAY</title>')&&!html.includes('id="app-update"'))return 0;
 }
 throw Error('Cannot identify the live staff release. No deployment started.');
}
export async function matchingAssets(html,fetcher=fetch){
 const paths=[html.match(/src="(\/app\.js\?v=\d+)"/)?.[1],html.match(/href="(\/aashray\.css\?v=\d+)"/)?.[1]];
 if(paths.some(path=>!path))return false;
 const same=await Promise.all(paths.map(async path=>{
  const live=await fetcher(origin+path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  const local=readFileSync(new URL('.'+path.split('?')[0],new URL('./public/',import.meta.url)),'utf8');
  return live.ok&&(await live.text()).replaceAll('\r\n','\n')===local.replaceAll('\r\n','\n');
 }));
 return same.every(Boolean);
}
export async function deploy(){
 const config=readFileSync('wrangler.staff.toml','utf8');
 if(!/^\s*name\s*=\s*["']pgich-aashray-staff["']/m.test(config)||!/^\s*database_name\s*=\s*["']pgich-aashray-staff-db["']/m.test(config))throw Error('Wrong staff Worker or database');
 const release=(await liveRelease())+1;
 console.log('Deploying Aashray staff release',release);
 const result=spawnSync('npx',['wrangler','deploy','--config','wrangler.staff.toml','--define','AASHRAY_RELEASE:'+release],{stdio:'inherit',shell:process.platform==='win32'});
 if(result.status!==0)throw Error('Wrangler deployment did not complete');
 for(let attempt=0;attempt<8;attempt++){
  await delay(2500);
  try{
   if(await liveRelease()!==release)continue;
   const page=await fetch(origin+'/',{cache:'no-store',signal:AbortSignal.timeout(10000)});
   const html=await page.text();
   if(page.ok&&html.includes('data-release="'+release+'"')&&await matchingAssets(html)){
    console.log('Verified live Aashray staff release',release);return;
   }
  }catch{/* Retry while the deployment propagates. */}
 }
 throw Error('Wrangler finished but release verification is pending. Check the live release before retrying.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await deploy();
