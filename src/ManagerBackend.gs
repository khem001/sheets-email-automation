/** Private Discord email console. All public endpoints authenticate the installer. */
function doGet(e){if(e&&e.parameter&&e.parameter.health==='1')return HtmlService.createHtmlOutput('<!DOCTYPE html><html><body>SBR V4.24 OK</body></html>').setTitle('SBR Health');return HtmlService.createHtmlOutputFromFile('Manager').setTitle('SBR Email Automation')}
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
// A relocation is accepted only when the existing named protections follow the
// uniquely identified system columns. Never infer delivery history from empty columns.
function mappedPair_(sh,h,recorded){
 const found=findPair_(h);
 if(!recorded)return found;
 const at=col=>h[col-1]||'',positions=name=>name?h.map((v,i)=>v===name?i+1:0).filter(Boolean):[];
 const same=recorded.sendCol>0&&recorded.statusCol>0&&recorded.sendHeader&&recorded.statusHeader&&at(recorded.sendCol)===recorded.sendHeader&&at(recorded.statusCol)===recorded.statusHeader&&recorded.sendCol!==recorded.statusCol&&(!recorded.legacySentCol||at(recorded.legacySentCol)==='Sent At');
 if(same){
  if(found&&(found.sendCol!==recorded.sendCol||found.statusCol!==recorded.statusCol||Number(found.legacySentCol||0)!==Number(recorded.legacySentCol||0)))throw Error('พบคอลัมน์ระบบขัดแย้งกัน · '+sh.getName());
  return {...recorded,relocated:false};
 }
 const send=positions(recorded.sendHeader),status=positions(recorded.statusHeader),legacy=recorded.legacySentCol?positions('Sent At'):[0];
 // Accept historical checkbox aliases only with matching existing protections.
 if(!send.length&&found&&!recorded.legacySentCol&&[SEA.sendHeader,'ส่งอีเมล Discord'].includes(recorded.sendHeader)&&[SEA.sendHeader,'ส่งอีเมล Discord'].includes(at(found.sendCol)))send.push(found.sendCol);
 if(send.length!==1||status.length!==1||legacy.length!==1||send[0]===status[0])throw Error(sh.getName()+' · ไม่พบคู่คอลัมน์เดิมที่ระบุได้เพียงชุดเดียว ห้ามสร้างคอลัมน์ใหม่หรือทิ้งประวัติ');
 const pair={sendCol:send[0],statusCol:status[0],legacySentCol:legacy[0],relocated:true};
 if(found&&(found.sendCol!==pair.sendCol||found.statusCol!==pair.statusCol||Number(found.legacySentCol||0)!==pair.legacySentCol))throw Error(sh.getName()+' · พบคอลัมน์ระบบขัดแย้งกัน');
 const ps=sh.getProtections(SpreadsheetApp.ProtectionType.RANGE);
 const anchored=(key,col,row)=>{const matches=ps.filter(p=>p.getDescription()===SEA.prefix+sh.getSheetId()+':'+key);if(matches.length!==1)return false;const r=matches[0].getRange();return r.getColumn()===col&&r.getNumColumns()===1&&r.getRow()===row};
 if(!anchored('approval',pair.sendCol,2)||!anchored('status',pair.statusCol,1))throw Error(sh.getName()+' · พบหัวข้อที่ย้าย แต่ช่วงป้องกันเดิมไม่ตรง (ส่ง '+pair.sendCol+', สถานะ '+pair.statusCol+') กรุณาตรวจประวัติและ Protected ranges ก่อนเชื่อมต่อ');
 return pair;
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
  const prior=registeredTab_(id,gid),recordKey='DISCORD_MAP:'+id+':'+gid,existingRaw=p.getProperty(recordKey),recorded=existingRaw?JSON.parse(existingRaw):prior;
  let pair=mappedPair_(sh,h,recorded);
  // Both registries must identify the same delivery columns.
  if(prior&&pair){const previous=mappedPair_(sh,h,prior);if(!previous||previous.sendCol!==pair.sendCol||previous.statusCol!==pair.statusCol||Number(previous.legacySentCol||0)!==Number(pair.legacySentCol||0))throw Error(sh.getName()+' · การจับคู่เดิมขัดแย้งกัน');pair.relocated=!!(pair.relocated||previous.relocated)}
  if(pair?.relocated){
   if(prior?.mode==='ON')throw Error(sh.getName()+' · ปิดการส่งแท็บนี้ก่อนบันทึกตำแหน่งคอลัมน์ใหม่');
   if(queueJobs_().some(j=>j.id===id&&j.gid===gid))throw Error(sh.getName()+' · มีคิวเดิม กรุณาจัดการคิวก่อนเชื่อมต่อ');
   if(prior&&(h[n-1]!==prior.nameHeader||h[e-1]!==prior.emailHeader||h.filter(v=>v===prior.emailHeader).length!==1||h.filter(v=>v===prior.nameHeader).length!==1))throw Error(sh.getName()+' · เลือกหัวข้อชื่อและอีเมลเดิมเพื่อรักษาประวัติการส่ง');
   if(req.headers[pair.sendCol-1]!==h[pair.sendCol-1]||req.headers[pair.statusCol-1]!==h[pair.statusCol-1])throw Error('หัวคอลัมน์เปลี่ยนระหว่างเชื่อมต่อ กรุณาตรวจสอบลิงก์ใหม่');
  }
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
  if(prior?.detached&&(h[n-1]!==prior.nameHeader||h[e-1]!==prior.emailHeader||h.filter(v=>v===prior.nameHeader).length!==1||h.filter(v=>v===prior.emailHeader).length!==1))throw Error('Reconnect using the original name/email columns to preserve delivery history.');
  const old=tab_(id,gid),approvers=prior?.approvers?.length?[...prior.approvers]:[...new Set([actor,...String(p.getProperty('APPROVER_EMAILS')||'').split(',').map(x=>x.trim().toLowerCase()).filter(validEmail_)])];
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
  return {created:fresh,relocated:!!pair.relocated,legacy:!!c.legacySentCol,mode:c.mode,sendCol:c.sendCol,statusCol:c.statusCol};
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

// V4.16: ephemeral, owner-scoped DISPLAY cache only. Never used by delivery authorization.
const PERF_TTL=45,PERF_PART=80000,PERF_MAX_PARTS=20;
function perfCache_(){try{return CacheService.getUserCache()}catch(_){return null}}
function perfEpoch_(cache,force,view='recipients'){
 if(!cache)return null;
 const key='sbr418:epoch:'+view;
 try{let e=cache.get(key);if(force||!e){e=Utilities.getUuid();cache.put(key,e,600)}return e}catch(_){return null}
}
function perfKey_(epoch,view,selected,registered,audits){
 if(!epoch)return null;
 try{
  const revisions=[...new Set(registered.map(c=>c.id))].sort().map(id=>[id,DriveApp.getFileById(id).getLastUpdated().getTime()]);
  return 'sbr416:'+sha256Mail_(Utilities.newBlob(JSON.stringify([epoch,view,selected.map(tabKey_),registered,audits,revisions])).getBytes());
 }catch(_){return null}
}
function perfRead_(cache,key){
 if(!cache||!key)return null;
 try{
  const m=JSON.parse(cache.get(key)||'null');
  if(!m||!Number.isInteger(m.parts)||m.parts<1||m.parts>PERF_MAX_PARTS||!m.nonce||Date.now()-m.at>=PERF_TTL*1000)return null;
  const keys=Array.from({length:m.parts},(_,i)=>key+':'+m.nonce+':'+i),all=cache.getAll(keys);
  if(keys.some(k=>typeof all[k]!=='string'))return null;
  const encoded=keys.map(k=>all[k]).join('');
  const value=JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(encoded))).getDataAsString('UTF-8'));
  return Array.isArray(value.selectedRows)&&Array.isArray(value.packages)&&Array.isArray(value.warnings)&&value.summary?value:null;
 }catch(_){return null}
}
function perfWrite_(cache,key,value){
 if(!cache||!key)return;
 try{
  const raw=Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(value),'application/json')).getBytes()),parts=Math.ceil(raw.length/PERF_PART);
  if(!parts||parts>PERF_MAX_PARTS)return;
  const nonce=Utilities.getUuid(),chunks={};
  for(let i=0;i<parts;i++)chunks[key+':'+nonce+':'+i]=raw.slice(i*PERF_PART,(i+1)*PERF_PART);
  cache.putAll(chunks,PERF_TTL);
  cache.put(key,JSON.stringify({nonce,parts,at:Date.now()}),PERF_TTL);
 }catch(_){/* Eviction, quota, and cache outage must not break a live read. */}
}
// Read contiguous mapped display columns together when the span is economical.
function perfDisplayColumns_(sh,row,n,columns){
 const cols=[...new Set(columns.filter(Boolean))],out=new Map();
 if(!cols.length)return out;
 const lo=Math.min(...cols),hi=Math.max(...cols),width=hi-lo+1;
 if(width<=32&&width<=cols.length*4&&n*width<=64000){
  const matrix=sh.getRange(row,lo,n,width).getDisplayValues();
  for(const c of cols)out.set(c,matrix.map(r=>r[c-lo]));
 }else for(const c of cols)out.set(c,sh.getRange(row,c,n,1).getDisplayValues().flat());
 return out;
}

