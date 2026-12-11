/**
 * Sheets Email Automation — V2.1 (MIT)
 * Standalone Apps Script. Configure Script Properties privately.
 * Never store actual spreadsheet IDs, recipients, or credentials in source.
 */
const SEA = Object.freeze({
  handler: 'handleApprovalEdit',
  headers: ['Email Template', 'Approve Send', 'Email Status', 'Sent At'],
  templateHeaders: ['Key', 'Subject', 'Body'],
  logHeaders: ['Time', 'Event ID', 'Sheet', 'Row', 'Template', 'Outcome'],
  terminal: ['SENT', 'SENDING', 'REVIEW_REQUIRED'],
  prefix: 'SEA:'
});

function settings_() {
  const p = PropertiesService.getScriptProperties().getProperties();
  const c = {
    id: String(p.SPREADSHEET_ID || '').trim(),
    sheet: String(p.TARGET_SHEET || '').trim(),
    nameCol: Number(p.NAME_COLUMN || 2),
    emailCol: Number(p.EMAIL_COLUMN || 4),
    start: Number(p.APPROVAL_START_COLUMN || 11),
    nameHeader: String(p.NAME_HEADER || '').trim(),
    emailHeader: String(p.EMAIL_HEADER || '').trim(),
    templates: p.TEMPLATES_SHEET || 'Email Templates',
    logs: p.LOGS_SHEET || 'Email Logs',
    mode: p.MODE || 'OFF',
    approvers: String(p.APPROVER_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean),
    testTo: String(p.TEST_EMAIL || '').trim()
  };
  if (!c.id || !c.sheet || !c.nameHeader || !c.emailHeader ||
      ![c.nameCol,c.emailCol,c.start].every(x => Number.isInteger(x) && x > 0) ||
      c.start <= Math.max(c.nameCol,c.emailCol) || c.nameCol === c.emailCol ||
      new Set([c.sheet,c.templates,c.logs]).size !== 3 ||
      !['OFF','DRY_RUN','TEST','LIVE'].includes(c.mode)) {
    throw new Error('Invalid or incomplete private configuration.');
  }
  if (!c.approvers.length || !c.approvers.every(validEmail_)) throw new Error('Configure valid APPROVER_EMAILS.');
  if (c.mode === 'TEST' && !validEmail_(c.testTo)) throw new Error('Configure TEST_EMAIL.');
  return c;
}

function validEmail_(s) {
  return typeof s === 'string' && s.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s);
}

function assertSource_(sheet, c) {
  if (!sheet || sheet.getRange(1,c.nameCol).getDisplayValue().trim() !== c.nameHeader ||
      sheet.getRange(1,c.emailCol).getDisplayValue().trim() !== c.emailHeader) {
    throw new Error('Source column headers changed; check configuration.');
  }
}

function sameHeaders_(row, expected) {
  return expected.every((x,i) => row[i] === x);
}

function ensureAux_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else if (!sameHeaders_(sheet.getRange(1,1,1,headers.length).getDisplayValues()[0],headers)) {
    throw new Error('Existing auxiliary sheet has incompatible headers: ' + name);
  }
  return sheet;
}

