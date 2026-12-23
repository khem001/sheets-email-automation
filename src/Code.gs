/** SBR Email Automation V4.23 — execution-local prepared MIME and shared display reads. */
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
function senderReady_(){try{const expected=String(props_().getProperty('SBR_SENDER_EMAIL')||'').trim().toLowerCase();return !!expected&&String(Session.getEffectiveUser().getEmail()||'').trim().toLowerCase()===expected}catch(_){return false}}
function eligibilityReady_(c){return !!(c&&c.eligibilityCol&&Array.isArray(c.allowedStatuses)&&c.allowedStatuses.length)}
function eligibilityAllowed_(c,value){return eligibilityReady_(c)&&c.allowedStatuses.includes(String(value||'').trim())}
function needsEligibility_(c){return Number(c.localImportVersion)>=49?!!(Array.isArray(c.allowedStatuses)&&c.allowedStatuses.length):Number(c.localImportVersion)>=47||!!c.eligibilityCol}
function config_(){const raw=props_().getProperty(SEA.config);return raw?JSON.parse(raw):null}
// Keep each tab in its own private property (not a copy of customer data).
const TAB_PREFIX='DISCORD_TAB_V33:';
// Old mode settings never enable actual sending after upgrade.
function manualConfig_(c){const {testTo,...rest}=c;return {...rest,mode:c.mode==='ON'?'ON':'OFF'}}
function registeredTabs_(all){
 all=all||props_().getProperties();
 const tabs=Object.keys(all).filter(k=>k.startsWith(TAB_PREFIX)).map(k=>decodeRegisteredTab_(all[k]));
 if(tabs.length)return tabs.sort((a,b)=>String(a.sheet).localeCompare(String(b.sheet),'th',{numeric:true}));
 const old=config_();return old?[manualConfig_({...old,mode:'OFF',legacyUpgrade:true})]:[];
}
// Detached mappings retain source delivery evidence but never appear as sendable tabs.
function tabs_(){return registeredTabs_().filter(c=>!c.detached)}
function decodeRegisteredTab_(raw){const c=JSON.parse(raw);return manualConfig_({...c,mode:!c.detached&&c.localImportVersion===49&&c.deliveryVersion===411?c.mode:'OFF'})}
function registeredTab_(id,gid){return registeredTabs_().find(c=>c.id===id&&c.gid===Number(gid))||null}
function workerRegisteredTab_(id,gid){
 // Exact live property lookup in the send path. Keep legacy fallback and identity checks.
 const raw=props_().getProperty(TAB_PREFIX+id+':'+Number(gid));
 if(raw==null)return registeredTab_(id,gid);
 const c=decodeRegisteredTab_(raw);
 if(c.id!==id||c.gid!==Number(gid))throw Error('Tab identity changed.');
 return c;
}
// A GID is only unique inside its own workbook. Numeric legacy callers are accepted only when unambiguous.
function tabKey_(c){return c.id?String(c.id)+':'+String(c.gid):String(c.gid)}
function selectTab_(tabs,key){
 const exact=tabs.filter(c=>tabKey_(c)===String(key));
 if(exact.length===1)return exact[0];
 const legacy=tabs.filter(c=>String(c.gid)===String(key));
 return legacy.length===1?legacy[0]:null;
}
function tabLabel_(c){return c.id?c.sheet+' · '+(c.workbookName||String(c.id).slice(-8)):c.sheet}
function tab_(id,gid){
 if(queueWorkerContext_){const c=workerRegisteredTab_(id,gid);return c&&!c.detached?c:null}
 return tabs_().find(c=>c.id===id&&c.gid===Number(gid))||null;
}
function saveTab_(c){
 const p=props_(),old=config_();
 // Preserve the legacy tab on first V3.3 write, always paused on migration.
 if(old&&!p.getProperty(TAB_PREFIX+old.id+':'+old.gid)){
  p.setProperty(SEA.config,JSON.stringify(manualConfig_({...old,mode:'OFF'})));
  p.setProperty(TAB_PREFIX+old.id+':'+old.gid,JSON.stringify(manualConfig_({...old,mode:'OFF',legacyUpgrade:true})));
 }
 const serialized=JSON.stringify(manualConfig_({...c,localImportVersion:49,deliveryVersion:411}));if(Utilities.newBlob(serialized).getBytes().length>7500)throw Error('Tab configuration too large.');
 p.setProperty(TAB_PREFIX+c.id+':'+c.gid,serialized);
}
function optionalHeaders_(sh,c){
 for(const key of ['package','note','nickname','phone','purchase']){
  if(c[key+'Col']&&header_(sh,c[key+'Col'])!==c[key+'Header'])throw Error('Mapped column changed: '+key+'. Reconnect tab.');
 }
}
function readDeadline_(){return Date.now()+240000}
function checkReadTime_(deadline){if(Date.now()>=deadline)throw Error('Read time budget reached. Select a smaller tab or try again. No partial results used.')}
// Canonicalize consumer Gmail aliases only, never custom Workspace domains.
function emailKey_(value){
 const s=String(value||'').trim().toLowerCase(),m=s.match(/^([^@]+)@(gmail\.com|googlemail\.com)$/);
 if(!m)return s;const local=m[1].split('+')[0].replace(/\./g,'');
 return local&&/^[a-z0-9]+$/.test(local)?local+'@gmail.com':s;
}
function gmailAliasPattern_(key){
 const m=key.match(/^([a-z0-9]+)@gmail\.com$/);
 return m?'^\\s*'+m[1].split('').join('\\.*')+'(?:\\+[^@\\s]*)?@(?:gmail\\.com|googlemail\\.com)\\s*$':null;
}
// Private archive of explicit resets; other rows remain protected against duplicates.
const RETRY_AUDIT_PREFIX='DISCORD_RETRY_AUDIT:';
function retryAudits_(all){
 all=all||props_().getProperties();
 return Object.keys(all).filter(k=>k.startsWith(RETRY_AUDIT_PREFIX)).map(k=>{const v=JSON.parse(all[k]);if(!v||!v.id||!Number.isInteger(v.gid)||!Number.isInteger(v.row)||!v.emailKey)throw Error('Invalid retry audit.');return v});
}
function archivedOther_(audits,c,row,email){
 const key=emailKey_(email);
 return audits.some(a=>a.emailKey===key&&(a.id!==c.id||a.gid!==c.gid||a.row!==row));
}
function resettableDelivery_(s){return ['SENT','REVIEW_REQUIRED','FIRST_SENT','FOLLOWUP_REVIEW'].includes(statusCode_(s))}
function duplicateDelivery_(c,row,email){
 // Send authority: exact email lookup in every registered tab, including OFF and detached.
 // Do not use cached UI flags or read entire email/status columns into memory.
 const properties=props_().getProperties();
 if(archivedOther_(retryAudits_(properties),c,row,email))return true;
 const normalized=emailKey_(email),pattern=gmailAliasPattern_(normalized),deadline=readDeadline_(),books=new Map();
 for(const other of registeredTabs_(properties)){
  checkReadTime_(deadline);
  if(!books.has(other.id))books.set(other.id,deliveryBook_(other.id));
  const sh=source_(other,books.get(other.id)),n=Math.max(0,sh.getLastRow()-1);
  if(!n)continue;
  const matches=sh.getRange(2,other.emailCol,n,1).createTextFinder(pattern||email.trim()).useRegularExpression(!!pattern).matchCase(false).matchEntireCell(false).matchFormulaText(false).findAll();
  checkReadTime_(deadline);
  for(const hit of matches){
   checkReadTime_(deadline);
   const r=hit.getRow();if(other.id===c.id&&other.gid===c.gid&&r===row)continue;
   if(emailKey_(hit.getDisplayValue())!==normalized)continue;
   // A terminal status alone is sufficient: avoid another RPC for legacy evidence.
   if(!retryable_(sh.getRange(r,other.statusCol).getDisplayValue()))return true;
   if(other.legacySentCol&&sh.getRange(r,other.legacySentCol).getValue()!=='')return true;
  }
 }
 checkReadTime_(deadline);return false;
}
// Short transactions only. A durable worker lease serializes delivery outside the lock.
function locked_(fn,queueAccess=false){
 const l=LockService.getScriptLock();l.waitLock(30000);
 try{if(!queueAccess&&queueActive_())throw Error('กำลังประมวลผลคิว · รอให้รายการปัจจุบันจบก่อนเปลี่ยนการตั้งค่า');return fn()}finally{l.releaseLock()}
}
function queueLock_(fn){return locked_(fn,true)}
function validEmail_(s){return typeof s==='string'&&s.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s)}
function stamp_(){return Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd HH:mm:ss')}
function fixedMailText_(s){const value=String(s||'');if(/\{\{[^{}]*\}\}/.test(value))throw Error('Email variables are no longer supported. Save a generic template without customer details.');return value}
function header_(sh,col){return sh.getRange(1,col).getDisplayValue().trim()}
// Reuse handles, not cells or header values. Every validation still reads the live sheet.
function deliveryBook_(id){
 if(!queueWorkerContext_||!queueBooks_)return SpreadsheetApp.openById(id);
 if(!queueBooks_.has(id))queueBooks_.set(id,SpreadsheetApp.openById(id));
 return queueBooks_.get(id);
}
function source_(c,workbook){
 if(!c)throw Error('Connect a spreadsheet first.');
 const ss=workbook&&workbook.getId()===c.id?workbook:deliveryBook_(c.id),sh=ss.getSheets().find(s=>s.getSheetId()===c.gid);
 if(!sh)throw Error('ไม่พบแท็บ '+c.sheet+' · ปิดการส่งและตรวจการเชื่อมต่อ');
 const required=[['nameCol','nameHeader'],['emailCol','emailHeader'],['sendCol','sendHeader'],['statusCol','statusHeader']],cols=[...required.map(([k])=>c[k]),c.eligibilityCol,c.legacySentCol].filter(Boolean);
 const width=Math.max(...cols);if(!Number.isInteger(width)||width<1||width>sh.getMaxColumns())throw Error(c.sheet+' · ตำแหน่งคอลัมน์เดิมอยู่นอกชีต กรุณาปิดการส่งและบันทึกการเชื่อมต่อใหม่');
 const headers=sh.getRange(1,1,1,width).getDisplayValues()[0],at=col=>String(headers[col-1]||'').trim();
 const changed=(col,expected)=>Error(c.sheet+' · คอลัมน์ '+col+' ต้องเป็น “'+expected+'” แต่พบ “'+(at(col)||'ว่าง')+'” · ปิดการส่งและบันทึกการเชื่อมต่อใหม่');
 for(const [k,h] of required)if(!c[k]||at(c[k])!==c[h])throw changed(c[k],c[h]);
 if(c.eligibilityCol&&at(c.eligibilityCol)!==c.eligibilityHeader)throw changed(c.eligibilityCol,c.eligibilityHeader);
 if(c.legacySentCol&&at(c.legacySentCol)!=='Sent At')throw changed(c.legacySentCol,'Sent At');
 return sh;
}
const SHEET_STATUS_LABELS={QUEUED:'รอส่ง (QUEUED)',SENDING:'กำลังส่ง (SENDING)',SENT:'ส่งครบแล้ว (SENT)',QUEUE_CANCELLED:'ยกเลิกก่อนส่ง (QUEUE_CANCELLED)',REVIEW_REQUIRED:'ต้องตรวจสอบ (REVIEW_REQUIRED)',DISABLED:'ระบบปิด (DISABLED)',DUPLICATE_DELIVERY:'เคยส่งแล้ว (DUPLICATE_DELIVERY)',INELIGIBLE_STATUS:'สถานะไม่อนุญาต (INELIGIBLE_STATUS)',FIRST_SENT:'ส่งฉบับแรกแล้ว (FIRST_SENT)',FOLLOWUP_SENDING:'กำลังส่งฉบับที่สอง (FOLLOWUP_SENDING)',FOLLOWUP_REVIEW:'ตรวจสอบฉบับที่สอง (FOLLOWUP_REVIEW)'};
function statusCode_(s){const raw=String(s||'').split(' | ')[0].trim();return Object.keys(SHEET_STATUS_LABELS).find(k=>SHEET_STATUS_LABELS[k]===raw)||raw}
function statusValue_(code){return (SHEET_STATUS_LABELS[code]||code)+' | '+stamp_()}
function retryable_(s){return ['','RETRY_READY','MIGRATION_REQUIRED','QUEUE_CANCELLED','QUEUE_FULL','QUEUED','GMAIL_AUTH_REQUIRED','GMAIL_LIMIT','DISABLED','DRY_RUN_OK','TEST_SENT','INVALID_RECIPIENT','INVALID_TEMPLATE','QUOTA_EXHAUSTED','APPROVER_NOT_VERIFIED','ROW_CHANGED','DUPLICATE_DELIVERY','DUPLICATE_CHECK_FAILED','INELIGIBLE_STATUS','SENDER_NOT_VERIFIED'].includes(statusCode_(s))}
function snapshot_(sh,c,row){
 const cols=[c.nameCol,c.emailCol,c.eligibilityCol,c.statusCol].filter(Boolean),lo=Math.min(...cols),hi=Math.max(...cols);
 // Bounded display read; keep isChecked() and raw legacy evidence semantics unchanged.
 let values=null;
 if(hi-lo<64){const range=sh.getRange(row,lo,1,hi-lo+1);if(typeof range.getDisplayValues==='function')values=range.getDisplayValues()[0]}
 const read=col=>values?values[col-lo]:sh.getRange(row,col).getDisplayValue();
 return {row,name:read(c.nameCol),email:read(c.emailCol),eligibility:c.eligibilityCol?read(c.eligibilityCol).trim():'',checked:sh.getRange(row,c.sendCol).isChecked()===true,status:read(c.statusCol),legacySent:!!(c.legacySentCol&&sh.getRange(row,c.legacySentCol).getValue()!=='')};
}
function sameSnapshot_(a,b){return ['row','name','email','eligibility','checked','status','legacySent'].every(k=>a[k]===b[k])}
function message_(){
 const cfg=privateMailConfig_();if(cfg)return privateMailRead_(cfg);
 const raw=props_().getProperty(SEA.mail);if(!raw)throw Error('Save an email template first.');
 const m=JSON.parse(raw);if(!m.subject||!m.body||/[\r\n]/.test(m.subject))throw Error('Invalid email.');return m;
}
function compose_(m){if(m.privateHtml)return composePrivate_(m);const subject=fixedMailText_(m.subject).trim(),body=fixedMailText_(m.body+(m.signature?'\n\n'+m.signature:''));if(!subject||/[\r\n]/.test(subject)||!body.trim())throw Error('Invalid email.');return {subject,body}}
// Only reuse an already validated, execution-local Drive template. The live
// Drive revision/hash checks in message_ still run for every approved recipient.
function queueCompose_(m){
 if(!queueWorkerContext_||!m.privateHtml||queueMailCache_?.mail!==m)return compose_(m);
 if(queuePreparedMail_?.mail===m)return queuePreparedMail_.msg;
 const msg=compose_(m);queuePreparedMail_={mail:m,msg,body:null,subject:null};return msg;
}
function eventActor_(e){try{return String(e.user?e.user.getEmail():'').toLowerCase()}catch(_){return ''}}
function eventMatches_(e,c){return !!(c&&c.uid&&e&&e.range&&e.source&&String(e.triggerUid)===String(c.uid)&&e.source.getId()===c.id&&e.range.getSheet().getSheetId()===c.gid&&e.range.getNumRows()===1&&e.range.getNumColumns()===1&&e.range.getColumn()===c.sendCol&&e.range.getRow()>1&&((e.value==='TRUE'&&e.oldValue!=='TRUE')||(e.value==='FALSE'&&e.oldValue==='TRUE')))}
function handleApprovalEdit(e){
 if(!e||!['TRUE','FALSE'].includes(e.value)||!e.range||e.range.getNumRows()!==1||e.range.getNumColumns()!==1)return;
 const select=()=>e.source?tab_(e.source.getId(),e.range.getSheet().getSheetId()):null;
 const initial=select();if(!eventMatches_(e,initial))return;
 const row=e.range.getRow(),actor=eventActor_(e),sh0=source_(initial,e.source),expected=snapshot_(sh0,initial,row),turnOn=e.value==='TRUE';
 if(expected.checked!==turnOn)return 'NOT_APPROVED';
 if(turnOn&&(expected.legacySent||(!retryable_(expected.status)&&statusCode_(expected.status)!=='FIRST_SENT')))return 'ALREADY_PROCESSED_OR_REVIEW';
 const outcome=queueLock_(()=>{
  const c=select();if(!eventMatches_(e,c))return;
  const sh=source_(c,e.source),current=snapshot_(sh,c,row);
  if(current.checked!==turnOn)return 'NOT_APPROVED';
  if(queueMapping_(initial)!==queueMapping_(c)||!sameSnapshot_(turnOn?expected:{...expected,status:current.status},current))return 'ROW_CHANGED';
  if(!turnOn){
   if(!actor||!c.approvers.includes(actor))return 'APPROVER_NOT_VERIFIED';
   return cancelSheetApproval_(sh,c,row,current);
  }
  if(current.legacySent)return 'ALREADY_PROCESSED_OR_REVIEW';
  if(statusCode_(current.status)==='FIRST_SENT')return enqueueFollowup_(sh,c,row,actor,current);
  if(!retryable_(current.status))return 'ALREADY_PROCESSED_OR_REVIEW';
  return enqueueApproved_(sh,c,row,actor,current);
 });
 // Approval is durable and the fallback trigger is armed before the immediate worker starts.
 // Never hold the script lock while sending, and never retry a claimed job on failure.
 if(turnOn&&outcome==='QUEUED')kickEmailQueue_();
 return outcome;
}
function sendApprovedRow_(sh,c,row,actor,expected){
 const before=snapshot_(sh,c,row),box=sh.getRange(row,c.sendCol),status=sh.getRange(row,c.statusCol);
 if(expected&&!sameSnapshot_(expected,before))throw Error('Row changed after approval. Refresh and review checkbox. No email sent.');
 if(!before.checked)return 'NOT_APPROVED';
 if(before.legacySent||!retryable_(before.status))return 'ALREADY_PROCESSED_OR_REVIEW';
 const eventId=Utilities.getUuid();
 const record=code=>{status.setValue(statusValue_(code));console.log(JSON.stringify({eventId,sheetId:c.gid,row,code}));return code};
 const fail=code=>{record(code);box.setValue(false);SpreadsheetApp.flush();return code};
 if(c.mode!=='ON')return fail('DISABLED');
 if(!actor||!c.approvers.includes(actor))return fail('APPROVER_NOT_VERIFIED');
 if(Number(c.localImportVersion)>=48&&!senderReady_())return fail('SENDER_NOT_VERIFIED');
 if(needsEligibility_(c)&&!eligibilityAllowed_(c,before.eligibility))return fail('INELIGIBLE_STATUS');
 const email=before.email.trim();
 if(!validEmail_(email))return fail('INVALID_RECIPIENT');
 const gate=gmailGate_();if(gate)return fail(gate);
 let m,msg,raw,t=Date.now();try{m=message_();msg=queueCompose_(m);}catch(e){gmailDiagnostic_('prepare',e);return fail('INVALID_TEMPLATE')}finally{queueTiming_('prepare',t)}
 t=Date.now();try{if(duplicateDelivery_(c,row,email))return fail('DUPLICATE_DELIVERY')}catch(_){return fail('DUPLICATE_CHECK_FAILED')}finally{queueTiming_('duplicate-check',t)}
 // Skip MIME assembly for duplicate recipients; still validate the template before checking evidence.
 t=Date.now();try{raw=gmailRaw_(msg,email,admin_())}catch(e){gmailDiagnostic_('mime-prepare',e);return fail('INVALID_TEMPLATE')}finally{queueTiming_('mime-prepare',t)}

 // The worker's locked commit performs this live recheck; avoid a duplicate outside-lock read.
 if(!queueWorkerContext_){
  const latest=snapshot_(sh,c,row);
  if(!latest.checked&&sameSnapshot_({...before,checked:false},latest))return fail('QUEUE_CANCELLED');
  if(!sameSnapshot_(before,latest))throw Error('Row changed during checks. Review row and checkbox. No email sent.');
 }
 if(!queuePhase_(sh,c,row,before,'first',()=>{record('SENDING');SpreadsheetApp.flush()})){
  const after=snapshot_(sh,c,row);
  if(!sameSnapshot_({...before,checked:after.checked},after))throw Error('ข้อมูลเปลี่ยนก่อนส่ง · ยังไม่ได้ส่ง');
  return fail(gmailGate_()||'QUEUE_CANCELLED');
 }
 return startSequence_(sh,c,row,email,m,raw);
}
function runSelfTests(){
 admin_();
 const checks=[validEmail_('a@example.com'),!validEmail_('a@example.com,b@example.com'),retryable_('TEST_SENT | 2026-01-01'),!retryable_('SENT | 2026-01-01'),!retryable_('SENDING'),!retryable_('REVIEW_REQUIRED'),!retryable_('unknown status'),fixedMailText_('Hello customer')==='Hello customer',compose_({subject:'Hi',body:'Join',signature:'Team'}).body==='Join\n\nTeam'];
 if(checks.some(x=>!x))throw Error('Self test failed');return checks.length+' passed';
}


// V4.11: Gmail threading and durable receipts, no polling or automatic retry.
function assertSequenceService_(){
 if(typeof Gmail==='undefined'||!Gmail.Users||!Gmail.Users.Messages)throw Error('Enable and authorize the Gmail advanced service.');
}
function mimeB64_(value){
 const bytes=typeof value==='string'?Utilities.newBlob(value).getBytes():value;
 return (Utilities.base64Encode(bytes).match(/.{1,76}/g)||[]).join('\r\n');
}
function mimeWords_(value){
 if(/[\r\n]/.test(value))throw Error('Invalid MIME header.');
 const chars=Array.from(value),out=[];
 for(let i=0;i<chars.length;i+=10)out.push('=?UTF-8?B?'+Utilities.base64Encode(Utilities.newBlob(chars.slice(i,i+10).join('')).getBytes())+'?=');
 return out.join('\r\n ');
}
function mimeBoundary_(){return 'sbr_'+Utilities.getUuid().replace(/[^a-zA-Z0-9]/g,'')}
function mimeText_(type,text){return 'Content-Type: '+type+'; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n'+mimeB64_(text)}
function mimeMulti_(type,parts){
 const boundary=mimeBoundary_();
 return 'Content-Type: multipart/'+type+'; boundary="'+boundary+'"\r\n\r\n'+parts.map(p=>'--'+boundary+'\r\n'+p+'\r\n').join('')+'--'+boundary+'--';
}
function mimeAsset_(blob,cid){
 const key=cid||'';
 if(queueWorkerContext_&&queueMimeAssets_){
  const cached=queueMimeAssets_.get(blob);
  if(cached?.has(key))return cached.get(key);
 }
 const type=blob.getContentType(),name=blob.getName();
 if(!/^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/i.test(type)||!name||/[\r\n]/.test(name))throw Error('Invalid attachment metadata.');
 if(cid&&!/^[A-Za-z0-9_.@-]{1,100}$/.test(cid))throw Error('Invalid content ID.');
 const encoded=encodeURIComponent(name).replace(/['()*]/g,ch=>'%'+ch.charCodeAt(0).toString(16).toUpperCase());
 const fallback=name.replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,100)||'attachment';
 // RFC 2231 continuations avoid excessively long MIME header lines.
 const chunks=encoded.match(/%[0-9A-Fa-f]{2}|[^%]/g)||[],parts=[];
 let segment='';for(const ch of chunks){if(segment.length+ch.length>48){parts.push(segment);segment=''}segment+=ch}if(segment)parts.push(segment);
 const param=key=>parts.map((v,i)=>key+'*'+i+'*='+(i===0?"UTF-8''":'')+v).join(';\r\n ');
 const encodedAsset='Content-Type: '+type+';\r\n name="'+fallback+'";\r\n '+param('name')+'\r\nContent-Disposition: '+(cid?'inline':'attachment')+';\r\n filename="'+fallback+'";\r\n '+param('filename')+'\r\n'+(cid?'Content-ID: <'+cid+'>\r\n':'')+'Content-Transfer-Encoding: base64\r\n\r\n'+mimeB64_(blob.getBytes());
 if(queueWorkerContext_&&queueMimeAssets_){
  let cached=queueMimeAssets_.get(blob);
  if(!cached){cached=new Map();queueMimeAssets_.set(blob,cached)}
  cached.set(key,encodedAsset);
 }
 return encodedAsset;
}
function safeRfcId_(value){return typeof value==='string'&&/^<[^<>\s@]+@[^<>\s@]+>$/.test(value)&&value.length<500}
function gmailBody_(msg){
 let body=mimeText_('text/plain',msg.body);
 if(msg.htmlBody){
  let html=mimeText_('text/html',msg.htmlBody);
  if(Object.keys(msg.inlineImages||{}).length)html=mimeMulti_('related',[html,...Object.keys(msg.inlineImages).map(cid=>mimeAsset_(msg.inlineImages[cid],cid))]);
  body=mimeMulti_('alternative',[body,html]);
 }
 if((msg.attachments||[]).length)body=mimeMulti_('mixed',[body,...msg.attachments.map(blob=>mimeAsset_(blob,''))]);
 return body;
}
function gmailRaw_(msg,email,sender,parentId){
 if(!validEmail_(email)||!validEmail_(sender)||/[^\x21-\x7e]/.test(email+sender))throw Error('Invalid mail address for Gmail.');
 if(parentId&&!safeRfcId_(parentId))throw Error('Invalid parent Message-ID.');
 // Reuse only recipient-independent MIME. Addresses and reply headers are
 // always assembled anew. No persisted content or cached delivery decisions.
 const prepared=queueWorkerContext_&&!parentId&&queuePreparedMail_?.msg===msg&&queueMailCache_?.mail===queuePreparedMail_.mail?queuePreparedMail_:null;
 const body=prepared?(prepared.body??(prepared.body=gmailBody_(msg))):gmailBody_(msg);
 const subject=prepared?(prepared.subject??(prepared.subject=mimeWords_(msg.subject))):mimeWords_((parentId?'Re: ':'')+msg.subject);
 const raw='From: '+sender+'\r\nTo: '+email+'\r\nSubject: '+subject+'\r\nMIME-Version: 1.0\r\n'+(parentId?'In-Reply-To: '+parentId+'\r\nReferences: '+parentId+'\r\n':'')+body+'\r\n';
 // MIME output is ASCII (encoded subject/text/assets and validated addresses).
 // Large mail uses the same RFC822 media upload as before, without whole-message
 // Base64URL encode/decode. Small mail and legacy callers retain the JSON path.
 const encodedLength=4*Math.ceil(raw.length/3);
 if(queueWorkerContext_&&encodedLength>GMAIL_RAW_JSON_LIMIT){
  return {mediaBlob:Utilities.newBlob(raw,'message/rfc822','message.eml'),length:encodedLength};
 }
 return Utilities.base64EncodeWebSafe(Utilities.newBlob(raw).getBytes());
}
// Compact hourly buckets, minute resolution; independent of row status and reset audit.
const GMAIL_USAGE_PREFIX='GMAIL_USAGE_V413:',GMAIL_USAGE_START='GMAIL_USAGE_START_V413',GMAIL_BLOCK_KEY='GMAIL_BLOCK_V413';
const GMAIL_SCOPES=['https://www.googleapis.com/auth/gmail.send','https://www.googleapis.com/auth/gmail.metadata'];
function gmailAuthorizationReady_(){
 try{assertSequenceService_();return ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL,GMAIL_SCOPES).getAuthorizationStatus()===ScriptApp.AuthorizationStatus.NOT_REQUIRED}catch(_){return false}
}
function gmailBlock_(now=Date.now()){
 const raw=props_().getProperty(GMAIL_BLOCK_KEY);if(!raw)return null;
 const b=JSON.parse(raw);if(!Number.isFinite(b.until)||!b.kind)throw Error('Invalid Gmail limit state.');
 return b.until>now?b:null;
}
const MIGRATION_KEY='SBR_MIGRATION_V415';
function gmailGate_(){
 if(props_().getProperty(MIGRATION_KEY))return 'MIGRATION_REQUIRED';
 if(!gmailAuthorizationReady_())return 'GMAIL_AUTH_REQUIRED';
 return gmailBlock_()?'GMAIL_LIMIT':'';
}
function gmailFailureKind_(error){
 const s=String(error?.message||error||'');
 if(/insufficient.*(?:scope|permission)|permission.*(?:required|denied)|not authorized|unauthenticated|\b401\b|authorization is required/i.test(s))return 'AUTH';
 if(/mail sending|daily.*(?:limit|quota)|sending limit/i.test(s))return 'DAILY_LIMIT';
 if(/\b429\b|rate.?limit|quota exceeded|resource exhausted|too many requests/i.test(s))return 'RATE_LIMIT';
 return 'UNCERTAIN';
}
function recordGmailFailure_(error,now=Date.now()){
 const kind=gmailFailureKind_(error);
 if(kind==='DAILY_LIMIT'||kind==='RATE_LIMIT'){
  // Local cooldown only, not a claim of Google's reset time. Never auto-send.
  const old=gmailBlock_(now),until=Math.max(old?.until||0,now+(kind==='DAILY_LIMIT'?60:5)*60000);
  props_().setProperty(GMAIL_BLOCK_KEY,JSON.stringify({kind,until,at:now}));
 }
 return kind;
}
function usageBucket_(raw){
 if(!raw)return Array(60).fill(0);
 const v=JSON.parse(raw);
 if(!Array.isArray(v)||v.length!==60||v.some(n=>!Number.isSafeInteger(n)||n<0))throw Error('Invalid Gmail usage bucket.');
 return v;
}
function recordGmailAccepted_(now=Date.now()){
 const p=props_(),hour=Math.floor(now/3600000),minute=Math.floor(now/60000)%60,key=GMAIL_USAGE_PREFIX+hour,values=usageBucket_(p.getProperty(key));
 // Mark start before counting; if persistence fails, delivery remains review-required.
 if(!p.getProperty(GMAIL_USAGE_START))p.setProperty(GMAIL_USAGE_START,String(now));
 values[minute]++;p.setProperty(key,JSON.stringify(values));
 // At most one cleanup per new hour; retain 15 days of daily history.
 if(values.reduce((n,v)=>n+v,0)===1){
  for(const k of Object.keys(p.getProperties()))if(k.startsWith(GMAIL_USAGE_PREFIX)&&Number(k.slice(GMAIL_USAGE_PREFIX.length))<hour-24*15)p.deleteProperty(k);
 }
}
function gmailUsage_(now=Date.now()){
 const p=props_(),all=p.getProperties(),minuteNow=Math.floor(now/60000),first=minuteNow-1439;
 let last24=0;
 // Historical buckets stay untouched, but the dashboard needs only this rolling window.
 for(let hour=Math.floor(first/60);hour<=Math.floor(minuteNow/60);hour++){
  const values=usageBucket_(all[GMAIL_USAGE_PREFIX+hour]);
  for(let i=Math.max(0,first-hour*60);i<=Math.min(59,minuteNow-hour*60);i++)last24+=values[i];
 }
 return {accepted24h:last24,startedAt:Number(all[GMAIL_USAGE_START]||0)||null,checkedAt:now,remaining:null,block:gmailBlock_(now),resolution:'minute'};
}
const GMAIL_RAW_JSON_LIMIT=4*1024*1024;
function gmailSendTransport_(raw,threadId){
 const resource=threadId?{threadId}:{};
 let sent;const started=Date.now();
 try{
  if(raw&&typeof raw==='object'&&raw.mediaBlob){
   sent=Gmail.Users.Messages.send(resource,'me',raw.mediaBlob);
  }else if(raw.length>GMAIL_RAW_JSON_LIMIT){
   const blob=Utilities.newBlob(Utilities.base64DecodeWebSafe(raw),'message/rfc822','message.eml');
   sent=Gmail.Users.Messages.send(resource,'me',blob);
  }else sent=Gmail.Users.Messages.send({...resource,raw},'me');
 }catch(e){recordGmailFailure_(e);throw e}finally{queueTiming_(threadId?'gmail-reply':'gmail-first',started)}
 if(sent?.id)recordGmailAccepted_();
 return sent;
}
function gmailDiagnostic_(stage,error,raw){
 const safe=String(error?.message||error||'Unknown error').replace(/[\w.+-]+@[\w.-]+/g,'[email]').replace(/Bearer\s+\S+/gi,'Bearer [redacted]').replace(/[A-Za-z0-9+/_=-]{48,}/g,'[redacted]').replace(/[\r\n]+/g,' ').slice(0,350);
 console.log(JSON.stringify({event:'GMAIL_DIAGNOSTIC',stage,transport:raw?(raw.length>GMAIL_RAW_JSON_LIMIT?'media':'raw-json'):undefined,encodedLength:raw?.length,reason:safe}));return safe;
}
// Run from the Apps Script editor as the deployment owner. No email is sent.
function checkGmailService(){
 admin_();
 ScriptApp.requireScopes(ScriptApp.AuthMode.FULL,[
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.metadata'
 ]);
 assertSequenceService_();
 try{const p=Gmail.Users.getProfile('me');if(!p?.emailAddress)throw Error('Gmail profile unavailable.');const result='Gmail send + metadata authorization OK';console.log(result);return result;}
 catch(e){throw Error('Gmail API: '+gmailDiagnostic_('profile',e));}
}
function sequenceReceipt_(status){
 let r;try{r=JSON.parse(status.getNote()||'null')}catch(_){throw Error('Invalid first-message receipt. Review in Gmail.')}
 if(!r||r.version!==1||!r.id||!r.threadId||!r.email||!r.sender||!r.templateHash||r.replyId)throw Error('First-message receipt missing or completed. Review in Gmail.');
 return r;
}
function sequenceRecord_(status,code){const started=Date.now();status.setValue(statusValue_(code));SpreadsheetApp.flush();queueTiming_('receipt-write',started)}
function sequenceReview_(status,code){try{sequenceRecord_(status,code)}catch(_){}}
function startSequence_(sh,c,row,email,m,raw){
 const status=sh.getRange(row,c.statusCol),sender=admin_();let r,stage='first-send';
 try{
  const sent=gmailSendTransport_(raw);
  if(!sent||!sent.id||!sent.threadId)throw Error('Gmail receipt unavailable.');
  r={version:1,id:String(sent.id),threadId:String(sent.threadId),email,sender,templateHash:m.hash,workbook:c.id,gid:c.gid,row,firstAt:stamp_()};
  stage='first-receipt-write';status.setNote(JSON.stringify(r));
  if(!m.followup){sequenceRecord_(status,'SENT');return 'SENT'}
  sequenceRecord_(status,'FIRST_SENT');
 }catch(e){const reason=gmailDiagnostic_(stage,e,raw);sequenceReview_(status,'REVIEW_REQUIRED');throw Error('ผลการส่งฉบับแรกไม่แน่นอน ตรวจสอบ Gmail ก่อน ห้ามส่งซ้ำ · '+stage+': '+reason);}
 return finishSequence_(sh,c,row,m,r);
}
function finishSequence_(sh,c,row,m,r){
 const status=sh.getRange(row,c.statusCol),before=snapshot_(sh,c,row);
 if(statusCode_(before.status)!=='FIRST_SENT'||before.legacySent||c.mode!=='ON'||before.email.trim()!==r.email||r.sender!==admin_()||r.templateHash!==m.hash||r.workbook!==c.id||r.gid!==c.gid||r.row!==row||!m.followup)throw Error('หลักฐานหรือแม่แบบเปลี่ยน ตรวจสอบ Gmail; ไม่ส่งซ้ำ');
 if(!before.checked)return 'FIRST_SENT';
 if(needsEligibility_(c)&&!eligibilityAllowed_(c,before.eligibility))throw Error('สถานะลูกค้าไม่อนุญาต');
 if(gmailGate_()||(queueWorkerContext_&&!queueMayContinue_(c,row)))return 'FIRST_SENT';
 let raw;
 try{
  assertSequenceService_();
  const metadataStarted=Date.now(),parent=Gmail.Users.Messages.get('me',r.id,{format:'metadata',metadataHeaders:['Message-ID','To']});
  queueTiming_('gmail-parent-metadata',metadataStarted);
  const headers=parent?.payload?.headers||[],get=name=>String(headers.find(h=>String(h.name).toLowerCase()===name.toLowerCase())?.value||'').trim();
  const id=get('Message-ID'),to=get('To').replace(/^.*<([^<>]+)>$/,'$1').trim();
  if(parent.id!==r.id||parent.threadId!==r.threadId||!(parent.labelIds||[]).includes('SENT')||to.toLowerCase()!==r.email.toLowerCase()||!safeRfcId_(id))throw Error('First-message verification failed.');
  raw=gmailRaw_({subject:m.subject,body:m.followup.body,htmlBody:m.followup.htmlBody},r.email,r.sender,id);
 }catch(e){gmailDiagnostic_('followup-prepare',e);return 'FIRST_SENT'}
 if(!queueWorkerContext_){
  const latest=snapshot_(sh,c,row);
  if(!latest.checked&&sameSnapshot_({...before,checked:false},latest))return 'FIRST_SENT';
  if(!sameSnapshot_(before,latest))throw Error('ข้อมูลลูกค้าเปลี่ยน ตรวจสอบก่อนส่งต่อ');
 }
 if(!queuePhase_(sh,c,row,before,'reply',()=>sequenceRecord_(status,'FOLLOWUP_SENDING')))return 'FIRST_SENT';
 let stage='followup-send';
 try{
  const reply=gmailSendTransport_(raw,r.threadId);
  if(!reply||!reply.id||reply.threadId!==r.threadId)throw Error('Reply thread not confirmed.');
  stage='followup-receipt-write';status.setNote(JSON.stringify({...r,replyId:String(reply.id),replyAt:stamp_()}));sequenceRecord_(status,'SENT');return 'SENT';
 }catch(e){const reason=gmailDiagnostic_(stage,e,raw);sequenceReview_(status,'FOLLOWUP_REVIEW');throw Error('ฉบับแรกส่งแล้ว แต่ผลการส่งฉบับที่สองไม่แน่นอน ตรวจสอบ Gmail ห้ามส่งซ้ำ · '+stage+': '+reason);}
}


// V4.14 durable, explicitly approved FIFO. No recurring trigger, no automatic retry of a claimed job.
// Queue properties are private; no customer list or mail assets are copied into them.
const QUEUE_PREFIX='SBR_Q414:',QUEUE_ACTIVE='SBR_Q414_ACTIVE',QUEUE_TIMER='SBR_Q414_TIMER',QUEUE_WAKE='runEmailQueue';
const QUEUE_MAX=100,QUEUE_LEASE_MS=7*60000,QUEUE_JOB_MAX=2400;
let queueWorkerContext_=false;
// Execution-local only: never persist recipient content or assets in shared cache.
let queueMimeAssets_=null,queueMailCache_=null,queueBooks_=null,queuePreparedMail_=null;
const QUEUE_BATCH_MAX=8,QUEUE_BATCH_SOFT_MS=180000;
function queueBatchContinue_(started,completed,lastMs){
 return completed<QUEUE_BATCH_MAX&&Date.now()-started+Math.max(30000,lastMs*2)<QUEUE_BATCH_SOFT_MS;
}
function queueTiming_(stage,started){
 if(queueWorkerContext_)console.log(JSON.stringify({event:'EMAIL_TIMING',stage,ms:Date.now()-started}));
}
function queueKey_(c,row){return QUEUE_PREFIX+c.id+':'+c.gid+':'+row}
function queueActive_(){
 const raw=props_().getProperty(QUEUE_ACTIVE);if(!raw)return null;
 const a=JSON.parse(raw);if(!a.key||!a.token||!Number.isFinite(a.until))throw Error('Invalid worker lease.');return a;
}
function queueJobs_(){
 const all=props_().getProperties();
 return Object.keys(all).filter(k=>k.startsWith(QUEUE_PREFIX)).map(k=>{const j=JSON.parse(all[k]);if(!j||j.key!==k||!j.token||!j.snapshot||!['first','reply'].includes(j.kind)||!Number.isFinite(j.at))throw Error('Invalid queue job.');return j}).sort((a,b)=>a.at-b.at||a.token.localeCompare(b.token));
}
function queueJob_(key){const raw=props_().getProperty(key);return raw?JSON.parse(raw):null}
function queueTimers_(){return ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===QUEUE_WAKE&&t.getEventType()===ScriptApp.EventType.CLOCK)}
function queueClearTimers_(timers=queueTimers_()){for(const t of timers)ScriptApp.deleteTrigger(t);props_().deleteProperty(QUEUE_TIMER)}
function queueReplaceTimer_(delay,timers=queueTimers_()){
 // Arm the replacement before retiring the existing timer. A quota or creation failure
 // must leave an unconsumed fallback available. Stale timer UIDs cannot claim a job.
 const p=props_(),timer=ScriptApp.newTrigger(QUEUE_WAKE).timeBased().after(Math.max(1000,delay)).create();
 try{p.setProperty(QUEUE_TIMER,timer.getUniqueId())}catch(error){
  try{ScriptApp.deleteTrigger(timer)}catch(_){}
  throw error;
 }
 for(const old of timers)if(old.getUniqueId()!==timer.getUniqueId()){
  try{ScriptApp.deleteTrigger(old)}catch(_){console.log(JSON.stringify({event:'EMAIL_STALE_TIMER_CLEANUP_DEFERRED'}))}
 }
}
function queueSchedule_(delay=1000){
 const timers=queueTimers_(),expected=props_().getProperty(QUEUE_TIMER);
 if(expected&&timers.some(t=>t.getUniqueId()===expected))return;
 queueReplaceTimer_(delay,timers);
}
function queueTemplateToken_(){
 const cfg=privateMailConfig_();if(cfg)return 'private:'+cfg.hash;
 const raw=props_().getProperty(SEA.mail);if(!raw)throw Error('Save an email template first.');
 return 'plain:'+sha256Mail_(Utilities.newBlob(raw).getBytes());
}
function queueMapping_(c){return ['nameCol','emailCol','sendCol','statusCol','eligibilityCol','legacySentCol'].map(k=>Number(c[k]||0)).join(':')}
function queueLiveTab_(c){const live=tab_(c.id,c.gid);return !!live&&live.mode==='ON'&&queueMapping_(live)===queueMapping_(c)}
function queueMayContinue_(c,row,active=queueActive_()){
 const key=queueKey_(c,row),j=queueJob_(key);
 return !!active&&active.key===key&&active.token===j?.token&&!active.cancelled&&active.until>Date.now()&&queueLiveTab_(c);
}
// Serialize the short commitment point with explicit cancellation; Gmail stays outside the lock.
function queuePhase_(sh,c,row,expected,phase,commit){
 if(!queueWorkerContext_){commit();return true}
 return queueLock_(()=>{
  const active=queueActive_();
  if(!queueMayContinue_(c,row,active)||gmailGate_())return false;
  const started=Date.now(),current=snapshot_(sh,c,row);queueTiming_('commit-row-read',started);
  if(!sameSnapshot_(expected,current)||!current.checked)return false;
  props_().setProperty(QUEUE_ACTIVE,JSON.stringify({...active,phase}));
  commit();return true;
 });
}
function cancelSheetApproval_(sh,c,row,current){
 const key=queueKey_(c,row),active=queueActive_(),j=queueJob_(key);
 if(active?.key===key){
  props_().setProperty(QUEUE_ACTIVE,JSON.stringify({...active,cancelled:true}));
  return 'QUEUE_CANCEL_REQUESTED';
 }
 if(j)queueCancelPending_(c,row);
 if(!current.legacySent&&statusCode_(current.status)==='QUEUED'){
  sh.getRange(row,c.statusCol).setValue(statusValue_('QUEUE_CANCELLED'));SpreadsheetApp.flush();
 }
 return j||statusCode_(current.status)==='QUEUED'?'QUEUE_CANCELLED':'NOT_APPROVED';
}
function queueStatus_(){
 const active=queueActive_(),jobs=queueJobs_();
 return {pending:jobs.filter(j=>!active||j.key!==active.key).length,active:!!active,stale:!!active&&active.until<=Date.now(),scheduled:queueTimers_().length>0,blocked:!!gmailGate_()};
}
function enqueueApproved_(sh,c,row,actor,current){return queueEnqueue_(sh,c,row,actor,current,'first')}
function enqueueFollowup_(sh,c,row,actor,current){return queueEnqueue_(sh,c,row,actor,current,'reply')}
function queueEnqueue_(sh,c,row,actor,current,kind){
 const box=sh.getRange(row,c.sendCol),status=sh.getRange(row,c.statusCol),key=queueKey_(c,row),p=props_();
 const fail=code=>{if(kind==='first'){status.setValue(statusValue_(code));box.setValue(false);SpreadsheetApp.flush()}return code};
 const active=queueActive_(),old=queueJob_(key);
 if(active?.key===key)return active.cancelled?'QUEUE_CANCEL_REQUESTED':'QUEUED';
 if(old)return 'QUEUED';
 if(c.mode!=='ON')return fail('DISABLED');
 if(!actor||!c.approvers.includes(actor))return fail('APPROVER_NOT_VERIFIED');
 if(!senderReady_())return fail('SENDER_NOT_VERIFIED');
 if(!current.checked||current.legacySent||!validEmail_(current.email.trim()))return fail('INVALID_RECIPIENT');
 if(needsEligibility_(c)&&!eligibilityAllowed_(c,current.eligibility))return fail('INELIGIBLE_STATUS');
 if(kind==='first'&&(!retryable_(current.status)||statusCode_(current.status)==='QUEUED'))return 'ALREADY_PROCESSED_OR_REVIEW';
 if(kind==='reply'){
  if(statusCode_(current.status)!=='FIRST_SENT')throw Error('ตรวจสอบหลักฐานฉบับแรกก่อน');
  const r=sequenceReceipt_(status);
  if(r.email!==current.email.trim()||r.sender!==admin_()||r.workbook!==c.id||r.gid!==c.gid||r.row!==row||queueTemplateToken_()!=='private:'+r.templateHash)throw Error('หลักฐานหรือแม่แบบเปลี่ยน ตรวจสอบ Gmail ก่อนส่งต่อ');
 }
 if(queueJobs_().length>=QUEUE_MAX)return fail('QUEUE_FULL');
 const gate=gmailGate_();if(gate)return fail(gate);
 const template=queueTemplateToken_(),token=Utilities.getUuid(),queuedStatus=kind==='first'?statusValue_('QUEUED')+' | '+token:current.status;
 const j={key,token,id:c.id,gid:c.gid,row,actor,kind,at:Date.now(),mapping:queueMapping_(c),template,snapshot:{...current,status:queuedStatus}};
 const serialized=JSON.stringify(j);
 if(Utilities.newBlob(serialized).getBytes().length>QUEUE_JOB_MAX)return fail('QUEUE_FULL');
 // Durable first. A failure between this write and the sheet update cannot send because snapshot validation fails.
 p.setProperty(key,serialized);
 if(kind==='first'){status.setValue(queuedStatus);SpreadsheetApp.flush()}
 // The approval is already durable. Attempt to arm the fallback; if Google
 // rejects trigger creation, still return QUEUED so the caller can fast-start.
 // No send occurs unless queueClaim_ first installs a recovery watchdog.
 if(!active)try{queueSchedule_()}catch(error){console.log(JSON.stringify({event:'EMAIL_WAKE_DEFERRED'}))}
 return 'QUEUED';
}
function queueCancelPending_(c,row){
 const key=queueKey_(c,row),active=queueActive_();
 if(active?.key===key)throw Error('รายการนี้เริ่มประมวลผลแล้ว ยกเลิกไม่ได้');
 const j=queueJob_(key);if(j)props_().deleteProperty(key);
 if(!active&&!queueJobs_().length)queueClearTimers_();
 return j;
}
function queueSameIdentity_(j,s){return j.snapshot.name===s.name&&j.snapshot.email===s.email&&j.snapshot.eligibility===s.eligibility&&!s.legacySent}
function queueCancelSheet_(j,sh,c,s){
 if(j.kind==='first'&&!s.legacySent&&s.status===j.snapshot.status&&statusCode_(s.status)==='QUEUED'){
  sh.getRange(j.row,c.sendCol).setValue(false);sh.getRange(j.row,c.statusCol).setValue(statusValue_('QUEUE_CANCELLED'));SpreadsheetApp.flush();
 }
}
function queueProcess_(j){
 const c=tab_(j.id,j.gid),registered=c||registeredTab_(j.id,j.gid);
 if(!registered||queueMapping_(registered)!==j.mapping)return 'ROW_CHANGED';
 const sh=source_(registered);
 if(j.row<2||j.row>sh.getLastRow())return 'ROW_CHANGED';
 const s=snapshot_(sh,registered,j.row);
 if(!queueMayContinue_(registered,j.row)||!c||c.mode!=='ON'||!sameSnapshot_(j.snapshot,s)||!c.approvers.includes(j.actor)||!senderReady_()||queueTemplateToken_()!==j.template){
  queueCancelSheet_(j,sh,registered,s);return 'QUEUE_CANCELLED';
 }
 if(j.kind==='reply'){
  const m=message_(),r=sequenceReceipt_(sh.getRange(j.row,c.statusCol));
  return finishSequence_(sh,c,j.row,m,r);
 }
 return sendApprovedRow_(sh,c,j.row,j.actor,s);
}
function queueReview_(j){
 // Never re-send a claimed job. Preserve completed or partial Gmail receipt/status.
 const c=registeredTab_(j.id,j.gid);
 if(!c||queueMapping_(c)!==j.mapping)return;
 const sh=source_(c);if(j.row>sh.getLastRow())return;
 const s=snapshot_(sh,c,j.row);
 if(!queueSameIdentity_(j,s))return;
 const code=statusCode_(s.status);
 if(code==='QUEUED'||code==='SENDING')sequenceRecord_(sh.getRange(j.row,c.statusCol),'REVIEW_REQUIRED');
 if(code==='FOLLOWUP_SENDING')sequenceRecord_(sh.getRange(j.row,c.statusCol),'FOLLOWUP_REVIEW');
}
function queueRecoverExpired_(active){
 const j=queueJob_(active.key);
 if(j&&j.token===active.token){queueReview_(j);props_().deleteProperty(j.key)}
 props_().deleteProperty(QUEUE_ACTIVE);
 console.log(JSON.stringify({event:'QUEUE_EXPIRED_CLAIM',token:active.token,automaticRetry:false}));
}
function queueClaim_(event,immediate=false){
 const uid=String(event?.triggerUid||''),expected=props_().getProperty(QUEUE_TIMER);
 // Google may already have removed a one-shot trigger from the project listing.
 // Authenticate against the persisted UID, not the live timer list.
 if(uid&&uid!==expected)return null;
 const active=queueActive_();
 // A concurrent fast-start must not consume or replace another worker's watchdog.
 if(immediate&&active&&active.until>Date.now())return null;
 if(active&&active.until>Date.now()){queueReplaceTimer_(active.until-Date.now()+1000);return null}
 if(active)queueRecoverExpired_(active);
 const jobs=queueJobs_();if(!jobs.length||gmailGate_()){queueClearTimers_();return null}
 const j=jobs[0],lease={key:j.key,token:j.token,until:Date.now()+QUEUE_LEASE_MS};
 // Replace the wake timer with a recovery watchdog before claiming.
 // On immediate-start failure the still-pending wake timer is preserved.
 queueReplaceTimer_(QUEUE_LEASE_MS+1000);props_().setProperty(QUEUE_ACTIVE,JSON.stringify(lease));return j;
}
function queueFinish_(j,continueNow=false){
 const active=queueActive_();if(!active||active.key!==j.key||active.token!==j.token)throw Error('Queue lease changed; review delivery.');
 const p=props_(),next=queueJobs_().find(job=>job.key!==j.key),ready=!!next&&!gmailGate_();
 // The next job has its own token, but keeps the original batch recovery deadline.
 // Validate/restore the watchdog before transferring the claim; never extend the deadline.
 if(ready&&continueNow&&active.until>Date.now()+30000){
  queueSchedule_(active.until-Date.now()+1000);
  p.deleteProperty(j.key);
  p.setProperty(QUEUE_ACTIVE,JSON.stringify({key:next.key,token:next.token,until:active.until}));
  return next;
 }
 p.deleteProperty(j.key);p.deleteProperty(QUEUE_ACTIVE);
 if(ready)queueReplaceTimer_(1000);else queueClearTimers_();
 return null;
}
function runEmailQueue(e){return drainEmailQueue_(e,false)}
function kickEmailQueue_(){
 // Best effort after durable enqueue. The scheduled fallback is retained if a worker is active.
 try{
  const active=queueActive_();
  if(active&&active.until>Date.now())return {processed:0,active:true};
  return drainEmailQueue_(null,true);
 }catch(error){
  console.log(JSON.stringify({event:'EMAIL_KICK_DEFERRED'}));
  return {processed:0,deferred:true};
 }
}
function managerStartApprovedQueue(){admin_();return kickEmailQueue_()}
function drainEmailQueue_(e,immediate){
 const started=Date.now();admin_();
 let j=queueLock_(()=>queueClaim_(e,immediate));if(!j)return {processed:0};
 let completed=0;
 queueWorkerContext_=true;queueMimeAssets_=new WeakMap();queueMailCache_=null;queueBooks_=new Map();queuePreparedMail_=null;
 try{
  while(j){
   const jobStart=Date.now();let ok=false;
   console.log(JSON.stringify({event:'EMAIL_TIMING',stage:'queue-wait',ms:Math.max(0,jobStart-j.at)}));
   try{
    const outcome=queueProcess_(j);ok=true;
    console.log(JSON.stringify({event:'QUEUE_RESULT',token:j.token,sheetId:j.gid,row:j.row,outcome}));
   }catch(error){
    console.log(JSON.stringify({event:'QUEUE_REVIEW',token:j.token,sheetId:j.gid,row:j.row,reason:gmailDiagnostic_('queue',error)}));
    // Recovery failure leaves the lease and watchdog intact; never replay a claimed job.
    queueReview_(j);
   }
   const lastMs=Date.now()-jobStart;queueTiming_('job-total',jobStart);completed++;
   j=queueLock_(()=>queueFinish_(j,ok&&queueBatchContinue_(started,completed,lastMs)));
  }
 }finally{queueWorkerContext_=false;queueMimeAssets_=null;queueMailCache_=null;queueBooks_=null;queuePreparedMail_=null}
 return {processed:completed};
}
function managerWakeQueue(){
 admin_();return queueLock_(()=>{
  const active=queueActive_();
  if(active){if(active.until<=Date.now()){queueRecoverExpired_(active);queueClearTimers_()}else{queueSchedule_(active.until-Date.now()+1000);return queueStatus_()}}
  if(queueJobs_().length&&!gmailGate_())queueSchedule_();
  return queueStatus_();
 });
}
