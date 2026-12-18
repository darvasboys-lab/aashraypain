// Bound to the PHO-owned AASHRAY register. Do not deploy as a web app.
const AASHRAY_ENDPOINT = 'https://pgich-aashray-staff.pho-pews-demo-2026.workers.dev/api/reporting/daily';
const AASHRAY_SPREADSHEET = '1Dj8U8AX4N2eoMfG1nL5tnsxqcy4lp6Hab5Kx0S0NnPo';
const AASHRAY_START = '2026-12-17';
const AASHRAY_TABS = {'Daily Summary':10,'Doctor':16,'OPD Counsellor':14,'Ward Counsellor':14,'Occupational Therapist':10,'Staff Performance':8,'Sync Log':4};
function fetchAashray_(query) {
  const token = PropertiesService.getScriptProperties().getProperty('AASHRAY_REPORT_TOKEN');
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new Error('Set AASHRAY_REPORT_TOKEN in Project Settings > Script properties.');
  const response = UrlFetchApp.fetch(AASHRAY_ENDPOINT + query, {
    method:'get', headers:{Authorization:'Bearer '+token}, followRedirects:false, muteHttpExceptions:true
  });
  if (response.getResponseCode() !== 200) throw new Error('AASHRAY connection HTTP '+response.getResponseCode());
  return JSON.parse(response.getContentText());
}
function testConnection() {
  const result = fetchAashray_('?check=1');
  if (result.ok !== true || result.version !== 1) throw new Error('Unexpected reporting API response');
  console.log('AASHRAY connection successful. No clinical data fetched.');
}
function installDailySync() {
  testConnection();
  SpreadsheetApp.openById(AASHRAY_SPREADSHEET);
  ScriptApp.getProjectTriggers().filter(t=>['syncAashrayDaily','scheduledAashraySync'].includes(t.getHandlerFunction())).forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('scheduledAashraySync').timeBased().everyMinutes(15).create();
  console.log('Daily sync installed: first run at or after 19:00 IST, retries every 15 minutes until midnight.');
}
function scheduledAashraySync() {
  if(Number(Utilities.formatDate(new Date(),'Asia/Kolkata','HH'))<19)return;
  syncAashrayDaily();
  if(PropertiesService.getScriptProperties().getProperty('AASHRAY_OPD_EXPORT_TOKEN'))syncOpdRegister();
}
function syncAashrayDaily() {
  const lock=LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const now=new Date();
    if(Number(Utilities.formatDate(now,'Asia/Kolkata','HH'))<19){console.log('Today’s 19:00 IST cutoff has not passed.');return;}
    const day=Utilities.formatDate(now,'Asia/Kolkata','yyyy-MM-dd');
    if(day<AASHRAY_START) {console.log('First export is due after the initial reporting day.');return;}
    const row=2+(Date.parse(day+'T00:00:00Z')-Date.parse(AASHRAY_START+'T00:00:00Z'))/86400000;
    if(!Number.isInteger(row)||row<2||row>4000)throw new Error('Register capacity exceeded');
    const ss=SpreadsheetApp.openById(AASHRAY_SPREADSHEET);
    const log=ss.getSheetByName('Sync Log');
    if(!log)throw new Error('Sync Log tab missing');
    const current=log.getRange(row,1,1,4).getDisplayValues()[0];
    if(current[0]===day&&current[2]==='Success'){console.log(day+' already saved');return;}
    const payload=fetchAashray_('?day='+encodeURIComponent(day));
    if(payload.version!==1||payload.day!==day)throw new Error('Report date or version mismatch');
    const names=Object.keys(AASHRAY_TABS);
    if(Object.keys(payload.rows||{}).length!==names.length)throw new Error('Unexpected report tabs');
    const writes=names.map(name=>{
      const width=AASHRAY_TABS[name],sheet=ss.getSheetByName(name),values=payload.rows[name],headers=payload.headers[name];
      if(!sheet||!Array.isArray(values)||values.length!==width||values[0]!==day||!Array.isArray(headers)||headers.length!==width)throw new Error('Schema mismatch: '+name);
      if(JSON.stringify(sheet.getRange(1,1,1,width).getDisplayValues()[0])!==JSON.stringify(headers))throw new Error('Header changed: '+name);
      const stamp=payload.rows['Daily Summary'][9];
      if(typeof stamp!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(stamp))throw new Error('Invalid report timestamp');
      if(values.some((v,i)=>i>0&&!(typeof v==='number'&&Number.isFinite(v)&&v>=0)&&v!==''&&!(name==='Daily Summary'&&i===9&&v===stamp)&&!(name==='Sync Log'&&((i===1&&v===stamp)||(i===2&&v==='Success')||(i===3&&v==='1')))))throw new Error('Unexpected report value');
      const matches=sheet.getRange(2,1,3999,1).createTextFinder(day).matchEntireCell(true).findAll();
      if(matches.some(r=>r.getRow()!==row))throw new Error('Date moved or duplicated: '+name);
      const range=sheet.getRange(row,1,1,width),previous=range.getDisplayValues()[0];
      if(previous.some(v=>v!=='')&&previous[0]!==day)throw new Error('Occupied row: '+name);
      return {name,range,values};
    });
    // Write all report rows first. Success marker is written only after they flush.
    writes.filter(w=>w.name!=='Sync Log').forEach(w=>w.range.setValues([w.values]));
    SpreadsheetApp.flush();
    const marker=writes.find(w=>w.name==='Sync Log');
    marker.range.setValues([marker.values]);
    SpreadsheetApp.flush();
    console.log(day+' saved successfully');
  } finally {lock.releaseLock();}
}
function stopDailySync() {
  ScriptApp.getProjectTriggers().filter(t=>['syncAashrayDaily','scheduledAashraySync','pollOpdManualSync'].includes(t.getHandlerFunction())).forEach(t=>ScriptApp.deleteTrigger(t));
}
// Install separately: preserve the existing 7 PM trigger and tokens.
function installOpdManualSync() {
  const props=PropertiesService.getScriptProperties(),token=props.getProperty('AASHRAY_OPD_EXPORT_TOKEN');
  if(!token||!/^[a-f0-9]{64}$/.test(token)||token===props.getProperty('AASHRAY_REPORT_TOKEN'))throw new Error('Configure the separate OPD token first.');
  // Check the private token without retrieving patient rows or acknowledging anything.
  const result=opdExchange_(token,null,true,null,true);
  if(result.version!==1||result.ok!==true)throw new Error('Unexpected OPD manual connection response');
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='pollOpdManualSync').forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('pollOpdManualSync').timeBased().everyMinutes(1).create();
  console.log('OPD manual sync listener installed. Existing 7 PM trigger preserved.');
}
function stopOpdManualSync() {
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='pollOpdManualSync').forEach(t=>ScriptApp.deleteTrigger(t));
}
function pollOpdManualSync() {
  if(!PropertiesService.getScriptProperties().getProperty('AASHRAY_OPD_EXPORT_TOKEN'))return;
  syncOpdRegister_(true);
}