/** Run as the authorized sender. No email is sent. */
function setupAutomation() {
  const c = settings_();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (c.mode !== 'OFF' && c.mode !== 'DRY_RUN') throw new Error('Set MODE=OFF before setup.');
    const ss = SpreadsheetApp.openById(c.id);
    const sh = ss.getSheetByName(c.sheet);
    assertSource_(sh,c);
    if (sh.getMaxColumns() < c.start+3) {
      sh.insertColumnsAfter(sh.getMaxColumns(),c.start+3-sh.getMaxColumns());
    }
    const range = sh.getRange(1,c.start,1,4);
    const existing = range.getDisplayValues()[0];
    if (!sameHeaders_(existing,SEA.headers)) {
      const occupied = sh.getRange(1,c.start,Math.max(1,sh.getLastRow()),4);
      if (!occupied.isBlank()) throw new Error('Approval columns contain existing data; choose empty columns.');
      range.setValues([SEA.headers]).setFontWeight('bold');
    }
    const ts = ensureAux_(ss,c.templates,SEA.templateHeaders);
    const ls = ensureAux_(ss,c.logs,SEA.logHeaders);
    if (ts.getLastRow() === 1) {
      ts.getRange(2,1,1,3).setValues([['example','Hello {{name}}','Hello {{name}},\n\nThis is an example template.']]);
    }
    const rows = sh.getMaxRows()-1;
    if (rows < 1) throw new Error('Add at least one data row.');
    sh.getRange(2,c.start+1,rows,1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireCheckbox().setAllowInvalid(false).build());
    sh.getRange(2,c.start,rows,1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInRange(ts.getRange('A2:A'),true).setAllowInvalid(false).build());
    sh.getRange(2,c.start+3,rows,1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    protectRange_(sh,sh.getRange(1,c.start+1,sh.getMaxRows(),1),'approval',c.approvers);
    protectRange_(sh,sh.getRange(1,c.start+2,sh.getMaxRows(),2),'results',[]);
    protectRange_(sh,range,'headers',[]);
    protectSheet_(ts,'templates');
    protectSheet_(ls,'logs');
    SpreadsheetApp.flush();
    // Remove only this project's matching handler triggers, never other handlers.
    ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === SEA.handler)
      .forEach(t => ScriptApp.deleteTrigger(t));
    const trigger = ScriptApp.newTrigger(SEA.handler).forSpreadsheet(c.id).onEdit().create();
    PropertiesService.getScriptProperties().setProperty('TRIGGER_UID',trigger.getUniqueId());
    return 'Installed one edit trigger. MODE remains ' + c.mode;
  } finally { lock.releaseLock(); }
}

function setProtectionEditors_(p, allowed) {
  const me = Session.getEffectiveUser().getEmail().toLowerCase();
  if (!me) throw new Error('Cannot verify installer identity.');
  const keep = [...new Set([me,...allowed])];
  p.setWarningOnly(false);
  p.addEditors(keep);
  const remove = p.getEditors().map(u=>u.getEmail()).filter(x=>!keep.includes(x.toLowerCase()));
  if (remove.length) p.removeEditors(remove);
  if (p.canDomainEdit()) p.setDomainEdit(false);
}

function protectRange_(sh,range,key,allowed) {
  const desc = SEA.prefix+key;
  const matches = sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).filter(p=>p.getDescription()===desc);
  if (matches.length > 1) throw new Error('Duplicate automation protection: '+key);
  const p = matches[0] || range.protect().setDescription(desc);
  p.setRange(range);
  setProtectionEditors_(p,allowed);
}

function protectSheet_(sh,key) {
  const desc = SEA.prefix+key;
  const matches = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).filter(p=>p.getDescription()===desc);
  if (matches.length > 1) throw new Error('Duplicate automation protection: '+key);
  const p = matches[0] || sh.protect().setDescription(desc);
  p.setUnprotectedRanges([]);
  setProtectionEditors_(p,[]);
}

function eventActor_(e) {
  try { return e.user ? String(e.user.getEmail() || '').toLowerCase() : ''; }
  catch (_) { return ''; }
}

function eventMatches_(e,c,uid) {
  return !!(e && e.range && e.source && uid && String(e.triggerUid)===String(uid) &&
    e.source.getId()===c.id && e.range.getSheet().getName()===c.sheet &&
    e.range.getNumRows()===1 && e.range.getNumColumns()===1 &&
    e.range.getRow()>1 && e.range.getColumn()===c.start+1 && e.value==='TRUE' && e.oldValue!=='TRUE');
}

function safeCell_(v) {
  const s = String(v || '');
  return /^[=+@\-]/.test(s) ? "'"+s : s;
}

