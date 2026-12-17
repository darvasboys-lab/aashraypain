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
  ScriptApp.getProjectTriggers().filter(t=>['syncAashrayDaily','scheduledAashraySync'].includes(t.getHandlerFunction())).forEach(t=>ScriptApp.deleteTrigger(t));
}