function recipientIndex_(sh,c,deadline,summaryOnly=false){
 deadline=deadline||readDeadline_();
 const count=Math.max(0,sh.getLastRow()-1);
 const rows=[],freq=new Map(),packages=new Set(),summary={total:0,sent:0,pending:0,review:0,duplicate:0,invalid:0};
 for(let start=0;start<count;start+=2000){
  checkReadTime_(deadline);
  const n=Math.min(2000,count-start),columns=perfDisplayColumns_(sh,start+2,n,[c.nameCol,c.emailCol,c.statusCol,c.legacySentCol,...(summaryOnly?[]:[c.packageCol,c.noteCol,c.eligibilityCol])]),read=col=>columns.get(col)||Array(n).fill('');
  const names=read(c.nameCol),emails=read(c.emailCol),statuses=read(c.statusCol),pkg=read(c.packageCol),notes=read(c.noteCol),legacy=read(c.legacySentCol),eligibility=read(c.eligibilityCol),boxes=sh.getRange(start+2,c.sendCol,n,1).getValues().flat();
  for(let i=0;i<n;i++){
   if(!names[i].trim()&&!emails[i].trim())continue;
   const email=emailKey_(emails[i]),invalid=!validEmail_(emails[i].trim());
   if(summaryOnly){
    const row={id:c.id,gid:c.gid,row:start+i+2,email:emails[i],status:statuses[i],checked:boxes[i]===true,legacySent:!!legacy[i],invalid};
    row.category=rowCategory_(row);rows.push(row);continue;
   }
   const row={id:c.id,gid:c.gid,sheet:tabLabel_(c),mode:c.mode,noteMapped:!!c.noteCol,row:start+i+2,name:names[i],email:emails[i],package:pkg[i],note:notes[i],eligibility:eligibility[i].trim(),eligible:!needsEligibility_(c)||eligibilityAllowed_(c,eligibility[i]),status:statuses[i],checked:boxes[i]===true,legacySent:!!legacy[i],invalid};
   row.locked=row.eligible===false||row.legacySent||!retryable_(row.status)||row.checked||row.invalid||c.mode!=='ON';
   row.category=rowCategory_(row);
   rows.push(row);if(validEmail_(email))freq.set(email,(freq.get(email)||0)+1);
   for(const p of packageParts_(row.package))if(p.length<=500)packages.add(p);
   summary.total++;summary[row.category]++;if(invalid)summary.invalid++;
  }
 }
 if(summaryOnly)return {rows,packages:[],packageOverflow:false};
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
function publicTab_(c){const mappedHeaders=Object.fromEntries(['name','email','eligibility','package','note','nickname','phone','purchase','send','status'].map(k=>[k+'Col',c[k+'Header']||'']));return {mappedHeaders,id:c.id,gid:c.gid,sheet:c.sheet,label:tabLabel_(c),workbookName:c.workbookName||'',mode:c.mode,nameCol:c.nameCol,emailCol:c.emailCol,packageCol:c.packageCol||0,noteCol:c.noteCol||0,nicknameCol:c.nicknameCol||0,phoneCol:c.phoneCol||0,purchaseCol:c.purchaseCol||0,sendCol:c.sendCol,statusCol:c.statusCol,legacyUpgrade:!!c.legacyUpgrade,eligibilityCol:c.eligibilityCol||0,allowedStatuses:c.allowedStatuses||[],eligibilityReady:!needsEligibility_(c)||eligibilityReady_(c)}}
// Keep the full preview in the private browser, not in server cache. Revalidate its file/config revision.
function perfEditor_(options){
 let revision=null;
 try{
  const cfg=privateMailConfig_();
  const source=cfg?(cfg.storage==='drive'?[cfg,DriveApp.getFileById(cfg.id).getLastUpdated().getTime()]:null):[props_().getProperty(SEA.mail)||''];
  if(source)revision=sha256Mail_(Utilities.newBlob(JSON.stringify(source)).getBytes());
 }catch(_){}
 const now=Date.now(),checked=options?.editorCheckedAt;
 if(!options?.force&&revision&&options?.editorRevision===revision&&Number.isFinite(checked)&&checked<=now&&now-checked<PERF_TTL*1000)return {notModified:true};
 return {...managerEditorState_(),displayRevision:revision,displayCheckedAt:now};
}
function managerState(view,offset,filters,options){
 const sender=admin_();if(view==='editor')return perfEditor_(options);
 const properties=props_().getProperties(),registered=registeredTabs_(properties),tabs=registered.filter(c=>!c.detached),publicTabs=tabs.map(publicTab_);
 if(view==='settings'||view==='sheets')return {connected:!!tabs.length,tabs:publicTabs,detached:registered.filter(c=>c.detached).map(publicTab_),connection:publicTabs[0]||null,mode:'OFF',...(view==='settings'?{readiness:readiness_(tabs,['account','sheets','automation','trigger','system'].includes(options?.settingsScope)?options.settingsScope:'system')}: {})};
 if(!tabs.length)return {connected:false,tabs:[],...(view==='dashboard'?{usage:gmailUsage_(),sender}: {})};
 if(!['dashboard','recipients'].includes(view))throw Error('Unknown view.');
 const target=String(filters?.tab??'all'),selected=target==='all'?tabs:[selectTab_(tabs,target)].filter(Boolean);
 if(!selected.length)throw Error('Tab selection changed. Choose a configured tab.');
 const cache=perfCache_(),epoch=perfEpoch_(cache,options?.force===true,view),audits=retryAudits_(properties),key=perfKey_(epoch,view,selected,registered,audits),cached=options?.force===true?null:perfRead_(cache,key);
 let selectedRows,packages,warnings,summary;
 const f=queryOptions_(filters),deadline=readDeadline_();
 if(cached){selectedRows=cached.selectedRows;packages=new Set(cached.packages);warnings=cached.warnings;summary=cached.summary;}else{
 selectedRows=[];packages=new Set();warnings=[];const freq=new Map(),delivered=new Set();
 const books=new Map();const book=c=>{if(!books.has(c.id))books.set(c.id,SpreadsheetApp.openById(c.id));return books.get(c.id)};
 // For consistent dashboard and recipient totals, selected-tab views read only email/status evidence from other registered tabs.
 const crossTab=true;
 const track=(key,terminal)=>{if(!validEmail_(key))return;freq.set(key,(freq.get(key)||0)+1);if(terminal)delivered.add(key)};
 for(const c of selected){
  checkReadTime_(deadline);const sh=source_(c,book(c)),readPackage=view==='recipients';
  const packageOk=readPackage&&c.packageCol&&header_(sh,c.packageCol)===c.packageHeader;
  const noteOk=view==='recipients'&&c.noteCol&&header_(sh,c.noteCol)===c.noteHeader;
  if(readPackage&&c.packageCol&&!packageOk)warnings.push('packageMapping');
  const idx=recipientIndex_(sh,{...c,packageCol:packageOk?c.packageCol:0,noteCol:noteOk?c.noteCol:0},deadline,view==='dashboard');
  for(const row of idx.rows){selectedRows.push(row);track(emailKey_(row.email),row.legacySent||!retryable_(row.status))}
  idx.packages.forEach(p=>packages.add(p));if(idx.packageOverflow)warnings.push('packageOverflow');
 }
 if(crossTab&&selectedRows.length){
  const wanted=new Set(selectedRows.map(r=>emailKey_(r.email)).filter(validEmail_));
  const selectedKeys=new Set(selected.map(tabKey_));
  for(const c of registered.filter(t=>!selectedKeys.has(tabKey_(t)))){
   checkReadTime_(deadline);const sh=source_(c,book(c)),count=Math.max(0,sh.getLastRow()-1);
   for(let start=0;start<count;start+=2000){
    checkReadTime_(deadline);const n=Math.min(2000,count-start),read=col=>sh.getRange(start+2,col,n,1).getDisplayValues().flat();
    const emails=read(c.emailCol),keys=emails.map(emailKey_);
    if(!keys.some(k=>wanted.has(k)))continue;
    const evidence=perfDisplayColumns_(sh,start+2,n,[c.statusCol,c.legacySentCol]),statuses=evidence.get(c.statusCol),legacy=evidence.get(c.legacySentCol)||[];
    for(let i=0;i<n;i++)if(wanted.has(keys[i]))track(keys[i],!!legacy[i]||!retryable_(statuses[i]));
   }
  }
 }
 const auditIndex=new Map();for(const a of audits){if(!auditIndex.has(a.emailKey))auditIndex.set(a.emailKey,[]);auditIndex.get(a.emailKey).push(a)}
 summary={total:0,sent:0,pending:0,review:0,duplicate:0,invalid:0};
 for(const row of selectedRows){const key=emailKey_(row.email);const archived=archivedOther_(auditIndex.get(key)||[],row,row.row,row.email);row.duplicate=(freq.get(key)||0)>1||archived;row.duplicateDelivery=((freq.get(key)||0)>1&&delivered.has(key)||archived)&&!row.legacySent&&retryable_(row.status);if(row.duplicateDelivery){row.locked=true;row.category='review'}summary.total++;summary[row.category]++;if(row.duplicate)summary.duplicate++;if(row.invalid)summary.invalid++}
 checkReadTime_(deadline);
 if(key&&key===perfKey_(epoch,view,selected,registered,audits))perfWrite_(cache,key,{selectedRows,packages:[...packages],warnings,summary});
 }
 const base={connected:true,tabs:publicTabs,mode:selected.length===1?selected[0].mode:'MULTI',sheet:selected.map(tabLabel_).join(', '),summary,duplicateScope:'all'};
 if(view==='dashboard')return {...base,usage:gmailUsage_(),sender,total:summary.total,charts:dashboardCharts_(selectedRows,selected)};
 const filtered=filterRows_(selectedRows,f),total=filtered.length;checkReadTime_(deadline);
 offset=Math.max(0,Math.floor((Number(offset)||0)/f.size)*f.size);offset=Math.min(offset,Math.max(0,Math.floor((total-1)/f.size)*f.size));
 const items=filtered.slice(offset,offset+f.size).map(r=>({...r})),activeJob=queueActive_(),jobs=new Map(queueJobs_().map(j=>[j.key,j]));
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
  if(mode!=='OFF'){if(c.migrationPending)throw Error('Prepare imported connections in Settings → System first.');if(c.legacyUpgrade)throw Error('Reconnect tab after upgrading.');if(needsEligibility_(c)&&!eligibilityReady_(c))throw Error('Configure allowed customer statuses first.');if(!senderReady_())throw Error('Confirm the sender account first.');source_(c);const m=message_();compose_(m);const gate=gmailGate_();if(gate)throw Error(gate==='MIGRATION_REQUIRED'?'Complete migration preparation first.':gate==='GMAIL_AUTH_REQUIRED'?'Gmail authorization required. Run checkGmailService.':'Gmail limit: temporarily paused.');if(!triggerReady_(c))throw Error('Reconnect to restore the workbook edit trigger.');}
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
function ensureWorkbookTrigger_(id,replace=false,preferredUid=''){
 const ts=workbookTriggers_(id),one=(!replace&&(ts.find(t=>t.getUniqueId()===preferredUid)||ts[0]))||ScriptApp.newTrigger(SEA.handler).forSpreadsheet(id).onEdit().create(),uid=one.getUniqueId();
 ts.filter(t=>t.getUniqueId()!==uid).forEach(t=>ScriptApp.deleteTrigger(t));return uid;
}
function triggerReady_(c){
 const ts=workbookTriggers_(c.id);
 return ts.length===1&&ts[0].getUniqueId()===c.uid;
}
function readiness_(configuredTabs=tabs_(),scope='system'){
 const account=admin_(),expected=props_().getProperty('SBR_SENDER_EMAIL')||'';
 const basic={account,expected,senderReady:senderReady_()};
 // The ordinary account, mapping and automation panels need only configuration.
 // Keep full readiness as the default for existing callers and the System panel.
 if(['account','sheets','automation'].includes(scope))return basic;
 let templateReady=false;if(scope!=='trigger')try{const m=message_();compose_(m);templateReady=true}catch(_){}
 const managed=managedTriggers_(),books=new Map();
 const tabs=configuredTabs.map(c=>{
  let sourceReady=false,triggerReady=false;
  if(scope!=='trigger')try{if(!books.has(c.id))books.set(c.id,SpreadsheetApp.openById(c.id));source_(c,books.get(c.id));sourceReady=true}catch(_){}
  try{const ts=managed.filter(t=>t.getTriggerSourceId()===c.id);triggerReady=ts.length===1&&ts[0].getUniqueId()===c.uid}catch(_){}
  return {id:c.id,gid:c.gid,sheet:c.sheet,sourceReady,triggerReady,triggerVersion:c.triggerVersion||0,eligibilityReady:!needsEligibility_(c)||eligibilityReady_(c)};
 });
 const activeIds=new Set(tabs.map(c=>c.id));
 return {...basic,...(scope==='trigger'?{}:{templateReady,gmailReady:gmailAuthorizationReady_(),gmailBlock:gmailBlock_(),migration:migrationStatus_()}),queue:queueStatus_(),tabs,triggerCount:managed.length,orphanCount:managed.filter(t=>!activeIds.has(t.getTriggerSourceId())).length};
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
 const byTab=tabs.map(c=>({gid:c.gid,sheet:tabLabel_(c),total:0,sent:0,pending:0,review:0})),index=new Map(tabs.map((c,i)=>[tabKey_(c),byTab[i]]));
 for(const row of rows){const t=index.get(tabKey_(row));if(t){t.total++;t[row.category]++}}
 return {byTab};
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
  for(const c of tabs)if(!ids.has(c.id))ids.set(c.id,ensureWorkbookTrigger_(c.id,replace===true,c.uid||''));
  for(const c of tabs)saveTab_({...c,mode:'OFF',uid:ids.get(c.id),triggerVersion:412});
  return true;
 });
}

