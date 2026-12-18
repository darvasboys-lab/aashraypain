// Ward counselling details are optional; missing scores remain null, never zero.
const optionalText=(v,max)=>{
 if(v==null)return '';
 if(typeof v!=='string'||v.length>max||/[\x00-\x1f\x7f]/.test(v))throw Error('Invalid counselling details');
 return v.trim();
};
export function validateWardCounsellorDetails(raw){
 if(raw==null)return null;
 if(typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid counselling details');
 const parentName=optionalText(raw.parentName,150),diagnosis=optionalText(raw.diagnosis,250),instrument=optionalText(raw.instrument,100);
 const score=raw.score??null;
 if(score!==null){
  if(typeof score!=='number'||!Number.isFinite(score)||Math.abs(score)>100000||!instrument)throw Error('Enter the actual numerical score and assessment instrument');
  if(/^(distress thermometer|dt)$/i.test(instrument)&&(score<0||score>10||!Number.isInteger(score)))throw Error('Distress Thermometer score must be an integer from 0 to 10');
 }
 return parentName||diagnosis||instrument||score!==null?{parentName,diagnosis,instrument,score}:null;
}
