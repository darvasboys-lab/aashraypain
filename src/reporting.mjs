import {HEADERS,loadReport,reportDay,rowForDay} from './daily-sheets.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export async function reportingRoute(req,env,now=Date.now(),loader=loadReport){
 const u=new URL(req.url);
 if(env.AASHRAY_HOSTED_DEMO!=='1'||u.protocol!=='https:'||!/^pgich-aashray-staff\.[a-z0-9-]+\.workers\.dev$/.test(u.hostname))return reply({error:'Not found'},404);
 if(req.method!=='GET')return reply({error:'Method not allowed'},405);
 const secret=env.AASHRAY_REPORT_TOKEN;
 if(typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret))return reply({error:'Reporting disabled'},503);
 const received=req.headers.get('Authorization')||'';
 if(!/^Bearer [a-f0-9]{64}$/.test(received))return reply({error:'Unauthorized'},401);
 // Constant-work comparison of fixed-length high-entropy tokens.
 let diff=0;for(let i=0;i<64;i++)diff|=secret.charCodeAt(i)^received.charCodeAt(i+7);
 if(diff!==0)return reply({error:'Unauthorized'},401);
 if(u.searchParams.get('check')==='1')return reply({ok:true,version:1});
 const yesterday=reportDay(now),day=u.searchParams.get('day')||yesterday;
 // Previous completed IST days only, bounded retry window. No arbitrary queries.
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>yesterday||Date.parse(day+'T00:00:00Z')<Date.parse(yesterday+'T00:00:00Z')-6*86400000)return reply({error:'Date outside reporting window'},400);
 try{if(new Date(Date.parse(day+'T00:00:00Z')).toISOString().slice(0,10)!==day)throw Error();rowForDay(day)}catch{return reply({error:'Date outside register capacity'},400)}
 try{return reply({version:1,day,headers:HEADERS,rows:await loader(env,day)})}catch{return reply({error:'Unable to generate aggregate report'},500)}
}
