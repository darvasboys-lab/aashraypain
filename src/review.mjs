export const REVIEW_SECONDS=30, REVIEW_COUNT=3;
export function shortVisitReview(rows){
 const groups=new Map();
 for(const r of rows){
  if(!['OT','Counsellor'].includes(r.role)||r.state!=='Completed'||!r.staff||!r.start||!r.end)continue;
  const seconds=(Date.parse(r.end)-Date.parse(r.start))/1000;
  if(!Number.isFinite(seconds)||seconds<0)continue;
  const area=r.role==='Counsellor'&&typeof r.ward==='string'?(r.ward==='OPD'?'OPD Counsellor':'Ward Counsellor'):r.role;
  const key=JSON.stringify([area,r.accountId?'account:'+r.accountId:'legacy:'+r.staff.trim().toUpperCase()]);
  if(!groups.has(key))groups.set(key,{role:area,staff:r.staff,total:0,short:[],identity:key});
  const g=groups.get(key);g.total++;
  if(seconds<REVIEW_SECONDS)g.short.push({bed:r.bed,ward:r.ward,name:r.name,seconds:Math.round(seconds*10)/10,end:r.end,id:r.id,visitId:r.visitId||null});
 }
 return [...groups.values()].filter(g=>g.short.length>=REVIEW_COUNT).map(g=>({...g,patients:new Set(g.short.map(x=>x.id)).size})).sort((a,b)=>b.short.length-a.short.length||a.staff.localeCompare(b.staff));
}

/** A new short visit creates a new key; ordinary completed visits do not. */
export async function reviewPatternKey(day,g){
 const visits=g.short.map(v=>JSON.stringify([v.visitId||null,v.id,v.end,v.seconds])).sort();
 const bytes=new TextEncoder().encode(JSON.stringify([day,g.identity,visits]));
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function identifyReviewPatterns(day,rows){
 return Promise.all(shortVisitReview(rows).map(async g=>{
  const patternKey=await reviewPatternKey(day,g);
  const {identity,...visible}=g;
  return {...visible,patternKey};
 }));
}
