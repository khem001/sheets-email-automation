/** V2 administrator web console. Deploy only to yourself. Both channels use the shared send engine. */
function webAdmin_() {
  const p=PropertiesService.getScriptProperties();
  const actor=Session.getActiveUser().getEmail().toLowerCase();
  const owner=String(p.getProperty('WEB_ADMIN_EMAIL')||'').trim().toLowerCase();
  if(!owner || !actor || actor!==owner || actor!==Session.getEffectiveUser().getEmail().toLowerCase()) throw new Error('Administrator identity not verified.');
  return p;
}
function doGet(){webAdmin_();return HtmlService.createHtmlOutputFromFile('Manager').setTitle('Email Automation Manager');}
function managerState(view,offset){
 const p=webAdmin_();offset=Math.max(0,Math.floor(Number(offset)||0));const limit=25;
 if(view==='signature')return {signature:p.getProperty('WEB_SIGNATURE')||''};
 if(view==='settings'||view==='sheets')return {};
 const c=settings_(), ss=SpreadsheetApp.openById(c.id), sh=ss.getSheetByName(c.sheet);
 assertSource_(sh,c);
 if(view==='dashboard')return {mode:c.mode,quota:MailApp.getRemainingDailyQuota(),sheet:c.sheet,workbook:ss.getName(),rows:Math.max(0,sh.getLastRow()-1)};
 if(view==='templates'||view==='history'){
 const isTemplate=view==='templates',s=ss.getSheetByName(isTemplate?c.templates:c.logs),total=s?Math.max(0,s.getLastRow()-1):0,n=Math.max(0,Math.min(limit,total-offset));
 const rows=n?s.getRange(isTemplate?offset+2:total-offset-n+2,1,n,isTemplate?3:6).getDisplayValues():[];
 return {items:isTemplate?rows:rows.reverse(),total,offset};
 }
 if(view==='recipients'){
 const total=Math.max(0,sh.getLastRow()-1),n=Math.max(0,Math.min(limit,total-offset));
 assertApprovalSource_(sh,c);
 const names=n?sh.getRange(offset+2,c.nameCol,n,1).getDisplayValues():[],emails=n?sh.getRange(offset+2,c.emailCol,n,1).getDisplayValues():[],meta=n?sh.getRange(offset+2,c.start,n,4).getValues():[];
 const ts=ss.getSheetByName(c.templates);
 if(!ts||!sameHeaders_(ts.getRange(1,1,1,3).getDisplayValues()[0],SEA.templateHeaders))throw new Error('Templates unavailable.');
 const count=Math.max(0,ts.getLastRow()-1);
 if(count>500)throw new Error('Template limit for dropdown: 500. Archive unused templates first.');
 const keys=count?ts.getRange(2,1,count,1).getDisplayValues().flat().filter(Boolean):[];
 return {items:names.map((r,i)=>[offset+i+2,r[0],emails[i][0],String(meta[i][2]||''),String(meta[i][0]||''),meta[i][1]===true,Boolean(meta[i][3])]),total,offset,keys:[...new Set(keys)],mode:c.mode,sourceId:c.id,sourceSheet:c.sheet};

 }
 throw new Error('Unknown view');
}
function managerInspect(url){
 webAdmin_();const m=String(url).match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/);
 if(!m)throw new Error('Use a Google Sheets link.');
 const ss=SpreadsheetApp.openById(m[1]);
 return {name:ss.getName(),tabs:ss.getSheets().map(s=>({name:s.getName(),headers:s.getLastColumn()?s.getRange(1,1,1,Math.min(100,s.getLastColumn())).getDisplayValues()[0]:[]}))};
}
function managerSaveSignature(value){const p=webAdmin_();value=String(value);if(value.length>3000)throw new Error('Signature too long');p.setProperty('WEB_SIGNATURE',value);return true;}
function managerStop(){webAdmin_();disableAutomation();return true;}
function managerSaveTemplate(key,subject,body){
 webAdmin_(); const c=settings_();if(c.mode!=='OFF')throw new Error('Turn automation OFF before editing.');
 key=String(key).trim();subject=String(subject).trim();body=String(body);
 if(!/^[a-zA-Z0-9_-]{1,64}$/.test(key)||!subject||/[\r\n]/.test(subject)||!body.trim())throw new Error('Invalid template.');
 render_(subject,{name:'Test',email:'test@example.invalid'});render_(body,{name:'Test',email:'test@example.invalid'});
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{if(settings_().mode!=='OFF')throw new Error('Automation active.');const ss=SpreadsheetApp.openById(c.id),s=ss.getSheetByName(c.templates);
 if(!s||!sameHeaders_(s.getRange(1,1,1,3).getDisplayValues()[0],SEA.templateHeaders))throw new Error('Template sheet unavailable.');
 const keys=s.getLastRow()>1?s.getRange(2,1,s.getLastRow()-1,1).getDisplayValues().flat():[];
 const hits=keys.map((k,i)=>k===key?i+2:0).filter(Boolean);if(hits.length>1)throw new Error('Duplicate key.');
 s.getRange(hits[0]||s.getLastRow()+1,1,1,3).setValues([[key,safeCell_(subject),safeCell_(body)]]);return true;
 }finally{lock.releaseLock();}
}

/** Snapshot checks prevent approval of a stale or moved row. No client-supplied message is sent. */
function managerRowAction(action,snapshot,key){
 webAdmin_();
 if(!['select','approve'].includes(action)||!snapshot||!Number.isInteger(snapshot.row))throw new Error('Invalid request.');
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  const c=settings_(),actor=Session.getActiveUser().getEmail().toLowerCase();
  if(!c.approvers.includes(actor))throw new Error('Approver not authorized.');
  if(snapshot.id!==c.id||snapshot.sheet!==c.sheet||snapshot.mode!==c.mode)throw new Error('Source or mode changed. Refresh.');
  const ss=SpreadsheetApp.openById(c.id),sh=ss.getSheetByName(c.sheet),row=snapshot.row;
  assertApprovalSource_(sh,c);
  if(row<2||row>sh.getLastRow())throw new Error('Row moved. Refresh.');
  const name=sh.getRange(row,c.nameCol).getDisplayValue(),email=sh.getRange(row,c.emailCol).getDisplayValue();
  const cells=sh.getRange(row,c.start,1,4).getValues()[0];
  if(name!==snapshot.name||email!==snapshot.email||String(cells[0]||'')!==snapshot.key||String(cells[2]||'')!==snapshot.status||Boolean(cells[3])!==snapshot.sent||(cells[1]===true)!==snapshot.checked)throw new Error('Row changed. Refresh.');
  if(SEA.terminal.includes(String(cells[2]))||cells[3]!==''||cells[1]===true)throw new Error('Already approved or reserved. Review in sheet.');
  if(action==='select'){
   key=String(key||'');
   if(key)loadTemplate_(ss,c,key,{name:'Test User',email:'test@example.invalid'});
   sh.getRange(row,c.start).setValue(safeCell_(key));SpreadsheetApp.flush();
   return 'TEMPLATE_SAVED';
  }
  if(c.mode==='OFF')throw new Error('Automation is OFF.');
  if(!snapshot.key||!name.trim()||!validEmail_(email.trim()))throw new Error('Select a template and valid recipient.');
  sh.getRange(row,c.start+1).setValue(true);SpreadsheetApp.flush();
  return sendApprovedRow_(ss,sh,c,row,actor);
 }finally{lock.releaseLock();}
}
