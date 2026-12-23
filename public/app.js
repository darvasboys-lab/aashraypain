
'use strict';
const roles=['Doctor','Counsellor','OT'], titles={Doctor:'Pain & comfort',Counsellor:'Psychosocial',OT:'Functional status'}; let demoDay='';
let opdClosure=null,opdClosing=false,opdSyncing=false;
let patients=[], archivedPatients=[], wards=[], beds=[], registrationBed=null, bedDirectoryWard=null, lastSnapshot='', refreshing=false, afterProfileSave=null;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const datefmt=t=>new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(new Date(t));
const age=p=>p.months<12?p.months+' mo':Math.floor(p.months/12)+' yr';
const allowedScales=months=>!Number.isInteger(months)||months<0?[]:months<1?['NIPS','FLACC']:months<48?['FLACC']:months<96?['FPS-R','FLACC']:['NRS','FPS-R','FLACC'];
const scaleFor=p=>allowedScales(p.months)[0];
const demographics=p=>[age(p),p.sex].filter(Boolean).join(' · ');
function registrationMonths(){const raw=document.querySelector('#reg-age').value;const unit=document.querySelector('input[name="reg-age-unit"]:checked')?.value;return raw.trim()&&unit?Number(raw)*(unit==='years'?12:1):null}
function previewScale(){const m=registrationMonths();const s=m!==null&&m<=1440?allowedScales(m)[0]:null;document.querySelector('#age-scale-preview').innerHTML=s?'<span class="quiet">Automatic pain scale</span>'+scaleLabel(s):''}
function tapOptions(name,options,selected='',change=''){return '<div class="tap-options">'+options.map(([v,label])=>`<label class="tap-choice"><input type="radio" name="${name}" value="${v}" ${v===selected?'checked':''} required ${change?'onchange="'+change+'"':''}><span>${label}</span></label>`).join('')+'</div>'}

