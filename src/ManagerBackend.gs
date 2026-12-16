/** Private Discord email console. All public endpoints authenticate the installer. */
function doGet(e){if(e&&e.parameter&&e.parameter.health==='1')return HtmlService.createHtmlOutput('<!DOCTYPE html><html><body>SBR V4.14.1 OK</body></html>').setTitle('SBR Health');return HtmlService.createHtmlOutputFromFile('Manager').setTitle('SBR Email Automation')}
function sheetId_(url){const m=String(url).trim().match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]+)(?:\/|$)/);if(!m)throw Error('Use a Google Sheets link.');return m[1]}
function getSheet_(id,gid){const ss=SpreadsheetApp.openById(id),sh=ss.getSheets().find(s=>s.getSheetId()===Number(gid));if(!sh)throw Error('Sheet not found.');return sh}
function headers_(sh){return sh.getLastColumn()?sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>x.trim()):[]}
function managerInspect(url){admin_();const id=sheetId_(url),ss=SpreadsheetApp.openById(id);return {id,name:ss.getName(),tabs:ss.getSheets().map(s=>({gid:s.getSheetId(),name:s.getName()}))}}
function managerHeaders(id,gid){admin_();return headers_(getSheet_(id,gid))}
function protection_(sh,range,key,allowed){
 const label=SEA.prefix+sh.getSheetId()+':'+key,ps=sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).filter(p=>p.getDescription()===label);
 if(ps.length>1)throw Error('Duplicate protection. Review sheet.');
 const p=ps[0]||range.protect().setDescription(label);p.setRange(range);p.setWarningOnly(false);
 const owner=String(Session.getEffectiveUser().getEmail()).toLowerCase(),keep=[...new Set([owner,...allowed])];
 p.addEditors(keep);const remove=p.getEditors().map(u=>u.getEmail()).filter(x=>!keep.includes(x.toLowerCase()));if(remove.length)p.removeEditors(remove);if(p.canDomainEdit())p.setDomainEdit(false);
}
function findPair_(h){
 const positions=name=>h.map((v,i)=>v===name?i+1:0).filter(Boolean);
 const a=[...positions(SEA.sendHeader),...positions('ส่งอีเมล Discord')],b=positions(SEA.statusHeader);
 const old=[];for(let i=0;i<h.length-3;i++)if(h.slice(i,i+4).join('|')==='Email Template|Approve Send|Email Status|Sent At')old.push({sendCol:i+2,statusCol:i+3,legacySentCol:i+4});
 if(old.length>1)throw Error('Multiple legacy layouts. Review manually.');
 if(a.length||b.length){if(a.length!==1||b.length!==1||old.length)throw Error('Incomplete or conflicting Discord columns. Review manually.');return {sendCol:a[0],statusCol:b[0]}}
 return old[0]||null;
}
function managerConnect(req){
 const actor=admin_();return locked_(()=>{
  if(!req||!['auto','manual'].includes(req.kind)||!req.headers)throw Error('Invalid setup request.');
  const p=props_(),id=sheetId_(req.url),sh=getSheet_(id,req.gid),gid=sh.getSheetId(),h=headers_(sh);
  // Keep existing workbook registrations and delivery evidence; new connections start OFF.
  const n=Number(req.nameCol),e=Number(req.emailCol),pkg=Number(req.packageCol||0);
  const good=col=>Number.isInteger(col)&&col>0&&col<=h.length&&!!h[col-1];
  if(!good(n)||!good(e)||n===e||req.headers[n-1]!==h[n-1]||req.headers[e-1]!==h[e-1])throw Error('Source headers changed or invalid.');
  if(pkg!==0&&(!good(pkg)||req.headers[pkg-1]!==h[pkg-1]))throw Error('Package header changed or invalid.');
  const extras={};for(const k of ['note','nickname','phone','purchase']){const col=Number(req[k+'Col']||0);if(col&&(!good(col)||req.headers[col-1]!==h[col-1]))throw Error('Invalid optional column: '+k);extras[k+'Col']=col;extras[k+'Header']=col?h[col-1]:'';}
  const recordKey='DISCORD_MAP:'+id+':'+gid,existingRaw=p.getProperty(recordKey),recorded=existingRaw?JSON.parse(existingRaw):null;
  const found=findPair_(h);let pair=recorded||found;
  if(recorded&&(!good(recorded.sendCol)||!good(recorded.statusCol)||h[recorded.sendCol-1]!==recorded.sendHeader||h[recorded.statusCol-1]!==recorded.statusHeader))throw Error('Previously linked columns moved. Review before reconnecting.');
  if(recorded&&found&&(found.sendCol!==recorded.sendCol||found.statusCol!==recorded.statusCol))throw Error('Conflicting existing columns.');
  if(!pair&&p.getProperty('SPREADSHEET_ID')===id&&p.getProperty('TARGET_SHEET')===sh.getName())throw Error('Legacy source detected but headers no longer match. Review old status columns before connecting.');
  if(req.kind==='manual'){
   const a=Number(req.sendCol),b=Number(req.statusCol);
   if(!good(a)||!good(b)||a===b||req.headers[a-1]!==h[a-1]||req.headers[b-1]!==h[b-1])throw Error('Invalid manual columns.');
   if(pair&&(a!==pair.sendCol||b!==pair.statusCol))throw Error('Existing system columns must be reused.');
   if(!pair){if(sh.getLastRow()>1&&(!sh.getRange(2,a,sh.getLastRow()-1,1).isBlank()||!sh.getRange(2,b,sh.getLastRow()-1,1).isBlank()))throw Error('Manual columns must be empty below their headers. Existing data will not be overwritten.');pair={sendCol:a,statusCol:b}}
  }
  const fresh=!pair;if(fresh)pair={sendCol:h.length+1,statusCol:h.length+2};
  const eligibilityCol=Number(req.eligibilityCol||0),allowedStatuses=normalizeAllowedStatuses_(req.allowedStatuses||[]);
  if((allowedStatuses.length&&!eligibilityCol)||(eligibilityCol&&(!good(eligibilityCol)||req.headers[eligibilityCol-1]!==h[eligibilityCol-1]||[n,e,pair.sendCol,pair.statusCol,pair.legacySentCol].includes(eligibilityCol))))throw Error('Select a valid customer status column distinct from email and send columns.');
  if(new Set([n,e,pair.sendCol,pair.statusCol]).size!==4||[n,e].includes(pair.legacySentCol))throw Error('Columns overlap.');
  if(pkg&&[n,e,pair.sendCol,pair.statusCol,pair.legacySentCol].includes(pkg))throw Error('Package column overlaps.');
  const used=[n,e,pkg,pair.sendCol,pair.statusCol,pair.legacySentCol,...['note','nickname','phone','purchase'].map(k=>extras[k+'Col'])].filter(Boolean);if(new Set(used).size!==used.length)throw Error('Mapped columns overlap.');
  const prior=registeredTab_(id,gid);if(prior?.detached&&(n!==prior.nameCol||e!==prior.emailCol||h[e-1]!==prior.emailHeader))throw Error('Reconnect using the original name/email columns to preserve delivery history.');
  const old=tab_(id,gid),approvers=[...new Set([actor,...String(p.getProperty('APPROVER_EMAILS')||'').split(',').map(x=>x.trim().toLowerCase()).filter(validEmail_)])];
  // Pause before touching spreadsheet or triggers; partial setup remains OFF.
  p.setProperty('MODE','OFF');if(old)saveTab_({...old,mode:'OFF'});
  if(fresh){
   if(sh.getMaxColumns()<pair.statusCol)sh.insertColumnsAfter(sh.getMaxColumns(),pair.statusCol-sh.getMaxColumns());
   if(!sh.getRange(1,pair.sendCol,Math.max(1,sh.getLastRow()),2).isBlank())throw Error('Destination no longer empty.');
   sh.getRange(1,pair.sendCol,1,2).setValues([[SEA.sendHeader,SEA.statusHeader]]).setBackground('#6941c6').setFontColor('#ffffff').setFontWeight('bold');
  }
  const c={...extras,workbookName:sh.getParent().getName(),eligibilityCol,eligibilityHeader:eligibilityCol?h[eligibilityCol-1]:'',allowedStatuses,id,gid,sheet:sh.getName(),nameCol:n,emailCol:e,nameHeader:h[n-1],emailHeader:h[e-1],packageCol:pkg,packageHeader:pkg?h[pkg-1]:'',sendCol:pair.sendCol,statusCol:pair.statusCol,sendHeader:header_(sh,pair.sendCol),statusHeader:header_(sh,pair.statusCol),legacySentCol:pair.legacySentCol||0,approvers,mode:'OFF',uid:'',detached:false,triggerVersion:412};
  p.setProperty(recordKey,JSON.stringify({sendCol:c.sendCol,statusCol:c.statusCol,sendHeader:c.sendHeader,statusHeader:c.statusHeader,legacySentCol:c.legacySentCol}));
  if(sh.getMaxRows()<2)sh.insertRowsAfter(1,1);
  sh.getRange(2,c.sendCol,sh.getMaxRows()-1,1).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().setAllowInvalid(false).build());
  protection_(sh,sh.getRange(1,c.sendCol,1,1),'send-header',[]);
  protection_(sh,sh.getRange(2,c.sendCol,sh.getMaxRows()-1,1),'approval',approvers);
  protection_(sh,sh.getRange(1,c.statusCol,sh.getMaxRows(),1),'status',[]);
  SpreadsheetApp.flush();
  // Exactly one installable edit trigger per workbook; never delete another workbook's trigger.
  c.uid=ensureWorkbookTrigger_(id);
  for(const other of tabs_()){if(other.id===id&&other.gid!==gid&&other.uid!==c.uid)saveTab_({...other,uid:c.uid,mode:'OFF',triggerVersion:412});}
  saveTab_(c);
  return {created:fresh,legacy:!!c.legacySentCol,mode:c.mode,sendCol:c.sendCol,statusCol:c.statusCol};
 });
}
/** Filtered searches read only mapped columns, never entire spreadsheet ranges or send the full list to the browser. */
function packageParts_(value){
 return [...new Set(String(value||'').split(/[\n;]+/).map(v=>v.trim()).filter(Boolean))];
}
function normalizeAllowedStatuses_(values){
 if(!Array.isArray(values)||values.length>50||values.some(v=>typeof v!=='string'||!v.trim()||v.trim().length>200))throw Error('Specify allowed customer statuses (one exact value per line).');
 return [...new Set(values.map(v=>v.trim()))];
}
function rowCategory_(row){
 if(row.legacySent||statusCode_(row.status)==='SENT')return 'sent';
 if(!validEmail_(row.email.trim())||row.checked||!['','RETRY_READY','TEST_SENT','DRY_RUN_OK','DISABLED'].includes(statusCode_(row.status)))return 'review';
 return 'pending';
}
function queryOptions_(input){
 const f=input||{};
 return {q:String(f.q||'').trim().toLowerCase().slice(0,200),package:String(f.package||'').trim().slice(0,500),customer:String(f.customer||'').trim().slice(0,200),status:['sent','pending','review','duplicate','invalid'].includes(f.status)?f.status:'all',sort:['nameAsc','nameDesc','recent'].includes(f.sort)?f.sort:'row',size:[25,50,100,200].includes(Number(f.size))?Number(f.size):100};
}
function recipientIndex_(sh,c,deadline){
 deadline=deadline||readDeadline_();
 const count=Math.max(0,sh.getLastRow()-1);
 const rows=[],freq=new Map(),packages=new Set(),summary={total:0,sent:0,pending:0,review:0,duplicate:0,invalid:0};
 for(let start=0;start<count;start+=2000){
  checkReadTime_(deadline);
  const n=Math.min(2000,count-start),read=col=>col?sh.getRange(start+2,col,n,1).getDisplayValues().flat():Array(n).fill('');
  const names=read(c.nameCol),emails=read(c.emailCol),statuses=read(c.statusCol),pkg=read(c.packageCol),notes=read(c.noteCol),legacy=read(c.legacySentCol),eligibility=read(c.eligibilityCol),boxes=sh.getRange(start+2,c.sendCol,n,1).getValues().flat();
  for(let i=0;i<n;i++){
   if(!names[i].trim()&&!emails[i].trim())continue;
   const email=emailKey_(emails[i]),invalid=!validEmail_(emails[i].trim());
   const row={id:c.id,gid:c.gid,sheet:tabLabel_(c),mode:c.mode,noteMapped:!!c.noteCol,row:start+i+2,name:names[i],email:emails[i],package:pkg[i],note:notes[i],eligibility:eligibility[i].trim(),eligible:!needsEligibility_(c)||eligibilityAllowed_(c,eligibility[i]),status:statuses[i],checked:boxes[i]===true,legacySent:!!legacy[i],invalid};
   row.locked=row.eligible===false||row.legacySent||!retryable_(row.status)||row.checked||row.invalid||c.mode!=='ON';
   row.category=rowCategory_(row);
   rows.push(row);if(validEmail_(email))freq.set(email,(freq.get(email)||0)+1);
   for(const p of packageParts_(row.package))if(p.length<=500)packages.add(p);
   summary.total++;summary[row.category]++;if(invalid)summary.invalid++;
  }
 }
 for(const row of rows){row.duplicate=(freq.get(emailKey_(row.email))||0)>1;if(row.duplicate)summary.duplicate++;}
 const allPackages=[...packages].sort((a,b)=>a.localeCompare(b,'th'));
 return {rows,summary,packages:allPackages.slice(0,500),packageOverflow:allPackages.length>500};
}
function filterRows_(rows,f){
 const filtered=rows.filter(r=>(!f.q||(r.name+' '+r.email).toLowerCase().includes(f.q))&&(!f.customer||r.eligibility===f.customer)&&(!f.package||packageParts_(r.package).includes(f.package))&&(f.status==='all'||(f.status==='duplicate'?r.duplicate:f.status==='invalid'?r.invalid:r.category===f.status)));
 if(f.sort==='nameAsc'||f.sort==='nameDesc')filtered.sort((a,b)=>(f.sort==='nameAsc'?1:-1)*a.name.localeCompare(b.name,'th')||a.row-b.row);
 if(f.sort==='recent'){const time=r=>statusCode_(r.status)==='SENT'?(r.status.match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/)||[''])[0]:'';filtered.sort((a,b)=>time(b).localeCompare(time(a))||a.row-b.row)}
 return filtered;
}
function publicTab_(c){return {id:c.id,gid:c.gid,sheet:c.sheet,label:tabLabel_(c),workbookName:c.workbookName||'',mode:c.mode,nameCol:c.nameCol,emailCol:c.emailCol,packageCol:c.packageCol||0,noteCol:c.noteCol||0,nicknameCol:c.nicknameCol||0,phoneCol:c.phoneCol||0,purchaseCol:c.purchaseCol||0,sendCol:c.sendCol,statusCol:c.statusCol,legacyUpgrade:!!c.legacyUpgrade,eligibilityCol:c.eligibilityCol||0,allowedStatuses:c.allowedStatuses||[],eligibilityReady:!needsEligibility_(c)||eligibilityReady_(c)}}
function managerState(view,offset,filters){
 admin_();const tabs=tabs_(),publicTabs=tabs.map(publicTab_);
 if(view==='editor')return managerEditorState_();
 if(view==='settings'||view==='sheets')return {connected:!!tabs.length,tabs:publicTabs,detached:registeredTabs_().filter(c=>c.detached).map(publicTab_),connection:publicTabs[0]||null,mode:'OFF',...(view==='settings'?{readiness:readiness_()}: {})};
 if(!tabs.length)return {connected:false,tabs:[],...(view==='dashboard'?{usage:gmailUsage_()}: {})};
 if(!['dashboard','recipients'].includes(view))throw Error('Unknown view.');
 const target=String(filters?.tab??'all'),selected=target==='all'?tabs:[selectTab_(tabs,target)].filter(Boolean);
 if(!selected.length)throw Error('Tab selection changed. Choose a configured tab.');
 const selectedRows=[],packages=new Set(),freq=new Map(),delivered=new Set(),warnings=[];
 const deadline=readDeadline_(),books=new Map(),f=queryOptions_(filters);const book=c=>{if(!books.has(c.id))books.set(c.id,SpreadsheetApp.openById(c.id));return books.get(c.id)};
 // For consistent dashboard and recipient totals, selected-tab views read only email/status evidence from other registered tabs.
 const crossTab=true;
 const track=(key,terminal)=>{if(!validEmail_(key))return;freq.set(key,(freq.get(key)||0)+1);if(terminal)delivered.add(key)};
 for(const c of selected){
  checkReadTime_(deadline);const sh=source_(c,book(c)),readPackage=view==='recipients';
  const packageOk=readPackage&&c.packageCol&&header_(sh,c.packageCol)===c.packageHeader;
  const noteOk=view==='recipients'&&c.noteCol&&header_(sh,c.noteCol)===c.noteHeader;
  if(readPackage&&c.packageCol&&!packageOk)warnings.push('packageMapping');
  const idx=recipientIndex_(sh,{...c,packageCol:packageOk?c.packageCol:0,noteCol:noteOk?c.noteCol:0},deadline);
  for(const row of idx.rows){selectedRows.push(row);track(emailKey_(row.email),row.legacySent||!retryable_(row.status))}
  idx.packages.forEach(p=>packages.add(p));if(idx.packageOverflow)warnings.push('packageOverflow');
 }
 if(crossTab&&selectedRows.length){
  const wanted=new Set(selectedRows.map(r=>emailKey_(r.email)).filter(validEmail_));
  const selectedKeys=new Set(selected.map(tabKey_));
  for(const c of registeredTabs_().filter(t=>!selectedKeys.has(tabKey_(t)))){
   checkReadTime_(deadline);const sh=source_(c,book(c)),count=Math.max(0,sh.getLastRow()-1);
   for(let start=0;start<count;start+=2000){
    checkReadTime_(deadline);const n=Math.min(2000,count-start),read=col=>sh.getRange(start+2,col,n,1).getDisplayValues().flat();
    const emails=read(c.emailCol),keys=emails.map(emailKey_);
    if(!keys.some(k=>wanted.has(k)))continue;
    const statuses=read(c.statusCol),legacy=c.legacySentCol?read(c.legacySentCol):[];
    for(let i=0;i<n;i++)if(wanted.has(keys[i]))track(keys[i],!!legacy[i]||!retryable_(statuses[i]));
   }
  }
 }
 const audits=retryAudits_(),auditIndex=new Map();for(const a of audits){if(!auditIndex.has(a.emailKey))auditIndex.set(a.emailKey,[]);auditIndex.get(a.emailKey).push(a)}
 const summary={total:0,sent:0,pending:0,review:0,duplicate:0,invalid:0};
 for(const row of selectedRows){const key=emailKey_(row.email);const archived=archivedOther_(auditIndex.get(key)||[],row,row.row,row.email);row.duplicate=(freq.get(key)||0)>1||archived;row.duplicateDelivery=((freq.get(key)||0)>1&&delivered.has(key)||archived)&&!row.legacySent&&retryable_(row.status);if(row.duplicateDelivery){row.locked=true;row.category='review'}summary.total++;summary[row.category]++;if(row.duplicate)summary.duplicate++;if(row.invalid)summary.invalid++}
 checkReadTime_(deadline);
 const base={connected:true,tabs:publicTabs,mode:selected.length===1?selected[0].mode:'MULTI',sheet:selected.map(tabLabel_).join(', '),summary,duplicateScope:crossTab?'all':'selected'};
 if(view==='dashboard')return {...base,usage:gmailUsage_(),total:summary.total,charts:dashboardCharts_(selectedRows,selected)};
 const filtered=filterRows_(selectedRows,f),total=filtered.length;checkReadTime_(deadline);
 offset=Math.max(0,Math.floor((Number(offset)||0)/f.size)*f.size);offset=Math.min(offset,Math.max(0,Math.floor((total-1)/f.size)*f.size));
 const items=filtered.slice(offset,offset+f.size),activeJob=queueActive_(),jobs=new Map(queueJobs_().map(j=>[j.key,j]));
 for(const row of items){const key=queueKey_(row,row.row),j=jobs.get(key);row.queueState=activeJob?.key===key?'active':j?'pending':'';row.queueKind=j?.kind||'';if(row.queueState)row.locked=true;}
 return {...base,total,offset,size:f.size,items,customerStatuses:[...new Set(selectedRows.map(r=>r.eligibility).filter(Boolean))].sort().slice(0,200),packages:[...packages].sort((a,b)=>a.localeCompare(b,'th')).slice(0,500),packageOverflow:packages.size>500||warnings.includes('packageOverflow'),packageMappingWarning:warnings.includes('packageMapping'),packageMapped:selected.some(c=>c.packageCol)};
}
function managerDetail(req){
 admin_();const c=tab_(req?.id,req?.gid);if(!c)throw Error('Unknown tab.');
 const sh=source_(c);optionalHeaders_(sh,c);
 if(!Number.isInteger(req.row)||req.row<2||req.row>sh.getLastRow())throw Error('Invalid row.');
 const current=snapshot_(sh,c,req.row);if(current.name!==req.name||current.email!==req.email)throw Error('Row changed. Refresh.');
 const result={sheet:sh.getName(),name:current.name,email:current.email};
 for(const k of ['package','nickname','phone','purchase','note'])result[k]=c[k+'Col']?sh.getRange(req.row,c[k+'Col']).getDisplayValue():'';
 result.cellNote=c.noteCol?sh.getRange(req.row,c.noteCol).getNote():'';
 return result;
}
function managerSaveMessage(m){
 admin_();return locked_(()=>{
  if(tabs_().some(c=>c.mode!=='OFF'))throw Error('Set OFF before editing.');
  const cfg=privateMailConfig_(),saved=cfg?privateMailRead_(cfg):null;
  if(saved&&!saved.plainSource)throw Error('Import an updated HTML template to edit its source.');
  const clean={subject:String(m.subject||'').trim(),body:String(m.body||''),signature:String(m.signature||'')};
  compose_(clean);const json=JSON.stringify(clean);
  if(Utilities.newBlob(json).getBytes().length>7500)throw Error('Message too long for private settings.');
  if(saved)return saveDriveMail_(JSON.stringify(plainPortableMail_(clean,portableFromSaved_(saved).assets)));
  props_().setProperty(SEA.mail,json);return true;
 });
}
function managerSetMode(mode,gid){
 admin_();return locked_(()=>{const tabs=tabs_(),c=selectTab_(tabs,gid);if(!c)throw Error('Select a configured tab.');if(!SEA.modes.includes(mode))throw Error('Invalid mode.');
  if(mode!=='OFF'){if(c.legacyUpgrade)throw Error('Reconnect tab after upgrading.');if(needsEligibility_(c)&&!eligibilityReady_(c))throw Error('Configure allowed customer statuses first.');if(!senderReady_())throw Error('Confirm the sender account first.');source_(c);const m=message_();compose_(m);const gate=gmailGate_();if(gate)throw Error(gate==='GMAIL_AUTH_REQUIRED'?'Gmail authorization required. Run checkGmailService.':'Gmail limit: temporarily paused.');if(!triggerReady_(c))throw Error('Reconnect to restore the workbook edit trigger.');}
  saveTab_({...c,mode});return mode;
 });
}
function managerApprove(s){
 const actor=admin_();return queueLock_(()=>{const c=s?tab_(s.id,s.gid):null;if(!c||!s||s.id!==c.id||s.gid!==c.gid||s.mode!==c.mode||c.mode!=='ON')throw Error('Source or mode changed. Refresh.');
  if(!c.approvers.includes(actor))throw Error('Not authorized.');
  const sh=source_(c);if(!Number.isInteger(s.row)||s.row<2||s.row>sh.getLastRow())throw Error('Row moved.');
  const current=snapshot_(sh,c,s.row);if(!sameSnapshot_(s,current)||current.checked||current.legacySent||!retryable_(current.status))throw Error('Row changed or already processed. Refresh.');
  if(!validEmail_(current.email.trim()))throw Error('Invalid recipient.');
  if(Number(c.localImportVersion)>=48&&!senderReady_())throw Error('Sender not verified.');
  if(needsEligibility_(c)&&!eligibilityAllowed_(c,current.eligibility))throw Error('Customer status is not allowed.');
  sh.getRange(s.row,c.sendCol).setValue(true);SpreadsheetApp.flush();const outcome=enqueueApproved_(sh,c,s.row,actor,{...current,checked:true});const updated=snapshot_(sh,c,s.row);const row={...updated,eligible:!needsEligibility_(c)||eligibilityAllowed_(c,updated.eligibility),id:c.id,gid:c.gid,sheet:tabLabel_(c),mode:c.mode,noteMapped:!!c.noteCol,package:c.packageCol&&header_(sh,c.packageCol)===c.packageHeader?sh.getRange(s.row,c.packageCol).getDisplayValue():'',invalid:!validEmail_(updated.email.trim())};row.category=rowCategory_(row);row.locked=row.eligible===false||row.legacySent||!retryable_(row.status)||row.checked||row.invalid;return {outcome,row};
 });
}
// Explicit row reset: archive evidence first; never send mail.
function managerResetDelivery(req){
 const actor=admin_();return locked_(()=>{
  const s=req?.snapshot,c=s?tab_(s.id,s.gid):null;
  if(!c||req.confirmed!==true||!c.approvers.includes(actor)||!senderReady_())throw Error('ยืนยันผู้ส่งและรายการที่จะล้างก่อน');
  if(s.mode!==c.mode)throw Error('สถานะการเปิดส่งเปลี่ยน กรุณารีเฟรช');
  const sh=source_(c);if(!Number.isInteger(s.row)||s.row<2||s.row>sh.getLastRow())throw Error('แถวไม่ถูกต้อง');
  const current=snapshot_(sh,c,s.row);
  if(queueJob_(queueKey_(c,s.row)))throw Error('ยกเลิกคิวก่อนล้างสถานะการส่ง');
  if(!sameSnapshot_(s,current)||current.legacySent||!resettableDelivery_(current.status)||!validEmail_(current.email.trim()))throw Error('สถานะเปลี่ยนหรือไม่สามารถล้างรายการนี้ได้');
  const box=sh.getRange(s.row,c.sendCol),status=sh.getRange(s.row,c.statusCol),auditId=Utilities.getUuid();
  const audit={version:1,id:c.id,gid:c.gid,row:s.row,emailKey:emailKey_(current.email),actor,at:stamp_(),status:current.status,checked:current.checked,receipt:status.getNote()||'',reason:'explicit-manual-resend'};
  const serialized=JSON.stringify(audit);
  if(Utilities.newBlob(serialized).getBytes().length>7500)throw Error('ประวัติใหญ่เกินกำหนด ยังไม่ล้างสถานะ');
  props_().setProperty(RETRY_AUDIT_PREFIX+auditId,serialized);
  box.setValue(false);SpreadsheetApp.flush();
  status.clearNote();status.setValue(statusValue_('RETRY_READY'));SpreadsheetApp.flush();
  console.log(JSON.stringify({event:'DELIVERY_RESET',auditId,sheetId:c.gid,row:s.row}));
  return {outcome:'RETRY_READY'};
 });
}
// Explicit recovery: serialized with sends, never clears delivery evidence or sends mail.
function managerResetPendingCheckbox(s){
 admin_();return queueLock_(()=>{
  const c=s?tab_(s.id,s.gid):null;if(!c||s.mode!==c.mode)throw Error('Source or mode changed. Refresh.');
  const sh=source_(c);if(!Number.isInteger(s.row)||s.row<2||s.row>sh.getLastRow())throw Error('Invalid row.');
  const current=snapshot_(sh,c,s.row);
  if(!sameSnapshot_(s,current)||current.legacySent||(!current.checked&&statusCode_(current.status)!=='QUEUED'&&statusCode_(current.status)!=='FIRST_SENT')||(!retryable_(current.status)&&statusCode_(current.status)!=='FIRST_SENT'))throw Error('Row changed or delivery evidence exists. Review manually.');
  const j=queueCancelPending_(c,s.row);
  if(statusCode_(current.status)==='FIRST_SENT'){if(!j||j.kind!=='reply')throw Error('No queued reply to cancel.');sh.getRange(s.row,c.sendCol).setValue(false);SpreadsheetApp.flush();return true}
  sh.getRange(s.row,c.sendCol).setValue(false);if(statusCode_(current.status)==='QUEUED')sh.getRange(s.row,c.statusCol).setValue(statusValue_('QUEUE_CANCELLED'));SpreadsheetApp.flush();return true;
 });
}
function managerPauseAll(){admin_();return queueLock_(()=>{for(const c of tabs_())saveTab_({...c,mode:'OFF'});return true})}
// Detach registrations without deleting any sheet, status, receipt or template.
function managerDetach(req){
 admin_();return locked_(()=>{
  if(!req||!['tab','workbook'].includes(req.scope)||typeof req.id!=='string')throw Error('Select a connected sheet.');
  const active=tabs_(),selected=active.filter(c=>c.id===req.id&&(req.scope==='workbook'||c.gid===Number(req.gid)));
  if(!selected.length)throw Error('Connection changed. Refresh.');
  for(const c of selected)saveTab_({...c,mode:'OFF',uid:'',detached:true});
  const remaining=tabs_().filter(c=>c.id===req.id);
  if(!remaining.length)workbookTriggers_(req.id).forEach(t=>ScriptApp.deleteTrigger(t));
  return {detached:selected.length,remaining:remaining.length};
 });
}
function managedTriggers_(){return ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===SEA.handler&&t.getEventType()===ScriptApp.EventType.ON_EDIT)}
function managerDisconnect(id){
 admin_();return locked_(()=>{
  const scope=id==null||id==='all'?'all':String(id),all=tabs_(),selected=scope==='all'?all:all.filter(c=>c.id===scope);
  if(scope!=='all'&&!selected.length)throw Error('Connection changed. Refresh.');
  for(const c of selected)saveTab_({...c,mode:'OFF',uid:''});
  managedTriggers_().filter(t=>scope==='all'||t.getTriggerSourceId()===scope).forEach(t=>ScriptApp.deleteTrigger(t));
  props_().setProperty('MODE','OFF');return true;
 });
}
function managerCleanTriggers(){
 admin_();return locked_(()=>{
  const active=tabs_(),keep=new Set(active.map(c=>c.id)),orphan=managedTriggers_().filter(t=>!keep.has(t.getTriggerSourceId()));
  orphan.forEach(t=>ScriptApp.deleteTrigger(t));return {removed:orphan.length};
 });
}

