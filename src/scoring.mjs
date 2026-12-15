// Uploaded Pediatric Pain Scores protocol: draft, local clinical approval pending.
export const limits={NIPS:[1,2,1,1,1,1],FLACC:[2,2,2,2,2]};
export function painScore(scale,items,direct){
 if(Object.hasOwn(limits,scale)){
  const max=limits[scale]; if(!items||typeof items!=='object'||Object.keys(items).length!==max.length) throw Error('Complete all required items');
  const values=max.map((m,i)=>{const n=items[i];if(!Number.isInteger(n)||n<0||n>m) throw Error('Invalid item');return n});return values.reduce((a,b)=>a+b,0);
 }
 if(!['NRS','FPS-R'].includes(scale)||!Number.isInteger(direct)||direct<0||direct>10||(scale==='FPS-R'&&direct%2))throw Error('Invalid pain score');return direct;
}
export const roles=['Doctor','Counsellor','OT'];
export const states=['Completed','Unable to assess','Patient unavailable','Declined'];
export function istDay(t){return new Date(new Date(t).getTime()+19800000).toISOString().slice(0,10)}

// Age is stored in completed months. Primary scale is first, followed by protocol fallbacks.
export function allowedScales(months){if(!Number.isInteger(months)||months<0)return [];return months<1?['NIPS','FLACC']:months<48?['FLACC']:months<96?['FPS-R','FLACC']:['NRS','FPS-R','FLACC'];}