const color=n=>n===0?'green':n<4?'orange':'red';const status=n=>n===0?'Nil pain':n<4?'Mild pain':'Moderate–severe pain';
const pill=(c,t)=>`<span class="pill ${c}">${esc(t)}</span>`;
const roleRoutes={Doctor:'/doctor',Counsellor:'/counsellor',OPDCounsellor:'/opd-counsellor',WardCounsellor:'/ward-counsellor',OT:'/ot',HOD:'/hod',Resident:'/resident'};
const roleNames={Doctor:'Doctor',Counsellor:'Counsellor',OPDCounsellor:'OPD Counsellor',WardCounsellor:'Ward Counsellor',OT:'Occupational Therapist',HOD:'HOD',Resident:'Resident'};
const baseRole=r=>['OPDCounsellor','WardCounsellor'].includes(r)?'Counsellor':r;
const onboardingScope=r=>r==='OPDCounsellor'?'OPD':r==='WardCounsellor'?'Ward':null;
function staffRoleLabel(a){return a?.role==='Counsellor'?(a.counsellorScope==='OPD'?'OPD Counsellor':a.counsellorScope==='Ward'?'Ward Counsellor':'Counsellor · area unassigned'):(roleNames[a?.role]||a?.role||'')}
function visitRoleLabel(r,w){return r==='Counsellor'&&typeof w==='string'?(w==='OPD'?'OPD Counsellor':'Ward Counsellor'):(roleNames[r]||r)}
const entryRole=Object.keys(roleRoutes).find(r=>roleRoutes[r]===location.pathname.replace(/\/$/,''));
let role=baseRole(entryRole)||'HOD',ward='All wards',screen='list',pid=null,visit=null,records=[];
let signedAccount=null,authReady=false,signupMode=false,staffList=[],staffError='';
const profileKey=()=> 'aashray.demo.profile.'+role;
function getProfile(){if(signedAccount)return {name:signedAccount.name,designation:signedAccount.designation};const fallback=roleNames[role];try{const p=JSON.parse(localStorage.getItem(profileKey())||'{}');return {name:typeof p?.name==='string'?p.name:'',designation:typeof p?.designation==='string'&&p.designation.trim()?p.designation:fallback}}catch{return {name:'',designation:fallback}}}
const formatStaffName=(name,r=role)=>{const upper=String(name||'').trim().replace(/\s+/g,' ').toUpperCase();const prefix=/^(?:DR(?:\.\s*|\s+|$))+/i;const titled=prefix.test(upper);const base=upper.replace(prefix,'').trim();return base?((r==='Doctor'||titled)?'Dr. '+base:base):''};
const profileReady=()=>{const p=getProfile();return !!(p.name.trim()&&p.designation.trim())};
let firstSetup=false;
function upperInput(el){const a=el.selectionStart,b=el.selectionEnd;el.value=el.value.toUpperCase();if(a!==null)el.setSelectionRange(a,b)}
function openSettings(required=false){if(authReady){showAccountSettings();return}const p=getProfile(),d=document.querySelector('#settings-dialog');firstSetup=required;document.querySelector('#settings-title').textContent=required?'Welcome to AASHRAY':'Staff settings';document.querySelector('#settings-close').hidden=required;document.querySelector('#staff-name').value=role==='Doctor'?p.name.replace(/^(?:DR(?:\.\s*|\s+|$))+/i,''):p.name;document.querySelector('#doctor-prefix').hidden=role!=='Doctor';document.querySelector('#staff-designation').value=p.designation;document.querySelector('#settings-error').textContent='';document.querySelector('#settings-role').textContent=roleNames[role];if(!d.open)d.showModal()}
function saveSettings(event){event.preventDefault();const name=formatStaffName(document.querySelector('#staff-name').value),designation=document.querySelector('#staff-designation').value.trim();if(!name||!designation||name==='Dr.')return;try{localStorage.setItem(profileKey(),JSON.stringify({name,designation}));firstSetup=false;document.querySelector('#settings-dialog').close();if(screen==='list')render();else nav();const next=afterProfileSave;afterProfileSave=null;if(next)next()}catch{document.querySelector('#settings-error').textContent='Device could not save settings. Enable browser storage.'}}
function progressLine(label,n,total,presenceKey=null,showDetails=true){const pct=total?Math.round(n/total*100):0;return `<div class="progress-line"><div class="progress-label"><span class="progress-role-label">${esc(label)}${presenceKey?rolePresenceHtml(presenceKey):''}</span><strong>${n}${showDetails?'/'+total+' · '+pct+'%':''}</strong></div><div class="progress-track" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div></div>`}
function doctorOverviewEnabled(){
 if(signedAccount?.role!=='Doctor')return false;
 try{return localStorage.getItem('aashray.overview.'+signedAccount.id)==='1'}catch{return false}
}
function setDoctorOverview(enabled){
 if(signedAccount?.role!=='Doctor')return;
 try{localStorage.setItem('aashray.overview.'+signedAccount.id,enabled?'1':'0')}catch{alert('Unable to save dashboard preference');return}
 document.querySelector('#settings-dialog').close();if(screen==='list')render();
}
function renderDoctorOverview(ps){
 if(!doctorOverviewEnabled())return '';
 const done=ps.filter(p=>complete(p.id,'Doctor')).length;
 const count=archivedPatients.filter(p=>ward==='All wards'||p.ward===ward).length;
 return '<section class="card doctor-overview" aria-label="Doctor overview"><div class="row space"><strong>Clinical overview</strong><small>Doctor scope</small></div><div class="doctor-overview-stats">'+[['Active patients',ps.length],['Assessed today',done],['Pending today',ps.length-done],['Discharged',count]].map(([label,n])=>'<div><small>'+label+'</small><strong>'+n+'</strong></div>').join('')+'</div>'+progressLine('Doctor assessments',done,ps.length)+'<p class="quiet">Completion is based on the latest recorded doctor assessment today.</p></section>';
}
function hodProgressGroups(ps){
 const opd=ps.filter(p=>p.ward==='OPD'),inpatient=ps.filter(p=>p.ward!=='OPD');
 return [['Doctor','Doctor',ps],['OPD Counsellor','Counsellor',opd],['Ward Counsellor','Counsellor',inpatient],['Occupational Therapist','OT',ps]];
}
function renderProgress(ps){if(role==='HOD')return '<div class="daily-progress">'+[...hodProgressGroups(ps).map(([label,r,group])=>progressLine(label,group.filter(p=>complete(p.id,r)).length,group.length,label,false)),progressLine('All applicable disciplines',ps.filter(p=>roles.every(r=>complete(p.id,r))).length,ps.length,null,false)].join('')+'</div>';if(doctorOverviewEnabled())return renderDoctorOverview(ps);return `<div class="daily-progress">${progressLine('Daily progress',ps.filter(p=>complete(p.id,role)).length,ps.length)}</div>`}
async function api(path,body){if(globalThis.AASHRAY_PREVIEW)return globalThis.AASHRAY_PREVIEW.api(path,body,role);let r=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});let x=await r.json();if(!r.ok){if(r.status===401&&authReady&&signedAccount&&path!=='auth/login'){signedAccount=null;clearSessionView();showLogin('Session expired. Sign in again.')}throw Object.assign(Error(x.error||'Request failed'),{conflict:path==='register'&&r.status===409&&Array.isArray(x.matches)?x:null})}return x}
function applyData(d){opdClosure=d.opdClosure||null;patients=d.patients;archivedPatients=d.archivedPatients||[];records=d.records;wards=d.wards;beds=d.beds;demoDay=d.day;lastSnapshot=JSON.stringify(d);if(signedAccount?.role==='Counsellor'&&signedAccount.counsellorScope==='OPD'){ward='OPD';bedDirectoryWard='OPD'}else if(ward!=='All wards'&&!wards.some(w=>w.name===ward)){ward='All wards';bedDirectoryWard=null}}
async function load(){applyData(await api('data'))}
function canRefresh(){return !!signedAccount&&(screen==='list'||screen==='analysis')&&!document.hidden&&!document.querySelector('#patient-search[open],#patient-edit-dialog[open],.opd-blockers[open],.opd-followup[open]')&&!document.querySelector('#settings-dialog').open&&document.activeElement?.tagName!=='SELECT'&&document.activeElement?.id!=='review-pass'&&!hodReviewBusy}
async function refreshShared(){if(refreshing||!canRefresh())return;refreshing=true;const accountId=signedAccount?.id;try{const d=await api('data');if(signedAccount?.id===accountId&&canRefresh()&&JSON.stringify(d)!==lastSnapshot){applyData(d);render()}}catch{}finally{refreshing=false}}
const daily=(id,r)=>records.filter(x=>x.id===id&&x.day===demoDay&&x.role===r).at(-1);
const complete=(id,r)=>daily(id,r)?.state==='Completed';const patient=()=>patients.find(p=>p.id===pid)||archivedPatients.find(p=>p.id===pid);
function roleChip(id,r){let x=daily(id,r),label=r==='Counsellor'?visitRoleLabel(r,[...patients,...archivedPatients].find(p=>p.id===id)?.ward):r;return x?.state==='Completed'?pill(r==='Doctor'?color(x.score):'gray',label+': '+(r==='Doctor'?x.score+'/'+(x.scale==='NIPS'?7:10):'Seen')):pill('gray',label+': '+(x?.state||'Pending'))}
function hodWorkspaceState(account,current,busy=false){
 const visible=account?.role==='HOD'&&!globalThis.AASHRAY_PREVIEW;
 return {visible,value:visible&&[...roles,'HOD'].includes(current)?current:'HOD',disabled:!visible||busy};
}
function paintHodWorkspace(account=signedAccount){
 const picker=document.querySelector('#hod-workspace');if(!picker)return;
 const state=hodWorkspaceState(account,role,!!visit||screen==='register'||opdSyncing||opdClosing);
 picker.hidden=!state.visible;picker.disabled=state.disabled;picker.value=state.value;picker.dataset.workspace=state.value;
}
function hodClinicalActions(p){
 if(signedAccount?.role!=='HOD'||globalThis.AASHRAY_PREVIEW||!p||p.dischargedAt)return '';
 return '<div class="hod-clinical-actions" role="group" aria-label="Start assessment as HOD">'+[['Doctor','Pain assessment'],['Counsellor','Counselling'],['OT','OT assessment']].map(([r,label])=>`<button type="button" onclick="beginHodVisit('${esc(p.id)}','${r}')">${label}</button>`).join('')+'</div>';
}
function beginHodVisit(id,r){
 if(signedAccount?.role!=='HOD'||!roles.includes(r)||visit||screen==='register'||!patients.some(p=>p.id===id))return;
 role=r;begin(id);
}
function nav(){
 const el=document.querySelector('#tabs');
 document.title='AASHRAY | '+(signedAccount?staffRoleLabel(signedAccount)+(signedAccount.role==='HOD'&&role!=='HOD'?' · '+roleNames[role]:''):roleNames[role]); const profile=getProfile(); const caption=document.querySelector('#staff-caption');caption.textContent=profile.name?[formatStaffName(profile.name),signedAccount?.role==='Counsellor'?staffRoleLabel(signedAccount):profile.designation].filter(Boolean).join(' · '):'';if(signedAccount&&!globalThis.AASHRAY_PREVIEW&&profile.name)caption.insertAdjacentHTML('beforeend',' <span id="personal-presence">'+personalPresenceHtml()+'</span>');
 el.innerHTML=globalThis.AASHRAY_PREVIEW?`<div class="preview-tabs" aria-label="Demonstration roles">${['Doctor','OT','Counsellor','HOD','Resident'].map(r=>`<button type="button" aria-pressed="${r===role}" class="${r===role?'active':''}" onclick="switchRole('${r}')">${r==='OT'?'OT':r}</button>`).join('')}</div>`:'';
 paintHodWorkspace();
}
async function switchRole(r){
 if(!globalThis.AASHRAY_PREVIEW){
  if(!signedAccount)return;
  if(signedAccount.role==='HOD'){
   if(![...roles,'HOD'].includes(r)||r===role||visit||screen==='register'||opdSyncing||opdClosing)return;
   role=r;screen='list';pid=null;registrationBed=null;patientDirectoryTab='active';patientSortMode='all';render();return;
  }
  if(r!==signedAccount.role)return;role=r;render();return;
 }
 if(![...roles,'HOD','Resident'].includes(r)||r===role)return;
 if((visit||screen==='register')&&!confirm('Leave the unfinished sample entry?'))return;
 closeStaffProfile();closeStaffAccounts();const d=document.querySelector('#review-dialog');if(d.open)d.close();
 role=r;signedAccount=globalThis.AASHRAY_PREVIEW.account(r);screen='list';visit=null;pid=null;registrationBed=null;bedDirectoryWard=null;patientSortMode='all';patientDirectoryTab='active';ward='All wards';hodReviewData=null;staffList=[];staffLoaded=false;staffError='';await load();render();paintReview();paintStaffAccounts();if(r==='HOD'){await fetchReview(true);await loadStaff(true)}
}
const wardName=w=>wards.find(x=>x.name===w)?.display_name||w;
function vacantBeds(w){return beds.filter(b=>(!w||w==='All wards'||b.ward===w)&&!patients.some(p=>p.ward===b.ward&&p.bed===b.bed))}
function showAddPatient(){
 if(!profileReady()){afterProfileSave=showAddPatient;openSettings(true);return}
 const selected=wards.find(w=>w.name===ward)||wards.find(w=>w.name===bedDirectoryWard);
 if(selected){registrationBed={ward:selected.name,bed:''};screen='register';render();return}
 const available=vacantBeds(ward),all=vacantBeds('All wards');
 const first=available[0]||all[0];
 if(!first){alert('All beds are occupied.');return}
 registrationBed={ward:first.ward,bed:''};screen='register';render();
}
// Visual bands refine the existing draft 0 / 1–3 / >=4 pain categories.
function recordedPain(x){
 if(!x||x.role!=='Doctor'||x.state!=='Completed')return null;
 const max=x.scale==='NIPS'?7:10,n=x.score;
 if(!['NIPS','FLACC','FPS-R','NRS'].includes(x.scale)||!Number.isInteger(n)||n<0||n>max||(x.scale==='FPS-R'&&n%2!==0))return null;
 return {tone:n===0?'none':n<=3?'mild':n<=6?'raised':'high',label:n+'/'+max};
}
let hodReviewData=null,hodReviewBusy=false,hodReviewError='',hodAckBusy=false,hodReviewRevision=0;
const pendingReviewPatterns=data=>(data?.alerts||[]).filter(g=>!g.acknowledgedAt);
function reviewPanel(){
 if(signedAccount?.role!=='HOD')return '';
 const a=hodReviewData?.alerts||[],pending=pendingReviewPatterns(hodReviewData),canAck=pending.length>0&&pending.every(g=>g.patternKey)&&!hodReviewError;
 return `<details class="card review-card ${pending.length?'review-attention':''}" open><summary>${pending.length?'⚠ Timing review · '+pending.length+' unacknowledged pattern(s)':a.length?'Timing review · Acknowledged':'Assessment timing review · '+(hodReviewData?'No patterns flagged':'Checking…')}</summary><p class="quiet">${esc(summaryDay(hodReviewData?.day||demoDay))} · ${hodReviewData?.count||3} or more completed visits under ${hodReviewData?.seconds||30} seconds, per staff account.</p>${hodReviewError?`<p class="error">${esc(hodReviewError)}</p>`:''}${a.map(g=>`<div class="review-group"><strong>${esc(g.staff.replace(/ \\(self-reported demo [^)]+\\)$/,''))}</strong><small>${esc(g.role)} · ${g.short.length}/${g.total} short visits · ${g.patients} patient(s)</small>${g.acknowledgedAt?`<small class="review-acknowledged">✓ Acknowledged · ${esc(datefmt(g.acknowledgedAt))} IST</small>`:''}<div class="review-visits">${g.short.map(x=>`<div><span>${esc(wardName(x.ward))} · ${esc(x.bed)} · ${esc(x.name)}</span><strong>${x.seconds} s</strong><small>${datefmt(x.end)} IST</small></div>`).join('')}</div></div>`).join('')}${canAck?`<div class="review-ack-actions"><button type="button" class="review-okay" onclick="acknowledgeReview()" ${hodAckBusy?'disabled':''}>${hodAckBusy?'Saving…':'Okay'}</button></div>`:''}</details>`;
}
function reviewBadge(account,data,error=''){
 const visible=account?.role==='HOD',count=visible?pendingReviewPatterns(data).length:0;
 return {visible,count,label:!visible?'Assessment timing notifications':error?'Assessment timing notifications unavailable':count?'Assessment timing notifications: '+count+' unacknowledged staff pattern(s)':data?.alerts?.length?'Assessment timing notifications: acknowledged':data?'Assessment timing notifications: no patterns flagged':'Assessment timing notifications: checking'};
}
function paintReview(){
 const bell=document.querySelector('#review-bell'),badge=document.querySelector('#review-count'),el=document.querySelector('#hod-review'),d=document.querySelector('#review-dialog');
 const state=reviewBadge(signedAccount,hodReviewData,hodReviewError);
 bell.hidden=!state.visible;bell.setAttribute('aria-label',state.label);bell.title=state.label;
 badge.hidden=!state.count;badge.textContent=state.count>99?'99+':String(state.count);
 if(!state.visible){if(d.open)d.close();el.innerHTML='';return}
 if(d.open)el.innerHTML=reviewPanel();
}
function openReview(){if(signedAccount?.role!=='HOD')return;const d=document.querySelector('#review-dialog');if(!d.open)d.showModal();paintReview();fetchReview(true)}
async function acknowledgeReview(){
 if(signedAccount?.role!=='HOD'||hodAckBusy||!hodReviewData)return;
 const snapshot=hodReviewData,keys=pendingReviewPatterns(snapshot).map(g=>g.patternKey);
 if(!keys.length||keys.some(k=>!k))return;
 const actor=signedAccount.id;hodAckBusy=true;hodReviewRevision++;paintReview();
 try{
  const data=await api('hod-review/ack',{day:snapshot.day,keys});
  if(signedAccount?.id!==actor)return;
  hodReviewData=data;hodReviewError='';
 }catch(e){
  if(signedAccount?.id===actor){hodReviewError=e.message;}
 }finally{
  hodAckBusy=false;
  if(signedAccount?.id===actor){paintReview();fetchReview(true)}
 }
}
async function fetchReview(force=false){
 if(signedAccount?.role!=='HOD'||hodReviewBusy||hodAckBusy||(!force&&(document.hidden||document.querySelector('#settings-dialog').open)))return;
 const id=signedAccount.id,revision=hodReviewRevision;hodReviewBusy=true;
 try{const data=await api('hod-review',{});if(signedAccount?.id!==id||hodAckBusy||revision!==hodReviewRevision)return;const changed=JSON.stringify(data)!==JSON.stringify(hodReviewData)||hodReviewError;hodReviewData=data;hodReviewError='';if(changed||force)paintReview()}
 catch(e){if(signedAccount?.id!==id||hodAckBusy||revision!==hodReviewRevision)return;hodReviewData=null;hodReviewError=e.message;paintReview()}
 finally{hodReviewBusy=false}
}
function bedPain(id){
 const latest=records.filter(r=>r.id===id&&r.role==='Doctor').at(-1);
 if(!latest||latest.state!=='Completed')return {tone:'pending',label:'Not assessed',detail:'No current completed pain assessment'};
 const max=latest.scale==='NIPS'?7:10,n=latest.score;
 if(!['NIPS','FLACC','FPS-R','NRS'].includes(latest.scale)||!Number.isInteger(n)||n<0||n>max||(latest.scale==='FPS-R'&&n%2!==0))return {tone:'pending',label:'Not assessed',detail:'No valid pain score'};
 const label=n+'/'+max;
 if(latest.day!==demoDay)return {tone:'pending',label:'Last '+label,detail:'Previous pain score '+label+' ('+latest.scale+') on '+summaryDay(latest.day)+'; today pending'};
 return {tone:n===0?'none':n<=3?'mild':n<=6?'raised':'high',label,detail:'Today: '+latest.scale+' '+label+' · '+status(n)};
}
function occupiedBedTile(p,b){
 const s=bedPain(p.id);
 return `<button class="bed-tile occupied pain-${s.tone}" title="${esc(s.detail)}" aria-label="${esc(b.bed+' '+p.name+' '+s.detail)}" onclick="${['HOD','Resident'].includes(role)?'history':'begin'}('${esc(p.id)}')"><strong>${esc(b.bed)}</strong><small class="tile-name">${esc(p.name.toUpperCase())}</small><span class="tile-pain">${esc(s.label)}</span></button>`;
}
function bedPainLegend(){return '<div class="bed-pain-legend" aria-label="Pain colour legend"><span class="legend-none">0</span><span class="legend-mild">1–3</span><span class="legend-raised">4–6</span><span class="legend-high">7+</span><span class="legend-pending">Pending</span><span class="legend-empty">Vacant</span></div>'}
function selectBedWard(index){
 const w=wards[index];if(!w)return;
 bedDirectoryWard=bedDirectoryWard===w.name?null:w.name;
 const el=document.querySelector('#bed-directory');if(!el)return;
 el.outerHTML=renderBedMap();
 document.querySelector('#bed-ward-button-'+index)?.focus({preventScroll:true});
}
function wardOccupancyPercent(n,total){return Number.isFinite(n)&&Number.isFinite(total)&&total>0?Math.min(100,Math.max(0,Math.round(n/total*10000)/100)):0}
let opdAdding=false;
function canManageOpd(){
 const a=signedAccount;
 return ['Doctor','HOD','Counsellor','OT'].includes(a?.role);
}
function opdBlockers(status){
 if(status.summaryOnly&&status.total>status.ready)return '<small>Ask the OPD team to review pending slots.</small>';
 if(!status.blockers?.length)return '';
 const active=new Map(patients.filter(p=>p.ward==='OPD').map(p=>[p.id,p]));
 const rows=status.blockers.map(({id,reason})=>{
  const p=active.get(id);
  return p?`<li><b>Slot ${esc(p.bed)} · ${esc(p.name)}</b><br>${esc(reason)}</li>`:'';
 }).join('');
 return rows?`<details class="opd-blockers"><summary>Review pending records (${status.blockers.length})</summary><ul>${rows}</ul></details>`:'';
}
function opdClosePanel(){
 if(!canManageOpd()||!opdClosure)return '';
 const {total,ready,enabled,manualSync,namesSynced=0}=opdClosure;
 const queued=manualSync?.state==='pending',busy=opdSyncing||opdClosing||queued;
 const namesVerified=enabled&&total>0&&namesSynced===total;
 const fullyReady=namesVerified&&ready===total;
 const can=fullyReady&&!busy,verified=namesVerified&&!busy;
 const manual=total>0&&!can&&!opdSyncing&&!opdClosing&&!!opdClosure.revision;
 const syncLabel=opdSyncing?'Requesting…':queued?'Sync queued…':verified?(fullyReady?'✓ Synced':'✓ Names synced'):'Sync now';
 const syncStatus=queued?'Manual sync queued. Waiting for Sheets verification.':manualSync?.state==='expired'&&!fullyReady?'Manual sync not verified. Retry or check Apps Script executions.':manualSync?.state==='completed'?'Last manual sync verified · '+summaryDay(manualSync.completedAt)+' '+datefmt(manualSync.completedAt):'';
 const closeNote=can?'All OPD records verified. Ready to close.':manual?'Closing now locks unfinished visits. Save open forms first.':'';
 return '<div class="formrow opd-close-panel"><strong>OPD</strong><small>'+(!enabled?'OPD register sync not enabled':namesSynced+'/'+total+' patient names synced · '+ready+'/'+total+' ready to close')+'</small><div class="opd-sync-actions"><button type="button"'+(verified?' class="opd-sync-verified" title="Names verified in Google Sheets. Tap to check again."':'')+' onclick="requestManualOpdSync()"'+(enabled&&!busy?'':' disabled')+'>'+syncLabel+'</button><button type="button" class="'+(manual?'opd-pending-close':'primary')+'" onclick="closeOpdToday()"'+(can||manual?'':' disabled')+'>'+(manual?'Close OPD anyway':'Close OPD for Today')+'</button></div>'+(closeNote?'<small class="opd-close-note'+(can?' opd-close-ready':'')+'" role="status">'+esc(closeNote)+'</small>':'')+(syncStatus?'<small role="status">'+esc(syncStatus)+'</small>':'')+opdBlockers(opdClosure)+'</div>';
}
async function requestManualOpdSync(){
 const actor=signedAccount?.id;
 if(opdSyncing||opdClosing||!opdClosure?.enabled||opdClosure.manualSync?.state==='pending'||!canManageOpd())return;
 opdSyncing=true;render();
 try{
  const out=await api('opd/request-sync',{});
  if(signedAccount?.id!==actor)return;
  opdClosure={...opdClosure,manualSync:out.manualSync};
  try{await load()}catch{}
 }catch(e){if(signedAccount?.id===actor)alert(e.message)}
 finally{opdSyncing=false;if(signedAccount?.id===actor&&screen==='list')render()}
}
async function closeOpdToday(){
 const status=opdClosure,actor=signedAccount?.id;
 if(opdClosing||opdSyncing||!status?.total||!canManageOpd())return;
 const pending=status.total-status.ready;
 const override=pending>0||!status.enabled||status.manualSync?.state==='pending'||status.namesSynced!==status.total;
 const intro='Close all '+status.total+' active OPD records, including '+(status.earlier??0)+' from earlier days?';
 const payload={expected:status.total,confirmation:'CLOSE OPD'};
 if(override){
  if(!status.revision){alert('Refresh the OPD list first.');return}
  const message=[intro,'',pending+' records pending. '+status.unfinishedCount+' with unfinished visits.',
   status.enabled?'Unverified exports will remain pending.':'Sheets sync is disabled.',
   'Slots will be freed. Saved history stays available, but unfinished forms will lock and unsaved entries cannot be recovered.',
   'Check with staff before closing. Continue with manual follow-up?'].join('\n');
  if(!confirm(message))return;
  Object.assign(payload,{confirmation:'CLOSE OPD WITH PENDING WORK',pending,revision:status.revision});
 }else if(!confirm(intro+' This frees their slots and preserves assessment history.'))return;
 opdClosing=true;render();
 try{
  const out=await api('opd/close',payload);
  if(signedAccount?.id!==actor)return;
  try{await load()}catch{alert('OPD closed. Refresh to see the updated list.');return}
  if(signedAccount?.id!==actor)return;
  if(wards.some(w=>w.name==='OPD'))bedDirectoryWard='OPD';
  screen='list';
  alert(out.closed+' OPD records closed. Saved history preserved.'+(override?' Doctors and HODs can check Discharged → OPD follow-up.':''));
 }catch(e){if(signedAccount?.id===actor){alert(e.message);try{await load()}catch{}}}
 finally{opdClosing=false;if(signedAccount?.id===actor&&screen==='list')render()}
}
function counsellorRegisterFields(p){
 if(role!=='Counsellor'||globalThis.AASHRAY_PREVIEW)return '';
 const opd=p.ward==='OPD',required=opd?' required':'';
 const previous=records.filter(r=>r.id===p.id&&r.role==='Counsellor'&&(r.opdRegister||r.counsellorDetails)).at(-1);
 const detail=previous?.opdRegister||previous?.counsellorDetails;
 return `<section class="formrow"><h3>${opd?'OPD patient register':'Counselling assessment details'}</h3><label>Patient name</label><strong>${esc(p.name)}</strong><label for="opd-parent">Parent / caregiver name</label><input id="opd-parent" maxlength="150" value="${esc(detail?.parentName||'')}"${required}><label for="opd-diagnosis">Diagnosis</label><input id="opd-diagnosis" maxlength="250" value="${esc(detail?.diagnosis||'')}"${required}><label for="opd-instrument">Assessment instrument</label><input id="opd-instrument" maxlength="100" placeholder="Name of scale used"${required}><label for="opd-score">Recorded score</label><input id="opd-score" type="number" step="any" inputmode="decimal"${required}><small>${opd?'Record the actual score using the clinician-approved instrument.':'Record available details. Leave score blank if no numerical assessment was performed.'}</small></section>`;
}
function collectCounsellorDetails(p){
 const value=id=>document.querySelector(id).value.trim();
 const parentName=value('#opd-parent'),diagnosis=value('#opd-diagnosis'),instrument=value('#opd-instrument'),raw=value('#opd-score');
 if(p.ward==='OPD'&&(!parentName||!diagnosis||!instrument||!raw))throw Error('Complete the OPD patient register and recorded score.');
 if(raw&&(!instrument||!Number.isFinite(Number(raw))))throw Error('Enter the actual numerical score and assessment instrument.');
 return {parentName,diagnosis,instrument,score:raw===''?null:Number(raw)};
}
function counsellorDetailsHistory(v){
 const d=v.opdRegister||v.counsellorDetails;if(!d)return '';
 const fields=[d.parentName?'Parent / caregiver: '+d.parentName:'',d.diagnosis?'Diagnosis: '+d.diagnosis:'',d.instrument?'Assessment instrument: '+d.instrument:'',d.score!=null?'Score: '+d.score:''].filter(Boolean);
 return fields.length?`<p class="thread-note"><strong>${v.opdRegister?'OPD register':'Counselling details'}:</strong> ${fields.map(esc).join(' · ')}</p>`:'';
}
async function addOpdSlot(){
 if(opdAdding||!signedAccount||role==='Resident')return;
 opdAdding=true;const actor=signedAccount.id,btn=document.querySelector('#opd-add-slot');if(btn)btn.disabled=true;
 try{await api('opd/add-slot',{});if(signedAccount?.id!==actor)return;await load();if(signedAccount?.id===actor&&screen==='list'){bedDirectoryWard='OPD';render()}}catch(e){if(signedAccount?.id===actor)alert(e.message)}finally{opdAdding=false;const b=document.querySelector('#opd-add-slot');if(b)b.disabled=false}
}
let wardOpdExpanded=false;
function yesterdayOpdList({day,patients}){
 const heading=`<p class="quiet">${patients.length} OPD registration${patients.length===1?'':'s'} · Read only</p>`;
 return heading+(patients.length?patients.map(p=>`
  <details class="opd-followup">
   <summary>Bed ${esc(p.bed)} · ${esc(p.name)}<br><small>CR ${esc(p.crLast4)} · ${esc(demographics(p))}</small></summary>
   <p class="quiet">Registered ${datefmt(p.admittedAt)} IST · ${p.dischargedAt?'Closed '+esc(summaryDay(p.dischargedAt))+' '+datefmt(p.dischargedAt)+' IST':'Still open'}</p>
   ${p.visits.length?visitThread(p.visits):'<p class="quiet">No visits available for your role.</p>'}
  </details>`).join(''):`<p>No OPD registrations on ${esc(summaryDay(day))}.</p>`);
}
async function openYesterdayOpd(){
 if(!canManageOpd()||!wards.some(w=>w.name==='OPD')||document.querySelector('#opd-yesterday'))return;
 const actor=signedAccount.id,d=document.createElement('dialog');
 d.id='opd-yesterday';
 d.setAttribute('aria-labelledby','yesterday-title');
 d.innerHTML=`<div class="row space"><h2 id="yesterday-title">OPD · Yesterday</h2><form method="dialog"><button autofocus>Close</button></form></div>
  <label class="opd-history-date">Date (IST)<input type="date" required disabled></label>
  <div role="status">Loading registrations…</div>`;
 d.addEventListener('close',()=>d.remove(),{once:true});
 document.body.append(d);
 d.showModal();
 const body=d.querySelector('[role=status]'),picker=d.querySelector('input'),title=d.querySelector('h2');
 let request=0;
 async function showDay(day){
  const current=++request;
  const active=()=>current===request&&d.open&&d.isConnected&&signedAccount?.id===actor;
  title.textContent=!day||day===picker.max?'OPD · Yesterday':'OPD history';
  body.textContent='Loading registrations…';
  try{
   const data=await api('opd/yesterday'+(day?'?date='+encodeURIComponent(day):''));
   if(!active())return;
   if(day&&data.day!==day)throw Error('Please refresh Aashray and try again.');
   picker.max=data.yesterday;
   picker.value=data.day;
   picker.disabled=false;
   title.textContent=data.day===data.yesterday?'OPD · Yesterday':'OPD history';
   body.innerHTML=yesterdayOpdList(data);
  }catch(e){if(active())body.textContent=e.message||'Unable to load OPD records. Please reopen Yesterday.'}
 }
 picker.addEventListener('input',()=>{
  if(picker.validity.valid)return;
  ++request;
  title.textContent='OPD history';
  body.textContent='Choose a valid date before today (IST).';
 });
 picker.addEventListener('change',()=>{if(picker.validity.valid)showDay(picker.value)});
 await showDay('');
}
function renderBedMap(){
 const opdOnly=wards.length===1&&wards[0].name==='OPD';
 // OPD tools belong with the selected slots. Ward-only staff retain aggregate controls.
 const summaryOnly=canManageOpd()&&opdClosure?.summaryOnly;
 const summaryTools=summaryOnly?`<details class="ward-opd-summary"${wardOpdExpanded?' open':''} ontoggle="if(this.isConnected)wardOpdExpanded=this.open"><summary>OPD sync &amp; closure</summary>${opdClosePanel()}</details>`:'';
 const inpatientBeds=opdOnly?beds:beds.filter(b=>b.ward!=='OPD');
 const total=inpatientBeds.length;
 const occupied=inpatientBeds.filter(b=>patients.some(p=>p.ward===b.ward&&p.bed===b.bed)).length;
 const selected=wards.find(w=>w.name===bedDirectoryWard);
 const options=wards.map((w,i)=>{
  const n=beds.filter(b=>b.ward===w.name&&patients.some(p=>p.ward===b.ward&&p.bed===b.bed)).length;
  const active=w.name===bedDirectoryWard;
  const pct=wardOccupancyPercent(n,Number(w.bed_count));
  const old=document.querySelector('#bed-ward-button-'+i);
  const prior=old?.dataset.ward===w.name?Number(old.dataset.occupancy):0;
  const from=Number.isFinite(prior)?Math.max(0,Math.min(100,prior)):0;
  return `<button type="button" id="bed-ward-button-${i}" class="ward-tile${active?' active':''}" data-ward="${esc(w.name)}" data-occupancy="${pct}" style="--occupancy:${pct}%;--occupancy-from:${from}%" aria-label="${esc(w.display_name+' · '+n+' of '+w.bed_count+' beds occupied')}" aria-expanded="${active}" aria-controls="bed-ward-panel" onclick="selectBedWard(${i})"><span class="ward-tile-title">${esc(w.display_name)}</span><span class="ward-occupancy-track" aria-hidden="true"><span class="ward-occupancy-fill"></span></span></button>`;
 }).join('');
 let panel='';
 if(selected){
  const wb=beds.filter(b=>b.ward===selected.name);
  const groups=[...new Set(wb.map(b=>b.cubicle||''))];
  panel=`<div class="bed-ward"><div class="row space"><strong>${esc(selected.display_name)}</strong><small>${wb.filter(b=>patients.some(p=>p.ward===b.ward&&p.bed===b.bed)).length}/${selected.bed_count} occupied</small></div>${bedPainLegend()}<p class="quiet bed-pain-note">${role==='Resident'?'Tap an occupied bed to view recorded pain status.':selected.name==='OPD'?'Tap a free OPD slot to register an outpatient.':'Tap a vacant bed to register a patient, or an occupied bed to open their record.'}</p>${groups.map(g=>`<div class="bed-group">${g?`<small>Cubicle ${esc(g)}</small>`:''}<div class="bed-grid">${wb.filter(b=>(b.cubicle||'')===g).map(b=>{const p=patients.find(p=>p.ward===b.ward&&p.bed===b.bed);return p?occupiedBedTile(p,b):role==='Resident'?`<div class="bed-tile empty resident-vacant" aria-label="${esc('Vacant bed '+b.bed)}"><strong>${esc(b.bed)}</strong></div>`:`<button type="button" class="bed-tile empty" aria-label="${esc('Vacant bed '+b.bed+' · '+selected.display_name+' · Register patient')}" onclick="openRegistration(${beds.indexOf(b)})"><strong>${esc(b.bed)}</strong></button>`}).join('')}</div></div>`).join('')}</div>`;
  if(selected.name==='OPD'&&canManageOpd()&&!summaryOnly){
   panel='<button type="button" class="opd-add-slot" onclick="openYesterdayOpd()" aria-haspopup="dialog">Yesterday</button>'+panel;
   if(!opdOnly)panel=opdClosePanel()+panel;
   panel+='<button type="button" id="opd-add-slot" class="opd-add-slot" onclick="addOpdSlot()"'+(opdAdding?' disabled':'')+'>＋ Add bed</button>';
  }
 }
 return `<section id="bed-directory" class="card bed-master" aria-labelledby="bed-directory-title"><div class="row space"><h3 id="bed-directory-title">Bed directory</h3><small>${occupied}/${total} ${opdOnly?'OPD ':wards.some(w=>w.name==='OPD')?'inpatient ':''}occupied</small></div>${opdOnly&&!summaryOnly?opdClosePanel():''}<div class="ward-picker" aria-label="Select ward">${options}</div><div id="bed-ward-panel"${selected?'':' hidden'}>${panel}</div>${selected?'':'<p class="quiet ward-picker-hint">Select a ward to view its beds.</p>'}${summaryTools}</section>`;
}
const patientSortModes=[
 {id:'all',label:'All',hint:'Original patient list order'},
 {id:'high',label:'↑ Pain',hint:'Highest current pain score first'},
 {id:'low',label:'↓ Pain',hint:'Lowest current pain score first'},
 {id:'unassessed',label:'Not assessed',hint:'No valid pain score displayed'},
 {id:'doctorPending',label:'Doctor pending',hint:'No completed Doctor assessment today'}
];
let patientSortMode='all';
function nextPatientSortMode(mode){return patientSortModes[(patientSortModes.findIndex(x=>x.id===mode)+1)%patientSortModes.length].id}
function patientSortButton(){
 const current=patientSortModes.find(x=>x.id===patientSortMode)||patientSortModes[0];
 const next=patientSortModes.find(x=>x.id===nextPatientSortMode(current.id));
 return `<button type="button" id="patient-sort-button" class="patient-sort-button" aria-label="${esc('Patient sort: '+current.hint+'. Next: '+next.label)}" title="${esc(current.hint+' · Click for '+next.label)}" onclick="cyclePatientSort()"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13V3m-2 2 2-2 2 2M12 3v10m-2-2 2 2 2-2"/></svg><span>${esc(current.label)}</span></button>`;
}
function cyclePatientSort(){
 if(patientDirectoryTab!=='active')return;
 patientSortMode=nextPatientSortMode(patientSortMode);
 render();
 document.querySelector('#patient-sort-button')?.focus({preventScroll:true});
}
function selectSortedPatients(rows,mode){
 if(mode==='all')return rows;
 const ranked=rows.map((p,index)=>{
  const pain=bedPain(p.id);
  const score=pain.tone!=='pending'?daily(p.id,'Doctor')?.score:null;
  return {p,pain,score:Number.isInteger(score)?score:null,index};
 });
 if(mode==='unassessed')return ranked.filter(r=>r.pain.label==='Not assessed').map(r=>r.p);
 if(mode==='doctorPending')return ranked.filter(r=>!complete(r.p.id,'Doctor')).map(r=>r.p);
 if(mode==='high'||mode==='low')return ranked.sort((a,b)=>Number(a.score===null)-Number(b.score===null)||(a.score!==null&&b.score!==null?(mode==='high'?b.score-a.score:a.score-b.score):0)||a.index-b.index).map(r=>r.p);
 return rows;
}
let patientDirectoryTab='active';
function canViewArchive(){return ['Doctor','HOD'].includes(signedAccount?.role)}
function selectPatientDirectoryTab(tab){
 if(tab!=='active'&&(tab!=='archive'||!canViewArchive()))return;
 patientDirectoryTab=tab;render();
 document.querySelector('#patient-tab-'+tab)?.focus({preventScroll:true});
}
function renderPatientDirectory(rows,activeHtml,visibleCount=rows.length){
 const allowed=canViewArchive(),archive=allowed&&patientDirectoryTab==='archive';
 return '<section class="card patient-directory" aria-label="Patient directory"><div class="patient-directory-tabs'+(allowed?'':' single')+'" role="group" aria-label="Patient records"><button type="button" id="patient-tab-active" aria-pressed="'+!archive+'" class="'+(!archive?'active':'')+'" onclick="selectPatientDirectoryTab(\'active\')">Patient list <span>'+rows.length+'</span></button>'+(allowed?'<button type="button" id="patient-tab-archive" aria-pressed="'+archive+'" class="'+(archive?'active':'')+'" onclick="selectPatientDirectoryTab(\'archive\')">Discharged <span>'+archivedPatients.length+'</span></button>':'')+'</div>'+(!archive?'<div class="patient-sort-tools"><small role="status">'+(patientSortMode==='all'?'':esc(patientSortModes.find(x=>x.id===patientSortMode).hint)+' · '+visibleCount+' of '+rows.length)+'</small>'+patientSortButton()+'</div>':'')+'<div class="patient-directory-content">'+(archive?renderDischargeArchive():activeHtml||'<p class="quiet patient-directory-empty">'+(patientSortMode==='all'?'No active patients.':'No matching patients.')+'</p>')+'</div></section>';
}
function residentPainBadge(p){
 const s=bedPain(p.id);
 return '<span class="resident-pain pain-'+s.tone+'" title="'+esc(s.detail)+'">'+esc(s.label)+'</span>';
}
function renderResidentDashboard(el){
 const ps=patients.filter(p=>ward==='All wards'||p.ward===ward);
 const done=ps.filter(p=>complete(p.id,'Doctor')).length, painful=ps.filter(p=>['mild','raised','high'].includes(bedPain(p.id).tone)).length;
 const visible=selectSortedPatients(ps,patientSortMode);
 el.innerHTML=`<div class="dashboard-heading"><div class="dashboard-title"><h2>Resident dashboard</h2><small>${esc(summaryDay(demoDay))} · Read-only</small></div><div class="dashboard-ward-filter"><select aria-label="Ward" onchange="ward=this.value;render()">${[{name:'All wards',display_name:'All wards'},...wards].map(w=>`<option value="${esc(w.name)}" ${ward===w.name?'selected':''}>${esc(w.display_name)}</option>`).join('')}</select></div></div><section class="card doctor-overview" aria-label="Pain overview"><div class="row space"><strong>Pain overview</strong><small>Viewing only</small></div><div class="doctor-overview-stats">${[['Active patients',ps.length],['Pain today',painful],['Assessed today',done],['Doctor pending',ps.length-done]].map(([l,n])=>'<div><small>'+l+'</small><strong>'+n+'</strong></div>').join('')}</div>${progressLine('Doctor assessments',done,ps.length)}<p class="quiet">Latest documented pain status, not a real-time bedside assessment.</p></section>${renderBedMap()}${renderPatientDirectory(ps,visible.map(p=>`<div class="card patient resident-patient"><div><small>${esc(wardName(p.ward))} · BED ${esc(p.bed)}</small><br><strong><button type="button" class="patient-name-link" onclick="history('${esc(p.id)}')">${esc(p.name.toUpperCase())}</button></strong> · ${esc(demographics(p))}<div class="chips">${residentPainBadge(p)}</div></div><div class="patient-actions"><button type="button" class="journey-button" onclick="history('${esc(p.id)}')">View pain history</button></div></div>`).join(''),visible.length)}`;
}
// Calendar days use IST. Keep each instrument separate and never fill a missing score with zero.
function trendDay(value){
 if(!value)return '';
 const ms=Date.parse(value);
 return Number.isFinite(ms)?new Date(ms+19800000).toISOString().slice(0,10):'';
}
function shiftTrendDay(day,n){return new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10)}
function admissionTrend(p,rows,today,selected,windowEnd){
 const grouped=new Map();
 let first=trendDay(p.admittedAt)||today,last=trendDay(p.dischargedAt)||today;
 for(const r of rows){
  if(r.id!==p.id)continue;
  const d=r.day||trendDay(r.end);
  if(!d||!/^\d{4}-\d{2}-\d{2}$/.test(d)||trendDay(d)!==d)continue;
  if(d<first)first=d;
  if(d>last)last=d;
  if(!grouped.has(d))grouped.set(d,[]);
  grouped.get(d).push(r);
 }
 if(first>last)first=last;
 const end=windowEnd&&windowEnd>=first&&windowEnd<=last?windowEnd:last;
 const days=[];
 for(let i=5;i>=0;i--){
  const day=shiftTrendDay(end,-i);
  if(day<first)continue;
  const visits=(grouped.get(day)||[]).slice().reverse().sort((a,b)=>(b.end||'').localeCompare(a.end||''));
  const v=visits.find(r=>recordedPain(r));
  days.push({day,visits,score:v?.score,scale:v?.scale,pain:recordedPain(v)});
 }
 const current=days.find(x=>x.day===selected)||days.at(-1);
 return {first,last,days,current,end};
}
function dayVisits(day){
 if(!day.visits.length)return '<p class="quiet">No visits recorded for this day.</p>';
 return day.visits.map(v=>{
  const pain=recordedPain(v);
  const detailed=role!=='Resident'&&(role==='HOD'||role===v.role);
  const name=detailed&&v.staff?' · '+esc(formatStaffName(v.staff,v.role)):'';
  const time=v.end?esc(datefmt(v.end))+' IST':'';
  return `<article class="trend-entry"><div><strong>${esc(visitRoleLabel(v.role,patient()?.ward))}</strong>
   ${pain?`<b class="trend-${pain.tone}">${esc(v.scale)} ${pain.label}</b>`:`<span>${esc(v.state)}</span>`}</div>
   ${time||name?`<small>${time}${name}</small>`:''}
   ${detailed?counsellorDetailsHistory(v):''}
   ${detailed&&v.notes?`<p>${esc(v.notes)}</p>`:''}
   ${detailed&&v.plan?`<p><strong>Plan</strong> · ${esc(v.plan)}</p>`:''}</article>`;
 }).join('');
}
function trendMarkup(p,selected,windowEnd){
 const {first,last,days,current,end}=admissionTrend(p,records,demoDay,selected,windowEnd);
 const scales=[...new Set(days.filter(x=>x.pain).map(x=>x.scale))];
 const yesterday=shiftTrendDay(demoDay,-1);
 const n=days.length;
 const y=x=>x.pain?100-7*x.score:100;
 const segments=days.map((d,i)=>{
  const prev=days[i-1];
  if(!d.pain||d.scale!==prev?.scale)return '';
  return `<line x1="${(i-.5)*100}" y1="${y(prev)}" x2="${(i+.5)*100}" y2="${y(d)}" stroke="#8196ad" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
 }).join('');
 const buttons=days.map(d=>{
  const active=d===current,caption=summaryDay(d.day).slice(0,6);
  const desc=d.pain?d.scale+' '+d.pain.label:'No pain score';
  return `<button type="button" aria-pressed="${active}" aria-label="${esc(summaryDay(d.day)+' · '+desc)}" class="trend-${d.pain?.tone||'empty'}" onclick="pickTrendDay('${d.day}','${end}')">
   <span style="top:${y(d)}px"><b>${d.pain?d.score:'–'}</b><i></i></span>
   <small>${esc(caption)}</small></button>`;
 }).join('');
 const page=(target,title,arrow)=>`<button type="button" aria-label="${title}" ${target?`onclick="pickTrendDay('${target}','${target}')"`:'disabled'}>${arrow}</button>`;
 const prev=days[0].day>first?shiftTrendDay(days[0].day,-1):null;
 const next=end<last?(shiftTrendDay(end,6)>last?last:shiftTrendDay(end,6)):null;
 const relative=current.day===demoDay?'Today · ':current.day===yesterday?'Yesterday · ':'';
 return `<div class="trend-top"><h3>Pain history</h3>${prev||next?`<div>${page(prev,'Earlier days','‹')}${page(next,'Later days','›')}</div>`:''}</div>
 <small>Tap a day · Last completed score${scales.length===1?' · '+esc(scales[0])+(scales[0]==='NIPS'?' / 7':' / 10'):''}</small>
 <div class="trend-plot" style="grid-template-columns:repeat(${n},minmax(0,1fr))"><svg aria-hidden="true" viewBox="0 0 ${n*100} 110" preserveAspectRatio="none">${segments}</svg>${buttons}</div>
 ${scales.length>1?'<small>Different scales are shown separately. Tap a day for its scale.</small>':''}
 <div class="trend-day" aria-live="polite"><div><strong>${relative}${esc(summaryDay(current.day))}</strong><small>${current.visits.length} ${current.visits.length===1?'visit':'visits'}</small></div>${dayVisits(current)}</div>`;
}
function trendIdentity(p){
 const pain=bedPain(p.id);
 return `<div class="card trend-identity"><div><small>${esc(wardName(p.ward))} · ${p.ward==='OPD'?'Slot':'Bed'} ${esc(p.bed)}</small>
  <h2>${esc(p.name.toUpperCase())}</h2><small>CR ${esc(p.crLast4)} · ${demographics(p)}</small></div>
  <div class="resident-pain pain-${pain.tone}"><small>${pain.label.startsWith('Last ')?'Previous':'Today'}</small>${esc(pain.label.replace(/^Last /,''))}</div></div>`;
}
function trendCard(p){return '<section class="card admission-trend" id="admission-trend">'+trendMarkup(p)+'</section>'}
function pickTrendDay(day,end){
 const el=document.querySelector('#admission-trend'),p=patient();
 if(!el||!p)return;
 el.innerHTML=trendMarkup(p,day,end);
 el.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
}
function renderResidentHistory(el){
 const p=patients.find(x=>x.id===pid);if(!p){screen='list';return renderResidentDashboard(el)}
 el.innerHTML=`<button type="button" class="back-button" onclick="screen='list';render()">← Dashboard</button><div class="card"><small>${esc(wardName(p.ward))} · Bed ${esc(p.bed)}</small><h2>${esc(p.name.toUpperCase())}</h2><p>${esc(demographics(p))}</p>${residentPainBadge(p)}<p class="quiet">Read-only · latest documented pain status</p></div>${trendCard(p)}`;
}

/* HOD Smart Analysis — recorded outcomes only, no inferred clinical scores. */
// Existing designated developer account; this is presentation only, not a permission grant.
function isDeveloperAccount(a){return a?.developer===true||(a?.username==='amansi'&&a?.role==='Doctor')}
function developerLast(a,b){return Number(isDeveloperAccount(a))-Number(isDeveloperAccount(b))}
function developerDisplayName(a,fallback){return isDeveloperAccount(a)?'Dr. Aman Singh':fallback}
function selectAnalysisChildren(children,filter){
 if(filter==='pain')return children.filter(c=>['high','raised','mild'].includes(c.pain.tone));
 if(filter==='pending')return children.filter(c=>c.pain.tone==='pending');
 if(filter==='improved')return children.filter(c=>c.pain.outcome==='lower');
 if(filter==='worse')return children.filter(c=>c.pain.outcome==='higher'||c.child.outcome==='higher');
 return children;
}
const analysisTones=[['none','Green · 0','#34c759'],['mild','Yellow · 1–3','#ffcc00'],['raised','Orange · 4–6','#ff9500'],['high','Red · 7+','#ff3b30'],['pending','Pending','#b9c2cf']];
const analysisChanges=[['lower','Reduced','#34c759'],['same','Unchanged','#9ba9ba'],['higher','Increased','#ff9500'],['unknown','Not comparable','#d9dfe7']];
const analysisDayOf=value=>{const n=Date.parse(value||'');return Number.isFinite(n)?new Date(n+19800000).toISOString().slice(0,10):''};
const analysisValidPain=r=>r?.state==='Completed'&&['NIPS','FLACC','FPS-R','NRS'].includes(r.scale)&&Number.isInteger(r.score)&&r.score>=0&&r.score<=(r.scale==='NIPS'?7:10)&&(r.scale!=='FPS-R'||r.score%2===0);
const analysisScore=r=>r.score+'/'+(r.scale==='NIPS'?7:10);
const analysisOutcome=(a,b)=>a<b?'lower':a>b?'higher':'same';
function analysisEarlier(rows,current,valid,day){
 const prior=rows.slice(0,rows.indexOf(current)).filter(valid),sameDay=prior.filter(r=>r.day===day);
 return sameDay[0]||prior.at(-1)||null;
}
function analysisPain(rows,day){
 const today=rows.filter(r=>r.day===day).at(-1);
 if(!analysisValidPain(today))return {tone:'pending',label:'Pending',outcome:'unknown',reason:today?'No valid completed pain score on this date':'No pain assessment on this date'};
 const tone=today.score===0?'none':today.score<=3?'mild':today.score<=6?'raised':'high';
 const prior=analysisEarlier(rows,today,analysisValidPain,day);
 return {tone,label:analysisScore(today),scale:today.scale,current:today.score,day:today.day,prior:prior?.score,priorDay:prior?.day,priorScale:prior?.scale,priorLabel:prior?analysisScore(prior):null,outcome:prior&&prior.scale===today.scale?analysisOutcome(today.score,prior.score):'unknown',reason:!prior?'No earlier valid score':prior.scale!==today.scale?'Pain scale changed':null};
}
const analysisObservationFields={
 child:{role:'Counsellor',field:'Child: psychological distress',choices:['No concern reported / observed','Some distress','Marked distress']},
 caregiver:{role:'Counsellor',field:'Parent / caregiver distress',choices:['No concern reported / observed','Some distress','Marked distress']},
 mobility:{role:'OT',field:'Mobility',choices:['Age-appropriate mobility','Moves with help / device','Very limited movement']}
};
function analysisObservationValue(r,definition){
 if(r?.state!=='Completed'||typeof r.notes!=='string')return null;
 const prefix=definition.field+': ';
 const parts=r.notes.split(/;\s+|\r?\n/).filter(x=>x.startsWith(prefix));
 if(parts.length!==1)return null;
 const index=definition.choices.indexOf(parts[0].slice(prefix.length).trim());
 return index<0?null:index;
}
function analysisObservation(rows,day,definition){
 const today=rows.filter(r=>r.day===day).at(-1),value=analysisObservationValue(today,definition);
 if(value===null)return {outcome:'unknown',reason:'No comparable observation on this date',label:'Not documented on this date'};
 const prior=analysisEarlier(rows,today,r=>analysisObservationValue(r,definition)!==null,day);
 const previous=analysisObservationValue(prior,definition);
 return {outcome:previous===null?'unknown':analysisOutcome(value,previous),label:definition.choices[value],priorLabel:previous===null?null:definition.choices[previous],priorDay:prior?.day,day:today.day,reason:previous===null?'No earlier comparable observation':null};
}
function analysisPct(n,total){return Number.isFinite(n)&&Number.isFinite(total)&&total>0?Math.round(n/total*100):null}
function analysisPctLabel(n,total){const p=analysisPct(n,total);return p===null?'—':p+'%'}
function analysisCounts(values,keys){return Object.fromEntries(keys.map(k=>[k,values.filter(v=>v===k).length]))}
function analysisSelectedDay(day,period){
 if(period!=='yesterday')return day;
 const stamp=Date.parse(day+'T00:00:00Z');
 return Number.isFinite(stamp)?new Date(stamp-86400000).toISOString().slice(0,10):day;
}
function buildSmartAnalysis(allPatients,allRecords,staffAccounts,day,selectedWard='All wards',includeCurrentRoster=true){
 const scoped=allPatients.filter(p=>(selectedWard==='All wards'||p.ward===selectedWard)&&(!p.admittedAt||analysisDayOf(p.admittedAt)<=day)&&(!p.dischargedAt||analysisDayOf(p.dischargedAt)>=day));
 const ids=new Set(scoped.map(p=>p.id));
 const ordered=allRecords.filter(r=>ids.has(r.id)&&r.day<=day).slice().sort((a,b)=>String(a.end||a.day).localeCompare(String(b.end||b.day))||String(a.visitId||'').localeCompare(String(b.visitId||'')));
 const byPatient=new Map(scoped.map(p=>[p.id,[]]));for(const r of ordered)byPatient.get(r.id).push(r);
 const children=scoped.map(p=>{
  const rr=byPatient.get(p.id),forRole=r=>rr.filter(x=>x.role===r);
  return {patient:p,pain:analysisPain(forRole('Doctor'),day),child:analysisObservation(forRole('Counsellor'),day,analysisObservationFields.child),caregiver:analysisObservation(forRole('Counsellor'),day,analysisObservationFields.caregiver),mobility:analysisObservation(forRole('OT'),day,analysisObservationFields.mobility),today:rr.filter(r=>r.day===day)};
 });
 const childMap=new Map(children.map(c=>[c.patient.id,c]));
 const today=ordered.filter(r=>r.day===day&&['Doctor','Counsellor','OT'].includes(r.role));
 const groups=new Map(),team=['Doctor','OPD Counsellor','Ward Counsellor','Occupational Therapist'];
 const area=(role,w)=>role==='Counsellor'?(w==='OPD'?'OPD Counsellor':'Ward Counsellor'):role==='OT'?'Occupational Therapist':role;
 const accounts=new Map(staffAccounts.map(a=>[a.id,a]));
 function groupFor(key,name,label,account){
  // Historical records may lack account IDs; recognize the exact developer display name for ordering only.
  const normalized=String(name||'').toLowerCase().replace(/\(developer\)/g,'').replace(/^\s*dr\.?\s+/,'').trim().replace(/\s+/g,' ');
  const developer=isDeveloperAccount(account)||(label==='Doctor'&&normalized==='aman singh');
  if(!groups.has(key))groups.set(key,{key,name:developer?'Dr. Aman Singh':name,label,developer,visits:[]});
  return groups.get(key);
 }
 // Include approved staff even if no visit is documented today.
 for(const a of staffAccounts.filter(a=>a.status==='approved'&&['Doctor','Counsellor','OT'].includes(a.role)&&(includeCurrentRoster||isDeveloperAccount(a)||String(a.name||'').toLowerCase().replace(/\(developer\)/g,'').replace(/^\s*dr\.?\s+/,'').trim().replace(/\s+/g,' ')==='aman singh'))){
  const areas=a.role==='Counsellor'?(a.counsellorScope==='OPD'?['OPD Counsellor']:a.counsellorScope==='Ward'?['Ward Counsellor']:['OPD Counsellor','Ward Counsellor']):[area(a.role,'')];
  for(const label of areas){
   if(selectedWard!=='All wards'&&((label==='OPD Counsellor'&&selectedWard!=='OPD')||(label==='Ward Counsellor'&&selectedWard==='OPD')))continue;
   groupFor(JSON.stringify([a.id,label]),a.name,label,a);
  }
 }
 for(const r of today){
  const p=childMap.get(r.id).patient,label=area(r.role,p.ward);
  const key=JSON.stringify([r.accountId||'legacy:'+String(r.staff||'Unlinked staff').trim().toUpperCase(),label]);
  groupFor(key,accounts.get(r.accountId)?.name||r.staff||'Unlinked staff',label,accounts.get(r.accountId)).visits.push(r);
 }
 const done=today.filter(r=>r.state==='Completed');
 const people=[...groups.values()].map(g=>{
  const completed=g.visits.filter(r=>r.state==='Completed'),seen=[...new Set(completed.map(r=>r.id))];
  return {...g,completed:completed.length,seen:seen.length,painCounts:analysisCounts(seen.map(id=>childMap.get(id).pain.tone),analysisTones.map(x=>x[0]))};
 }).sort((a,b)=>developerLast(a,b)||team.indexOf(a.label)-team.indexOf(b.label)||b.seen-a.seen||a.name.localeCompare(b.name));
 const byTeam=team.map(label=>{
  const entries=today.filter(r=>area(r.role,childMap.get(r.id).patient.ward)===label),completed=entries.filter(r=>r.state==='Completed');
  const eligible=children.filter(c=>label==='OPD Counsellor'?c.patient.ward==='OPD':label==='Ward Counsellor'?c.patient.ward!=='OPD':true).length;
  return {label,eligible,completed:completed.length,seen:new Set(completed.map(r=>r.id)).size,attempts:entries.length-completed.length};
 });
 const workEligible=byTeam.reduce((n,t)=>n+t.eligible,0),workDone=byTeam.reduce((n,t)=>n+t.seen,0);
 const allDisciplinesDone=children.filter(c=>['Doctor','Counsellor','OT'].every(r=>c.today.some(v=>v.role===r&&v.state==='Completed'))).length;
 return {day,children,people,byTeam,workEligible,workDone,allDisciplinesDone,total:children.length,seen:new Set(done.map(r=>r.id)).size,completed:done.length,notCompleted:today.length-done.length,painCounts:analysisCounts(children.map(c=>c.pain.tone),analysisTones.map(x=>x[0])),painChange:analysisCounts(children.map(c=>c.pain.outcome),analysisChanges.map(x=>x[0])),stressChange:analysisCounts(children.map(c=>c.child.outcome),analysisChanges.map(x=>x[0]))};
}
let analysisTab='overview',analysisPeriod='today',analysisWard='All wards',analysisChildFilter='all',analysisOpenKeys=new Set();
function openSmartAnalysis(){
 if(signedAccount?.role!=='HOD')return;
 analysisTab='overview';analysisPeriod='today';analysisWard=ward;analysisChildFilter='all';analysisOpenKeys.clear();screen='analysis';render();refreshSmartAnalysis();
}
function setAnalysisPeriod(period){if(signedAccount?.role!=='HOD'||!['today','yesterday'].includes(period))return;analysisPeriod=period;analysisOpenKeys.clear();render();}
function setAnalysisTab(tab){if(signedAccount?.role!=='HOD'||!['overview','staff','children'].includes(tab))return;analysisTab=tab;render();}
function setAnalysisWard(value){if(signedAccount?.role!=='HOD')return;analysisWard=value;analysisOpenKeys.clear();render();}
function setAnalysisChildFilter(value){analysisChildFilter=value;render();}
async function refreshSmartAnalysis(){
 if(signedAccount?.role!=='HOD'||screen!=='analysis')return;
 const actor=signedAccount.id;
 try{const data=await api('data');if(signedAccount?.id!==actor||screen!=='analysis')return;applyData(data);await loadStaff(true);if(signedAccount?.id===actor&&screen==='analysis')render()}
 catch(e){if(signedAccount?.id===actor&&screen==='analysis'){const el=document.querySelector('#analysis-error');if(el)el.textContent=e.message}}
}
// Pending and non-comparable records remain available in clinical history and daily exports,
// but they are not observations and cannot contribute to clinical chart totals.
const analysisRecordedPainTones=analysisTones.filter(([k])=>k!=='pending');
const analysisComparableChanges=analysisChanges.filter(([k])=>k!=='unknown');
function analysisChartTotal(counts,definitions){return definitions.reduce((n,[k])=>n+(counts[k]||0),0)}
function analysisLegend(counts,definitions){
 return '<div class="analysis-legend">'+definitions.map(([k,label,c])=>'<div><span class="analysis-dot" style="--dot:'+c+'"></span><span>'+esc(label)+'</span><strong>'+(counts[k]||0)+'</strong></div>').join('')+'</div>';
}
function analysisDonut(counts,definitions,label,emptyMessage='No assessed patients on this date.'){
 const total=analysisChartTotal(counts,definitions);
 if(!total)return '<p class="analysis-empty">'+esc(emptyMessage)+'</p>';
 let pos=0;const segments=definitions.filter(([k])=>counts[k]>0).map(([k,l,c])=>{const start=360*pos/total;pos+=counts[k];return c+' '+start+'deg '+360*pos/total+'deg'});
 return '<div class="analysis-donut-layout"><div class="analysis-donut" style="--chart:conic-gradient('+segments.join(',')+')" role="img" aria-label="'+esc(label+' · '+total+(total===1?' patient: ':' patients: ')+definitions.map(([k,l])=>l+' '+(counts[k]||0)).join(', '))+'"><div><strong>'+total+'</strong><small>'+(total===1?'Patient':'Patients')+'</small></div></div>'+analysisLegend(counts,definitions)+'</div>';
}
function analysisOverview(d){
 return '<section class="card analysis-card"><h3>Daily work</h3><div class="analysis-kpis analysis-count-kpis">'+[['Children assessed',d.seen],['Completed visits',d.completed]].map(([l,n])=>'<div><small>'+l+'</small><strong>'+n+'</strong></div>').join('')+'</div><div class="analysis-team-counts">'+d.byTeam.map(t=>'<div class="row space"><span class="progress-role-label">'+esc(t.label)+rolePresenceHtml(t.label)+'</span><strong>'+t.seen+' <small>assessed</small></strong></div>').join('')+'</div></section><section class="card analysis-card"><h3>Pain distribution</h3>'+analysisDonut(d.painCounts,analysisRecordedPainTones,'Pain distribution')+'<p class="quiet">Latest recorded Doctor assessment on the selected date, counted only if completed with a valid pain score. Includes discharges on that date.</p></section><section class="card analysis-card"><h3>Child outcomes</h3><div class="analysis-outcome"><strong>Pain score change</strong>'+analysisDonut(d.painChange,analysisComparableChanges,'Pain change','No comparable pain scores on this date.')+'</div><div class="analysis-outcome"><strong>Child psychological distress</strong>'+analysisDonut(d.stressChange,analysisComparableChanges,'Child distress change','No comparable distress observations on this date.')+'</div><p class="quiet">Compared with first valid earlier assessment on the selected date, otherwise the latest earlier documented comparable observation. Different pain scales are not compared; distress is a documented category, not a validated stress score.</p></section>';
}
function analysisStaff(d){
 const childById=new Map(d.children.map(c=>[c.patient.id,c]));
 return '<section class="card analysis-card"><h3>Staff work</h3><p class="quiet">Pain colours count only children seen by that staff member whose latest Doctor assessment on the selected date has a valid, completed pain score. Expand a name to see recorded work.</p>'+ (analysisPeriod==='yesterday'?'<p class="quiet">Historical view lists recorded staff activity; the developer account is shown separately for reference. Past duty rosters are not stored.</p>':'')+''+(!staffLoaded||staffError?'<p class="quiet">Staff directory unavailable or loading; only recorded activity may be listed.</p>':'')+''+(!d.people.length?'<p class="quiet">No staff activity recorded.</p>':d.people.map((g,i)=>'<details class="analysis-detail" data-analysis-key="'+esc(g.key)+'" '+(analysisOpenKeys.has(g.key)?'open ':'')+'ontoggle="trackAnalysisDetail(this)"><summary><div class="analysis-staff-title"><div><strong>'+esc(g.name)+(g.developer?' <span class="staff-developer-label">(Developer)</span>':'')+'</strong><small>'+esc(g.developer?'App development':g.label)+'</small></div>'+(g.developer&&!g.visits.length?'<span class="analysis-developer-note">App development only</span>':'<div class="analysis-staff-metric"><strong>'+g.seen+'</strong><small>seen · '+g.completed+' visits</small></div>')+'</div>'+(g.developer&&!g.visits.length?'':'<div class="analysis-mini-colors">'+analysisRecordedPainTones.map(([k,l,c])=>'<span title="'+esc(l)+'"><i style="--dot:'+c+'"></i>'+(g.painCounts[k]||0)+'</span>').join('')+'</div>')+'</summary>'+(!g.visits.length?'<p class="quiet">'+(g.developer?'Developer account · no clinical activity recorded on this date.':'No visit outcome recorded on this date.')+'</p>':g.visits.slice().reverse().map(r=>{const c=childById.get(r.id);return '<div class="analysis-work"><strong>'+esc(c.patient.name)+'</strong><small>'+esc(wardName(c.patient.ward))+' · Bed '+esc(c.patient.bed)+' · '+esc(r.state)+(r.end?' · '+esc(datefmt(r.end))+' IST':'')+'</small>'+(r.role==='Doctor'&&analysisValidPain(r)?'<p>Recorded pain: '+esc(r.scale)+' '+esc(analysisScore(r))+'</p>':'')+(r.notes?'<p><b>Findings:</b> '+esc(r.notes)+'</p>':'')+(r.plan?'<p><b>Interventions / plan:</b> '+esc(r.plan)+'</p>':'')+'</div>'}).join(''))+'</details>').join(''))+'</section>';
}
function trackAnalysisDetail(el){if(el.open)analysisOpenKeys.add(el.dataset.analysisKey);else analysisOpenKeys.delete(el.dataset.analysisKey)}
function analysisChangeLine(label,x,pain=false){
 const words={lower:pain?'Pain reduced':'Reduced',same:'Unchanged',higher:pain?'Pain increased':'Increased',unknown:'Not comparable'};
 const current=x.label,previous=x.priorLabel;
 const labelText=pain&&x.scale?x.scale+' '+current:current;
 return '<div class="analysis-child-line"><div><small>'+esc(label)+'</small><strong>'+esc(labelText)+'</strong>'+(previous?'<small>Previous: '+esc((pain&&x.priorScale?x.priorScale+' ':'')+previous)+' · '+esc(summaryDay(x.priorDay))+'</small>':'')+(x.reason?'<small>'+esc(x.reason)+'</small>':'')+'</div><span class="analysis-change '+x.outcome+'">'+esc(words[x.outcome])+'</span></div>';
}
function analysisChildren(d){
 let children=d.children.slice();
 const rank={high:0,raised:1,mild:2,pending:3,none:4};
 children.sort((a,b)=>rank[a.pain.tone]-rank[b.pain.tone]||String(a.patient.name).localeCompare(String(b.patient.name)));
 children=selectAnalysisChildren(children,analysisChildFilter);
 return '<section class="card analysis-card"><div class="row space"><h3>Child-wise progress</h3><select aria-label="Filter children" onchange="setAnalysisChildFilter(this.value)">'+[['all','All children'],['pain','In pain'],['pending','Pain pending'],['improved','Pain improved / relieved'],['worse','Pain / distress increased']].map(([v,l])=>'<option value="'+v+'" '+(analysisChildFilter===v?'selected':'')+'>'+l+'</option>').join('')+'</select></div><p class="quiet">Expand a child to compare recorded observations. A lower score or category describes a recorded change, not proof of treatment effect.</p>'+(!children.length?'<p class="quiet">No matching patient records.</p>':children.map(c=>{const p=c.patient,key='child:'+p.id;return '<details class="analysis-detail" data-analysis-key="'+esc(key)+'" '+(analysisOpenKeys.has(key)?'open ':'')+'ontoggle="trackAnalysisDetail(this)"><summary><div class="analysis-staff-title"><div><strong>'+esc(p.name)+'</strong><small>'+esc(wardName(p.ward))+' · Bed '+esc(p.bed)+(p.dischargedAt&&analysisDayOf(p.dischargedAt)===d.day?' · Discharged on this date':'')+'</small>'+(c.pain.outcome==='lower'?'<small class="analysis-pain-improved">'+esc(c.pain.priorLabel)+' → '+esc(c.pain.label)+' · '+(c.pain.current===0?'Pain relieved':'Pain improved')+'</small>':'')+'</div><span class="resident-pain pain-'+c.pain.tone+'">'+esc(c.pain.label)+'</span></div></summary>'+analysisChangeLine('Pain',c.pain,true)+analysisChangeLine('Child psychological distress',c.child)+analysisChangeLine('Parent / caregiver distress',c.caregiver)+analysisChangeLine('Mobility',c.mobility)+'<div class="analysis-child-actions"><button type="button" data-patient="'+esc(p.id)+'" onclick="history(this.dataset.patient)">View full journey · all dates</button></div></details>'}).join(''))+'</section>';
}
function renderSmartAnalysis(el){
 if(signedAccount?.role!=='HOD'){screen='list';return render()}
 if(analysisWard!=='All wards'&&!wards.some(w=>w.name===analysisWard))analysisWard='All wards';
 const reportDay=analysisSelectedDay(demoDay,analysisPeriod);
 const d=buildSmartAnalysis([...patients,...archivedPatients],records,staffLoaded&&!staffError?staffList:[],reportDay,analysisWard,analysisPeriod==='today');
 el.innerHTML='<section class="analysis-page"><div class="row space"><button type="button" class="back-button" onclick="screen=\'list\';render()">← Dashboard</button><button type="button" class="analysis-refresh" onclick="refreshSmartAnalysis()">Refresh</button></div><div class="dashboard-heading"><div class="dashboard-title"><h2>Smart Analysis</h2><small>'+esc(summaryDay(reportDay))+' · HOD</small></div><div class="dashboard-ward-filter"><select aria-label="Analysis ward" onchange="setAnalysisWard(this.value)">'+[{name:'All wards',display_name:'All wards'},...wards].map(w=>'<option value="'+esc(w.name)+'" '+(analysisWard===w.name?'selected':'')+'>'+esc(w.display_name)+'</option>').join('')+'</select></div></div><div class="analysis-period" role="group" aria-label="Analysis date">'+[['today','Today'],['yesterday','Yesterday']].map(([v,l])=>'<button type="button" aria-pressed="'+(analysisPeriod===v)+'" class="'+(analysisPeriod===v?'active':'')+'" onclick="setAnalysisPeriod(\''+v+'\')">'+l+'</button>').join('')+'</div><div class="analysis-tabs" role="group" aria-label="Analysis views">'+[['overview','Overview'],['staff','Staff work'],['children','Child progress']].map(([v,l])=>'<button type="button" aria-pressed="'+(analysisTab===v)+'" class="'+(analysisTab===v?'active':'')+'" onclick="setAnalysisTab(\''+v+'\')">'+l+'</button>').join('')+'</div><p id="analysis-error" class="error" role="status"></p>'+(analysisTab==='staff'?analysisStaff(d):analysisTab==='children'?analysisChildren(d):analysisOverview(d))+'</section>';
}

function findPatientMatches(query,active,archive){
 const key=query.trim().replace(/\s+/g,' ').toUpperCase();
 if(!key)return [];
 const numeric=/^\d+$/.test(key);
 return [...active,...archive].filter(p=>numeric
  ? String(p.crLast4||'').includes(key)
  : p.name.toUpperCase().replace(/\s+/g,' ').includes(key));
}
function patientEditShortcut(p){
 return canEditPatient(p)?`<button type="button" class="journey-button edit-identity" data-id="${esc(p.id)}" onclick="editFromList(this.dataset.id)">Edit details</button>`:'';
}
function editFromList(id){
 const p=patients.find(x=>x.id===id);
 if(screen!=='list'||!canEditPatient(p)||visit?.verified)return;
 document.querySelector('#patient-search').close();
 pid=p.id;
 openPatientEdit();
}
function updatePatientSearch(){
 const d=document.querySelector('#patient-search'),q=d.querySelector('input').value.trim();
 const rows=findPatientMatches(q,patients,canViewArchive()?archivedPatients:[]);
 d.querySelector('[role=status]').textContent=!q?'Search across your assigned areas':/^\d{5,}$/.test(q)?'Enter only the last four CR digits.':rows.length?rows.length+(rows.length===1?' match':' matches'):'No matching patients';
 const results=d.querySelector('.lookup-results');
 results.innerHTML=rows.map(p=>`<article>
  <button type="button" class="lookup-record" data-id="${esc(p.id)}" onclick="this.closest('dialog').close();history(this.dataset.id)">
   <strong>${esc(p.name)}</strong><small>CR ${esc(p.crLast4)} · ${esc(wardName(p.ward))} · ${p.ward==='OPD'?'Slot':'Bed'} ${esc(p.bed)}</small>
   <small>${p.dischargedAt?'Discharged · '+esc(summaryDay(p.dischargedAt)):'Active'} · View record ›</small>
  </button>${patientEditShortcut(p)}</article>`).join('');
 results.scrollTop=0;
}
function resetPatientSearch(){
 const d=document.querySelector('#patient-search');
 if(!d)return;
 if(d.open)d.close();
 d.querySelector('input').value='';
 d.querySelector('.lookup-results').replaceChildren();
 d.querySelector('[role=status]').textContent='';
}
function openPatientSearch(){
 resetPatientSearch();
 updatePatientSearch();
 document.querySelector('#patient-search').showModal();
}
function render(){nav();let el=document.querySelector('#app');if(screen==='analysis'&&signedAccount?.role==='HOD')return renderSmartAnalysis(el);if(role==='Resident'){if(screen==='history')return renderResidentHistory(el);screen='list';return renderResidentDashboard(el)}if(screen==='register')return renderRegistration(el);if(screen==='visit')return renderVisit(el);if(screen==='history')return renderHistory(el);let ps=patients.filter(p=>ward==='All wards'||p.ward===ward);let rows=role==='HOD'?ps:[...ps].sort((a,b)=>Number(complete(a.id,role))-Number(complete(b.id,role)));const visibleRows=selectSortedPatients(rows,patientSortMode);el.innerHTML=`<div class="dashboard-heading"><div class="dashboard-title"><h2>${role==='HOD'||doctorOverviewEnabled()?'Daily overview':role==='Counsellor'&&signedAccount?.counsellorScope?staffRoleLabel(signedAccount)+' rounds':titles[role]+' rounds'}</h2><small>${esc(summaryDay(demoDay))}</small></div><div class="dashboard-ward-filter"><select aria-label="Ward" onchange="ward=this.value;render()">${(signedAccount?.role==='Counsellor'&&signedAccount.counsellorScope==='OPD'?wards:[{name:'All wards',display_name:'All wards'},...wards]).map(w=>`<option value="${esc(w.name)}" ${ward===w.name?'selected':''}>${esc(w.display_name)}</option>`).join('')}</select></div></div>${signedAccount?.role==='HOD'?'<button type="button" class="smart-analysis-entry" onclick="openSmartAnalysis()"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M4 19V5m0 14h16M8 15v-4m5 4V7m5 8v-6"/></svg><span>Smart Analysis</span><span aria-hidden="true">›</span></button>':''}${renderProgress(ps)}<div class="patient-tools"><button type="button" class="primary add-patient" onclick="showAddPatient()">＋ Add patient</button><button type="button" class="patient-search-trigger" aria-label="Search patients by name or CR number" title="Search by name or CR" aria-haspopup="dialog" aria-controls="patient-search" onclick="openPatientSearch()"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.75"/><path d="m15.5 15.5 5 5"/></svg></button></div>${renderBedMap()}${renderPatientDirectory(rows,visibleRows.map(p=>`<div class="card patient"><div><small>${esc(wardName(p.ward))} · BED ${p.bed}</small><br><strong>${[...roles,'HOD'].includes(role)?`<button type="button" class="patient-name-link" onclick="history('${esc(p.id)}')">${esc(p.name.toUpperCase())}</button>`:esc(p.name.toUpperCase())}</strong> · ${demographics(p)}<br><small>CR ${esc(p.crLast4)}</small><div class="chips">${role==='HOD'?roles.map(r=>roleChip(p.id,r)).join(''):roleChip(p.id,role)}</div></div><div class="patient-actions">${patientEditShortcut(p)}${role!=='HOD'?`<button type="button" class="journey-button" onclick="history('${esc(p.id)}')">${role==='Doctor'?'View journey':'Visit log'}</button>`:''}<button class="${role==='HOD'?'':'primary'}" onclick="${role==='HOD'?'history':'begin'}('${esc(p.id)}')">${role==='HOD'?'View journey':complete(p.id,role)?'Reassess':'Start visit'}</button></div></div>`) .join(''),visibleRows.length)}`}
function openRegistration(index){
 if(role==='Resident')return;
 if(!profileReady()){afterProfileSave=()=>openRegistration(index);openSettings(true);return}
 const b=beds[index];if(!b)return;
 const p=patients.find(p=>p.ward===b.ward&&p.bed===b.bed);
 if(p){role==='HOD'?history(p.id):begin(p.id);return}
 registrationBed={ward:b.ward,bed:b.bed};screen='register';render();
}
function regWardOptions(w){return wards.map(x=>`<option value="${esc(x.name)}" ${x.name===w?'selected':''}>${esc(x.display_name)}</option>`).join('')}
function regBedOptions(w,b){return '<option value="">Select vacant bed</option>'+vacantBeds(w).map(x=>`<option value="${esc(x.bed)}" ${x.bed===b?'selected':''}>${esc(x.bed)}</option>`).join('')}
function changeRegistrationWard(value){registrationBed={ward:value,bed:''};document.querySelector('#reg-bed').innerHTML=regBedOptions(value,'');document.querySelector('#reg-bed-help').textContent=vacantBeds(value).length?'Select a vacant bed.':'No vacant beds in this ward. Open the existing patient and release the bed only after confirmed discharge.'}
function registrationCanStart(r){return ['Doctor','Counsellor','OT'].includes(r)}
function registrationActions(r,scope=null){
 const canStart=registrationCanStart(r),label=r==='OT'?'Occupational Therapist':r==='Counsellor'&&scope==='OPD'?'OPD Counsellor':r==='Counsellor'&&scope==='Ward'?'Ward Counsellor':r;
 return '<div class="registration-actions"><button id="reg-save" class="'+(canStart?'registration-save-only':'primary')+'" type="submit">'+(canStart?'Save only':'Register patient')+'</button>'+(canStart?'<button id="reg-save-start" class="primary" type="submit">Save &amp; start assessment <small>as '+label+'</small></button>':'')+'</div>';
}
function renderRegistration(el){
 const b=registrationBed;
 el.innerHTML=`<button type="button" class="back-button" onclick="cancelRegistration()">← Back</button><form id="registration-form" class="card" onsubmit="registerPatient(event)"><h2>Add patient</h2><div class="formrow"><label for="reg-ward">Ward</label><select id="reg-ward" onchange="changeRegistrationWard(this.value)" required>${regWardOptions(b.ward)}</select></div><div class="formrow"><label for="reg-bed">Bed</label><select id="reg-bed" required onchange="registrationBed.bed=this.value">${regBedOptions(b.ward,b.bed)}</select><small id="reg-bed-help">${vacantBeds(b.ward).length?'Select a vacant bed.':'No vacant beds in this ward. Release a discharged patient first.'}</small></div><div class="formrow"><label for="reg-name">Patient name</label><input id="reg-name" required maxlength="100" autocomplete="off" autocapitalize="characters" oninput="upperInput(this)" placeholder="PATIENT NAME"></div><div class="formrow"><label for="reg-cr">CR number (last 4 digits)</label><input id="reg-cr" type="text" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required autocomplete="off" oninput="this.value=this.value.replace(/[^0-9]/g,'').slice(0,4)" placeholder="0000"></div><fieldset class="quick-field"><legend>Sex</legend>${tapOptions('reg-sex',[['M','Male'],['F','Female']])}</fieldset><fieldset class="quick-field"><legend>Age</legend><div class="age-entry"><input id="reg-age" type="number" aria-label="Age" min="0" max="1440" step="1" required inputmode="numeric" placeholder="Age" oninput="previewScale()">${tapOptions('reg-age-unit',[['years','Years'],['months','Months']],'years','previewScale()')}</div><small>0 months = under one month.</small><div id="age-scale-preview" class="auto-scale" aria-live="polite"></div></fieldset><p class="quiet">One shared patient record for all care teams.</p><div id="reg-error" class="error" role="alert"></div>${registrationActions(role,signedAccount?.counsellorScope)}</form>`;
}
function cancelRegistration(){registrationBed=null;screen='list';render();refreshShared()}
function registrationMatchHtml(data,start){
 const cards=data.matches.map(m=>{
  const date=new Date(m.admittedAt);
  const when=m.admittedAt&&Number.isFinite(date.getTime())?date.toLocaleString('en-IN',{timeZone:'Asia/Kolkata',weekday:'short',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})+' IST':'Date unavailable';
  const age=Number.isInteger(m.months)?(m.months%12===0&&m.months>0?m.months/12+' yr':m.months+' mo'):'';
  const details=[m.sex==='M'?'Male':m.sex==='F'?'Female':'',age].filter(Boolean).join(' · ');
  return `<li class="match-patient">
    <div class="match-identity"><strong>${esc(m.name)}</strong><span>CR · ${esc(m.cr)}</span></div>
    ${details?'<div class="match-meta">'+esc(details)+'</div>':''}
    <div class="match-place">${esc(m.ward)} · ${m.ward==='OPD'?'Slot':'Bed'} ${esc(String(m.bed))}</div>
    <div class="match-meta">Admitted ${esc(when)}</div>
   </li>`;
 }).join('');
 return `<section class="match-review" aria-labelledby="match-heading">
  <div class="match-heading">
   <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.25"/><path d="M12 7.5v5.7m0 3.1v.2"/></svg>
   <strong id="match-heading">Possible duplicate</strong>
   <button type="button" id="match-edit">Edit entry</button>
  </div>
  <p>The name and last 4 CR digits match ${data.matches.length>1?'these active records':'an active record'}.</p>
  ${cards?'<ul>'+cards+'</ul>':''}
  ${data.restricted?'<p>A match is outside your assigned area.</p>':''}
  <p>Same patient? Use the existing record.</p>
  ${data.reviewToken?`<p>For a different patient, verify the full CR number first.</p>
    <button type="button" class="primary" id="confirm-separate">Reviewed — add another patient${start?' &amp; start assessment':''}</button>`:
    '<p>For a different patient, ask a doctor to review and register them.</p>'}
 </section>`;
}
async function registerPatient(e){
 e.preventDefault();const err=document.querySelector('#reg-error'),profile=getProfile(),form=document.querySelector('#registration-form');
 const actor=signedAccount?.id,registeredRole=role,startAssessment=registrationCanStart(registeredRole)&&e.submitter?.id==='reg-save-start';
 if(form.dataset.saving==='1')return;
 const months=registrationMonths(),sex=document.querySelector('input[name="reg-sex"]:checked')?.value;
 const name=document.querySelector('#reg-name').value.trim().toUpperCase(),crLast4=document.querySelector('#reg-cr').value;
 if(!registrationBed?.bed){err.textContent='Select a vacant bed.';return}
 if(!name||!/^[0-9]{4}$/.test(crLast4)||!['M','F'].includes(sex)||!Number.isInteger(months)||months<0||months>1440){err.textContent='Enter name, four CR digits, sex and valid age.';return}
 const buttons=[...form.querySelectorAll('button[type="submit"]')];form.dataset.saving='1';buttons.forEach(b=>b.disabled=true);
 form.inert=true;
 const reviewToken=form.reviewToken;
 delete form.reviewToken;
 err.textContent='';
 const target={...registrationBed};
 let result;
 try{result=await api('register',{...target,reviewToken,name,crLast4,months,sex,role,staffName:formatStaffName(profile.name),designation:profile.designation})}
 catch(ex){
  form.inert=false;delete form.dataset.saving;buttons.forEach(b=>b.disabled=false);
  if(!form.isConnected||signedAccount?.id!==actor)return;
  if(!ex.conflict){err.textContent=ex.message;return}
  err.innerHTML=registrationMatchHtml(ex.conflict,startAssessment);
  const confirm=err.querySelector('#confirm-separate');
  if(confirm)confirm.onclick=()=>{
   form.reviewToken=ex.conflict.reviewToken;
   try{form.requestSubmit(e.submitter||undefined)}finally{delete form.reviewToken}
  };
  form.oninput=()=>{err.textContent='';form.oninput=null};
  err.querySelector('#match-edit').onclick=()=>{
   err.textContent='';form.oninput=null;
   const field=form.querySelector('#reg-name');
   field.focus();field.scrollIntoView({block:'center'});
  };
  err.scrollIntoView({block:err.offsetHeight>window.innerHeight*0.7?'start':'nearest'});
  return;
 }
 if(signedAccount?.id!==actor||role!==registeredRole||screen!=='register'||!registrationBed)return;
 const registeredWard=target.ward;registrationBed=null;screen='list';ward=registeredWard;bedDirectoryWard=registeredWard;patientDirectoryTab='active';
 try{await load();if(signedAccount?.id!==actor||role!==registeredRole||screen!=='list')return;if(startAssessment&&result?.id&&patients.some(p=>p.id===result.id)){begin(result.id);return}render();if(startAssessment)document.querySelector('#app').insertAdjacentHTML('afterbegin','<p class="quiet" role="status">Registration saved. Open the patient from the directory to start assessment.</p>')}
 catch{if(signedAccount?.id!==actor||role!==registeredRole||screen!=='list')return;render();const box=document.querySelector('#app');box.insertAdjacentHTML('afterbegin','<p class="quiet" role="status">Registration saved. Refresh to see the patient.</p>')}
}
function begin(id){if(!roles.includes(role)||(!globalThis.AASHRAY_PREVIEW&&signedAccount?.role!=='HOD'&&signedAccount?.role!==role))return;if(!patients.some(p=>p.id===id))return;const profile=getProfile();if(!profile.name||!profile.designation){openSettings();return}pid=id;let p=patient();visit={verified:false,start:null,scale:scaleFor(p),choices:{},direct:null};screen='visit';render()}
const scales={NIPS:[['Facial expression','Relaxed','Grimace'],['Cry','No cry','Whimper','Vigorous cry'],['Breathing pattern','Relaxed','Change in breathing'],['Arms','Relaxed / restrained','Flexed / extended'],['Legs','Relaxed / restrained','Flexed / extended'],['Arousal','Sleeping / awake','Fussy']],FLACC:[['Face','No particular expression / smile','Occasional grimace or frown; withdrawn','Frequent / constant quivering chin, clenched jaw'],['Legs','Normal / relaxed','Uneasy, restless, tense','Kicking / drawn up'],['Activity','Lying quietly, moves easily','Squirming, shifting, tense','Arched, rigid or jerking'],['Cry','No cry','Moans / whimpers; occasional complaint','Steady crying, screams / sobs'],['Consolability','Content, relaxed','Reassured by touch or voice; distractible','Difficult to console']]};
const domains={Counsellor:['Child psychological distress','Emotional / behavioural distress','Quality of life and sleep','Parent / caregiver distress and burnout','Family needs / bereavement support'],OT:['ADL / independence','Mobility / physical function','Muscle strength / range of motion','Fatigue / activity tolerance','Functional goals']};
// Descriptive daily OT observations, not WeeFIM/PEDI-CAT/MMT or a clinical score.
const otFields=[
 ['ADL / daily activities',['Age-appropriate independence','Some extra help','Full extra help']],
 ['Mobility',['Age-appropriate mobility','Moves with help / device','Very limited movement']],
 ['Muscle strength',['Age-appropriate','Reduced strength','Marked weakness']],
 ['Joint movement / range of motion',['No observed restriction','Some restriction','Marked restriction']],
 ['Fatigue / activity tolerance',['Tolerates usual activity','Needs frequent rest','Very limited tolerance']]
];
const otNotAssessed=['Not assessed','Not applicable'];
const otInterventions=['ADL training','Mobility / transfer training','Play-based activity','Hand function training','Positioning / comfort','Adaptive device','Caregiver education','Individual rehabilitation'];
function otOptions(){return otFields.map(([label,choices],i)=>`<fieldset class="quick-field ot-field"><legend>${esc(label)}</legend><div class="ot-choices">${[...choices,...otNotAssessed].map((c,j)=>`<label class="tap-choice"><input type="radio" name="ot-${i}" value="${j}"><span>${esc(c)}</span></label>`).join('')}</div></fieldset>`).join('')+`<fieldset class="quick-field ot-field"><legend>Interventions / plan (optional)</legend><div class="ot-choices">${otInterventions.map((v,i)=>`<label class="tap-choice"><input type="checkbox" name="ot-intervention" value="${i}"><span>${esc(v)}</span></label>`).join('')}</div></fieldset><p class="quiet">Compare with age-appropriate abilities and usual baseline. Select only observed findings. Descriptive entries, not a formal score.</p>`}
function compileOT(values,interventions,notes,plan){
 const selected=otFields.map(([label,choices],i)=>{const j=values[i];return Number.isInteger(j)&&j>=0&&j<choices.length+otNotAssessed.length?[label,[...choices,...otNotAssessed][j],j<choices.length]:null}).filter(Boolean);
 if(!selected.some(x=>x[2])&&!notes.trim())throw Error('Select at least one observed finding or enter an observation. If unable to assess, change the visit outcome.');
 const actions=otInterventions.filter((_,i)=>interventions.includes(i));
 return {notes:[...selected.map(x=>x[0]+': '+x[1]),notes.trim()].filter(Boolean).join('; '),plan:[actions.length?'Selected interventions / plan: '+actions.join(', '):'',plan.trim()].filter(Boolean).join('; ')};
}
// Descriptive psychosocial observations; not a validated distress scale.
const counsellorFields=[
 ['Child: psychological distress',['No concern reported / observed','Some distress','Marked distress']],
 ['Child: emotional / behavioural distress',['No concern reported / observed','Some difficulty','Marked difficulty']],
 ['Child: quality of life / participation',['Usual participation','Reduced participation','Very limited participation']],
 ['Child: sleep',['No concern reported','Some sleep difficulty','Marked sleep difficulty']],
 ['Parent / caregiver distress',['No concern reported / observed','Some distress','Marked distress']],
 ['Family psychosocial distress',['No concern reported','Some concern','Major concern']],
 ['Caregiver burnout',['No concern reported / observed','Some difficulty coping','Marked difficulty coping']],
 ['Bereavement support needs',['No additional need identified','Support requested / needed','Further review needed']]
];
const counsellorInterventions=['Individual child counselling','Parent / caregiver counselling','Procedural anxiety support','Diagnosis / treatment support','Play-based intervention','Psychoeducation','Peer / survivor support','Group counselling','Bereavement support','Further review / referral'];
function counsellorOptions(){return counsellorFields.map(([label,choices],i)=>`<fieldset class="quick-field ot-field"><legend>${esc(label)}</legend><div class="ot-choices">${[...choices,...otNotAssessed].map((c,j)=>`<label class="tap-choice"><input type="radio" name="counsellor-${i}" value="${j}"><span>${esc(c)}</span></label>`).join('')}</div></fieldset>`).join('')+`<fieldset class="quick-field ot-field"><legend>Interventions / plan (optional)</legend><div class="ot-choices">${counsellorInterventions.map((v,i)=>`<label class="tap-choice"><input type="checkbox" name="counsellor-intervention" value="${i}"><span>${esc(v)}</span></label>`).join('')}</div></fieldset><p class="quiet">Select findings appropriate to the child's age and the information available. Descriptive observations, not a formal score.</p>`}
function compileCounsellor(values,interventions,notes,plan){
 const selected=counsellorFields.map(([label,choices],i)=>{const j=values[i];return Number.isInteger(j)&&j>=0&&j<choices.length+otNotAssessed.length?[label,[...choices,...otNotAssessed][j],j<choices.length]:null}).filter(Boolean);
 if(!selected.some(x=>x[2])&&!notes.trim())throw Error('Select at least one observed or reported finding or enter an observation. If unable to assess, change the visit outcome.');
 const actions=counsellorInterventions.filter((_,i)=>interventions.includes(i));
 return {notes:[...selected.map(x=>x[0]+': '+x[1]),notes.trim()].filter(Boolean).join('; '),plan:[actions.length?'Selected interventions / plan: '+actions.join(', '):'',plan.trim()].filter(Boolean).join('; ')};
}
function getScore(){let s=visit.scale;if(scales[s])return Object.keys(visit.choices).length===scales[s].length?Object.values(visit.choices).reduce((a,b)=>a+b,0):null;return visit.direct}
let specialistModule=null;
function specialistPanel(){
 if(!specialistModule||!specialistModule.eligible(role,patient()?.months).length)return '';
 return '<details class="specialist-panel"><summary>Formal assessments · optional</summary><p class="quiet">Use the official proforma for the appropriate respondent. Record admission, periodic or discharge results only when indicated; no daily requirement.</p><div id="specialist-entries"></div><button type="button" onclick="addSpecialist()">＋ Add assessment result</button></details>';
}
function addSpecialist(){
 const el=document.querySelector('#specialist-entries');if(!el||el.children.length>=12)return;
 const c=specialistModule.eligible(role,patient()?.months);if(!c.length)return;
 const row=document.createElement('section');row.className='specialist-entry';
 row.innerHTML='<div class="row space"><strong>Assessment</strong><button type="button" onclick="this.closest(\'.specialist-entry\').remove()">Remove</button></div><label>Instrument<select class="specialist-id" onchange="paintSpecialist(this.closest(\'.specialist-entry\'))">'+c.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('')+'</select></label><div class="specialist-fields"></div>';
 el.append(row);paintSpecialist(row);
}
function paintSpecialist(row){
 const c=specialistModule.eligible(role,patient()?.months).find(x=>x.id===row.querySelector('.specialist-id').value);if(!c)return;
 const f=row.querySelector('.specialist-fields');
 f.innerHTML='<div class="specialist-scale-title">'+specialistLabel(c)+'</div><p class="quiet">'+esc(c.recall)+' · '+esc(c.note)+'</p><label>Respondent<select class="specialist-respondent">'+c.respondents.map(x=>'<option>'+esc(x)+'</option>').join('')+'</select></label><label>Assessment context<select class="specialist-context"><option value="">Choose context</option>'+specialistModule.contexts.map(x=>'<option>'+esc(x)+'</option>').join('')+'</select></label><div class="specialist-values">'+(c.count?Array.from({length:c.count},(_,i)=>'<label>Item '+(i+1)+'<select class="specialist-value" onchange="previewSpecialist(this.closest(\'.specialist-entry\'))"><option value="">–</option>'+c.options.map(v=>'<option value="'+v+'">'+v+'</option>').join('')+'</select></label>').join(''):c.fields.map(x=>'<label>'+esc(x.name)+'<input class="specialist-value" type="number" min="'+x.min+'" max="'+x.max+'" step="'+x.step+'" inputmode="decimal" oninput="previewSpecialist(this.closest(\'.specialist-entry\'))"></label>').join(''))+'</div><label class="specialist-confirm"><input type="checkbox" class="specialist-confirmed" onchange="previewSpecialist(this.closest(\'.specialist-entry\'))"> Appropriate official form used; respondent eligibility confirmed</label><p class="specialist-result" aria-live="polite"></p>';
}
function readSpecialist(row){return {id:row.querySelector('.specialist-id').value,respondent:row.querySelector('.specialist-respondent').value,context:row.querySelector('.specialist-context').value,confirmed:row.querySelector('.specialist-confirmed').checked,values:[...row.querySelectorAll('.specialist-value')].map(x=>x.value.trim()===''?null:Number(x.value))}}
function previewSpecialist(row){try{const result=specialistModule.evaluate([readSpecialist(row)],role,patient().months);row.querySelector('.specialist-result').textContent=specialistModule.describe(result)}catch{row.querySelector('.specialist-result').textContent=''}}
function collectSpecialist(){const rows=[...document.querySelectorAll('.specialist-entry')].map(readSpecialist);if(rows.length)specialistModule.evaluate(rows,role,patient().months);return rows}
function caseHistoryPanel(){
 if(role!=='Counsellor')return '';
 const sections=['Informants and referral','Presenting complaints and history of present illness','Biological functioning (sleep, appetite, weight, energy)','Past medical and psychiatric illness','Family history and interaction','Birth, development and academic history','General temperament','Mental status examination','Child’s perspective and impression'];
 return '<details class="specialist-panel"><summary>Case history · optional</summary><p class="quiet">Admission or detailed review. Avoid duplicating identifiers.</p>'+sections.map(s=>'<label>'+esc(s)+'<textarea class="case-history-field" data-title="'+esc(s)+'" maxlength="300" placeholder="Optional findings"></textarea></label>').join('')+'</details>';
}
function collectCaseHistory(){return [...document.querySelectorAll('.case-history-field')].filter(x=>x.value.trim()).map(x=>x.dataset.title+': '+x.value.trim()).join('\n')}

function canEditPatient(p){
 const a=signedAccount;
 if(!p||p.dischargedAt||globalThis.AASHRAY_PREVIEW||!['Doctor','Counsellor','OT','HOD'].includes(a?.role))return false;
 if(a.role!=='Counsellor'||a.counsellorScope==null)return true;
 return p.ward==='OPD'?a.counsellorScope==='OPD':a.counsellorScope==='Ward';
}
function canManageInpatient(p){return canEditPatient(p)&&p.ward!=='OPD'}
function canDischarge(p){return canManageInpatient(p)||!!p&&!p.dischargedAt&&['Doctor','HOD'].includes(signedAccount?.role)}
function dischargeButton(p){return canDischarge(p)?'<button type="button" class="discharge-button" onclick="openDischarge()">'+(p.ward==='OPD'?'Discharge':'Release bed')+'</button>':''}
function patientEditButton(p){return canEditPatient(p)?'<button type="button" class="patient-edit-button" onclick="openPatientEdit()">Edit patient details</button>':''}
let editPatientSnapshot=null;
function openPatientEdit(){
 const p=patient();if(!canEditPatient(p)||visit?.verified)return;
 const d=document.querySelector('#patient-edit-dialog');
 d.querySelector('form').reset();editPatientSnapshot={id:p.id,actor:signedAccount.id,name:p.name,crLast4:p.crLast4,months:p.months,sex:p.sex??null,ward:p.ward};
 d.querySelector('.discharge-patient').textContent=p.name+' · CR '+p.crLast4+' · '+wardName(p.ward)+(p.ward==='OPD'?' · Slot ':' · Bed ')+p.bed;
 d.querySelector('#edit-name').value=p.name;d.querySelector('#edit-new-cr').value=p.crLast4;
 d.querySelector('#edit-age-years').value=Math.floor(p.months/12);d.querySelector('#edit-age-months').value=p.months%12;
 d.querySelector('#edit-sex').value=p.sex||'';d.querySelector('#patient-edit-error').textContent='';
 d.querySelector('button[type=submit]').disabled=false;d.querySelector('.discharge-cancel').disabled=false;d.showModal();
}
async function submitPatientEdit(e){
 e.preventDefault();const d=document.querySelector('#patient-edit-dialog'),snapshot=editPatientSnapshot,p=patient(),btn=d.querySelector('button[type=submit]'),cancel=d.querySelector('.discharge-cancel'),err=d.querySelector('#patient-edit-error');
 if(!snapshot||!canEditPatient(p)||p.id!==snapshot.id||signedAccount?.id!==snapshot.actor||visit?.verified){err.textContent='Patient or account changed. Reopen the patient.';return}
 const get=id=>d.querySelector('#'+id).value.trim();
 const years=Number(get('edit-age-years')),remainder=Number(get('edit-age-months')),months=years*12+remainder;
 const details={name:get('edit-name').toUpperCase(),crLast4:get('edit-new-cr'),months,sex:get('edit-sex')};
 const confirmCr=get('edit-confirm-cr'),samePatient=d.querySelector('#edit-same-patient').checked,reason=get('edit-reason');
 if(!details.name||!/^\d{4}$/.test(details.crLast4)||!/^\d{4}$/.test(confirmCr)||!get('edit-age-years')||!get('edit-age-months')||!Number.isInteger(years)||years<0||!Number.isInteger(remainder)||remainder<0||remainder>11||months>1440||!['M','F'].includes(details.sex)||!samePatient||!reason){err.textContent='Complete the details, reason and identity confirmation.';return}
 if(confirmCr!==snapshot.crLast4){err.textContent='Current CR does not match.';return}
 btn.disabled=true;cancel.disabled=true;
 try{
  await api('patient/edit',{id:snapshot.id,previous:{name:snapshot.name,crLast4:snapshot.crLast4,months:snapshot.months,sex:snapshot.sex},details,reason,confirmCr,samePatient});
  if(signedAccount?.id!==snapshot.actor)return;
  d.close();d.querySelector('form').reset();d.querySelector('.discharge-patient').textContent='';editPatientSnapshot=null;
  // Do not reuse an assessment initialized with the previous age or identity.
  pid=null;visit=null;screen='list';ward=snapshot.ward;bedDirectoryWard=snapshot.ward;
  patients=patients.map(x=>x.id===snapshot.id?{...x,...details,name:details.name.replace(/\s+/g,' ')}:x);
  let refreshed=true;try{await load()}catch{refreshed=false}
  if(signedAccount?.id!==snapshot.actor)return;
  const correctedName=snapshot.ward==='OPD'&&snapshot.name!==details.name.replace(/\s+/g,' ');
  const notice=refreshed?'Patient details corrected. Assessment history preserved.':'Correction saved. Refresh before starting an assessment.';
  render();document.querySelector('#app').insertAdjacentHTML('afterbegin','<p class="discharge-success" role="status">'+notice+(correctedName?' Sync the OPD patient list to update the name. Saved register entries retain their original name.':'')+'</p>');
 }catch(ex){if(signedAccount?.id===snapshot.actor){err.textContent=ex.message;btn.disabled=false}}
 finally{cancel.disabled=false}
}
function canPurgeDischarged(p){return !!p?.dischargedAt&&signedAccount?.role==='HOD'&&!globalThis.AASHRAY_PREVIEW}
function purgeButton(p){return canPurgeDischarged(p)?'<button type="button" class="archive-delete" data-id="'+esc(p.id)+'" onclick="openPurge(this.dataset.id)">Delete permanently</button>':''}
function openPurge(id){const p=archivedPatients.find(x=>x.id===id);if(!canPurgeDischarged(p))return;const d=document.querySelector('#purge-dialog');d.querySelector('form').reset();d.querySelector('.discharge-patient').textContent=p.name+' · '+wardName(p.ward)+' · Bed '+p.bed;d.querySelector('#purge-error').textContent='';d.querySelector('button[type=submit]').disabled=false;d.dataset.admission=p.id;d.showModal()}
async function submitPurge(e){e.preventDefault();const d=document.querySelector('#purge-dialog'),p=archivedPatients.find(x=>x.id===d.dataset.admission),btn=d.querySelector('button[type=submit]'),cancel=d.querySelector('.discharge-cancel'),err=d.querySelector('#purge-error');if(!canPurgeDischarged(p)){err.textContent='Record unavailable';return}const cr=d.querySelector('#purge-cr').value,confirmation=d.querySelector('#purge-word').value,authorized=d.querySelector('#purge-authorized').checked;if(cr!==p.crLast4||confirmation!=='DELETE'||!authorized){err.textContent='Complete all confirmations.';return}btn.disabled=true;cancel.disabled=true;try{await api('purge-discharged',{id:p.id,crLast4:cr,confirmation,authorized});archivedPatients=archivedPatients.filter(x=>x.id!==p.id);records=records.filter(x=>x.id!==p.id);pid=null;visit=null;screen='list';d.close();d.querySelector('form').reset();d.querySelector('.discharge-patient').textContent='';closeStaffProfile();hodReviewData=null;try{await load()}catch{}patientDirectoryTab='archive';render();paintReview();document.querySelector('#app').insertAdjacentHTML('afterbegin','<p class="discharge-success" role="status">Discharged record removed from the active database.</p>')}catch(ex){err.textContent=ex.message;btn.disabled=false}finally{cancel.disabled=false}}
async function reviewClosedOpd(panel){
 if(!panel.open||!canViewArchive())return;
 const actor=signedAccount.id,box=panel.querySelector('div');
 box.textContent='Checking closed records…';
 try{
  const {rows}=await api('opd/closed-review',{});
  if(!panel.isConnected||signedAccount?.id!==actor||!canViewArchive())return;
  const archive=new Map(archivedPatients.filter(p=>p.ward==='OPD').map(p=>[p.id,p]));
  box.innerHTML=rows.length?rows.map(r=>{
   const p=archive.get(r.id);if(!p)return '<p>Refresh to load a changed record.</p>';
   return `<button type="button" data-id="${esc(p.id)}" onclick="history(this.dataset.id)"><strong>${esc(p.name)} · CR ${esc(p.crLast4)}</strong><small>Slot ${esc(p.bed)} · Closed ${esc(clinicalDate(p.dischargedAt))}</small><small>${esc(r.reasons.join(' · '))}</small></button>`;
  }).join(''):'No pending OPD records.';
 }catch(e){if(panel.isConnected)box.textContent=e.message}
}
function renderDischargeArchive(){
 if(!canViewArchive())return '';
 if(!archivedPatients.length)return '<p class="quiet patient-directory-empty">No discharged patients.</p>';
 const followup=archivedPatients.some(p=>p.ward==='OPD')?'<details class="opd-followup" ontoggle="reviewClosedOpd(this)"><summary>OPD follow-up</summary><p>Closed records with incomplete visits, missing counselling details or pending sync. Review only.</p><div role="status"></div></details>':'';
 return followup+'<div class="archive-list">'+archivedPatients.map(p=>`<div class="archive-record"><button type="button" class="archive-patient" data-id="${esc(p.id)}" onclick="history(this.dataset.id)"><span><strong>${esc(p.name)}</strong><small>${esc(wardName(p.ward))} · Bed ${esc(p.bed)} · ${esc(clinicalDate(p.dischargedAt))}</small></span><span aria-hidden="true">›</span></button>${purgeButton(p)}</div>`).join('')+'</div>';
}
function openDischarge(){
 const p=patient();if(!canDischarge(p))return;
 const d=document.querySelector('#discharge-dialog');
 d.querySelector('.discharge-patient').textContent=p.name+' · '+wardName(p.ward)+' · Bed '+p.bed;
 d.querySelector('#discharge-cr').value='';d.querySelector('#discharge-error').textContent='';
 d.querySelector('#discharge-confirmed').checked=false;d.querySelector('#discharge-confirmation-label').hidden=p.ward==='OPD';d.querySelector('#discharge-title').textContent=p.ward==='OPD'?'Confirm OPD discharge':'Release bed';d.querySelector('button[type=submit]').textContent=p.ward==='OPD'?'Discharge patient':'Release bed';
 d.querySelector('button[type=submit]').disabled=false;d.dataset.admission=p.id;d.showModal();
}
async function submitDischarge(e){
 e.preventDefault();const d=document.querySelector('#discharge-dialog'),p=patients.find(x=>x.id===d.dataset.admission),btn=d.querySelector('button[type=submit]'),err=d.querySelector('#discharge-error');
 if(!canDischarge(p)||p.id!==pid){err.textContent='Patient changed. Close and reopen the bed.';return}
 const actor=signedAccount?.id,cr=d.querySelector('#discharge-cr').value;if(cr!==p.crLast4){err.textContent='CR number does not match.';return}
 const confirmedDischarge=d.querySelector('#discharge-confirmed').checked;if(p.ward!=='OPD'&&!confirmedDischarge){err.textContent='Confirm the patient has already been clinically discharged.';return}
 btn.disabled=true;d.querySelector('.discharge-cancel').disabled=true;
 try{await api('discharge',{id:p.id,crLast4:cr,confirmedDischarge});if(signedAccount?.id!==actor)return;patients=patients.filter(x=>x.id!==p.id);bedDirectoryWard=p.ward;visit=null;pid=null;screen='list';d.close();d.querySelector('form').reset();d.querySelector('.discharge-patient').textContent='';try{await load()}catch{}if(signedAccount?.id!==actor)return;render();document.querySelector('#app').insertAdjacentHTML('afterbegin','<p class="discharge-success" role="status">Patient discharged · Bed is now vacant.</p>')}
 catch(e){if(signedAccount?.id===actor){err.textContent=e.message;btn.disabled=false}}
 finally{d.querySelector('.discharge-cancel').disabled=false}
}
function renderVisit(el){let p=patient();if(!visit.verified){el.innerHTML=`<button type="button" class="back-button" onclick="back()">← Back</button>${trendIdentity(p)}${trendCard(p)}<div class="card trend-start"><p class="quiet">Confirm the name and CR at the bedside.</p><div id="err" class="error" role="alert"></div><div class="occupied-actions"><button class="primary" onclick="verify()">${complete(p.id,role)?'Confirm identity to reassess':'Confirm &amp; start assessment'}</button>${patientEditButton(p)}${dischargeButton(p)}</div></div>`;return}
let doctor=role==='Doctor';el.innerHTML=`<button type="button" class="back-button" onclick="back()">← Back</button><div class="card"><div class="row space"><h2>${esc(p.name.toUpperCase())} · Bed ${p.bed}</h2>${pill('gray','In progress')}</div><small>Started ${datefmt(visit.start)} IST · ${demographics(p)} · ${esc(visitRoleLabel(role,p.ward))}</small><div class="formrow"><label for="state">Visit outcome</label><select id="state" onchange="updateOutcome()"><option>Completed</option><option>Unable to assess</option><option>Patient unavailable</option><option>Declined</option></select></div><div id="assessment">${counsellorRegisterFields(p)}${doctor?`<div class="scale-header"><strong id="active-scale">${scaleLabel(visit.scale)}</strong><small id="scale-caption">${visit.scale===scaleFor(p)?'Automatically selected by age':'Clinical fallback'}</small></div>${allowedScales(p.months).length>1?`<details class="scale-fallback"><summary>Change scale if clinically needed</summary><div class="options">${allowedScales(p.months).map(s=>`<button type="button" class="scale-choice" data-scale="${s}" aria-pressed="${s===visit.scale}" onclick="changeScale('${s}')">${scaleLabel(s)}</button>`).join('')}</div><small>FPS-R if unable to use NRS; FLACC if nonverbal/sedated or unable to self-report. NIPS is the neonatal primary scale.</small></details>`:''}<div id="scorefields"></div><div id="scoreout" aria-live="polite"></div>`:role==='OT'?otOptions():counsellorOptions()}${doctor?'':specialistPanel()+caseHistoryPanel()}</div><div class="formrow"><label for="notes">${role!=='Doctor'?'Additional notes (optional) / reason if not assessed':'Findings / reason if not assessed'}</label><textarea id="notes" placeholder="Findings or reason"></textarea></div><div class="formrow"><label for="plan">${role==='OT'?'Additional follow-up / functional goals (optional)':role==='Counsellor'?'Additional follow-up (optional)':'Intervention and follow-up plan'}</label><textarea id="plan" placeholder="Care plan"></textarea></div><div id="err" class="error" role="alert"></div><button class="primary" onclick="save()">Save & finish visit</button></div>`;if(doctor)scoreFields()}
async function verify(){let err=document.querySelector('#err'),btn=document.querySelector('.occupied-actions .primary');btn.disabled=true;try{const p=patient(),profile=getProfile();let v=await api('start',{id:pid,role,...(signedAccount?.role==='HOD'?{clinicalRole:role}:{}),name:p.name,crLast4:p.crLast4,staffName:formatStaffName(profile.name),designation:profile.designation});visit.verified=true;visit.start=v.start;visit.serverId=v.id;render()}catch(e){err.textContent=e.message;btn.disabled=false}}
function back(){if(visit?.verified&&!confirm('Discard this unfinished visit?'))return;visit=null;screen='list';render()}
function changeScale(s){if(!allowedScales(patient().months).includes(s)||s===visit.scale)return;if((Object.keys(visit.choices).length||visit.direct!==null)&&!confirm('Changing scale clears the current pain answers. Continue?'))return;visit.scale=s;visit.choices={};visit.direct=null;document.querySelector('#active-scale').innerHTML=scaleLabel(s);document.querySelector('#scale-caption').textContent=s===scaleFor(patient())?'Automatically selected by age':'Clinical fallback';document.querySelectorAll('.scale-choice').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scale===s)));scoreFields()}
function scoreFields(){let s=visit.scale,el=document.querySelector('#scorefields');el.innerHTML=scales[s]?scales[s].map((a,i)=>`<div class="formrow"><label>${esc(a[0])}</label><div class="options score-options">${a.slice(1).map((v,j)=>`<button type="button" class="${visit.choices[i]===j?'selected':''}" aria-pressed="${visit.choices[i]===j}" onclick="pick(${i},${j})"><strong>${j}</strong><span>${esc(v)}</span></button>`).join('')}</div></div>`).join(''):`${s==='FPS-R'?'<p class="banner">Use the approved FPS-R face chart.</p>':''}<p class="muted">${s==='NRS'?'0 = no pain; 10 = worst pain possible':'Record the score selected using the official FPS-R chart.'}</p><div class="options numeric-score">${(s==='FPS-R'?[0,2,4,6,8,10]:[0,1,2,3,4,5,6,7,8,9,10]).map(n=>`<button type="button" class="${visit.direct===n?'selected':''} score-${color(n)}" aria-pressed="${visit.direct===n}" onclick="pick(-1,${n})">${n}</button>`).join('')}</div>`;let n=getScore();document.querySelector('#scoreout').innerHTML=n===null?'<p class="muted">Select all required responses.</p>':`<p class="row"><span class="score">${n}/${s==='NIPS'?7:10}</span>${pill(color(n),status(n))}</p>`}
function pick(i,n){if(i===-1)visit.direct=n;else visit.choices[i]=n;scoreFields()}
function updateOutcome(){document.querySelector('#assessment').hidden=document.querySelector('#state').value!=='Completed'}
async function save(){let state=document.querySelector('#state').value,done=state==='Completed',score=role==='Doctor'&&done?getScore():null,notes=document.querySelector('#notes').value.trim(),plan=document.querySelector('#plan').value.trim();let err=document.querySelector('#err'),specialistResults=[];if(done&&role!=='Doctor'){try{specialistResults=collectSpecialist();const ch=collectCaseHistory();if(ch)notes=[notes,ch].filter(Boolean).join('\n')}catch(e){err.textContent=e.message;return}}if(done&&role==='Doctor'&&score===null){err.textContent='Complete all required pain score items.';return}if(!done&&!notes){err.textContent='Document the reason assessment was not completed.';return}if(done&&role==='OT'){try{const values=otFields.map((_,i)=>{const v=document.querySelector('input[name="ot-'+i+'"]:checked');return v?Number(v.value):null});const actions=[...document.querySelectorAll('input[name="ot-intervention"]:checked')].map(x=>Number(x.value));({notes,plan}=compileOT(values,actions,notes,plan))}catch(e){err.textContent=e.message;return}}else if(done&&role==='Counsellor'){try{const values=counsellorFields.map((_,i)=>{const v=document.querySelector('input[name="counsellor-'+i+'"]:checked');return v?Number(v.value):null});const actions=[...document.querySelectorAll('input[name="counsellor-intervention"]:checked')].map(x=>Number(x.value));({notes,plan}=compileCounsellor(values,actions,notes,plan))}catch(e){err.textContent=e.message;return}}let opdRegister=null,counsellorDetails=null;if(done&&role==='Counsellor'&&!globalThis.AASHRAY_PREVIEW){try{const p=patient(),detail=collectCounsellorDetails(p);if(p.ward==='OPD')opdRegister=detail;else counsellorDetails=detail}catch(e){err.textContent=e.message;return}}let btn=err.nextElementSibling;btn.disabled=true;try{await api('finish',{visitId:visit.serverId,state,scale:visit.scale,items:visit.choices,direct:visit.direct,notes,plan,specialist:specialistResults,opdRegister,counsellorDetails});visit=null;screen='list';await load();render()}catch(e){err.textContent=e.message;btn.disabled=false}}
function history(id){if(![...roles,'HOD','Resident'].includes(signedAccount?.role)||![...patients,...archivedPatients].some(p=>p.id===id))return;pid=id;screen='history';render()}
function renderHistory(el){let p=patient(),rr=records.filter(r=>r.id===p.id&&(role==='HOD'||r.role===role)),historyRoles=role==='HOD'?roles:[role];let summary=historyRoles.map(r=>{let x=daily(p.id,r);return visitRoleLabel(r,p.ward)+': '+(!x?'Pending':x.state!=='Completed'?x.state:r==='Doctor'?x.scale+' ('+fullPainScale(x.scale)+') '+x.score+'/'+(x.scale==='NIPS'?7:10)+' ('+status(x.score)+')':'Assessment documented')+(x?.notes?' — '+x.notes:'')+(x?.plan?' | Plan: '+x.plan:'')}).join('\n');el.innerHTML=`<button type="button" class="back-button" onclick="screen='list';render()">← Dashboard</button><div class="card"><h2>${esc(p.name.toUpperCase())} · Bed ${p.bed}</h2><small>CR ${esc(p.crLast4)} · ${demographics(p)} · ${esc(wardName(p.ward))}</small><div class="chips" style="margin-top:12px">${historyRoles.map(r=>roleChip(p.id,r)).join('')}</div>${p.dischargedAt?`<p class="quiet">Discharged · ${esc(clinicalDate(p.dischargedAt))} · Read-only history</p>`:`<div class="occupied-actions">${role!=='HOD'?`<button type="button" class="primary journey-start" onclick="begin('${esc(p.id)}')">${complete(p.id,role)?'Reassess':'Start assessment'}</button>`:''}${patientEditButton(p)}${dischargeButton(p)}</div>${role==='HOD'?hodClinicalActions(p):''}`}</div>${trendCard(p)}<div class="card"><h3>Visit log</h3><p class="quiet">Latest first · scroll down for earlier assessments.</p>${visitThread(rr)}<p class="quiet">Elapsed documentation time is not verified bedside contact time.</p></div><div class="card"><h3>Daily care plan · review before use</h3><pre>${esc(summary)}</pre><button onclick="copyPlan()">Copy daily plan</button><span id="copied" class="quiet"></span><textarea id="copytext" hidden>${esc(summary)}</textarea></div>${['Doctor','HOD'].includes(role)?patientSummaryCard(p,rr):''}`}