function workbookTriggers_(id){
 return ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===SEA.handler&&t.getTriggerSourceId()===id&&t.getEventType()===ScriptApp.EventType.ON_EDIT);
}
function ensureWorkbookTrigger_(id,replace=false){
 const ts=workbookTriggers_(id),one=(!replace&&ts[0])||ScriptApp.newTrigger(SEA.handler).forSpreadsheet(id).onEdit().create(),uid=one.getUniqueId();
 ts.filter(t=>t.getUniqueId()!==uid).forEach(t=>ScriptApp.deleteTrigger(t));return uid;
}
function triggerReady_(c){
 const ts=workbookTriggers_(c.id);
 return ts.length===1&&ts[0].getUniqueId()===c.uid;
}
function readiness_(){
 const account=admin_(),expected=props_().getProperty('SBR_SENDER_EMAIL')||'';
 let templateReady=false;try{const m=message_();compose_(m);templateReady=true}catch(_){}
 const tabs=tabs_().map(c=>{
  let sourceReady=false,triggerReady=false;
  try{source_(c);sourceReady=true}catch(_){}
  try{triggerReady=triggerReady_(c)}catch(_){}
  return {id:c.id,gid:c.gid,sheet:c.sheet,sourceReady,triggerReady,triggerVersion:c.triggerVersion||0,eligibilityReady:!needsEligibility_(c)||eligibilityReady_(c)};
 });
 const activeIds=new Set(tabs.map(c=>c.id)),managed=managedTriggers_();
 return {account,expected,senderReady:senderReady_(),templateReady,gmailReady:gmailAuthorizationReady_(),gmailBlock:gmailBlock_(),queue:queueStatus_(),tabs,triggerCount:managed.length,orphanCount:managed.filter(t=>!activeIds.has(t.getTriggerSourceId())).length};
}
function managerPinSender(expected){
 const actor=admin_();
 return locked_(()=>{
  if(String(expected||'').trim().toLowerCase()!==actor||!validEmail_(actor))throw Error('Confirm the displayed Google account.');
  if(tabs_().some(c=>c.mode!=='OFF'))throw Error('Pause all tabs before confirming sender.');
  const p=props_(),old=p.getProperty('SBR_SENDER_EMAIL');
  if(old&&old.toLowerCase()!==actor)throw Error('Sender account already pinned.');
  p.setProperty('SBR_SENDER_EMAIL',actor);return true;
 });
}