// Identifiable OPD data is disabled unless a separate hospital-authorized token
// is configured in BOTH the Worker and this bound Apps Script project.
const OPD_REGISTER_TAB='OPD Patient Register';
const OPD_REGISTER_HEADERS=['Assessment date (IST)','Patient name','Parent / caregiver name','Diagnosis','Assessment instrument','Score','Encounter ID','Assessment ID'];
const OPD_LIST_TAB='OPD Patient List';
const OPD_LIST_HEADERS=['Registration date (IST)','Patient name','Parent / caregiver name','Diagnosis','Assessment instrument','Score','Counselling status','Encounter status','Assessment date (IST)','Encounter ID','Assessment ID'];
function opdExchange_(token,receipts,manual=false,requestId=null,check=false,rosterReceipts=[]) {
  const opts={method:receipts?'post':'get',headers:{Authorization:'Bearer '+token},followRedirects:false,muteHttpExceptions:true};
  if(receipts){opts.contentType='application/json';opts.payload=JSON.stringify(manual?{receipts,rosterReceipts,requestId}:{receipts,rosterReceipts});}
  const suffix=manual?(check?'?manual=1&check=1':'?manual=1'):'';
  const r=UrlFetchApp.fetch(AASHRAY_ENDPOINT.replace(/daily$/,'opd')+suffix,opts);
  if(r.getResponseCode()!==200)throw new Error('OPD register sync HTTP '+r.getResponseCode());
  return JSON.parse(r.getContentText());
}
function writeOpdRows_(ss,tab,headers,entries,idIndex,allowUpdate) {
  if(!entries.length)return [];
  const width=headers.length;
  let sheet=ss.getSheetByName(tab);
  if(!sheet){sheet=ss.insertSheet(tab);sheet.getRange(1,1,1,width).setValues([headers]);sheet.setFrozenRows(1);}
  if(JSON.stringify(sheet.getRange(1,1,1,width).getDisplayValues()[0])!==JSON.stringify(headers))throw new Error('OPD sheet headers changed: '+tab);
  const receipts=[];
  for(const entry of entries){
    const row=entry.values,id=row[idIndex],last=sheet.getLastRow();
    const matches=last>1?sheet.getRange(2,idIndex+1,last-1,1).createTextFinder(id).matchEntireCell(true).findAll():[];
    if(matches.length>1)throw new Error('Duplicate OPD row');
    const index=matches.length?matches[0].getRow():last+1;
    if(index>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),1);
    const range=sheet.getRange(index,1,1,width);
    function matchesReadback(){
      const actual=range.getValues()[0],shown=range.getDisplayValues()[0],formulas=range.getFormulas()[0];
      return !formulas.some(Boolean)&&row.every((v,i)=>i===5&&typeof v==='number'?actual[i]===v:shown[i]===v);
    }
    if(!matches.length||(allowUpdate&&!matchesReadback())){
      if(matches.length&&(range.getDisplayValues()[0][idIndex]!==id||range.getFormulas()[0].some(Boolean)))throw new Error('OPD patient row identity changed');
      // Treat all text as literal data, including names starting with formula characters.
      range.setNumberFormats([headers.map((_,i)=>i===5?'0.##########':'@')]);
      range.setValues([row.map((v,i)=>i===5||v===''?v:"'"+v)]);
      SpreadsheetApp.flush();
    }
    if(!matchesReadback())throw new Error('OPD register readback mismatch; nothing acknowledged');
    receipts.push({id,digest:entry.digest});
  }
  return receipts;
}
function syncOpdRegister() { syncOpdRegister_(false); }
function syncOpdRegister_(manual) {
  const props=PropertiesService.getScriptProperties(),token=props.getProperty('AASHRAY_OPD_EXPORT_TOKEN');
  if(!token||!/^[a-f0-9]{64}$/.test(token)||token===props.getProperty('AASHRAY_REPORT_TOKEN'))throw new Error('Configure a separate authorized OPD export token.');
  if(!manual&&Number(Utilities.formatDate(new Date(),'Asia/Kolkata','HH'))<19){console.log('OPD sync opens at 19:00 IST.');return;}
  const lock=LockService.getScriptLock();if(manual){if(!lock.tryLock(1000))return;}else lock.waitLock(30000);
  try {
    const payload=opdExchange_(token,null,manual);
    if(payload.version!==1||JSON.stringify(payload.headers)!==JSON.stringify(OPD_REGISTER_HEADERS)||!Array.isArray(payload.rows)||payload.rows.length>100||JSON.stringify(payload.rosterHeaders)!==JSON.stringify(OPD_LIST_HEADERS)||!Array.isArray(payload.rosterRows)||payload.rosterRows.length>100)throw new Error('OPD register schema mismatch; update Worker and script together');
    if(payload.rows.some(r=>!Array.isArray(r.values)||r.values.length!==8||r.values.some((v,i)=>i===5?!Number.isFinite(v):typeof v!=='string'||!v)||!/^[a-f0-9]{64}$/.test(r.digest)))throw new Error('Invalid OPD register payload');
    if(payload.rosterRows.some(r=>!Array.isArray(r.values)||r.values.length!==11||r.values.some((v,i)=>i===5?!(v===''||Number.isFinite(v)):typeof v!=='string'||([0,1,6,7,9].includes(i)&&v===''))||!/^[a-f0-9]{64}$/.test(r.digest)))throw new Error('Invalid OPD patient list payload');
    if(manual){
      if(payload.requestId===null&&!payload.rows.length&&!payload.rosterRows.length)return;
      if(typeof payload.requestId!=='string'||!/^[a-f0-9-]{36}$/.test(payload.requestId))throw new Error('Unexpected manual request');
    }
    if(!manual&&!payload.rows.length&&!payload.rosterRows.length){console.log('OPD lists are up to date.');return;}
    let receipts=[],rosterReceipts=[];
    if(payload.rows.length||payload.rosterRows.length){
      const ss=SpreadsheetApp.openById(AASHRAY_SPREADSHEET);
      receipts=writeOpdRows_(ss,OPD_REGISTER_TAB,OPD_REGISTER_HEADERS,payload.rows,7,false);
      rosterReceipts=writeOpdRows_(ss,OPD_LIST_TAB,OPD_LIST_HEADERS,payload.rosterRows,9,true);
    }
    const ack=opdExchange_(token,receipts,manual,payload.requestId,false,rosterReceipts);
    if(ack.ok!==true||ack.count!==receipts.length||ack.rosterCount!==rosterReceipts.length||(manual&&typeof ack.complete!=='boolean'))throw new Error('OPD receipt not confirmed');
    console.log(rosterReceipts.length+' OPD patient list rows and '+receipts.length+' assessment rows saved and verified.'+(manual?(ack.complete?' Manual sync complete.':' More records queued for retry.'):''));
  } finally {lock.releaseLock();}
}