function summaryDay(value){
 if(!value)return '';
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
 return new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'2-digit'}).format(date);
}
function painCategory(n){return n===0?'no pain (green)':n<=3?'mild pain (amber)':'moderate–severe pain (red)'}
const fullPainScaleNames={'NIPS':'Neonatal Infant Pain Scale','FLACC':'Face, Legs, Activity, Cry, Consolability Scale','FPS-R':'Faces Pain Scale – Revised','NRS':'Numerical Rating Scale'};
function fullPainScale(scale){return fullPainScaleNames[scale]||'Pain scale not recorded'}
function scaleLabel(scale,suffix=''){return '<span class="scale-label"><span class="scale-abbr">'+esc(scale+suffix)+'</span><small class="scale-full">('+esc(fullPainScale(scale))+')</small></span>'}
const specialistNames={distress:['DT','Distress Thermometer (NCCN 1.2025)'],ghq12:['GHQ-12','General Health Questionnaire'],zbi4:['ZBI-4','Zarit Burden Interview – 4-item screen'],zbi12:['ZBI-12','Zarit Burden Interview – 12-item short form'],zbi22:['ZBI-22','Zarit Burden Interview – 22-item revised'],dass21:['DASS-21','Depression, Anxiety and Stress Scale'],cries13:['CRIES-13','Children’s Impact of Event Scale'],sdqself:['SDQ','Strengths and Difficulties Questionnaire – self-report (11–17)'],pedsql:['PedsQL 4.0','Pediatric Quality of Life Inventory'],mfs:['PedsQL MFS','Pediatric Quality of Life Inventory – Multidimensional Fatigue Scale'],cars2:['CARS2-ST','Childhood Autism Rating Scale – Second Edition, Standard Version'],promis29:['PROMIS-29 v2.0','Patient-Reported Outcomes Measurement Information System – adult, retired']};
function specialistLabel(c){const [abbr,name]=specialistNames[c.id]||[c.name,c.name];return '<span class="scale-label"><span class="scale-abbr">'+esc(abbr)+'</span><small class="scale-full">('+esc(name)+')</small></span>'}
function summaryScore(r){return fullPainScale(r.scale)+' — '+recordedPain(r).label+' – '+painCategory(r.score)}
function visitTime(r){return r.end||r.start||''}
function newestVisits(rows){return [...rows].sort((a,b)=>visitTime(b).localeCompare(visitTime(a)))}