// V9 upgrade check: keep healthy registered Email triggers and tab modes unchanged.
// Explicitly disconnected workbooks are not silently reconnected.
// Repair of an inconsistent registration pauses affected tabs, as in legacy restore.
function managerReconcileEmailTriggers(){
 admin_();return locked_(()=>{
  const groups=new Map(),managed=managedTriggers_(),results=[];
  for(const c of tabs_()){if(!groups.has(c.id))groups.set(c.id,[]);groups.get(c.id).push(c);}
  for(const [id,group] of groups){
   const own=managed.filter(t=>t.getTriggerSourceId()===id);
   const registered=group.filter(c=>!!c.uid);
   if(!registered.length){results.push({id,state:'DISCONNECTED'});continue;}
   // Do not automatically attach tabs that were explicitly disconnected.
   if(registered.length!==group.length){results.push({id,state:'REVIEW_REQUIRED'});continue;}
   const uids=new Set(registered.map(c=>c.uid));
   if(uids.size!==1){results.push({id,state:'REVIEW_REQUIRED'});continue;}
   const uid=registered[0].uid;
   if(own.length===1&&own[0].getUniqueId()===uid){results.push({id,state:'READY'});continue;}
   // Validate every affected mapping before changes. Existing send queue lock applies.
   for(const c of group)source_(c);
   for(const c of group)saveTab_({...c,mode:'OFF'});
   const next=ensureWorkbookTrigger_(id,false,uid);
   for(const c of group)saveTab_({...c,mode:'OFF',uid:next,triggerVersion:412});
   results.push({id,state:'REPAIRED_OFF'});
  }
  return {workbooks:results};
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


// V4.15 portable migration. Same live workbooks are required; never overwrite sheet data.
// Export includes sensitive delivery evidence: keep the downloaded JSON private.
const MIGRATION_FORMAT='SBR-EMAIL-MIGRATION',MIGRATION_SCHEMA=1,MIGRATION_MAX=4*1024*1024,MIGRATION_STORE_MAX=350*1024;
const MIGRATION_COLS=['name','email','send','status','eligibility','package','note','nickname','phone','purchase','legacySent'];
function migrationBytes_(s){return Utilities.newBlob(s).getBytes().length}
function migrationHash_(s){return sha256Mail_(Utilities.newBlob(s).getBytes())}
function migrationStatus_(){
 const raw=props_().getProperty(MIGRATION_KEY);return raw?JSON.parse(raw):null;
}
function migrationIdle_(){
 if(tabs_().some(c=>c.mode!=='OFF')||queueActive_()||queueJobs_().length)throw Error('ปิดการส่งทุกแท็บและจัดการคิวให้หมดก่อน');
}
function migrationMapping_(raw){
 if(!raw||typeof raw.id!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(raw.id)||!Number.isInteger(raw.gid)||raw.gid<0||typeof raw.sheet!=='string'||!raw.sheet||raw.sheet.length>250)throw Error('Invalid backup tab identity.');
 if(typeof raw.detached!=='boolean')throw Error('Invalid detached flag.');
 const t={id:raw.id,gid:raw.gid,sheet:raw.sheet,workbookName:String(raw.workbookName||'').slice(0,250),detached:raw.detached};
 const used=new Set();
 for(const k of MIGRATION_COLS){
  const col=raw[k+'Col']||0,header=k==='legacySent'?(col?'Sent At':''):raw[k+'Header']||'';
  if(!Number.isInteger(col)||col<0||col>18278||(['name','email','send','status'].includes(k)&&!col)||col&&used.has(col)||typeof header!=='string'||header.length>500||col&&!header)throw Error('Invalid backup columns: '+k);
  if(col)used.add(col);t[k+'Col']=col;if(k!=='legacySent')t[k+'Header']=col?header:'';
 }
 t.allowedStatuses=normalizeAllowedStatuses_(raw.allowedStatuses||[]);
 if(t.allowedStatuses.length&&!t.eligibilityCol)throw Error('Missing eligibility column.');
 return t;
}
function migrationLiveMapping_(c){return migrationMapping_({...c,detached:!!c.detached})}
function migrationEvidence_(c,deadline=readDeadline_(),workbook){
 const sh=source_(c,workbook);optionalHeaders_(sh,c);
 if(sh.getName()!==c.sheet)throw Error('ชื่อแท็บเปลี่ยน: '+c.sheet);
 const last=sh.getLastRow(),evidence=[];
 for(let row=2;row<=last;row+=500){
  checkReadTime_(deadline);const n=Math.min(500,last-row+1);
  const read=col=>sh.getRange(row,col,n,1).getDisplayValues().map(v=>String(v[0]??''));
  const emails=read(c.emailCol),statuses=read(c.statusCol),legacy=c.legacySentCol?read(c.legacySentCol):[],notes=sh.getRange(row,c.statusCol,n,1).getNotes();
  for(let i=0;i<n;i++){
   const status=statuses[i],code=statusCode_(status),receipt=String(notes[i]?.[0]||''),old=legacy[i]||'';
   if(['QUEUED','SENDING','FOLLOWUP_SENDING'].includes(code))throw Error('พบงานค้างที่ยังไม่สรุปผลใน '+c.sheet+' แถว '+(row+i)+' · ตรวจสอบก่อนย้าย');
   if(old||receipt||!retryable_(status))evidence.push({row:row+i,emailKey:emailKey_(emails[i]),status,legacy:old,receipt});
  }
 }
 checkReadTime_(deadline);return evidence;
}
function migrationAudit_(entry){
 if(!entry||typeof entry.key!=='string'||!/^DISCORD_RETRY_AUDIT:[A-Za-z0-9_-]{1,120}$/.test(entry.key)||typeof entry.value!=='string'||migrationBytes_(entry.value)>7500)throw Error('Invalid backup audit.');
 const v=JSON.parse(entry.value);
 if(!v||typeof v.id!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(v.id)||!Number.isInteger(v.gid)||v.gid<0||!Number.isInteger(v.row)||v.row<2||typeof v.emailKey!=='string'||!validEmail_(v.emailKey)||emailKey_(v.emailKey)!==v.emailKey||!resettableDelivery_(v.status))throw Error('Invalid backup delivery audit.');
 // Retain exact audit contents, including old sender receipt; never interpret as a new approval.
 return {key:entry.key,value:entry.value};
}
function managerExportMigration(){
 const actor=admin_();return locked_(()=>{
  migrationIdle_();if(migrationStatus_())throw Error('Complete the current migration first.');
  const tabs=registeredTabs_();if(!tabs.length)throw Error('No registered tabs to export.');
  const deadline=readDeadline_(),books=new Map(),all=props_().getProperties();
  const records=tabs.map(c=>{
   const mapping=migrationLiveMapping_(c);if(!books.has(c.id))books.set(c.id,SpreadsheetApp.openById(c.id));
   return {mapping,evidence:migrationEvidence_(mapping,deadline,books.get(c.id))};
  });
  const audits=Object.keys(all).filter(k=>k.startsWith(RETRY_AUDIT_PREFIX)).sort().map(key=>migrationAudit_({key,value:all[key]}));
  const payload={format:MIGRATION_FORMAT,schema:MIGRATION_SCHEMA,exportedAt:new Date().toISOString(),sourceAccount:actor,tabs:records,audits};
  const data=JSON.stringify(payload),raw=JSON.stringify({payload,sha256:migrationHash_(data)});
  if(migrationBytes_(raw)>MIGRATION_MAX)throw Error('Backup exceeds application limit. No partial backup created.');
  return {name:'SBR-Migration-Backup-'+Utilities.formatDate(new Date(),'Asia/Bangkok','yyyyMMdd-HHmmss')+'.json',raw,tabs:records.length,audits:audits.length,evidence:records.reduce((n,x)=>n+x.evidence.length,0)};
 });
}
function migrationParse_(raw){
 if(typeof raw!=='string'||migrationBytes_(raw)>MIGRATION_MAX)throw Error('Backup file too large or invalid.');
 const doc=JSON.parse(raw),v=doc?.payload;
 if(!v||v.format!==MIGRATION_FORMAT||v.schema!==MIGRATION_SCHEMA||typeof doc.sha256!=='string'||migrationHash_(JSON.stringify(v))!==doc.sha256)throw Error('Backup schema or integrity check failed.');
 if(!validEmail_(v.sourceAccount)||!Number.isFinite(Date.parse(v.exportedAt))||!Array.isArray(v.tabs)||!v.tabs.length||v.tabs.length>100||!Array.isArray(v.audits))throw Error('Invalid backup contents.');
 const keys=new Set(),tabs=v.tabs.map(r=>{
  const mapping=migrationMapping_(r.mapping),key=tabKey_(mapping);
  if(keys.has(key)||!Array.isArray(r.evidence))throw Error('Duplicate or invalid backup tab.');
  keys.add(key);let prior=1;
  for(const e of r.evidence){
   if(!e||!Number.isInteger(e.row)||e.row<=prior||typeof e.emailKey!=='string'||typeof e.status!=='string'||typeof e.legacy!=='string'||typeof e.receipt!=='string'||['QUEUED','SENDING','FOLLOWUP_SENDING'].includes(statusCode_(e.status)))throw Error('Invalid backup evidence.');
   prior=e.row;
  }
  return {mapping,evidence:r.evidence};
 });
 const auditKeys=new Set(),audits=v.audits.map(entry=>{const a=migrationAudit_(entry);if(auditKeys.has(a.key))throw Error('Duplicate audit key.');auditKeys.add(a.key);return a});
 return {hash:doc.sha256,sourceAccount:v.sourceAccount,exportedAt:v.exportedAt,tabs,audits};
}
function migrationProof_(records,audits){
 const tabs=records.map(r=>({mapping:r.mapping,evidenceHash:migrationHash_(JSON.stringify(r.evidence))})).sort((a,b)=>tabKey_(a.mapping).localeCompare(tabKey_(b.mapping)));
 const sorted=audits.slice().sort((a,b)=>a.key.localeCompare(b.key));
 return migrationHash_(JSON.stringify({tabs,audits:sorted}));
}
function migrationCurrentProof_(){
 const deadline=readDeadline_(),books=new Map(),p=props_(),all=p.getProperties();
 const records=registeredTabs_().map(c=>{
  const mapping=migrationLiveMapping_(c);if(!books.has(c.id))books.set(c.id,SpreadsheetApp.openById(c.id));
  return {mapping,evidence:migrationEvidence_(mapping,deadline,books.get(c.id))};
 });
 const audits=Object.keys(all).filter(k=>k.startsWith(RETRY_AUDIT_PREFIX)).map(key=>migrationAudit_({key,value:all[key]}));
 return migrationProof_(records,audits);
}
function migrationVerify_(backup){
 const deadline=readDeadline_(),books=new Map();
 for(const record of backup.tabs){
  const c=record.mapping;if(!books.has(c.id))books.set(c.id,SpreadsheetApp.openById(c.id));
  const live=migrationEvidence_(c,deadline,books.get(c.id));
  // Exact evidence comparison: no silent restoration, no stale overwrite, no missing history.
  if(JSON.stringify(live)!==JSON.stringify(record.evidence))throw Error('ประวัติในชีตไม่ตรงกับ Backup: '+c.sheet+' · ใช้ไฟล์เดิมที่ครบถ้วนหรือส่งออกใหม่');
 }
}
function managerInspectMigration(raw){
 admin_();const backup=migrationParse_(raw);
 return {sourceAccount:backup.sourceAccount,exportedAt:backup.exportedAt,tabs:backup.tabs.length,detached:backup.tabs.filter(x=>x.mapping.detached).length,audits:backup.audits.length,evidence:backup.tabs.reduce((n,x)=>n+x.evidence.length,0),partial:backup.tabs.reduce((n,x)=>n+x.evidence.filter(e=>statusCode_(e.status)==='FIRST_SENT').length,0)};
}
function managerImportMigration(raw,confirmed){
 const actor=admin_();if(confirmed!==true)throw Error('Confirm that the previous project is stopped.');
 return locked_(()=>{
  migrationIdle_();const backup=migrationParse_(raw),p=props_(),prior=migrationStatus_(),all=p.getProperties();
  if(prior&&(prior.hash!==backup.hash||prior.phase!=='importing'))throw Error('Complete the existing migration first.');
  // Fresh destination, or an exact retry of an interrupted import. Never replace a live registration.
  if(!prior&&(registeredTabs_().length||retryAudits_().length||Object.keys(all).some(k=>k.startsWith('DISCORD_MAP:')||k.startsWith('DISCORD_')||k.startsWith('DC_'))))throw Error('Import into a new Apps Script project without existing connections or history.');
  migrationVerify_(backup);
  const writes={};
  for(const {mapping:m} of backup.tabs){
   const c={...m,mode:'OFF',uid:'',approvers:[actor],localImportVersion:49,deliveryVersion:411,triggerVersion:412,migrationPending:!m.detached};
   writes[TAB_PREFIX+tabKey_(c)]=JSON.stringify(c);
   writes['DISCORD_MAP:'+tabKey_(c)]=JSON.stringify({sendCol:c.sendCol,statusCol:c.statusCol,sendHeader:c.sendHeader,statusHeader:c.statusHeader,legacySentCol:c.legacySentCol});
  }
  for(const a of backup.audits)writes[a.key]=a.value;
  for(const k of Object.keys(writes)){
   if(migrationBytes_(writes[k])>7500)throw Error('Backup property too large.');
   if(all[k]!==undefined&&all[k]!==writes[k])throw Error('Existing destination data conflicts with backup.');
  }
  const merged={...all,...writes};
  if(Object.keys(merged).reduce((n,k)=>n+migrationBytes_(k)+migrationBytes_(merged[k]),0)>MIGRATION_STORE_MAX)throw Error('Backup exceeds safe destination property budget.');
  // Persistent fail-closed guard written before registrations. A failed import can retry the same file.
  p.setProperty(MIGRATION_KEY,JSON.stringify({phase:'importing',hash:backup.hash,sourceAccount:backup.sourceAccount}));
  p.setProperties(writes,false);
  const verify=p.getProperties();if(Object.keys(writes).some(k=>verify[k]!==writes[k]))throw Error('Import verification failed. Retry the same backup.');
  p.setProperty(MIGRATION_KEY,JSON.stringify({phase:'prepare',hash:backup.hash,sourceAccount:backup.sourceAccount,proof:migrationProof_(backup.tabs,backup.audits)}));
  return {tabs:backup.tabs.length,audits:backup.audits.length,mode:'OFF'};
 });
}
function managerPrepareMigration(confirmed){
 const actor=admin_();if(confirmed!==true)throw Error('Confirm the new account and old project shutdown.');
 return locked_(()=>{
  migrationIdle_();const state=migrationStatus_();if(!state||state.phase!=='prepare')throw Error('Import backup first.');
  if(!state.proof||migrationCurrentProof_()!==state.proof)throw Error('ประวัติหรือการเชื่อมต่อเปลี่ยนหลังนำเข้า · ยังไม่เปิดส่ง ติดต่อผู้ดูแลเพื่อแก้ไขข้อมูลให้ตรงกับ Backup');
  const all=tabs_(),books=new Map(),prepared=[];
  // Validate all original sheets and edit access before any protection/trigger changes.
  for(const c of all){
   if(!books.has(c.id))books.set(c.id,SpreadsheetApp.openById(c.id));
   const sh=source_(c,books.get(c.id));optionalHeaders_(sh,c);
   if(sh.getMaxRows()<2||!sh.getRange(1,c.sendCol,sh.getMaxRows(),1).canEdit()||!sh.getRange(1,c.statusCol,sh.getMaxRows(),1).canEdit())throw Error('บัญชีใหม่ยังแก้ไขคอลัมน์ระบบไม่ได้: '+c.sheet+' · ให้เจ้าของชีตเพิ่มสิทธิ์ก่อน');
   prepared.push({c,sh});
  }
  for(const {c,sh} of prepared){
   protection_(sh,sh.getRange(1,c.sendCol,1,1),'send-header',[]);
   protection_(sh,sh.getRange(2,c.sendCol,sh.getMaxRows()-1,1),'approval',[actor]);
   protection_(sh,sh.getRange(1,c.statusCol,sh.getMaxRows(),1),'status',[]);
  }
  SpreadsheetApp.flush();
  const uids=new Map();
  for(const {c} of prepared)if(!uids.has(c.id))uids.set(c.id,ensureWorkbookTrigger_(c.id));
  for(const {c} of prepared)saveTab_({...c,approvers:[actor],mode:'OFF',uid:uids.get(c.id),migrationPending:false});
  for(const c of tabs_())if(c.mode!=='OFF'||!triggerReady_(c)||c.migrationPending)throw Error('Connection verification failed. Retry preparation.');
  props_().deleteProperty(MIGRATION_KEY);
  return {tabs:prepared.length,mode:'OFF'};
 });
}
