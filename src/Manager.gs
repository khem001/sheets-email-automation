/** Private Discord email console. All public endpoints authenticate the installer. */
function doGet(){admin_();return HtmlService.createHtmlOutputFromFile('Manager').setTitle('Discord Email Manager')}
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
 const a=positions(SEA.sendHeader),b=positions(SEA.statusHeader);
 const old=[];for(let i=0;i<h.length-3;i++)if(h.slice(i,i+4).join('|')==='Email Template|Approve Send|Email Status|Sent At')old.push({sendCol:i+2,statusCol:i+3,legacySentCol:i+4});
 if(old.length>1)throw Error('Multiple legacy layouts. Review manually.');
 if(a.length||b.length){if(a.length!==1||b.length!==1||old.length)throw Error('Incomplete or conflicting Discord columns. Review manually.');return {sendCol:a[0],statusCol:b[0]}}
 return old[0]||null;
}
function managerConnect(req){
 const actor=admin_();return locked_(()=>{
  if(!req||!['auto','manual'].includes(req.kind)||!req.headers)throw Error('Invalid setup request.');
  const p=props_(),id=sheetId_(req.url),sh=getSheet_(id,req.gid),gid=sh.getSheetId(),h=headers_(sh);
  const n=Number(req.nameCol),e=Number(req.emailCol);
  const good=col=>Number.isInteger(col)&&col>0&&col<=h.length&&!!h[col-1];
  if(!good(n)||!good(e)||n===e||req.headers[n-1]!==h[n-1]||req.headers[e-1]!==h[e-1])throw Error('Source headers changed or invalid.');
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
  if(new Set([n,e,pair.sendCol,pair.statusCol]).size!==4||[n,e].includes(pair.legacySentCol))throw Error('Columns overlap.');
  const old=config_(),approvers=[...new Set([actor,...String(p.getProperty('APPROVER_EMAILS')||'').split(',').map(x=>x.trim().toLowerCase()).filter(validEmail_)])];
  // Pause before touching spreadsheet or triggers; partial setup remains OFF.
  p.setProperty('MODE','OFF');if(old)p.setProperty(SEA.config,JSON.stringify({...old,mode:'OFF'}));
  if(fresh){
   if(sh.getMaxColumns()<pair.statusCol)sh.insertColumnsAfter(sh.getMaxColumns(),pair.statusCol-sh.getMaxColumns());
   if(!sh.getRange(1,pair.sendCol,Math.max(1,sh.getLastRow()),2).isBlank())throw Error('Destination no longer empty.');
   sh.getRange(1,pair.sendCol,1,2).setValues([[SEA.sendHeader,SEA.statusHeader]]).setBackground('#6941c6').setFontColor('#ffffff').setFontWeight('bold');
  }
  const c={id,gid,sheet:sh.getName(),nameCol:n,emailCol:e,nameHeader:h[n-1],emailHeader:h[e-1],sendCol:pair.sendCol,statusCol:pair.statusCol,sendHeader:header_(sh,pair.sendCol),statusHeader:header_(sh,pair.statusCol),legacySentCol:pair.legacySentCol||0,approvers,mode:'OFF',testTo:old?.testTo||p.getProperty('TEST_EMAIL')||'',uid:''};
  p.setProperty(recordKey,JSON.stringify({sendCol:c.sendCol,statusCol:c.statusCol,sendHeader:c.sendHeader,statusHeader:c.statusHeader,legacySentCol:c.legacySentCol}));
  if(sh.getMaxRows()<2)sh.insertRowsAfter(1,1);
  sh.getRange(2,c.sendCol,sh.getMaxRows()-1,1).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().setAllowInvalid(false).build());
  protection_(sh,sh.getRange(1,c.sendCol,1,1),'send-header',[]);
  protection_(sh,sh.getRange(2,c.sendCol,sh.getMaxRows()-1,1),'approval',approvers);
  protection_(sh,sh.getRange(1,c.statusCol,sh.getMaxRows(),1),'status',[]);
  SpreadsheetApp.flush();
  // Reuse the existing onEdit for this file. Only one source is active at a time.
  const triggers=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===SEA.handler);
  const existing=triggers.find(t=>t.getTriggerSourceId()===id&&t.getEventType()===ScriptApp.EventType.ON_EDIT);
  const trigger=existing||ScriptApp.newTrigger(SEA.handler).forSpreadsheet(id).onEdit().create();
  c.uid=trigger.getUniqueId();
  triggers.filter(t=>t.getUniqueId()!==c.uid).forEach(t=>ScriptApp.deleteTrigger(t));
  p.setProperty(SEA.config,JSON.stringify(c));
  return {created:fresh,legacy:!!c.legacySentCol,mode:c.mode,sendCol:c.sendCol,statusCol:c.statusCol};
 });
}
function managerState(view,offset){
 admin_();const c=config_();if(view==='editor')return {message:JSON.parse(props_().getProperty(SEA.mail)||'{}')};
 if(view==='settings')return {mode:c?.mode||'OFF',testTo:c?.testTo||'',connected:!!c};
 if(view==='sheets')return {connection:c?{sheet:c.sheet,id:c.id,sendCol:c.sendCol,statusCol:c.statusCol}:null};
 if(!c)return {connected:false};
 const sh=source_(c),total=Math.max(0,sh.getLastRow()-1);
 if(view==='dashboard')return {connected:true,mode:c.mode,quota:MailApp.getRemainingDailyQuota(),total,sheet:sh.getName()};
 if(view!=='recipients')throw Error('Unknown view.');
 offset=Math.max(0,Math.floor(Number(offset)||0));const count=Math.max(0,Math.min(25,total-offset));
 const read=col=>count?sh.getRange(offset+2,col,count,1).getDisplayValues().flat():[];
 const names=read(c.nameCol),emails=read(c.emailCol),status=read(c.statusCol),boxes=count?sh.getRange(offset+2,c.sendCol,count,1).getValues().flat():[],legacy=c.legacySentCol?read(c.legacySentCol):[];
 return {connected:true,id:c.id,gid:c.gid,mode:c.mode,total,offset,items:names.map((name,i)=>({row:offset+i+2,name,email:emails[i],status:status[i],checked:boxes[i]===true,legacySent:!!legacy[i],locked:!!legacy[i]||!retryable_(status[i])||boxes[i]===true}))};
}
function managerSaveMessage(m){
 admin_();return locked_(()=>{
  const c=config_();if(c&&c.mode!=='OFF')throw Error('Set OFF before editing.');
  const clean={subject:String(m.subject||'').trim(),body:String(m.body||''),signature:String(m.signature||'')};
  compose_(clean,{name:'Test User',email:'test@example.invalid'});const json=JSON.stringify(clean);
  if(Utilities.newBlob(json).getBytes().length>7500)throw Error('Message too long for private settings.');
  props_().setProperty(SEA.mail,json);return true;
 });
}
function managerSetMode(mode,testTo){
 admin_();return locked_(()=>{const c=config_();if(!c)throw Error('Connect a sheet first.');if(!SEA.modes.includes(mode))throw Error('Invalid mode.');
  testTo=String(testTo||'').trim();if(mode==='TEST'&&!validEmail_(testTo))throw Error('Enter a test mailbox.');
  if(mode!=='OFF'){source_(c);compose_(message_(),{name:'Test User',email:'test@example.invalid'});if(!ScriptApp.getProjectTriggers().some(t=>t.getUniqueId()===c.uid))throw Error('Reconnect to restore trigger.');}
  props_().setProperty(SEA.config,JSON.stringify({...c,mode,testTo}));return mode;
 });
}
function managerApprove(s){
 const actor=admin_();return locked_(()=>{const c=config_();if(!c||!s||s.id!==c.id||s.gid!==c.gid||s.mode!==c.mode||c.mode==='OFF')throw Error('Source or mode changed. Refresh.');
  if(!c.approvers.includes(actor))throw Error('Not authorized.');
  const sh=source_(c);if(!Number.isInteger(s.row)||s.row<2||s.row>sh.getLastRow())throw Error('Row moved.');
  const current=snapshot_(sh,c,s.row);if(!sameSnapshot_(s,current)||current.checked||current.legacySent||!retryable_(current.status))throw Error('Row changed or already processed. Refresh.');
  if(!current.name.trim()||!validEmail_(current.email.trim()))throw Error('Invalid recipient.');
  sh.getRange(s.row,c.sendCol).setValue(true);SpreadsheetApp.flush();return sendApprovedRow_(sh,c,s.row,actor);
 });
}
function managerDisconnect(){
 admin_();return locked_(()=>{const c=config_();if(c)props_().setProperty(SEA.config,JSON.stringify({...c,mode:'OFF'}));ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===SEA.handler).forEach(t=>ScriptApp.deleteTrigger(t));props_().deleteProperty(SEA.config);props_().setProperty('MODE','OFF');return true});
}