function visitElapsedSeconds(v){
 if(!v.start||!v.end)return null;
 const start=Date.parse(v.start),end=Date.parse(v.end);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return null;
 return Math.round((end-start)/1000);
}
function durationText(seconds){
 if(!Number.isFinite(seconds)||seconds<0)return 'Not recorded';
 const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=seconds%60;
 return [h?h+' hr':'',m?m+' min':'',s||(!h&&!m)?s+' sec':''].filter(Boolean).join(' ');
}
function profileVisitDuration(v){const elapsed=visitElapsedSeconds(v);return elapsed===null?(v.start&&Number.isFinite(Date.parse(v.start))&&!v.end?'Not finished':'Not recorded'):durationText(elapsed)}
function profileVisitTiming(v){
 const start=v.start&&Number.isFinite(Date.parse(v.start))?v.start:null,end=v.end&&Number.isFinite(Date.parse(v.end))?v.end:null;
 const differentDay=start&&end&&summaryDay(start)!==summaryDay(end);
 const time=t=>t?datefmt(t):'Not recorded';
 const when=(start?summaryDay(start)+' · ':'')+time(start)+' – '+(differentDay?summaryDay(end)+' · ':'')+(end?time(end):v.end?'Not recorded':'Not finished');
 return '<p class="profile-visit-timing">'+esc(when)+' IST</p>';
}