function log_(ss,c,eventId,row,key,outcome) {
  const sh = ss.getSheetByName(c.logs);
  if (!sh || !sameHeaders_(sh.getRange(1,1,1,6).getDisplayValues()[0],SEA.logHeaders)) {
    throw new Error('Audit log unavailable.');
  }
  sh.appendRow([new Date(),eventId,safeCell_(c.sheet),row,safeCell_(key),outcome]);
}

function render_(text,vars) {
  return String(text).replace(/\{\{\s*(\w+)\s*\}\}/g,(_,key)=>{
    if (!Object.prototype.hasOwnProperty.call(vars,key)) throw new Error('Unknown template field.');
    return String(vars[key]);
  });
}

function loadTemplate_(ss,c,key,vars) {
  const sh=ss.getSheetByName(c.templates);
  if (!sh || !sameHeaders_(sh.getRange(1,1,1,3).getDisplayValues()[0],SEA.templateHeaders)) throw new Error('Templates unavailable.');
  if (!key || sh.getLastRow()<2) throw new Error('Choose a template.');
  const matches=sh.getRange(2,1,sh.getLastRow()-1,1).createTextFinder(key).matchEntireCell(true).matchCase(true).useRegularExpression(false).findAll();
  if (matches.length!==1) throw new Error('Template key must be unique.');
  const values=sh.getRange(matches[0].getRow(),2,1,2).getDisplayValues()[0];
  const subject=render_(values[0],vars).trim(), body=render_(values[1],vars);
  if (!subject || /[\r\n]/.test(subject) || !body.trim()) throw new Error('Invalid template subject or body.');
  return {subject,body};
}

/** Sheet edits and the private web console share the same locked send engine. */
function handleApprovalEdit(e) {
  const props=PropertiesService.getScriptProperties();
  if (!e || !e.range || e.value!=='TRUE' || !props.getProperty('TRIGGER_UID')) return;
  const lock=LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const c=settings_();
    if (!eventMatches_(e,c,props.getProperty('TRIGGER_UID'))) return;
    return sendApprovedRow_(e.source,e.range.getSheet(),c,e.range.getRow(),eventActor_(e));
  } finally { lock.releaseLock(); }
}
function assertApprovalSource_(sh,c) {
  assertSource_(sh,c);
  if (!sameHeaders_(sh.getRange(1,c.start,1,4).getDisplayValues()[0],SEA.headers)) throw new Error('Approval headers changed.');
}
/** Caller must hold ScriptLock, verify source and authenticate actor. */
function sendApprovedRow_(ss,sh,c,row,actor) {
    assertApprovalSource_(sh,c);
    if (!Number.isInteger(row)||row<2||row>sh.getLastRow()) throw new Error('Invalid row.');
    const approval=sh.getRange(row,c.start+1);
    if (approval.isChecked()!==true) return 'NOT_APPROVED';
    const key=sh.getRange(row,c.start).getDisplayValue().trim();
    const status=sh.getRange(row,c.start+2), sent=sh.getRange(row,c.start+3);
    if (SEA.terminal.includes(status.getDisplayValue()) || sent.getValue()!=='') return 'ALREADY_PROCESSED';
    const eventId=Utilities.getUuid();
    const fail=(outcome)=>{
      status.setValue(outcome);
      approval.setValue(false);
      log_(ss,c,eventId,row,key,outcome);
      return outcome;
    };
    if (c.mode==='OFF') { return fail('DISABLED'); }
    if (!actor || !c.approvers.includes(actor)) { return fail('APPROVER_NOT_VERIFIED'); }
    const name=sh.getRange(row,c.nameCol).getDisplayValue().trim();
    const email=sh.getRange(row,c.emailCol).getDisplayValue().trim();
    if (!name || !validEmail_(email)) { return fail('INVALID_RECIPIENT'); }
    let message;
    try { message=loadTemplate_(ss,c,key,{name,email}); }
    catch (_) { return fail('INVALID_TEMPLATE'); }
    if (c.mode==='DRY_RUN') { return fail('DRY_RUN_OK'); }
    if (MailApp.getRemainingDailyQuota()<1) { return fail('QUOTA_EXHAUSTED'); }
    // Recheck source before reservation. Only trusted editors may alter recipient data.
    if (approval.isChecked()!==true || sh.getRange(row,c.emailCol).getDisplayValue().trim()!==email ||
        sh.getRange(row,c.nameCol).getDisplayValue().trim()!==name ||
        sh.getRange(row,c.start).getDisplayValue().trim()!==key) { return fail('ROW_CHANGED'); }
    status.setValue('SENDING');
    SpreadsheetApp.flush();
    log_(ss,c,eventId,row,key,c.mode==='TEST'?'TEST_RESERVED':'LIVE_RESERVED');
    SpreadsheetApp.flush();
    try {
      // TEST sends only to the configured test mailbox; no actual customer data in the test body.
      const test=c.mode==='TEST';
      const msg=test ? loadTemplate_(ss,c,key,{name:'Test User',email:'test@example.invalid'}) : message;
      MailApp.sendEmail({to:test?c.testTo:email,subject:(test?'[TEST] ':'')+msg.subject,body:msg.body});
      if (test) {
        status.setValue('TEST_SENT');
        approval.setValue(false);
      } else {
        sent.setValue(new Date());
        status.setValue('SENT');
      }
      SpreadsheetApp.flush();
      log_(ss,c,eventId,row,key,test?'TEST_SENT':'SENT');
      return test?'TEST_SENT':'SENT';
    } catch (_) {
      // Delivery may have happened before a write failed. Do not retry automatically.
      status.setValue('REVIEW_REQUIRED');
      SpreadsheetApp.flush();
      try { log_(ss,c,eventId,row,key,'REVIEW_REQUIRED'); } catch (_) {}
      throw new Error('Delivery state requires manual review; no automatic retry.');
    }
}

