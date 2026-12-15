/** SBR Email Automation V4.9.2 — manual approval, fixed email content from Sheet or web; one shared send engine. */
const SEA=Object.freeze({handler:'handleApprovalEdit',sendHeader:'ส่งอีเมลอัตโนมัติ',statusHeader:'สถานะการส่ง',config:'DISCORD_CONFIG_V3',mail:'DISCORD_MESSAGE_V3',prefix:'DISCORD_V3:',modes:['OFF','ON']});
function props_(){return PropertiesService.getScriptProperties()}
// The web deployment is explicitly MYSELF / USER_DEPLOYING.
function admin_(){
 const owner=String(Session.getEffectiveUser().getEmail()||'').trim().toLowerCase();
 if(!owner)throw Error('Execution account unavailable.');
 const expected=props_().getProperty('SBR_SENDER_EMAIL');
 if(expected&&owner!==expected.trim().toLowerCase())throw Error('Incorrect execution account.');
 return owner;
}
function senderReady_(){try{const expected=String(props_().getProperty('SBR_SENDER_EMAIL')||'').trim().toLowerCase();return !!expected&&admin_()===expected}catch(_){return false}}
function eligibilityReady_(c){return !!(c&&c.eligibilityCol&&Array.isArray(c.allowedStatuses)&&c.allowedStatuses.length)}
function eligibilityAllowed_(c,value){return eligibilityReady_(c)&&c.allowedStatuses.includes(String(value||'').trim())}
function needsEligibility_(c){return Number(c.localImportVersion)>=49?!!(Array.isArray(c.allowedStatuses)&&c.allowedStatuses.length):Number(c.localImportVersion)>=47||!!c.eligibilityCol}
function config_(){const raw=props_().getProperty(SEA.config);return raw?JSON.parse(raw):null}
// Keep each tab in its own private property (not a copy of customer data).
const TAB_PREFIX='DISCORD_TAB_V33:';
// Old mode settings never enable actual sending after upgrade.
function manualConfig_(c){const {testTo,...rest}=c;return {...rest,mode:c.mode==='ON'?'ON':'OFF'}}
function tabs_(){
 const p=props_(),all=p.getProperties();
 const tabs=Object.keys(all).filter(k=>k.startsWith(TAB_PREFIX)).map(k=>{const c=JSON.parse(all[k]);return manualConfig_({...c,mode:c.localImportVersion===49?c.mode:'OFF'})});
 if(tabs.length)return tabs.sort((a,b)=>String(a.sheet).localeCompare(String(b.sheet),'th',{numeric:true}));
 const old=config_();return old?[manualConfig_({...old,mode:'OFF',legacyUpgrade:true})]:[];
}
function tab_(id,gid){return tabs_().find(c=>c.id===id&&c.gid===Number(gid))||null}
function saveTab_(c){
 const p=props_(),old=config_();
 // Preserve the legacy tab on first V3.3 write, always paused on migration.
 if(old&&!p.getProperty(TAB_PREFIX+old.id+':'+old.gid)){
  p.setProperty(SEA.config,JSON.stringify(manualConfig_({...old,mode:'OFF'})));
  p.setProperty(TAB_PREFIX+old.id+':'+old.gid,JSON.stringify(manualConfig_({...old,mode:'OFF',legacyUpgrade:true})));
 }
 const serialized=JSON.stringify(manualConfig_({...c,localImportVersion:49}));if(Utilities.newBlob(serialized).getBytes().length>7500)throw Error('Tab configuration too large.');
 p.setProperty(TAB_PREFIX+c.id+':'+c.gid,serialized);
}
function optionalHeaders_(sh,c){
 for(const key of ['package','note','nickname','phone','purchase']){
  if(c[key+'Col']&&header_(sh,c[key+'Col'])!==c[key+'Header'])throw Error('Mapped column changed: '+key+'. Reconnect tab.');
 }
}
function readDeadline_(){return Date.now()+240000}
function checkReadTime_(deadline){if(Date.now()>=deadline)throw Error('Read time budget reached. Select a smaller tab or try again. No partial results used.')}
function duplicateDelivery_(c,row,email){
 // Send authority: exact email lookup in every registered tab, including OFF.
 // Do not use cached UI flags or read entire email/status columns into memory.
 const normalized=email.trim().toLowerCase(),deadline=readDeadline_(),ss=SpreadsheetApp.openById(c.id);
 for(const other of tabs_()){
  checkReadTime_(deadline);
  const sh=source_(other,ss),n=Math.max(0,sh.getLastRow()-1);
  if(!n)continue;
  const matches=sh.getRange(2,other.emailCol,n,1).createTextFinder(email.trim()).useRegularExpression(false).matchCase(false).matchEntireCell(false).matchFormulaText(false).findAll();
  checkReadTime_(deadline);
  for(const hit of matches){
   checkReadTime_(deadline);
   const r=hit.getRow();if(other.id===c.id&&other.gid===c.gid&&r===row)continue;
   if(hit.getDisplayValue().trim().toLowerCase()!==normalized)continue;
   const legacy=other.legacySentCol&&sh.getRange(r,other.legacySentCol).getValue()!=='';
   if(legacy||!retryable_(sh.getRange(r,other.statusCol).getDisplayValue()))return true;
  }
 }
 checkReadTime_(deadline);return false;
}
function locked_(fn){const l=LockService.getScriptLock();l.waitLock(30000);try{return fn()}finally{l.releaseLock()}}
function validEmail_(s){return typeof s==='string'&&s.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s)}
function stamp_(){return Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd HH:mm:ss')}
function fixedMailText_(s){const value=String(s||'');if(/\{\{[^{}]*\}\}/.test(value))throw Error('Email variables are no longer supported. Save a generic template without customer details.');return value}
function header_(sh,col){return sh.getRange(1,col).getDisplayValue().trim()}
function source_(c,workbook){
 if(!c)throw Error('Connect a spreadsheet first.');
 const ss=workbook&&workbook.getId()===c.id?workbook:SpreadsheetApp.openById(c.id),sh=ss.getSheets().find(s=>s.getSheetId()===c.gid);
 if(!sh||![['nameCol','nameHeader'],['emailCol','emailHeader'],['sendCol','sendHeader'],['statusCol','statusHeader']].every(([k,h])=>header_(sh,c[k])===c[h]))throw Error('Sheet headers changed. Turn OFF and reconnect.');
 if(c.eligibilityCol&&header_(sh,c.eligibilityCol)!==c.eligibilityHeader)throw Error('Eligibility header changed. Pause and reconnect.');
 if(c.legacySentCol&&header_(sh,c.legacySentCol)!=='Sent At')throw Error('Legacy Sent At header changed.');
 return sh;
}
function statusCode_(s){return String(s||'').split(' | ')[0].trim()}
function retryable_(s){return ['','DISABLED','DRY_RUN_OK','TEST_SENT','INVALID_RECIPIENT','INVALID_TEMPLATE','QUOTA_EXHAUSTED','APPROVER_NOT_VERIFIED','ROW_CHANGED','DUPLICATE_DELIVERY','DUPLICATE_CHECK_FAILED','INELIGIBLE_STATUS','SENDER_NOT_VERIFIED'].includes(statusCode_(s))}
function snapshot_(sh,c,row){
 return {row,name:sh.getRange(row,c.nameCol).getDisplayValue(),email:sh.getRange(row,c.emailCol).getDisplayValue(),eligibility:c.eligibilityCol?sh.getRange(row,c.eligibilityCol).getDisplayValue().trim():'',checked:sh.getRange(row,c.sendCol).isChecked()===true,status:sh.getRange(row,c.statusCol).getDisplayValue(),legacySent:!!(c.legacySentCol&&sh.getRange(row,c.legacySentCol).getValue()!=='')};
}
function sameSnapshot_(a,b){return ['row','name','email','eligibility','checked','status','legacySent'].every(k=>a[k]===b[k])}
function message_(){
 const cfg=privateMailConfig_();if(cfg)return privateMailRead_(cfg);
 const raw=props_().getProperty(SEA.mail);if(!raw)throw Error('Save an email template first.');
 const m=JSON.parse(raw);if(!m.subject||!m.body||/[\r\n]/.test(m.subject))throw Error('Invalid email.');return m;
}
function compose_(m){if(m.privateHtml)return composePrivate_(m);const subject=fixedMailText_(m.subject).trim(),body=fixedMailText_(m.body+(m.signature?'\n\n'+m.signature:''));if(!subject||/[\r\n]/.test(subject)||!body.trim())throw Error('Invalid email.');return {subject,body}}
function eventActor_(e){try{return String(e.user?e.user.getEmail():'').toLowerCase()}catch(_){return ''}}
function eventMatches_(e,c){return !!(c&&c.uid&&e&&e.range&&e.source&&String(e.triggerUid)===String(c.uid)&&e.source.getId()===c.id&&e.range.getSheet().getSheetId()===c.gid&&e.range.getNumRows()===1&&e.range.getNumColumns()===1&&e.range.getColumn()===c.sendCol&&e.range.getRow()>1&&e.value==='TRUE'&&e.oldValue!=='TRUE')}
function handleApprovalEdit(e){
 // Most ordinary sheet edits stop before any spreadsheet read, lock or mail call.
 if(!e||e.value!=='TRUE'||!e.range||e.range.getNumRows()!==1||e.range.getNumColumns()!==1)return;
 const select=()=>e.source?tab_(e.source.getId(),e.range.getSheet().getSheetId()):null;
 if(!eventMatches_(e,select()))return;
 return locked_(()=>{const c=select();if(!eventMatches_(e,c))return;const sh=source_(c);return sendApprovedRow_(sh,c,e.range.getRow(),eventActor_(e))});
}
function sendApprovedRow_(sh,c,row,actor,expected){
 const before=snapshot_(sh,c,row),box=sh.getRange(row,c.sendCol),status=sh.getRange(row,c.statusCol);
 if(expected&&!sameSnapshot_(expected,before))throw Error('Row changed after approval. Refresh and review checkbox. No email sent.');
 if(!before.checked)return 'NOT_APPROVED';
 if(before.legacySent||!retryable_(before.status))return 'ALREADY_PROCESSED_OR_REVIEW';
 const eventId=Utilities.getUuid();
 const record=code=>{status.setValue(code+' | '+stamp_());console.log(JSON.stringify({eventId,sheetId:c.gid,row,code}));return code};
 const fail=code=>{record(code);box.setValue(false);SpreadsheetApp.flush();return code};
 if(c.mode!=='ON')return fail('DISABLED');
 if(!actor||!c.approvers.includes(actor))return fail('APPROVER_NOT_VERIFIED');
 if(Number(c.localImportVersion)>=48&&!senderReady_())return fail('SENDER_NOT_VERIFIED');
 if(needsEligibility_(c)&&!eligibilityAllowed_(c,before.eligibility))return fail('INELIGIBLE_STATUS');
 const email=before.email.trim();
 if(!validEmail_(email))return fail('INVALID_RECIPIENT');
 let m,msg;try{m=message_();msg=compose_(m)}catch(_){return fail('INVALID_TEMPLATE')}
 try{if(duplicateDelivery_(c,row,email))return fail('DUPLICATE_DELIVERY')}catch(_){return fail('DUPLICATE_CHECK_FAILED')}
 if(MailApp.getRemainingDailyQuota()<1)return fail('QUOTA_EXHAUSTED');
 if(!sameSnapshot_(before,snapshot_(sh,c,row)))throw Error('Row changed during checks. Review row and checkbox. No email sent.');
 record('SENDING');SpreadsheetApp.flush();
 try{
  MailApp.sendEmail({...msg,to:email});
  const result=record('SENT');
  SpreadsheetApp.flush();return result;
 }catch(_){try{record('REVIEW_REQUIRED');SpreadsheetApp.flush()}catch(_){}throw Error('Delivery uncertain. Review sender mailbox. Never retry automatically.')}
}
function runSelfTests(){
 admin_();
 const checks=[validEmail_('a@example.com'),!validEmail_('a@example.com,b@example.com'),retryable_('TEST_SENT | 2026-01-01'),!retryable_('SENT | 2026-01-01'),!retryable_('SENDING'),!retryable_('REVIEW_REQUIRED'),!retryable_('unknown status'),fixedMailText_('Hello customer')==='Hello customer',compose_({subject:'Hi',body:'Join',signature:'Team'}).body==='Join\n\nTeam'];
 if(checks.some(x=>!x))throw Error('Self test failed');return checks.length+' passed';
}