// Compare completed visit documentation durations only with the staff member's own recorded mean.
function profileTimingBaseline(summary){
 const count=summary?.timedCompleted,average=summary?.averageSeconds;
 return {count:Number.isInteger(count)&&count>=0?count:0,average:Number.isFinite(average)&&average>=0?average:null};
}
function isMinimalVisit(v,baseline){
 const elapsed=visitElapsedSeconds(v);
 return v.state==='Completed'&&elapsed!==null&&baseline?.count>=5&&Number.isFinite(baseline.average)&&baseline.average>0&&elapsed<baseline.average/2;
}
function profileAverageHtml(baseline){
 const {count,average}=baseline;
 return '<div class="profile-average"><small>Avg. time / visit</small><strong>'+esc(average===null?'—':durationText(Math.round(average)))+'</strong><small>'+count+' completed '+(count===1?'visit':'visits')+'</small></div>';
}
function visitThread(rows,showPatient=false,baseline=null){
 if(!rows.length)return '<p class="quiet">No visits recorded yet.</p>';
 return '<ol class="visit-thread" aria-label="Visit history, latest first">'+newestVisits(rows).map((v,i)=>{
  const pain=recordedPain(v),tone=pain?.tone||'pending',date=summaryDay(visitTime(v))||summaryDay(v.day)||'Date not recorded';
  const elapsed=visitElapsedSeconds(v);
  const staff=(v.staff||'').replace(/ \(self-reported demo [^)]+\)$/,'');
  return `<li class="thread-item thread-${tone}"><div class="thread-date">${esc(date)}${i===0?' · Latest':''}</div><article class="thread-card"><div class="thread-head"><div><strong>${esc(visitRoleLabel(v.role,v.ward||[...patients,...archivedPatients].find(p=>p.id===v.id)?.ward))}</strong>${staff?`<small>${esc(formatStaffName(staff,v.role))}</small>`:''}${showPatient?`<small class="profile-patient-name">${esc(v.name)}</small><small class="profile-visit-meta">${esc(wardName(v.ward))} · Bed ${esc(v.bed)} · <span class="profile-duration-text${isMinimalVisit(v,baseline)?' minimal-duration':''}">Duration: ${esc(profileVisitDuration(v))}${isMinimalVisit(v,baseline)?' · Minimal time':''}</span></small>`:''}</div><span class="thread-state">${esc(v.state||'Unfinished')}</span></div>${pain?`<div class="thread-score"><strong>${pain.label}</strong><span>${scaleLabel(v.scale)}<small>${esc(painCategory(v.score))}</small></span></div>`:''}${showPatient?profileVisitTiming(v):`<p class="thread-time">${v.start?datefmt(v.start)+' IST':'Start not recorded'}${v.end?' – '+datefmt(v.end)+' IST':''}${Number.isFinite(elapsed)&&elapsed>=0?' · '+elapsed+' s':''}</p>`}${counsellorDetailsHistory(v)}${v.notes?`<p class="thread-note"><strong>Findings:</strong> ${esc(v.notes)}</p>`:''}${v.plan?`<p class="thread-note"><strong>Plan:</strong> ${esc(v.plan)}</p>`:''}</article></li>`;
 }).join('')+'</ol>';
}
function clinicalDate(value){
 if(!value)return '';
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
 return summaryDay(value);
}
function summaryDemographics(p){
 const years=Math.floor(p.months/12),months=p.months%12;
 const a=Number.isInteger(p.months)&&p.months>=0?(years?(years+'-year'+(months?' '+months+'-month':'')+'-old'):(p.months===0?'under 1 month old':p.months+'-month-old')):'';
 return [a,p.sex==='M'?'male':p.sex==='F'?'female':''].filter(Boolean).join('/');
}
function clinicalScore(r){return fullPainScale(r.scale)+' '+recordedPain(r).label+' ('+(r.score===0?'no pain':r.score<=3?'mild pain':'moderate to severe pain')+')'}
function buildPatientSummary(p,allRecords,today,dischargePlanned=false){
 const doctor=allRecords.filter(r=>r.id===p.id&&r.role==='Doctor'&&r.day).slice().sort((a,b)=>a.day.localeCompare(b.day)||String(a.end||'').localeCompare(String(b.end||'')));
 const valid=doctor.filter(r=>recordedPain(r)),first=valid[0],last=valid.at(-1),admitted=clinicalDate(p.admittedAt),dem=summaryDemographics(p);
 const intro='The patient '+p.name+(p.crLast4?', CR number '+p.crLast4:'')+(dem?', '+dem:'')+', was admitted to the '+wardName(p.ward)+(admitted?' on '+admitted:'');
 const parts=[];
 if(first&&clinicalDate(first.day)===admitted)parts.push(intro+' with an initial documented pain profile of '+clinicalScore(first)+'.');
 else{parts.push(intro+'.');parts.push(first?'The initial documented pain profile on '+clinicalDate(first.day)+' was '+clinicalScore(first)+'.':'No completed pain score has been documented.')}
 for(const r of doctor){
  if(r===first)continue;
  parts.push('On '+clinicalDate(r.day)+', '+(recordedPain(r)?'the pain score was '+clinicalScore(r):'pain assessment was '+(r.state||'not completed').toLowerCase()+' with no valid score')+'.');
 }
 if(last){
  const latestEvent=doctor.at(-1),date=clinicalDate(last.day);
  if(p.dischargedAt)parts.push('Finally, the patient was discharged on '+(clinicalDate(p.dischargedAt)||'the documented discharge date')+' with the last documented pain score of '+clinicalScore(last)+' on '+date+'.');
  else if(dischargePlanned)parts.push('Finally, the patient is being discharged with the last documented pain score of '+clinicalScore(last)+' on '+date+'.');
  else parts.push('At the latest documented assessment on '+date+', the pain score was '+clinicalScore(last)+'.');
  if(!p.dischargedAt&&!dischargePlanned&&(last.day!==today||latestEvent!==last))parts.push('No more recent valid pain score has been documented.');
 }else if(p.dischargedAt)parts.push('The patient was discharged on '+(clinicalDate(p.dischargedAt)||'the documented discharge date')+' without a documented pain score.');
 else if(dischargePlanned)parts.push('The patient is being discharged without a documented pain score.');
 return {text:parts.join(' ').replace(/\s+/g,' ').trim(),first,last};
}
function patientSummaryCard(p,rr){
 const s=buildPatientSummary(p,rr,demoDay);
 const chip=r=>r?'<span class="summary-pain-chip pain-'+recordedPain(r).tone+'">'+scaleLabel(r.scale,' '+recordedPain(r).label)+'</span>':'<span class="summary-pain-chip pain-pending">Not recorded</span>';
 return '<section class="card patient-summary-card"><h3>Patient summary</h3><div class="summary-course"><div><small>Initial documented pain</small>'+chip(s.first)+'</div><span class="summary-arrow" aria-hidden="true">→</span><div><small>Latest recorded pain</small>'+chip(s.last)+'</div></div>'+(!p.dischargedAt?'<label class="summary-discharge-option"><input type="checkbox" id="summary-discharge" onchange="updateSummaryWording()"> Prepare discharge summary</label>':'')+'<p id="summary-paragraph" class="patient-summary-text">'+esc(s.text)+'</p><button type="button" class="primary summary-copy" onclick="copyPatientSummary()">Copy patient summary</button><p id="summary-copy-status" class="quiet" role="status"></p><textarea id="summary-copytext" readonly hidden aria-label="Patient summary for manual copying">'+esc(s.text)+'</textarea></section>';
}
function updateSummaryWording(){
 if(!['Doctor','HOD'].includes(signedAccount?.role))return;
 const p=patient();if(!p)return;
 const checked=!!document.querySelector('#summary-discharge')?.checked;
 const s=buildPatientSummary(p,records,demoDay,checked);
 document.querySelector('#summary-paragraph').textContent=s.text;
 document.querySelector('#summary-copytext').value=s.text;
 document.querySelector('#summary-copy-status').textContent='';
}
async function copyPatientSummary(){
 const t=document.querySelector('#summary-copytext'),msg=document.querySelector('#summary-copy-status');
 try{await navigator.clipboard.writeText(t.value);msg.textContent='Patient summary copied.'}
 catch{t.hidden=false;t.focus();t.select();msg.textContent='Select and copy the summary manually.'}
}