function disableAutomation() {
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try { PropertiesService.getScriptProperties().setProperty('MODE','OFF'); }
  finally { lock.releaseLock(); }
}

function uninstallAutomation() {
  disableAutomation();
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===SEA.handler).forEach(t=>ScriptApp.deleteTrigger(t));
  PropertiesService.getScriptProperties().deleteProperty('TRIGGER_UID');
}

function remainingEmailQuota() { return MailApp.getRemainingDailyQuota(); }

/** Pure helper smoke tests, no spreadsheet or email access. */
function runSelfTests() {
  const checks=[
    [validEmail_('test@example.invalid'),true],
    [validEmail_('a@example.com,b@example.com'),false],
    [validEmail_('a@example.com\nBcc: x@example.com'),false],
    [render_('Hi {{name}}',{name:'Test'}),'Hi Test'],
    [sameHeaders_(['a','b'],['a','b']),true],
    [sameHeaders_(['a','c'],['a','b']),false],
    [safeCell_('=1+1'),"'=1+1"],
    [SEA.terminal.includes('SENDING'),true],
    [SEA.terminal.includes('TEST_SENT'),false],
    [eventActor_({}), '']
  ];
  let unknown=false;
  try { render_('{{missing}}',{}); } catch (_) { unknown=true; }
  checks.push([unknown,true]);
  const mock={source:{getId:()=> 'mock'},range:{getSheet:()=>({getName:()=> 'Mock'}),getNumRows:()=>1,getNumColumns:()=>1,getRow:()=>2,getColumn:()=>12},triggerUid:'mock',value:'TRUE',oldValue:'FALSE'};
  const cfg={id:'mock',sheet:'Mock',start:11};
  checks.push([eventMatches_(mock,cfg,'mock'),true],[eventMatches_(mock,cfg,'wrong'),false],
    [eventMatches_({...mock,value:'FALSE'},cfg,'mock'),false],[eventMatches_({...mock,oldValue:'TRUE'},cfg,'mock'),false],
    [eventMatches_({...mock,range:{...mock.range,getNumRows:()=>2}},cfg,'mock'),false]);
  checks.forEach(([actual,expected],i)=>{if(actual!==expected)throw new Error('Self-test failed: '+(i+1));});
  return checks.length+' tests passed';
}
