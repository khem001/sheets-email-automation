/** Discord Email Manager V3 — one invite, two sheet columns, one edit trigger. */
const SEA=Object.freeze({handler:'handleApprovalEdit',sendHeader:'ส่งอีเมล Discord',statusHeader:'สถานะการส่ง',config:'DISCORD_CONFIG_V3',mail:'DISCORD_MESSAGE_V3',prefix:'DISCORD_V3:',modes:['OFF','DRY_RUN','TEST','LIVE']});
function props_(){return PropertiesService.getScriptProperties()}
function admin_(){
 const p=props_(),actor=String(Session.getActiveUser().getEmail()||'').toLowerCase(),owner=String(p.getProperty('WEB_ADMIN_EMAIL')||'').trim().toLowerCase();
 if(!actor||actor!==owner||actor!==String(Session.getEffectiveUser().getEmail()||'').toLowerCase())throw Error('Administrator identity not verified.');
 return actor;
}
function config_(){const raw=props_().getProperty(SEA.config);return raw?JSON.parse(raw):null}
// Keep each tab in its own private property (not a copy of customer data).
const TAB_PREFIX='DISCORD_TAB_V33:';
function tabs_(){
 const p=props_(),all=p.getProperties();
 const tabs=Object.keys(all).filter(k=>k.startsWith(TAB_PREFIX)).map(k=>JSON.parse(all[k]));
 if(tabs.length)return tabs.sort((a,b)=>String(a.sheet).localeCompare(String(b.sheet),'th',{numeric:true}));
 const old=config_();return old?[{...old,mode:'OFF',legacyUpgrade:true}]:[];
}
function tab_(id,gid){return tabs_().find(c=>c.id===id&&c.gid===Number(gid))||null}
function saveTab_(c){
 const p=props_(),old=config_();
 // Preserve the legacy tab on first V3.3 write, always paused on migration.
 if(old&&!p.getProperty(TAB_PREFIX+old.id+':'+old.gid)){
  p.setProperty(SEA.config,JSON.stringify({...old,mode:'OFF'}));
  p.setProperty(TAB_PREFIX+old.id+':'+old.gid,JSON.stringify({...old,mode:'OFF',legacyUpgrade:true}));
 }
 const serialized=JSON.stringify(c);if(Utilities.newBlob(serialized).getBytes().length>7500)throw Error('Tab configuration too large.');
 p.setProperty(TAB_PREFIX+c.id+':'+c.gid,serialized);
}
function optionalHeaders_(sh,c){
 for(const key of ['package','note','nickname','phone','purchase']){
  if(c[key+'Col']&&header_(sh,c[key+'Col'])!==c[key+'Header'])throw Error('Mapped column changed: '+key+'. Reconnect tab.');
 }
}
function duplicateDelivery_(c,row,email){
 // Under the same ScriptLock as the send. Includes paused tabs; never trust UI flags.
 const normalized=email.trim().toLowerCase();let scanned=0;
 for(const other of tabs_()){
  const sh=source_(other),n=Math.max(0,sh.getLastRow()-1);
  scanned+=n;if(n>20000||scanned>40000)throw Error('Duplicate check row limit exceeded.');
  for(let start=0;start<n;start+=2000){
   const count=Math.min(2000,n-start),read=col=>sh.getRange(start+2,col,count,1).getDisplayValues().flat();
   const emails=read(other.emailCol);
   const matches=[];for(let i=0;i<count;i++)if(emails[i].trim().toLowerCase()===normalized&&!(other.id===c.id&&other.gid===c.gid&&start+i+2===row))matches.push(i);
   if(!matches.length)continue;
   const statuses=read(other.statusCol),legacy=other.legacySentCol?read(other.legacySentCol):[];
   if(matches.some(i=>legacy[i]||!retryable_(statuses[i])))return true;
  }
 }
 return false;
}
function locked_(fn){const l=LockService.getScriptLock();l.waitLock(30000);try{return fn()}finally{l.releaseLock()}}
function validEmail_(s){return typeof s==='string'&&s.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s)}
function stamp_(){return Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd HH:mm:ss')}
function render_(s,v){return String(s).replace(/\{\{\s*(\w+)\s*\}\}/g,(_,k)=>{if(!Object.prototype.hasOwnProperty.call(v,k))throw Error('Unknown field: '+k);return v[k]})}
function header_(sh,col){return sh.getRange(1,col).getDisplayValue().trim()}
function source_(c){
 if(!c)throw Error('Connect a spreadsheet first.');
 const ss=SpreadsheetApp.openById(c.id),sh=ss.getSheets().find(s=>s.getSheetId()===c.gid);
 if(!sh||![['nameCol','nameHeader'],['emailCol','emailHeader'],['sendCol','sendHeader'],['statusCol','statusHeader']].every(([k,h])=>header_(sh,c[k])===c[h]))throw Error('Sheet headers changed. Turn OFF and reconnect.');
 if(c.legacySentCol&&header_(sh,c.legacySentCol)!=='Sent At')throw Error('Legacy Sent At header changed.');
 return sh;
}
function statusCode_(s){return String(s||'').split(' | ')[0].trim()}
function retryable_(s){return ['','DISABLED','DRY_RUN_OK','TEST_SENT','INVALID_RECIPIENT','INVALID_TEMPLATE','QUOTA_EXHAUSTED','APPROVER_NOT_VERIFIED','ROW_CHANGED','DUPLICATE_DELIVERY','DUPLICATE_CHECK_FAILED'].includes(statusCode_(s))}
function snapshot_(sh,c,row){
 return {row,name:sh.getRange(row,c.nameCol).getDisplayValue(),email:sh.getRange(row,c.emailCol).getDisplayValue(),checked:sh.getRange(row,c.sendCol).isChecked()===true,status:sh.getRange(row,c.statusCol).getDisplayValue(),legacySent:!!(c.legacySentCol&&sh.getRange(row,c.legacySentCol).getValue()!=='')};
}
function sameSnapshot_(a,b){return ['row','name','email','checked','status','legacySent'].every(k=>a[k]===b[k])}
function message_(){
 const raw=props_().getProperty(SEA.mail);if(!raw)throw Error('Save the Discord email first.');
 const m=JSON.parse(raw);if(!m.subject||!m.body||/[\r\n]/.test(m.subject))throw Error('Invalid email.');return m;
}
function compose_(m,v){const subject=render_(m.subject,v).trim(),body=render_(m.body+(m.signature?'\n\n'+m.signature:''),v);if(!subject||/[\r\n]/.test(subject)||!body.trim())throw Error('Invalid rendered email.');return {subject,body}}
function eventActor_(e){try{return String(e.user?e.user.getEmail():'').toLowerCase()}catch(_){return ''}}
function eventMatches_(e,c){return !!(c&&c.uid&&e&&e.range&&e.source&&String(e.triggerUid)===String(c.uid)&&e.source.getId()===c.id&&e.range.getSheet().getSheetId()===c.gid&&e.range.getNumRows()===1&&e.range.getNumColumns()===1&&e.range.getColumn()===c.sendCol&&e.range.getRow()>1&&e.value==='TRUE'&&e.oldValue!=='TRUE')}
function handleApprovalEdit(e){
 // Most ordinary sheet edits stop before any spreadsheet read, lock or mail call.
 if(!e||e.value!=='TRUE'||!e.range||e.range.getNumRows()!==1||e.range.getNumColumns()!==1)return;
 const select=()=>e.source?tab_(e.source.getId(),e.range.getSheet().getSheetId()):null;
 if(!eventMatches_(e,select()))return;
 return locked_(()=>{const c=select();if(!eventMatches_(e,c))return;const sh=source_(c);return sendApprovedRow_(sh,c,e.range.getRow(),eventActor_(e))});
}
function sendApprovedRow_(sh,c,row,actor){
 const before=snapshot_(sh,c,row),box=sh.getRange(row,c.sendCol),status=sh.getRange(row,c.statusCol);
 if(!before.checked)return 'NOT_APPROVED';
 if(before.legacySent||!retryable_(before.status))return 'ALREADY_PROCESSED_OR_REVIEW';
 const eventId=Utilities.getUuid();
 const record=code=>{status.setValue(code+' | '+stamp_());console.log(JSON.stringify({eventId,sheetId:c.gid,row,code}));return code};
 const fail=code=>{record(code);box.setValue(false);SpreadsheetApp.flush();return code};
 if(c.mode==='OFF')return fail('DISABLED');
 if(!actor||!c.approvers.includes(actor))return fail('APPROVER_NOT_VERIFIED');
 const name=before.name.trim(),email=before.email.trim();
 if(!name||!validEmail_(email))return fail('INVALID_RECIPIENT');
 let m,msg;try{m=message_();msg=compose_(m,c.mode==='TEST'?{name:'Test User',email:'test@example.invalid'}:{name,email})}catch(_){return fail('INVALID_TEMPLATE')}
 if(c.mode==='DRY_RUN')return fail('DRY_RUN_OK');
 if(!['TEST','LIVE'].includes(c.mode))return fail('DISABLED');
 if(c.mode==='TEST'&&!validEmail_(c.testTo))return fail('INVALID_TEMPLATE');
 if(c.mode==='LIVE'){try{if(duplicateDelivery_(c,row,email))return fail('DUPLICATE_DELIVERY')}catch(_){return fail('DUPLICATE_CHECK_FAILED')}}
 if(MailApp.getRemainingDailyQuota()<1)return fail('QUOTA_EXHAUSTED');
 if(!sameSnapshot_(before,snapshot_(sh,c,row)))return fail('ROW_CHANGED');
 record('SENDING');SpreadsheetApp.flush();
 try{
  MailApp.sendEmail({to:c.mode==='TEST'?c.testTo:email,subject:(c.mode==='TEST'?'[TEST] ':'')+msg.subject,body:msg.body});
  const result=record(c.mode==='TEST'?'TEST_SENT':'SENT');
  if(c.mode==='TEST')box.setValue(false);
  SpreadsheetApp.flush();return result;
 }catch(_){try{record('REVIEW_REQUIRED');SpreadsheetApp.flush()}catch(_){}throw Error('Delivery uncertain. Review sender mailbox. Never retry automatically.')}
}
function runSelfTests(){
 admin_();
 const checks=[validEmail_('a@example.com'),!validEmail_('a@example.com,b@example.com'),retryable_('TEST_SENT | 2026-01-01'),!retryable_('SENT | 2026-01-01'),!retryable_('SENDING'),!retryable_('REVIEW_REQUIRED'),!retryable_('unknown status'),render_('Hi {{name}}',{name:'Test'})==='Hi Test',compose_({subject:'Hi',body:'Join',signature:'Team'},{name:'Test'}).body==='Join\n\nTeam'];
 if(checks.some(x=>!x))throw Error('Self test failed');return checks.length+' passed';
}