async function copyPlan(){let t=document.querySelector('#copytext');try{await navigator.clipboard.writeText(t.value);document.querySelector('#copied').textContent=' Copied';}catch{t.hidden=false;t.select();document.querySelector('#copied').textContent=' Select and copy the text manually.'}}
function clearSessionView(){document.querySelector('#opd-yesterday')?.remove();wardOpdExpanded=false;patientDirectoryTab='active';resetPatientSearch();opdClosure=null;editPatientSnapshot=null;const ed=document.querySelector('#patient-edit-dialog');if(ed){if(ed.open)ed.close();ed.querySelector('form').reset();ed.querySelector('.discharge-patient').textContent='';ed.querySelector('#patient-edit-error').textContent='';}analysisOpenKeys.clear();analysisTab='overview';analysisPeriod='today';analysisWard='All wards';analysisChildFilter='all';resetInbox();const pd=document.querySelector('#purge-dialog');if(pd){if(pd.open)pd.close();pd.querySelector('form').reset();pd.querySelector('.discharge-patient').textContent='';delete pd.dataset.admission;}const dd=document.querySelector('#discharge-dialog');if(dd?.open)dd.close();closeStaffProfile();closeStaffAccounts();staffRequest++;staffBusy=false;staffLoaded=false;staffError='';lastRenew=0;presenceVerifiedAt=0;patients=[];archivedPatients=[];records=[];wards=[];beds=[];visit=null;pid=null;registrationBed=null;bedDirectoryWard=null;patientSortMode='all';patientDirectoryTab='active';screen='list';staffList=[];paintStaffAccounts();hodReviewData=null;hodReviewError='';document.querySelector('#tabs').innerHTML='';document.querySelector('#staff-caption').textContent='';paintReview();const d=document.querySelector('#settings-dialog');if(d.open)d.close()}
// A remembered designation is a navigation preference, never authorization.
const onboardingKey='aashray.staff.role.v1';
function rememberedRole(){try{const r=localStorage.getItem(onboardingKey);return Object.hasOwn(roleNames,r)?r:null}catch{return null}}
function rememberRole(r){if(!Object.hasOwn(roleNames,r))return;try{localStorage.setItem(onboardingKey,r)}catch{}}
let onboardingRole=entryRole==='Resident'?'Resident':rememberedRole()||entryRole||null;
function chooseOnboardingRole(r){if(!Object.hasOwn(roleNames,r)||signedAccount)return;onboardingRole=r;rememberRole(r);signupMode=true;showLogin()}
function changeOnboardingRole(){if(signedAccount)return;try{localStorage.removeItem(onboardingKey)}catch{}onboardingRole=null;signupMode=false;showLogin()}
function showLogin(message='',notice=false){resetInbox();paintHodWorkspace(null);
 document.querySelector('.account-settings').hidden=true;paintReview();paintStaffAccounts();
 document.title='AASHRAY';
 const el=document.querySelector('#app');
 if(signupMode&&onboardingRole==='Counsellor')onboardingRole=null;
 if(!onboardingRole){
  el.innerHTML=`<section class="card login-card onboarding-card"><h2>Who are you?</h2><p class="quiet">Select your professional role. We will remember it on this device.</p><div class="onboarding-roles">${[['Doctor','Pain & comfort'],['OT','Mobility & function'],['OPDCounsellor','Outpatient psychosocial care'],['WardCounsellor','Inpatient psychosocial care'],['HOD','Supervision & approvals'],['Resident','View patient pain status']].map(([r,hint])=>`<button type="button" onclick="chooseOnboardingRole('${r}')"><strong>${roleNames[r]}</strong><small>${hint}</small></button>`).join('')}</div></section>`;return;
 }
 const r=onboardingRole;
 el.innerHTML=`<section class="card login-card onboarding-card"><div class="row space"><span class="onboarding-role">${roleNames[r]}</span><button type="button" class="role-change" onclick="changeOnboardingRole()">Change role</button></div><h2>${signupMode?'Register yourself':'Sign in'}</h2><p class="quiet">${signupMode?(r==='HOD'?'One-time administrator approval required.':'One-time registration · HOD approval required.'):'Use your approved AASHRAY staff account.'}</p><form onsubmit="submitAuth(event)">${signupMode?`<div class="formrow"><label for="login-name">Full name</label><input id="login-name" maxlength="95" required oninput="upperInput(this)" placeholder="FULL NAME" autocomplete="name"></div>`:''}<div class="formrow"><label for="login-user">Username</label><input id="login-user" required maxlength="32" autocapitalize="none" autocomplete="username" placeholder="Your username" pattern="[a-zA-Z0-9][a-zA-Z0-9._-]{1,31}"></div><div class="formrow"><label for="login-pin">Four-digit PIN</label><input id="login-pin" type="password" inputmode="numeric" pattern="[0-9]{4}" minlength="4" maxlength="4" required autocomplete="${signupMode?'new-password':'current-password'}" placeholder="••••">${signupMode?'':'<button type="button" class="login-switch" onclick="useExistingPassword(this)">Previously registered with a password?</button>'}</div><p id="login-error" class="${notice?'onboarding-notice':'error'}" role="status">${esc(message)}</p><button class="primary" type="submit">${signupMode?'Request approval':'Sign in'}</button></form><button type="button" class="login-switch" onclick="signupMode=!signupMode;showLogin()">${signupMode?'Already registered? Sign in':'New user? Register'}</button></section>`;
}
function useExistingPassword(button){const el=document.querySelector('#login-pin');el.removeAttribute('pattern');el.removeAttribute('minlength');el.maxLength=128;el.inputMode='text';el.placeholder='Existing password';el.value='';document.querySelector('label[for="login-pin"]').textContent='Existing password';button.hidden=true;el.focus()}
async function submitAuth(e){
 e.preventDefault();const btn=e.currentTarget.querySelector('button[type=submit]'),err=document.querySelector('#login-error');btn.disabled=true;
 const username=document.querySelector('#login-user').value,pin=document.querySelector('#login-pin').value;
 try{if(signupMode){const r=onboardingRole;if(!Object.hasOwn(roleNames,r))throw Error('Select your role');await api('auth/signup',{username,pin,role:baseRole(r),counsellorScope:onboardingScope(r),name:formatStaffName(document.querySelector('#login-name').value,baseRole(r)),designation:roleNames[r]});rememberRole(r);signupMode=false;showLogin(r==='HOD'?'Registration received. Await administrator approval, then sign in.':'Registration received. Await HOD approval, then sign in.',true);document.querySelector('#login-user').value=username}else{const d=await api('auth/login',{username,pin});await enterAccount(d.account)}}catch(e){err.className=e.message==='Account awaiting approval'?'onboarding-notice':'error';err.textContent=e.message==='Account awaiting approval'?'Your account is awaiting approval. Sign in after approval.':e.message;btn.disabled=false}
}
async function enterAccount(a){signedAccount=a;role=a.role;onboardingRole=a.role==='Counsellor'?(a.counsellorScope==='OPD'?'OPDCounsellor':a.counsellorScope==='Ward'?'WardCounsellor':'Counsellor'):a.role;rememberRole(onboardingRole);authReady=true;screen='list';ward='All wards';bedDirectoryWard=null;patientDirectoryTab='active';patientSortMode='all';presenceVerifiedAt=0;document.querySelector('.account-settings').hidden=false;paintReview();paintStaffAccounts();sendPresence();paintInboxBadge();pollInbox();try{if(location.pathname!=='/')history.replaceState(null,'','/')}catch{}try{await load();render();if(role==='HOD'){fetchReview(true);loadStaff()}}catch(e){if(signedAccount){document.querySelector('#app').textContent='Unable to load dashboard: '+e.message;document.querySelector('#app').insertAdjacentHTML('beforeend','<p><button onclick="location.reload()">Retry</button></p>')}}}
async function logoutStaff(){if(!confirm(visit?'Sign out and leave unfinished visit?':'Sign out of AASHRAY on this device?'))return;try{await api('auth/logout',{});signedAccount=null;clearSessionView();signupMode=false;showLogin()}catch(e){alert(e.message)}}
function showAccountSettings(){if(!signedAccount)return;if(globalThis.AASHRAY_PREVIEW){const d=document.querySelector('#settings-dialog');d.querySelector('form').innerHTML='<div class="row space"><h2>Demo settings</h2><button type="button" onclick="document.querySelector(\'#settings-dialog\').close()">×</button></div><p class="quiet">Sample data only. Refresh the page to reset all sample entries.</p><button type="button" onclick="if(confirm(\'Reset all sample data?\'))location.reload()">Reset demonstration</button>';if(!d.open)d.showModal();return}const d=document.querySelector('#settings-dialog');d.querySelector('form').innerHTML=`<div class="row space"><h2>My account</h2><button type="button" aria-label="Close settings" onclick="document.querySelector('#settings-dialog').close()">×</button></div><p><strong>${esc(formatStaffName(signedAccount.name))}</strong><br>${esc(signedAccount.username)} · ${esc(signedAccount.designation)}</p><p class="quiet">Stay signed in on this personal device. Access renews automatically with regular use.</p>${signedAccount.role==='Doctor'?`<div class="overview-setting"><strong>Dashboard layout</strong><p class="quiet">Overview uses your existing Doctor access only.</p><button type="button" onclick="setDoctorOverview(${!doctorOverviewEnabled()})">${doctorOverviewEnabled()?'Switch to rounds':'Use clinical overview'}</button></div>`:''}<div class="settings-signout"><button type="button" onclick="logoutStaff()">Sign out</button></div>`;if(!d.open)d.showModal()}