/** Counts rows, not inferred need for email. Historical dates only from known delivery records. */
function dashboardCharts_(rows,tabs){
 const daily={},byTab=tabs.map(c=>({gid:c.gid,sheet:tabLabel_(c),total:0,sent:0,pending:0,review:0})),index=new Map(tabs.map((c,i)=>[tabKey_(c),byTab[i]]));
 let undated=0;
 for(const row of rows){
  const t=index.get(tabKey_(row));if(t){t.total++;t[row.category]++}
  if(row.category==='sent'){
   const m=statusCode_(row.status)==='SENT'&&String(row.status).match(/\| (\d{4}-\d{2}-\d{2}) \d{2}:\d{2}:\d{2}$/);
   if(m)daily[m[1]]=(daily[m[1]]||0)+1;else undated++;
  }
 }
 const today=Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd');
 return {daily,byTab,undated,today};
}
function managerSaveAutomation(gid,allowed,enable){
 admin_();const values=normalizeAllowedStatuses_(allowed);
 const current=locked_(()=>{const c=selectTab_(tabs_(),gid);if(!c)throw Error('Select a configured tab.');
  if(values.length&&!c.eligibilityCol)throw Error('Map a customer status column first.');
  source_(c);saveTab_({...c,mode:'OFF',allowedStatuses:values});return gid;
 });
 return enable?managerSetMode('ON',current):'OFF';
}
function managerRestoreTrigger(id,replace=false){
 admin_();return locked_(()=>{
  const scope=id==null||id==='all'?'all':String(id),all=tabs_(),tabs=scope==='all'?all:all.filter(c=>c.id===scope);
  if(!tabs.length)throw Error('Connect a sheet first.');
  // Pause affected tabs only. Create replacement before removing old triggers.
  for(const c of tabs)saveTab_({...c,mode:'OFF'});
  for(const c of tabs)source_(c);
  const ids=new Map();
  for(const c of tabs)if(!ids.has(c.id))ids.set(c.id,ensureWorkbookTrigger_(c.id,replace===true));
  for(const c of tabs)saveTab_({...c,mode:'OFF',uid:ids.get(c.id),triggerVersion:412});
  return true;
 });
}

function managerResumeFollowup(s){
 const actor=admin_();return queueLock_(()=>{
  const c=s?tab_(s.id,s.gid):null;if(!c||c.mode!=='ON'||!c.approvers.includes(actor)||!senderReady_())throw Error('เปิดแท็บและยืนยันผู้ส่งก่อน');
  const sh=source_(c);if(!Number.isInteger(s.row)||s.row<2||s.row>sh.getLastRow())throw Error('Invalid row.');
  const current=snapshot_(sh,c,s.row);
  if(!sameSnapshot_(s,current)||statusCode_(current.status)!=='FIRST_SENT'||current.legacySent)throw Error('สถานะเปลี่ยนหรือผลการส่งไม่แน่นอน ตรวจสอบ Gmail');
  const m=message_(),r=sequenceReceipt_(sh.getRange(s.row,c.statusCol));if(r.templateHash!==m.hash)throw Error('แม่แบบเปลี่ยน ตรวจสอบก่อนส่งต่อ');
  if(!current.checked){sh.getRange(s.row,c.sendCol).setValue(true);SpreadsheetApp.flush()}
  return {outcome:enqueueFollowup_(sh,c,s.row,actor,{...current,checked:true})};
 });
}
