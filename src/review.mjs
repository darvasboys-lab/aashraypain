export const REVIEW_SECONDS=30, REVIEW_COUNT=3;
export function shortVisitReview(rows){
 const groups=new Map();
 for(const r of rows){
  if(!['OT','Counsellor'].includes(r.role)||r.state!=='Completed'||!r.staff||!r.start||!r.end)continue;
  const seconds=(Date.parse(r.end)-Date.parse(r.start))/1000;
  if(!Number.isFinite(seconds)||seconds<0)continue;
  const area=r.role==='Counsellor'&&typeof r.ward==='string'?(r.ward==='OPD'?'OPD Counsellor':'Ward Counsellor'):r.role;
  const key=JSON.stringify([area,r.accountId?'account:'+r.accountId:'legacy:'+r.staff.trim().toUpperCase()]);
  if(!groups.has(key))groups.set(key,{role:area,staff:r.staff,total:0,short:[]});
  const g=groups.get(key);g.total++;
  if(seconds<REVIEW_SECONDS)g.short.push({bed:r.bed,ward:r.ward,name:r.name,seconds:Math.round(seconds*10)/10,end:r.end,id:r.id});
 }
 return [...groups.values()].filter(g=>g.short.length>=REVIEW_COUNT).map(g=>({...g,patients:new Set(g.short.map(x=>x.id)).size})).sort((a,b)=>b.short.length-a.short.length||a.staff.localeCompare(b.staff));
}