let staffLoaded=false,staffBusy=false,staffRequest=0;
function staffBadge(account,list){
 const visible=account?.role==='HOD';
 return {visible,count:visible?list.filter(s=>s.status==='pending').length:0};
}
function staffPresenceDot(s,unavailable=false){
 const online=!unavailable&&s.status==='approved'&&s.online===1;
 return online?'<span class="staff-presence online" role="img" aria-label="Online · recently active" title="Online · recently active"></span>':'';
}
function staffPanel(){
 if(signedAccount?.role!=='HOD')return '';
 const pending=staffBadge(signedAccount,staffList).count;
 const groups=[['Pending approval','pending'],['Approved staff','approved'],['Revoked accounts','revoked'],['Removed users · history only','removed'],['Developer','developer']];
 return `<div class="staff-panel"><div class="row space staff-panel-top"><strong>${staffLoaded?pending+' pending approval':'Checking accounts…'}</strong><button type="button" onclick="loadStaff(true)">Refresh</button></div><div class="staff-presence-legend"><span><i class="staff-presence online" aria-hidden="true"></i> Online</span><small>Green dot: recent app activity · 2 min</small></div>${staffError?`<p class="error" role="alert">${esc(staffError)}</p>`:''}${groups.map(([label,status])=>{const rows=staffList.filter(s=>status==='developer'?isDeveloperAccount(s):s.status===status&&!isDeveloperAccount(s));return rows.length?`<h3>${label} · ${rows.length}</h3>${rows.map(s=>`<div class="staff-row"><button type="button" class="staff-profile-link" data-account="${esc(s.id)}" onclick="openStaffProfile(this.dataset.account)"><strong class="staff-presence-name">${esc(developerDisplayName(s,formatStaffName(s.name,s.role)))}${isDeveloperAccount(s)?' <span class="staff-developer-label">(Developer)</span>':''} ${staffPresenceDot(s,!!staffError)}</strong><small>${esc(s.username)} · ${esc(isDeveloperAccount(s)?'App development · '+s.status:staffRoleLabel(s))}</small><small class="profile-hint">${s.role==='Resident'||isDeveloperAccount(s)?'View account ›':'View work ›'}</small></button>${s.status==='removed'?'<small class="removed-label">Removed</small>':`<div class="staff-row-actions"><button type="button" data-account="${esc(s.id)}" onclick="staffAction(this.dataset.account,'${s.status==='approved'?'revoked':'approved'}')">${s.status==='approved'?'Revoke':'Approve'}</button><button type="button" class="remove-user" data-account="${esc(s.id)}" onclick="staffAction(this.dataset.account,'removed')">Remove</button></div>`}</div>`).join('')}`:''}).join('')}${staffLoaded&&!staffList.length?'<p class="quiet">No staff accounts yet.</p>':''}</div>`;
}
function paintStaffAccounts(){
 paintDashboardPresence();
 const button=document.querySelector('#staff-shortcut'),badge=document.querySelector('#staff-pending-count'),d=document.querySelector('#staff-accounts-dialog'),el=document.querySelector('#staff-accounts-content');
 const state=staffBadge(signedAccount,staffList);
 button.hidden=!state.visible;badge.hidden=!state.count;badge.textContent=String(state.count);
 button.title=button.getAttribute('aria-label')||'Staff accounts';
 const label=state.visible?(staffError?'Staff accounts: refresh unavailable':staffLoaded?'Staff accounts: '+state.count+' pending approval':'Staff accounts: checking'):'Staff accounts';
 button.title=label;button.setAttribute('aria-label',label);
 if(!state.visible){if(d.open)d.close();el.innerHTML='';return}
 if(d.open)el.innerHTML=staffPanel();
}
function openStaffAccounts(){if(signedAccount?.role!=='HOD')return;const d=document.querySelector('#staff-accounts-dialog');if(!d.open)d.showModal();paintStaffAccounts();loadStaff(true)}
function closeStaffAccounts(){const d=document.querySelector('#staff-accounts-dialog');if(d.open)d.close();document.querySelector('#staff-accounts-content').innerHTML=''}

let profileRequest=0;
function counsellorAreaControls(p){
 if(p.role!=='Counsellor'||p.status==='removed'||signedAccount?.role!=='HOD')return '';
 const note=p.counsellorScope?'Change area only if the staff assignment changes.':'Existing account: assign OPD or Ward. Existing access remains until assignment.';
 return '<div class="counsellor-area"><strong>Counselling area</strong><small>'+note+'</small><div class="row">'+['OPD','Ward'].map(scope=>'<button type="button" data-account="'+esc(p.id)+'" data-scope="'+scope+'" aria-pressed="'+(p.counsellorScope===scope)+'" '+(p.counsellorScope===scope?'disabled ':'')+'onclick="assignCounsellorArea(this.dataset.account,this.dataset.scope)">'+scope+' Counsellor</button>').join('')+'</div></div>';
}
async function assignCounsellorArea(id,scope){
 if(signedAccount?.role!=='HOD'||!['OPD','Ward'].includes(scope))return;
 if(!confirm('Assign this counsellor to '+scope+'? They will sign in again and can access only that area. Previous records remain unchanged.'))return;
 try{await api('auth/staff-scope',{id,scope});await loadStaff(true);await openStaffProfile(id)}catch(e){alert(e.message)}
}
function staffProfileHtml(d){
 const p=d.profile,s=d.summary,baseline=profileTimingBaseline(s);
 return `<div class="staff-profile-head"><div class="staff-profile-identity"><h3>${esc(developerDisplayName(p,formatStaffName(p.name,p.role)))}${isDeveloperAccount(p)?' <span class="staff-developer-label">(Developer)</span>':''}</h3><small>${esc(p.username)} · ${esc(staffRoleLabel(p))} · ${esc(p.status)}</small><p class="quiet">Staff supervision · ${esc(summaryDay(d.day))}</p></div>${profileAverageHtml(baseline)}</div>${counsellorAreaControls(p)}<div class="profile-stats"><div><strong>${s.completed}</strong><small>Visits today</small></div><div><strong>${s.patients}</strong><small>Patients today</small></div><div><strong>${s.visits}</strong><small>Total visits started</small></div></div><h3>Visit history</h3><p class="quiet">Latest 100 visits · average uses all valid completed visits retained for this staff account. Each completed assessment counts once, including reassessments. ${baseline.count>=5?'Minimal time: less than half the personal average.':'Minimal-time highlights begin after five valid completed visits.'} Recorded start-to-save time may differ from actual bedside contact time; a short visit alone does not establish poor care.</p>${visitThread(d.visits,true,baseline)}<h3>Patient registrations · ${s.registrations}</h3>${d.registrations.length?d.registrations.map(r=>`<div class="profile-registration"><strong>${esc(r.name)}</strong><small>${esc(wardName(r.ward))} · ${esc(r.bed)} · ${esc(summaryDay(r.time))} · ${datefmt(r.time)} IST</small></div>`).join(''):'<p class="quiet">No registrations yet.</p>'}<p class="quiet">Older self-reported records are not automatically attributed to this account.</p>`;
}
async function openStaffProfile(accountId){
 if(signedAccount?.role!=='HOD')return;
 const target=staffList.find(s=>s.id===accountId);if(!target)return;
 const request=++profileRequest,actor=signedAccount.id,d=document.querySelector('#staff-profile-dialog'),el=document.querySelector('#staff-profile-content');el.textContent='Loading profile…';if(!d.open)d.showModal();
 try{const data=await api('auth/staff-profile',{id:target.id});if(request===profileRequest&&signedAccount?.id===actor&&d.open)el.innerHTML=staffProfileHtml(data)}catch(e){if(request===profileRequest&&signedAccount?.id===actor&&d.open)el.textContent=e.message}
}
function closeStaffProfile(){profileRequest++;const d=document.querySelector('#staff-profile-dialog');if(d.open)d.close();document.querySelector('#staff-profile-content').textContent=''}
let renewBusy=false,lastRenew=0;
let presenceBusy=false,presenceVerifiedAt=0;
function rolePresenceState(label,list,loaded,error){
 const matches=list.filter(s=>s.status==='approved'&&!isDeveloperAccount(s)&&(label==='Doctor'?s.role==='Doctor':label==='Occupational Therapist'?s.role==='OT':s.role==='Counsellor'&&s.counsellorScope===(label==='OPD Counsellor'?'OPD':'Ward')));
 if(!loaded||error)return {online:false,label:'Activity status unavailable'};
 if(!matches.length)return {online:false,label:'No approved staff assigned'};
 const online=matches.some(s=>s.online===1);
 return {online,label:online?'At least one assigned staff member recently active':'No assigned staff recently active'};
}
function presenceDotHtml(state){return state.online?'<span class="staff-presence online" role="img" aria-label="'+esc(state.label)+'" title="'+esc(state.label)+'"></span>':''}
function rolePresenceHtml(label){
 if(signedAccount?.role!=='HOD'||globalThis.AASHRAY_PREVIEW)return '';
 const state=rolePresenceState(label,staffList,staffLoaded,staffError);
 return '<button type="button" class="role-presence-action" data-presence-role="'+esc(label)+'" '+(state.online?'':'hidden ')+'onclick="openStaffAccounts()" aria-label="'+esc(label)+' activity: open staff accounts">'+presenceDotHtml(state)+'</button>';
}
function personalPresenceHtml(){
 const online=presenceVerifiedAt>0&&Date.now()-presenceVerifiedAt<120000;
 return presenceDotHtml({online,label:online?'Online · recently active':'Offline · no recent check-in'});
}
function paintDashboardPresence(){
 const personal=document.querySelector('#personal-presence');if(personal)personal.innerHTML=signedAccount?personalPresenceHtml():'';
 if(signedAccount?.role==='HOD')document.querySelectorAll('[data-presence-role]').forEach(el=>{const state=rolePresenceState(el.dataset.presenceRole,staffList,staffLoaded,staffError);el.hidden=!state.online;el.innerHTML=presenceDotHtml(state)});
}
async function sendPresence(){
 if(!signedAccount||document.hidden||presenceBusy||globalThis.AASHRAY_PREVIEW)return;
 const actor=signedAccount.id;presenceBusy=true;
 try{await api('auth/presence',{});if(signedAccount?.id===actor)presenceVerifiedAt=Date.now()}catch{}finally{presenceBusy=false;paintDashboardPresence()}
}
async function renewSession(){
 if(!signedAccount||renewBusy||document.hidden||Date.now()-lastRenew<3600000)return;
 const actor=signedAccount.id;renewBusy=true;
 try{const d=await api('auth/session',{});if(signedAccount?.id!==actor)return;if(!d.account||d.account.id!==actor){signedAccount=null;clearSessionView();showLogin('Access expired or revoked. Sign in again.')}else lastRenew=Date.now()}catch{}finally{renewBusy=false}
}
async function loadStaff(force=false){
 if(signedAccount?.role!=='HOD'||(!force&&(staffBusy||document.hidden)))return;
 const id=signedAccount.id,request=++staffRequest;staffBusy=true;
 try{const d=await api('auth/staff',{});if(signedAccount?.id!==id||request!==staffRequest)return;const changed=!staffLoaded||!!staffError||JSON.stringify(staffList)!==JSON.stringify(d.staff);staffList=d.staff;staffLoaded=true;staffError='';if(changed||force){paintStaffAccounts();if(screen==='analysis'&&signedAccount?.role==='HOD')render()}}
 catch(e){if(signedAccount?.id===id&&request===staffRequest){staffError=e.message;paintStaffAccounts()}}
 finally{if(request===staffRequest)staffBusy=false}
}
async function staffAction(accountId,status){if(signedAccount?.role!=='HOD')return;const s=staffList.find(x=>x.id===accountId);if(!s||s.status==='removed')return;const prompt=status==='removed'?'Remove '+s.name+'? Their access will end immediately. Past assessments and audit history will be preserved. This cannot be undone from the app.':(status==='approved'?'Approve ':'Revoke ')+s.name+'?';if(!confirm(prompt))return;try{await api('auth/staff-action',{id:s.id,status});await loadStaff(true)}catch(e){alert(e.message)}}

// Private staff inbox: state is held in memory and cleared at sign-out.
let mailbox='inbox',mailUnread=0,mailPollBusy=false,mailEpoch=0,mailViewRequest=0,mailContacts=[],mailItems=[],mailOffset=0,mailMore=false,mailSending=false,mailDraft=null,mailRecipients=new Set(),mailContactRequest=0,mailPresenceKnown=false;
function inboxEnabled(){return !!signedAccount&&signedAccount.role!=='Resident'&&!globalThis.AASHRAY_PREVIEW}
function paintInboxBadge(){
 const b=document.querySelector('#inbox-button'),n=document.querySelector('#inbox-count');if(!b||!n)return;
 const visible=inboxEnabled();b.hidden=!visible;n.hidden=!visible||mailUnread===0;n.textContent=mailUnread>99?'99+':String(mailUnread);
 b.setAttribute('aria-label',mailUnread?'Inbox, '+mailUnread+' unread messages':'Inbox');b.title=mailUnread?'Inbox · '+mailUnread+' unread':'Inbox';
}
function resetInbox(){
 mailEpoch++;mailViewRequest++;mailContactRequest++;mailRecipients=new Set();mailPresenceKnown=false;mailPollBusy=false;mailSending=false;mailUnread=0;mailContacts=[];mailItems=[];mailOffset=0;mailMore=false;mailDraft=null;mailbox='inbox';
 const d=document.querySelector('#inbox-dialog');if(d?.open)d.close();
 const form=document.querySelector('#inbox-compose');if(form){form.reset();form.querySelector('#message-body').readOnly=false;form.hidden=true;form.querySelector('#message-recipient-field').disabled=false;form.querySelector('button[type=submit]').disabled=false;const list=document.querySelector('#message-recipients');if(list)list.textContent=''}
 for(const id of ['inbox-content','inbox-error','inbox-online-count']){const el=document.getElementById(id);if(el)el.textContent=''}
 paintInboxBadge();
}
async function pollInbox(){
 if(!inboxEnabled()||document.hidden||mailPollBusy)return;
 const epoch=mailEpoch,actor=signedAccount.id;mailPollBusy=true;
 try{const d=await api('auth/messages/count',{});if(mailEpoch===epoch&&signedAccount?.id===actor){mailUnread=Number.isInteger(d.unread)&&d.unread>=0?d.unread:0;paintInboxBadge()}}catch{}finally{if(mailEpoch===epoch)mailPollBusy=false}
}
function inboxError(message=''){const el=document.querySelector('#inbox-error');if(el)el.textContent=message}
function paintMailboxTabs(){for(const box of ['inbox','sent','compose'])document.querySelector('#inbox-tab-'+box).setAttribute('aria-pressed',String(box===mailbox))}
function openInbox(){
 if(!inboxEnabled())return;
 const d=document.querySelector('#inbox-dialog');if(!d.open)d.showModal();
 document.querySelector('#inbox-online-count').textContent='Checking online staff…';document.querySelector('#inbox-online-count').classList.remove('has-online');
 selectMailbox('inbox');pollInbox();refreshMessageContacts();
}
function closeInbox(){
 if(mailSending)return;
 const d=document.querySelector('#inbox-dialog');if(d.open)d.close();mailViewRequest++;mailContactRequest++;
}
function messagePerson(name,r,scope){return formatStaffName(name,r)+' · '+staffRoleLabel({role:r,counsellorScope:scope})}
function messageTime(t){const d=new Date(t);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hour12:true}).format(d)+' IST':''}
function renderMailbox(){
 const el=document.querySelector('#inbox-content');if(mailbox==='compose')return;
 const inbox=mailbox==='inbox';
 el.innerHTML='<div class="inbox-list-tools"><small>'+(inbox?'Received messages':'Sent messages')+'</small><button type="button" onclick="selectMailbox(mailbox)">Refresh</button></div>'+
 (mailItems.length?mailItems.map(m=>{
  const unread=inbox&&!m.readAt,person=inbox?messagePerson(m.senderName,m.senderRole,m.senderScope):messagePerson(m.recipientName,m.recipientRole,m.recipientScope);
  return '<article class="inbox-message'+(unread?' unread':'')+'"><div class="inbox-message-head"><strong>'+esc(person)+'</strong>'+(unread?'<span class="inbox-new">New</span>':'')+'</div><small>'+esc(messageTime(m.sentAt))+'</small><p class="inbox-message-body">'+esc(m.body)+'</p>'+(inbox?'<div class="inbox-message-actions">'+(unread?'<button type="button" data-message="'+esc(m.id)+'" onclick="markMessageRead(this.dataset.message)">Mark read</button>':'')+'<button type="button" data-message="'+esc(m.id)+'" onclick="replyMessage(this.dataset.message)">Reply</button></div>':'<small class="inbox-delivery">'+(m.readAt?'Read':'Sent')+'</small>')+'</article>';
 }).join(''):'<p class="quiet inbox-empty">No '+(inbox?'received':'sent')+' messages yet.</p>')+(mailMore?'<button type="button" class="inbox-older" onclick="loadMailbox(true)">Load older messages</button>':'');
}
async function selectMailbox(box){
 if(!inboxEnabled()||mailSending||!['inbox','sent'].includes(box))return;
 mailbox=box;mailItems=[];mailOffset=0;mailMore=false;mailViewRequest++;document.querySelector('#inbox-compose').hidden=true;paintMailboxTabs();inboxError();document.querySelector('#inbox-content').textContent='Loading messages…';await loadMailbox();
}
async function loadMailbox(older=false){
 if(!inboxEnabled()||mailbox==='compose')return;
 const epoch=mailEpoch,request=++mailViewRequest,box=mailbox,offset=older?mailOffset:0;
 try{const d=await api('auth/messages/list',{box,offset});if(epoch!==mailEpoch||request!==mailViewRequest||mailbox!==box||!document.querySelector('#inbox-dialog').open)return;
  const items=older?[...mailItems,...d.messages]:d.messages;mailItems=[...new Map(items.map(m=>[m.id,m])).values()];mailOffset=offset+d.messages.length;mailMore=!!d.more;inboxError();renderMailbox();
 }catch(e){if(epoch===mailEpoch&&request===mailViewRequest){document.querySelector('#inbox-content').textContent='';inboxError(e.message)}}
}
async function markMessageRead(id){
 if(!inboxEnabled()||mailbox!=='inbox')return;
 const epoch=mailEpoch;
 try{await api('auth/messages/read',{id});if(epoch!==mailEpoch)return;mailItems=mailItems.map(m=>m.id===id?{...m,readAt:new Date().toISOString()}:m);if(mailbox==='inbox')renderMailbox();pollInbox()}catch(e){if(epoch===mailEpoch)inboxError(e.message)}
}
function paintMessagePresence(data=null){
 const el=document.querySelector('#inbox-online-count');if(!el)return;
 mailPresenceKnown=!!data&&Number.isInteger(data.onlineCount)&&data.onlineCount>=0;
 el.textContent=mailPresenceKnown?data.onlineCount+' online'+(data.selfOnline===true?' · incl. you':''):'Online status unavailable';
 el.classList.toggle('has-online',mailPresenceKnown&&data.onlineCount>0);
}
function paintMessageRecipients(){
 const list=document.querySelector('#message-recipients'),form=document.querySelector('#inbox-compose');
 if(!list||!form||mailbox!=='compose')return;
 const focused=document.activeElement?.matches('#message-recipients input')?document.activeElement.value:null;
 const scroll=list.scrollTop;
 const unavailable=[...mailRecipients].filter(id=>!mailContacts.some(p=>p.id===id));
 if(unavailable.length){
  unavailable.forEach(id=>mailRecipients.delete(id));
  inboxError('A selected person is no longer available. Check the remaining recipients before sending.');
 }
 list.innerHTML=mailContacts.length?mailContacts.slice().sort(developerLast).map(p=>'<label class="message-contact"><input type="checkbox" name="message-recipient" value="'+esc(p.id)+'" '+(mailRecipients.has(p.id)?'checked':'')+' onchange="chooseMessageRecipient(this.value,this.checked)"><span class="message-contact-detail"><strong>'+esc(developerDisplayName(p,formatStaffName(p.name,p.role)))+(isDeveloperAccount(p)?' <span class="staff-developer-label">(Developer)</span>':'')+(mailPresenceKnown&&p.online===true?' <span class="staff-presence online" role="img" aria-label="Online" title="Recent app activity"></span>':'')+'</strong><small>'+esc(staffRoleLabel(p))+'</small></span></label>').join(''):'<p class="quiet">No other approved staff accounts are available.</p>';
 list.scrollTop=scroll;paintRecipientCount();
 if(focused)Array.from(list.querySelectorAll('input')).find(el=>el.value===focused)?.focus({preventScroll:true});
}
function paintRecipientCount(){
 const count=mailRecipients.size,btn=document.querySelector('#inbox-compose button[type=submit]');
 document.querySelector('#recipient-count').textContent=count+' selected';
 document.querySelector('#clear-recipients').disabled=!count||mailSending;
 btn.disabled=mailSending||!count;
 btn.textContent=mailSending?'Sending…':count>1?'Send to '+count+' people':'Send message';
}
function clearRecipients(){
 if(mailSending)return;
 mailRecipients.clear();
 paintMessageRecipients();inboxError();
}
function chooseMessageRecipient(id,checked){
 if(mailSending||!mailContacts.some(p=>p.id===id))return;
 if(checked)mailRecipients.add(id);else mailRecipients.delete(id);
 paintRecipientCount();inboxError();
}
function applyMessageContacts(data){
 const wasKnown=mailPresenceKnown,old=JSON.stringify(mailContacts);
 mailContacts=Array.isArray(data.contacts)?data.contacts:[];
 paintMessagePresence(data);
 if(mailbox==='compose'&&(old!==JSON.stringify(mailContacts)||wasKnown!==mailPresenceKnown))paintMessageRecipients();
}
async function refreshMessageContacts(){
 if(!inboxEnabled()||document.hidden||mailSending||!document.querySelector('#inbox-dialog').open||(mailbox==='compose'&&document.querySelector('#inbox-compose').hidden))return;
 const epoch=mailEpoch,request=++mailContactRequest;
 try{const d=await api('auth/messages/contacts',{});if(epoch===mailEpoch&&request===mailContactRequest&&document.querySelector('#inbox-dialog').open&&!mailSending)applyMessageContacts(d)}
 catch{if(epoch===mailEpoch&&request===mailContactRequest&&document.querySelector('#inbox-dialog').open&&!mailSending){paintMessagePresence();if(mailbox==='compose')paintMessageRecipients()}}
}
async function composeMessage(to=''){
 if(!inboxEnabled()||mailSending)return;
 mailbox='compose';mailContactRequest++;const epoch=mailEpoch,request=++mailViewRequest;paintMailboxTabs();inboxError();
 const form=document.querySelector('#inbox-compose');
 form.reset();form.querySelector('#message-recipient-field').disabled=false;mailDraft=null;mailRecipients=new Set();mailContacts=[];form.hidden=true;document.querySelector('#inbox-content').textContent='Loading staff…';
 try{const d=await api('auth/messages/contacts',{});if(epoch!==mailEpoch||request!==mailViewRequest||mailbox!=='compose'||!document.querySelector('#inbox-dialog').open)return;
  mailContacts=Array.isArray(d.contacts)?d.contacts:[];paintMessagePresence(d);
  document.querySelector('#inbox-content').textContent='';form.hidden=false;
  if(to&&mailContacts.some(p=>p.id===to))mailRecipients.add(to);
  else if(to)inboxError('This sender is no longer available for replies.');
  paintMessageRecipients();
 }catch(e){if(epoch===mailEpoch&&request===mailViewRequest){document.querySelector('#inbox-content').textContent='';paintMessagePresence();inboxError(e.message)}}
}
async function replyMessage(id){
 const m=mailItems.find(x=>x.id===id);if(!m||mailbox!=='inbox')return;
 const epoch=mailEpoch,request=mailViewRequest;
 if(!m.readAt){await markMessageRead(id);if(epoch!==mailEpoch||request!==mailViewRequest||mailbox!=='inbox')return}
 await composeMessage(m.senderId);
}
async function sendMessage(event){
 event.preventDefault();if(!inboxEnabled()||mailbox!=='compose'||mailSending)return;
 const form=event.currentTarget,recipients=[...mailRecipients].sort(),to=JSON.stringify(recipients),body=document.querySelector('#message-body').value.trim();
 if(!recipients.length||recipients.some(id=>!mailContacts.some(p=>p.id===id))||!body||body.length>1500){inboxError('Choose an approved recipient and enter a message.');return}
 if(!mailDraft||mailDraft.to!==to||mailDraft.body!==body)mailDraft={to,body,id:crypto.randomUUID()};
 const epoch=mailEpoch;mailSending=true;paintRecipientCount();form.querySelector('#message-body').readOnly=true;form.querySelector('#message-recipient-field').disabled=true;inboxError();
 try{await api('auth/messages/send',{...(recipients.length===1?{recipientId:recipients[0]}:{recipientIds:recipients}),body,requestId:mailDraft.id});if(epoch!==mailEpoch)return;mailDraft=null;mailRecipients.clear();form.reset();mailSending=false;await selectMailbox('sent');pollInbox()}
 catch(e){if(epoch===mailEpoch)inboxError(e.message)}
 finally{if(epoch===mailEpoch){mailSending=false;form.querySelector('#message-recipient-field').disabled=false;form.querySelector('#message-body').readOnly=false;paintRecipientCount()}}
}

// The loaded page keeps its release number even when a newer Worker goes live.
function releaseGap(loaded,latest){
 return Number.isSafeInteger(loaded)&&loaded>0&&Number.isSafeInteger(latest)?Math.max(0,latest-loaded):0;
}
function updateReady(){
 return !!signedAccount && screen==='list' && !document.hidden && !document.querySelector('dialog[open]') &&
  !opdClosing && !opdSyncing && !mailSending && !hodReviewBusy && !hodAckBusy;
}
function openAppGuide(){
 const guide=document.querySelector('#guide-dialog');
 guide.showModal();guide.scrollTop=0;
 guide.dispatchEvent(new Event('guide-read'));
}
function installUpdateNotice(){
 const loaded=Number(document.documentElement.dataset.release);
 const banner=document.querySelector('#app-update'),label=banner.querySelector('strong'),hint=banner.querySelector('small');
 const counter=document.querySelector('#guide-count'),guide=document.querySelector('#guide-dialog');
 const info=document.querySelector('#guide-button'),toast=document.querySelector('#refresh-hint');
 const button=banner.querySelector('button');
 let latest=loaded,pulling=null,checking=false,applying=false,actor=null;
 const readHere=new Set();
 const readKey=()=>signedAccount?.id?'aashray.guide.read.'+signedAccount.id:null;
 function seen(key){
  if(!key||readHere.has(key))return true;
  try{return Number(localStorage.getItem(key))>=loaded}catch{return false}
 }
 guide.addEventListener('guide-read',()=>{
  const key=readKey();
  if(key&&Number.isSafeInteger(loaded)){
   readHere.add(key);
   try{localStorage.setItem(key,String(Math.max(loaded,Number(localStorage.getItem(key))||0)))}catch{}
  }
  paint();
 });
 function paint(){
  const n=releaseGap(loaded,latest);
  const count=signedAccount?(n||(!seen(readKey())?1:0)):0;
  counter.hidden=!count;
  counter.textContent=count>99?'99+':String(count||'');
  info.setAttribute('aria-label',count?'Aashray guide · '+count+(n?' updates available':' unread announcement'):'Aashray guide');
  if(!pulling)toast.hidden=true;
  banner.hidden=!signedAccount||!n;
  if(banner.hidden)return;
  label.textContent=n===1?'1 update available':n+' updates available';
  hint.textContent=screen==='list'?'Pull down from the top to refresh':'Finish your work and return to the patient list';
  button.disabled=screen!=='list'||applying;
 }
 async function check(){
  if(checking||document.hidden||!signedAccount)return;
  checking=true;
  try{
   const response=await fetch('/aashray-release.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!response.ok)return;
   const {release}=await response.json();
   if(Number.isSafeInteger(release)&&release>0)latest=release;
  }catch{/* Retain the last confirmed notice when offline. */}
  finally{checking=false;paint()}
 }
 async function apply(){
  if(guide.open&&screen==='list')guide.close();
  toast.hidden=true;
  if(!updateReady()||applying||!releaseGap(loaded,latest))return;
  applying=true;button.disabled=true;hint.textContent='Checking connection…';
  try{
   const res=await fetch('/aashray-release.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!res.ok)throw Error();
   const {release}=await res.json();
   if(!Number.isSafeInteger(release)||release<1)throw Error();
   if(!releaseGap(loaded,release)){latest=loaded;applying=false;paint();return}
   if(!updateReady()){applying=false;paint();return}
   location.reload();
  }catch{applying=false;button.disabled=false;hint.textContent='Unable to refresh. Check your connection and retry.';toast.textContent=hint.textContent;toast.hidden=false;setTimeout(()=>{if(!pulling)toast.hidden=true},4000)}
 }
 button.addEventListener('click',apply);
 document.addEventListener('touchstart',e=>{
  pulling=null;
  if(banner.hidden||!updateReady()||applying||window.scrollY>0||e.touches.length!==1||e.target.closest('input,textarea,select,dialog,[contenteditable]'))return;
  const t=e.touches[0];pulling={x:t.clientX,y:t.clientY,ready:false};
 },{passive:true});
 document.addEventListener('touchmove',e=>{
  if(!pulling)return;
  const t=e.touches[0],dy=t.clientY-pulling.y;
  if(e.touches.length!==1||dy<0||Math.abs(t.clientX-pulling.x)>Math.max(12,dy)||window.scrollY>0){pulling=null;paint();return}
  if(e.cancelable)e.preventDefault();
  pulling.ready=dy>=72;
  toast.hidden=false;toast.textContent=pulling.ready?'Release to refresh':'Keep pulling down…';
 },{passive:false});
 document.addEventListener('touchend',()=>{const ready=pulling?.ready;pulling=null;if(ready)apply();else if(!applying)paint()});
 document.addEventListener('touchcancel',()=>{pulling=null;paint()});
 // Dashboard rendering also changes when a form opens or closes.
 new MutationObserver(()=>{
  if(actor!==signedAccount?.id){actor=signedAccount?.id;if(actor)check()}
  paint();
 }).observe(document.querySelector('#app'),{childList:true});
 window.addEventListener('focus',check);
 window.addEventListener('pageshow',check);
 document.addEventListener('visibilitychange',check);
 setInterval(check,60000);
 check();
}

document.querySelector('#inbox-dialog').addEventListener('cancel',e=>{if(mailSending)e.preventDefault();else {mailViewRequest++;mailContactRequest++}});
document.querySelector('#settings-dialog').addEventListener('cancel',e=>{if(firstSetup)e.preventDefault()});
(async()=>{authReady=true;try{specialistModule=globalThis.AASHRAY_SPECIALIST||(await import('/specialist.mjs?v=051')).specialist}catch(e){document.querySelector('#app').textContent='Unable to load assessment modules. Refresh the page.';return}if(globalThis.AASHRAY_PREVIEW){role='Doctor';signedAccount=globalThis.AASHRAY_PREVIEW.account(role);document.querySelector('.account-settings').hidden=false;await load();render();paintReview();paintStaffAccounts();return}try{const d=await api('auth/session',{});if(d.account){lastRenew=Date.now();await enterAccount(d.account)}else showLogin()}catch(e){showLogin(e.message)}installUpdateNotice();setInterval(refreshShared,12000);setInterval(fetchReview,12000);setInterval(loadStaff,12000);window.addEventListener('focus',()=>loadStaff());document.addEventListener('visibilitychange',()=>loadStaff());document.addEventListener('visibilitychange',refreshShared);window.addEventListener('focus',refreshShared);document.addEventListener('visibilitychange',()=>fetchReview());window.addEventListener('focus',()=>fetchReview());setInterval(renewSession,60000);window.addEventListener('focus',renewSession);document.addEventListener('visibilitychange',renewSession);setInterval(sendPresence,45000);window.addEventListener('focus',sendPresence);document.addEventListener('visibilitychange',sendPresence);setInterval(pollInbox,15000);setInterval(refreshMessageContacts,15000);window.addEventListener('focus',refreshMessageContacts);document.addEventListener('visibilitychange',refreshMessageContacts);window.addEventListener('focus',pollInbox);document.addEventListener('visibilitychange',pollInbox)})();

